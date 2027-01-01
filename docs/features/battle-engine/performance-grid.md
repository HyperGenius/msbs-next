# 処理時間の対策：グリッド分割

[バトルエンジン仕様書の目次](../battle-engine-feature.md)

## 索敵・ターゲット選定のグリッド分割

導入: Issue #446

### 概要

`room_size` を 8 機から 50〜100 機規模へ拡大した際、索敵フェーズ
（`_detection_phase()`）とターゲット選定（`_select_target_legacy` /
`_select_target_fuzzy`）が全ユニット総当たり（O(N²)）で実装されていたため、
演算量が参加ユニット数の増加に対して急激に増加する問題があった。中規模・大規模
バトル対応の前提として、空間分割（グリッド）による絞り込みで総当たりを解消した。

### 索敵フェーズ: グリッド分割による近傍探索

`app/engine/spatial_grid.py` に `UnitSpatialGrid` を追加した。ユニット位置を
セルサイズ = 「そのステップで有効な最大索敵範囲」のグリッドに分類し、あるユニット
のセルとその近傍26セル（3x3x3）だけを走査することで、索敵範囲外にいるユニットとの
無駄な距離判定・LOS判定を避ける（セル幅 ≥ 探索半径であれば、2セル以上離れた
セル間の最短距離はセル幅以上になるため、3x3x3の走査範囲外は距離的に候補になり
得ないという性質を利用している）。

`_detection_phase()` は以下の2種類の候補を分けて処理する。

1. **既に発見済みの敵**（`team_detected_units[team_id]`）: 索敵範囲外に出ていても
   LOS 喪失判定（障害物の陰に入った場合に発見済みリストから除外する挙動）のため、
   距離に関わらず引き続き処理する。Issue #615 以降は、ユニットごとではなく
   チーム×発見済みの敵ごとに 1 回判定し、チームの誰からも LOS が通らないときだけ
   外す（`_drop_detections_without_team_los()`）
2. **未発見の敵**: グリッドで絞り込んだ近傍候補のみを対象に新規索敵判定を行う。
   発砲の露見だけで見つけている敵も、ここで判定する（[期限](detection.md#期限)）

`team_detected_units` はユニットごとではなく、チームごとの状態（`dict[team_id, set[unit_id]]`）である。
同じチームのユニットは、同じ発見済みの集合を見る。

発見済みの敵の LOS 判定は、チームの敵の数まで増えうるので、グリッド化した後も O(発見済みの数) のコストが残る。
仕様なので（`tests/unit/test_los_obstacle.py` で担保）、「遠ければ省く」という最適化は入れない。

セルサイズは、生存ユニットの実効索敵範囲の最大値である。索敵範囲がユニットごとに違っても取りこぼさない。
ただし、1 機だけ索敵範囲が極端に広いと、セル全体が大きくなって絞り込みが効きにくくなる。
そのような機体を足すときは、範囲帯でグリッドを分けるなどの見直しを検討する。

ユニットID→ユニットの引き当ては `BattleSimulator._units_by_id`（`__init__` で
一度だけ構築）を使い、`self.units` を毎回線形走査しない。

### ターゲット選定: 索敵フェーズの絞り込み結果を再利用

`_select_target_legacy` / `_select_target_fuzzy` は、行動ユニットごとに
`self.units`（両陣営含む全ユニット）を毎回フィルタして候補リストを作り直して
いたため、索敵フェーズの絞り込みと合わせて二重の総当たりになっていた。共通処理を
`TargetingMixin._get_detected_targets()` に切り出し、`team_detected_units`
（索敵フェーズが既に絞り込んだ、自チームが発見済みの敵IDの集合）を直接ソースと
して使うことで、`self.units` の全件走査を撤廃した。候補の並び順は
`BattleSimulator._unit_order_index`（`self.units` 内での出現順、`__init__` で
一度だけ構築）でソートし、`min()`/`max()` によるタクティクス選択の同点時
タイブレークが従来の走査順と一致するようにしている。

戦術ロジック自体（WEAKEST/STRONGEST/THREAT/RANDOM/CLOSEST のスコア計算、
ファジィ推論によるスコアリング）は変更していない。あくまで「候補リストの
作り方」のみを最適化しており、命中率・ターゲット選定結果の傾向は変化しない。

### `has_los()` の計算量について

`combat.py` の `has_los()`（3D Ray-Sphere交差判定）は障害物リストに対して線形
走査するが、計算量はユニット数 N ではなく障害物数に依存する。障害物数はユニット数
と独立してほぼ一定（`OBSTACLE_GRID_PARAMS` による密度設定）のため、
グリッド分割の対象にしていない。

### ベンチマーク

`backend/scripts/simulation/sim_scale_bench.py` で、DBを使わず合成ユニット
（8/50/100機、2チーム均等割り）を生成し `BattleSimulator.step()` 1回あたりの
平均処理時間を計測できる。

```bash
python scripts/simulation/sim_scale_bench.py --sizes 8,50,100 --steps 50
```

### テスト

`backend/tests/unit/test_los_obstacle.py`: 障害物越しの敵を発見しないことと、射線を失った敵を外すことが、グリッド分割の後も変わらないこと。

---

## スポーン位置サンプリングのグリッド分割

導入: Issue #447

### 概要

`room_size` を 50〜100 機規模へ拡大した際、スポーン位置サンプリング
（`_sample_position_in_zone()`）がユニット配置のたびに既配置ユニット全件との
距離を線形走査していたため、Issue #446 で解消した索敵・ターゲット選定と同様に
演算量がユニット数の増加に対して急激に増加する問題があった（配置済み1機ごとに
`SPAWN_ZONE_SAMPLE_MAX_TRIES × 3` 回の距離判定が発生し、これが未配置ユニット
すべてに対して繰り返されるため準O(N²)）。`_find_clear_spawn_center()`
（障害物回避のためのゾーン中心探索）は元々チーム数単位のループでボトルネックに
なりにくいため対象外とし、`_sample_position_in_zone()` のみを対象に最適化した。

### `PointSpatialGrid`: 逐次追加可能な点群グリッド

`app/engine/spatial_grid.py` に、Issue #446 の `UnitSpatialGrid` と同じ理屈
（セル幅 ≥ 探索半径であれば3x3x3近傍セルの走査だけで漏れなく候補を捕捉できる）
を使う `PointSpatialGrid` を追加した。`UnitSpatialGrid` は「全ユニットが揃った
状態で一括構築し、以降は読み取り専用」という索敵フェーズの用途に特化していたが、
スポーン配置ではユニットを1体ずつ配置しながら「既配置点のうち一定距離以内に
別の点がないか」をその都度判定する必要があるため、`insert()` による逐次追加を
サポートする別クラスとして実装した（対象も `MobileSuit` ではなく生の
`np.ndarray` 座標）。

セルサイズは呼び出し側（`_apply_spawn_zones()`）が `ALLY_REPULSION_RADIUS`
（緩和が起きる前の最大 min_dist）で固定して構築する。`_sample_position_in_zone()`
内で試行を重ねるたびに `current_min_dist` を段階的に緩和していくが、セルサイズは
常にその時点の `current_min_dist` 以上であるため、近傍セル探索だけで漏れなく
判定できるという前提は緩和後も崩れない。

### ベンチマーク

`backend/scripts/simulation/spawn_scale_bench.py` で、DBを使わず合成ユニット
（8/50/100機、2チーム均等割り）を生成し `BattleSimulator` 初期化
（障害物生成 + スポーン領域決定 + スポーン配置）1回あたりの平均処理時間を
計測できる。`--obstacle-density` で障害物密度を切り替え、リトライ回数増加時の
挙動も確認できる。

```bash
python scripts/simulation/spawn_scale_bench.py --sizes 8,50,100 --repeats 20
python scripts/simulation/spawn_scale_bench.py --obstacle-density DENSE
```

最適化前後の比較（`obstacle_density=MEDIUM`、synthetic 2チーム構成、
`repeats=10` の平均）:

| room_size | 最適化前 (sec/spawn) | 最適化後 (sec/spawn) |
|---|---|---|
| 8   | 0.0033 | 0.0034 |
| 50  | 0.0267 | 0.0151 |
| 100 | 0.1468 | 0.0621 |
| 200 | 0.8838 | 0.3282 |

ユニット数が増えるほど改善幅が拡大しており、準O(N²)構造の解消を確認できる。

### テスト

- `backend/tests/unit/test_spatial_grid.py`: `PointSpatialGrid` の追加と近傍探索
- `backend/tests/unit/test_phase_6_3_field_init.py`: 50 機・100 機で、領域に収まり、間隔を保つこと

---

## ポテンシャルフィールド計算のグリッド分割

導入: Issue #450

### 概要

Issue #446/#447 と同様、`app/engine/movement.py` の `_calculate_potential_field()`
（行動ユニットごとに毎ステップ呼ばれる）が内部で呼ぶ `_ally_repulsion()` /
`_closest_enemy_attraction()` / `_threat_enemy_repulsion()` は `self.units` を毎回
線形走査しており、O(N²)構造だった。`room_size` を50〜100へ拡大する前提として、
`_ally_repulsion()` / `_closest_enemy_attraction()` の2関数を `UnitSpatialGrid`
ベースに書き換えた。

### `_ally_repulsion()`: 固定半径カットオフによる3x3x3近傍探索

`ALLY_REPULSION_RADIUS`（150m固定）というカットオフが既にあるため、セルサイズ =
`ALLY_REPULSION_RADIUS` の `UnitSpatialGrid.neighbors()`（3x3x3近傍走査）にそのまま
置き換えた。

### `_closest_enemy_attraction()`: `UnitSpatialGrid.nearest()` による環状探索

MOVE行動時の「最も近い敵」はグローバルな最近傍である必要があり、`neighbors()` の
固定3x3x3走査だけでは「近傍セルに敵が一体もいない場合、本来の最近敵を見逃す」ケースが
発生しうる。`UnitSpatialGrid` に `nearest(pos, predicate)` を新設し、近傍セルに候補が
いない場合は探索半径（セル単位）を1段ずつ外側へ広げる環状探索を実装した。ある半径 `r`
まで走査を終えた時点で見つかっている最小距離が `r * cell_size` 以下なら、未走査のセルに
それより近い候補は存在し得ないため、その時点で打ち切る（`UnitSpatialGrid` の「セル幅 ≥
探索半径なら3x3x3近傍走査で漏れなく捕捉できる」という前提を任意半径に一般化した性質）。

殻（半径 `r` の外周セル）は `_shell_offsets()` で直接 O(r²) 生成する。「半径 `r` の
立方体全体をO(r³)でループしてフィルタする」実装は一見自然だが、探索半径が伸びるケースで
無駄な走査コストが急増するため避けている。この実装のまま `sim_scale_bench.py --sizes 8` で測ると、
ミリ秒未満で終わるはずの 8 機でも数十 ms かかった。

`nearest()` には、該当が 0 機になりうる条件（「発見済みの敵」など）を渡さない。該当がいないと
全域のセルを 3 次元で調べ尽くし、50 機の 1 戦が 10 分以上終わらなくなった（Issue #796）。
候補の一覧があるときは、それを直接比べる（`PatrolMixin._nearest_known_enemy()`）。

### グリッドの構築タイミング: 1ステップに1回だけキャッシュ

`_calculate_potential_field()` は行動ユニットごとに呼ばれるため、`BattleSimulator._movement_grid`
でグリッドを遅延構築・キャッシュし、同一ステップ内の呼び出しでは使い回す。`step()` の
冒頭で毎ステップ `self._movement_grid = None` にリセットし、次のステップでは最新位置から
再構築する。これにより、同一ステップ内で先に行動したユニットの移動後の位置がグリッドに
即座には反映されないという最適化前との差異が生じるが、1ステップの移動量はセルサイズ
（150m）よりはるかに小さく、実測（後述）でも有意な挙動差は確認されなかった。

### ベンチマークと挙動比較

このグリッド化だけでは、全体の時間はほぼ変わらなかった（100 機で 1.43 → 1.44 秒/ステップ）。50〜100 機では、`FuzzyEngine` の推論が `step()` の 80〜90% を占めていたため。推論は [ターゲット選定のファジィ推論コスト削減](performance-inference.md#ターゲット選定のファジィ推論コスト削減) で軽くした。
8 機では、グリッドを作る手間の分だけ遅くなる（1.2 → 16.4 ms/ステップ）。体感できる差ではない。

8 機（1 対 7）の 150 戦で、勝敗の分布は一致し、行動の割合の差は 0.1 ポイント以内だった。

### テスト

`backend/tests/unit/test_spatial_grid.py`: `UnitSpatialGrid.nearest()` の結果が、ランダムな配置で総当たりと一致すること。

---

## 高脅威敵の斥力の距離減衰とグリッド分割

導入: Issue #453

### 概要

`_threat_enemy_repulsion()`（射程外にいる高脅威の敵からの斥力）は、以前は距離によらず一定だった。遠くの敵を省くと挙動が変わるので、先に距離減衰を入れ、効かなくなる距離で打ち切れるようにした。

### 距離減衰式

`THREAT_REPULSION_DECAY_SCALE`（既定300m、`app/engine/constants.py`。典型的な武器射程の下限帯に合わせた基準値）より遠いと、距離の 2 乗で弱める。

```
decay = (THREAT_REPULSION_DECAY_SCALE / max(dist, THREAT_REPULSION_DECAY_SCALE)) ** 2
force += THREAT_ENEMY_REPULSION_COEFF * decay * (-vec_to_enemy) / max(dist, 1.0)
```

- `dist <= THREAT_REPULSION_DECAY_SCALE`: `decay = 1` で、一定の斥力
  （`THREAT_ENEMY_REPULSION_COEFF = 1.5`）を維持する
- `dist > THREAT_REPULSION_DECAY_SCALE`: `decay = (THREAT_REPULSION_DECAY_SCALE / dist) ** 2`
  となり、大きさが `THREAT_ENEMY_REPULSION_COEFF * (THREAT_REPULSION_DECAY_SCALE / dist) ** 2`
  （1/dist^2 に比例）で減衰する

`max(dist, 1.0)` のクランプは維持しており、近距離での発散は起きない。減衰指数を
1乗ではなく2乗にしている理由は[早期打ち切り半径とグリッド化](#早期打ち切り半径とグリッド化)参照。

### 早期打ち切り半径とグリッド化

早期打ち切り半径 `THREAT_REPULSION_CUTOFF_RADIUS`（既定 `300 * sqrt(20)` ≈ 1342m）は、
斥力の大きさが基準係数 `THREAT_ENEMY_REPULSION_COEFF` の5%未満まで減衰する距離を
基準に設定した。

**この半径での近傍探索には、セルサイズを `THREAT_REPULSION_DECAY_SCALE`（300m）に
固定した専用の `UnitSpatialGrid`（`MovementMixin._get_threat_repulsion_grid()`）と、
`UnitSpatialGrid.radius_neighbors(pos, radius)`（`nearest()` と同じ
殻走査 `_shell_offsets()` を使い、走査半径だけをセル単位で動的に広げる）を組み合わせて
使う。** [ポテンシャルフィールド計算のグリッド分割](#ポテンシャルフィールド計算のグリッド分割)の `_get_movement_grid()`（セルサイズ=`ALLY_REPULSION_RADIUS`=150m）とは
セルサイズ・カットオフ半径の前提が異なるため、共有せず別グリッドとして保持している
（`_movement_grid` と同様、`step()` の冒頭で毎ステップ `self._threat_repulsion_grid = None`
にリセットされ、次のステップで最新位置から再構築）。

#### セルサイズをカットオフ半径に合わせない

最初の実装では、減衰を 1 乗にし、同じ 5% の基準で求めた 6000m をそのままセルサイズにしていた。
フィールドは最大 8000m なので 1〜2 セルに収まり、3x3x3 の走査が全ユニットを返して、絞り込みが効かなかった。

* 減衰を 2 乗にして、カットオフ半径を約 1342m に縮めた
* セルサイズは 300m のまま、`radius_neighbors()` で調べる範囲だけを広げた

グリッドの近傍探索を足すときは、セルサイズを探索したい最大の距離に合わせず、細かく分割できる値に固定する。遠くまで探すときは `nearest()` / `radius_neighbors()` を使う。

### ゲームバランスへの影響（`sim_bench.BenchRunner` 実測）

8 機（4 対 4）を 2 つの乱数シードで比べた。

| seed | 戦闘数 | 勝敗（味方-敵-引分） | 平均戦闘時間 |
|---|---|---|---|
| 453 | 50 | 1-49-0 → 18-30-2 | 55.0 → 25.0 秒 |
| 123 | 20 | 0-20-0 → 0-20-0 | 15.1 → 14.8 秒 |

* seed 453 では、劣勢の側が射程外の敵から逃げ続けて戦闘に参加できなかった。減衰を入れると、偏りが緩んだ
* seed 123 は機体の性能差で決まる組み合わせで、差が出ない。斥力の式や減衰の基準を変えるときは、複数のシードで比べる

### パフォーマンスへの影響（`sim_scale_bench.py` 実測）

1 ステップの時間は約 10% 増えた（100 機で 1.33 → 1.45 秒）。`radius_neighbors()` は、候補が少なくても範囲のセルをすべて調べるため。機体が密集した場面では、候補を絞る効果が上回る。

### テスト

- `backend/tests/unit/test_potential_field.py`: 300m 以内は一定、それより遠いと 2 乗で減衰、カットオフ半径より遠いと 0
- `backend/tests/unit/test_spatial_grid.py`: `radius_neighbors()` が、半径内の候補を漏らさないこと
