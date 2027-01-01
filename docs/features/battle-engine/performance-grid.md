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
   距離に関わらず引き続き処理する（従来の挙動を維持。Issue #446 のIMPORTANT注記
   通り、この経路は新規実装しない）。Issue #615 以降は、ユニットごとではなく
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
と独立してほぼ一定（`OBSTACLE_GRID_PARAMS` による密度設定）のため、本Issueの
スコープであるユニット数 N に対する O(N²) 解消の対象外と判断し、変更していない。

### ベンチマーク

`backend/scripts/simulation/sim_scale_bench.py` で、DBを使わず合成ユニット
（8/50/100機、2チーム均等割り）を生成し `BattleSimulator.step()` 1回あたりの
平均処理時間を計測できる。

```bash
python scripts/simulation/sim_scale_bench.py --sizes 8,50,100 --steps 50
```

### テスト

- `backend/tests/unit/test_los_obstacle.py`: LOS遮蔽時の索敵ブロック・
  既発見済みユニットのLOS喪失時の除外がグリッド分割後も維持されていることを確認
  （既存テストがそのままパスすることで担保）
- 既存の `tests/unit` 全体（索敵・ターゲット選定に関するテストを含む）が
  グリッド分割導入後もすべてパスすることを確認済み
- `unit_resources["velocity_vec"]` が `unit.velocity` と一致すること
- `battlefield` 未指定時は初速が付与されないこと（後方互換性）

`backend/tests/unit/test_field_scaling.py` / `test_phase_6_3_field_init.py` の
既存テストは、上記のフィールド拡張ロジックを踏まえて期待値・テストユニットの
`sensor_range` を見直した（実際の索敵回避フロアが支配的にならないよう、
検証したい観点に応じて `sensor_range` を明示するよう変更）。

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

### `_apply_spawn_zones()` / `_sample_position_in_zone()` の変更

チームごとに配置ループを回す `_apply_spawn_zones()` は、従来 `list[np.ndarray]`
に配置済み位置を追記して `_sample_position_in_zone()` へ丸ごと渡していたが、
チームごとに `PointSpatialGrid(cell_size=ALLY_REPULSION_RADIUS)` を1つ構築し、
ユニットを配置するたびに `grid.insert(pos)` で追加する方式に変更した。
`_sample_position_in_zone()` 側も引数を `placed_positions: list[np.ndarray]` から
`placed_grid: PointSpatialGrid` に変更し、候補点との距離判定は
`placed_grid.neighbors(pos)`（近傍セルのみ）に対してのみ行う。

円内一様サンプリング・段階的な min_dist 緩和・最終フォールバック（中心座標を返す）
といったアルゴリズム自体は変更していないため、配置結果の分布・重なり回避の
挙動は最適化前と同一である。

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

- `backend/tests/unit/test_spatial_grid.py`: `PointSpatialGrid` の
  挿入・近傍探索（同一セル / 隣接セル / 2セル以上離れた点の除外 / 逐次追加）を
  `UnitSpatialGrid` と同様の観点で単体検証
- `backend/tests/unit/test_phase_6_3_field_init.py`:
  50機・障害物なしでのゾーン内収容 + 間隔保証、100機・障害物ありでの
  クラッシュなし + ゾーン内収容を追加検証（AC の「50/100機規模」要件に対応）
- 既存の `tests/unit` 全体（8機・障害物ありのケースを含むスポーン関連テスト）が
  最適化後もすべてパスすることを確認済み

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

### `_threat_enemy_repulsion()` は対象外（挙動を変えずには最適化できない）

`_threat_enemy_repulsion()` の斥力式は `dist >= 1.0` の範囲で距離によらずほぼ一定の
大きさになる、つまり実質的に距離減衰がない設計になっている。近傍セルへの絞り込みや
早期打ち切りは遠方の高脅威敵からの斥力を消してしまい挙動を変えるため、`_ally_repulsion`/
`_closest_enemy_attraction` と異なり本Issueのスコープ外とした。挙動変更を許容した上での
対応は Issue #453 に切り出した（→ [高脅威敵の斥力の距離減衰とグリッド分割](#高脅威敵の斥力の距離減衰とグリッド分割)）。

### グリッドの構築タイミング: 1ステップに1回だけキャッシュ

`_calculate_potential_field()` は行動ユニットごとに呼ばれるため、`BattleSimulator._movement_grid`
でグリッドを遅延構築・キャッシュし、同一ステップ内の呼び出しでは使い回す。`step()` の
冒頭で毎ステップ `self._movement_grid = None` にリセットし、次のステップでは最新位置から
再構築する。これにより、同一ステップ内で先に行動したユニットの移動後の位置がグリッドに
即座には反映されないという最適化前との差異が生じるが、1ステップの移動量はセルサイズ
（150m）よりはるかに小さく、実測（後述）でも有意な挙動差は確認されなかった。

### ベンチマークと挙動比較

`sim_scale_bench.py --sizes 8,50,100 --steps 50` の結果（最適化前 → 最適化後）:

| room_size | 最適化前 (sec/step) | 最適化後 (sec/step) |
|---|---|---|
| 8   | 0.0012 | 0.0164 |
| 50  | 0.2129 | 0.1973 |
| 100 | 1.4266 | 1.4360 |

`room_size=50/100`（本Issueが本来想定するスケール）では明確な改善は見られなかった。
`cProfile` で再計測したところ、`room_size=50/100` では `FuzzyEngine` の推論処理
（`_clip_and_combine()`/`evaluate()` 系）が `step()` 全体の80〜90%を占めており、
`_select_target_fuzzy()` の重複呼び出し・ファジィ推論コストが支配的なボトルネックで
あることを再確認した（Issue #446 対応時の所見と一致）。本Issueのポテンシャルフィールド
最適化はこのスケールでは補助的な位置づけであり、体感できる改善には Issue #454
（ファジィ推論コストの削減）が必要になる。

`room_size=8` は最適化前のO(N)総当たり（N=8なら数マイクロ秒オーダー）と比べてグリッド
構築・環状探索の定数コストが相対的に重くなり、絶対値としては遅くなる（0.0012s→0.0164s）。
1ステップあたり十数msのオーダーであり、実運用（最大数百ステップ程度のバトル）で体感できる
遅延にはならないと判断した。

8機（1v7）バトルでの挙動比較は `sim_bench.BenchRunner`（150ラウンド、完全ランダム、
Issue #446 のPR #449と同一手法）で実施した:

| | 最適化前 | 最適化後 |
|---|---|---|
| win_counts | PLAYER:0 / ENEMY:150 / DRAW:0 | PLAYER:0 / ENEMY:150 / DRAW:0 |
| 平均戦闘時間 | 6.6s | 6.4s |
| ATTACK比率 | 1.9% | 2.0% |
| MISS比率 | 6.0% | 6.0% |
| MOVE比率 | 91.9% | 91.8% |
| 平均撃墜数（両チーム） | 1.0 | 1.0 |

勝敗分布は完全一致、行動分布も同水準で有意な傾向の変化は確認されなかった。

### テスト

- `backend/tests/unit/test_spatial_grid.py`: `UnitSpatialGrid.nearest()` の環状探索を
  単体検証（同一セル内候補・空グリッド・述語に一致する候補が存在しない場合の`None`返却・
  近傍セルに候補がいない場合の遠方セル捕捉・「最初に見つかったセルの候補」ではなく
  真にグローバルな最近傍を選ぶこと・述語フィルタ・ランダム配置でのO(N)総当たりとの
  厳密一致）
- 既存の `tests/unit` 全体（`test_potential_field.py` を含む）が最適化後もすべてパス
  することを確認済み

---

## 高脅威敵の斥力の距離減衰とグリッド分割

導入: Issue #453

### 概要

[ポテンシャルフィールド計算のグリッド分割](#ポテンシャルフィールド計算のグリッド分割)（Issue #450）でスコープ外とした `_threat_enemy_repulsion()`（高脅威敵・自機射程外
への斥力）に、挙動変更を許容した上で距離減衰を導入し、`UnitSpatialGrid` によるグリッド化
（早期打ち切り）を行った。

### 距離減衰式

旧式 `1.5 * (-vec_to_enemy) / max(dist, 1.0)` は `vec_to_enemy` の大きさが `dist` に
等しいため、`dist >= 1.0` の範囲で距離によらずほぼ一定の大きさ（正規化ベクトル）になる、
実質的に距離減衰のない設計だった。新式では `THREAT_REPULSION_DECAY_SCALE`
（既定300m、`app/engine/constants.py`。典型的な武器射程の下限帯に合わせた基準値）を
導入し:

```
decay = (THREAT_REPULSION_DECAY_SCALE / max(dist, THREAT_REPULSION_DECAY_SCALE)) ** 2
force += THREAT_ENEMY_REPULSION_COEFF * decay * (-vec_to_enemy) / max(dist, 1.0)
```

- `dist <= THREAT_REPULSION_DECAY_SCALE`: `decay = 1` となり旧式と同じ一定の斥力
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
`UnitSpatialGrid.radius_neighbors(pos, radius)`（本Issueで新設、`nearest()` と同じ
殻走査 `_shell_offsets()` を使い、走査半径だけをセル単位で動的に広げる）を組み合わせて
使う。** [ポテンシャルフィールド計算のグリッド分割](#ポテンシャルフィールド計算のグリッド分割)の `_get_movement_grid()`（セルサイズ=`ALLY_REPULSION_RADIUS`=150m）とは
セルサイズ・カットオフ半径の前提が異なるため、共有せず別グリッドとして保持している
（`_movement_grid` と同様、`step()` の冒頭で毎ステップ `self._threat_repulsion_grid = None`
にリセットされ、次のステップで最新位置から再構築）。

#### 初期実装の罠: セルサイズ=カットオフ半径にすると絞り込みが効かない（PR #456 の Copilot レビュー指摘）

初期実装では、減衰指数を1乗（1/dist）のまま `THREAT_REPULSION_CUTOFF_RADIUS` を計算し
（同じ5%基準で `20 * 300m = 6000m`）、この6000mを**そのまま `UnitSpatialGrid` のセルサイズ**
として使い、既存の `neighbors()`（3x3x3固定走査）で候補を絞り込んでいた。しかし
`MAX_FIELD_SIZE=8000m` に対してセルサイズ6000mは大きすぎ、フィールド全体がわずか
1〜2セルに収まってしまうため、3x3x3走査が実質的に全ユニットを返す退化が起きていた
（見た目はグリッド化されているが、実態は各ユニットごとに全ユニットを走査するのと
ほぼ同じでO(N²)のままだった）。

この点はPR #456 のCopilotレビューで指摘され、以下のように修正した:

1. 減衰指数を1乗→2乗にして、同じ「基準係数の5%未満」という打ち切り基準でも
   カットオフ半径を6000m→約1342mへ大幅に縮小
2. `UnitSpatialGrid.radius_neighbors()` を新設し、セルサイズは
   `THREAT_REPULSION_DECAY_SCALE`（300m）という小さい値に固定したまま、殻走査で
   カットオフ半径まで動的に走査範囲を広げる方式に変更

**教訓: グリッド系の近傍探索を新規実装する際、「セルサイズを探索したい最大距離に
合わせる」という直感的なアプローチは、その距離がフィールドサイズに対して大きい場合に
容易に退化する。** セルサイズは索敵グリッド（Issue #446）や `ALLY_REPULSION_RADIUS`
グリッド（Issue #450）のように「実際に細かく分割できる小さな値」に固定し、探索したい
半径が大きい場合は `nearest()`/`radius_neighbors()` のような殻走査で対応するのが
正しいパターン。

### ゲームバランスへの影響（`sim_bench.BenchRunner` 実測）

8機（4vs4）バトルを2つの乱数シードで実行し、導入前後を比較した（数値は2乗減衰への
修正後の最終版）:

| seed | ラウンド数 | 導入前 win_counts | 導入後 win_counts | 導入前 平均戦闘時間 | 導入後 平均戦闘時間 |
|---|---|---|---|---|---|
| 453 | 50 | PLAYER 1 / ENEMY 49 / DRAW 0 | PLAYER 18 / ENEMY 30 / DRAW 2 | 54.98s | 25.01s |
| 123 | 20 | PLAYER 0 / ENEMY 20 / DRAW 0 | PLAYER 0 / ENEMY 20 / DRAW 0 | 15.14s | 14.80s |

seed=123 はユニット性能差自体で一方的な結果になる組み合わせで、斥力式変更による差は
ほぼ無かった。一方 seed=453 では、導入前は劣勢側が「射程外の高脅威敵から無限遠まで
一定の力で逃げ続ける」ため戦闘に参加できず一方的に負け続けていたが、導入後は逃げの
強制力が現実的な距離帯（数百m）に収まり、勝率の偏りが大幅に緩和され（1-49→18-30-2）、
平均戦闘時間もほぼ半減した（55s→25s）。この変更は最適化に留まらず、旧実装の
「非減衰・無限遠まで一定」という設計自体が組み合わせ次第で一方的な不均衡を生む
要因になっていたことを示す結果となった（1乗減衰版では25-23-2とさらに互角に近かったが、
Copilotレビュー対応でカットオフ半径を現実的な大きさに縮めるため2乗減衰に変更した結果、
遠距離での減衰がやや強まり分布はやや偏りが戻った。それでも導入前の1-49と比べれば
明確な改善）。

seed=123 のようにほぼ差が出ない組み合わせもあるので、斥力の式や減衰の基準を変えるときは、複数のシードで比べる。

### パフォーマンスへの影響（`sim_scale_bench.py` 実測）

`sim_scale_bench.py --sizes 8,50,100 --steps 50` の結果（導入前 → 導入後）:

| room_size | 導入前 (sec/step) | 導入後 (sec/step) |
|---|---|---|
| 8   | 0.0160 | 0.0239 |
| 50  | 0.1982 | 0.2220 |
| 100 | 1.3269 | 1.4487 |

絶対値としてはやや増加している。`radius_neighbors()` の殻走査はセルサイズを小さく
保つ代償として、実際の候補数が少ない場合でも走査半径分のセルを律儀に辿るための
固定オーバーヘッドを持つため（本ベンチのユニット配置は均一分散でカットオフ半径内の
密度が低く、真の絞り込み効果が体感しにくいケース）。ただし `_select_target_fuzzy()`
のファジィ推論コストが `room_size=50/100` の80〜90%を占めるという既知の支配的
ボトルネック（[ポテンシャルフィールド計算のグリッド分割](#ポテンシャルフィールド計算のグリッド分割)参照）を踏まえると、この増分（10〜20%程度）はステップ全体で見れば
無視できる範囲であり、本Issueの主目的（無限遠まで一定という非現実的な挙動の解消と、
ユニット密度が高い場面で発生しうる真のO(N²)の解消）は達成できている。

### テスト

`backend/tests/unit/test_potential_field.py` に以下を追加した:

- `test_threat_enemy_repulsion_no_decay_within_scale`: `THREAT_REPULSION_DECAY_SCALE`
  以内では距離によらず基準係数どおりの一定斥力になること
- `test_threat_enemy_repulsion_decays_beyond_scale`: `THREAT_REPULSION_DECAY_SCALE` を
  超えると 1/dist^2 で減衰すること
- `test_threat_enemy_repulsion_cutoff_beyond_radius`: `THREAT_REPULSION_CUTOFF_RADIUS`
  を超えた高脅威敵からは斥力が働かないこと

`backend/tests/unit/test_spatial_grid.py` に `UnitSpatialGrid.radius_neighbors()` の
テストを追加した:

- `test_radius_neighbors_empty_grid_returns_nothing`: 空グリッドでは常に空を返すこと
- `test_radius_neighbors_finds_unit_far_beyond_single_cell`: セルサイズより大きい
  半径でも、セルサイズを固定したまま半径内の候補を拾えること
- `test_radius_neighbors_matches_brute_force_over_random_layout`: ランダム配置において、
  半径内の集合がO(N)総当たりの結果を過不足なく含むこと（セル単位の過剰検出はありうる
  前提で、厳密な距離判定は呼び出し側の責務とする設計を検証）

既存の `tests/unit` 全体（750件）が変更後もすべてパスすることを確認済み。
