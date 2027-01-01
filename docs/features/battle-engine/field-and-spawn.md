# フィールドと配置

[バトルエンジン仕様書の目次](../battle-engine-feature.md)

## バトルフィールド定義

バトルフィールドには、シミュレーションに使用する静的パラメータを定義する。

### 撤退ポイント（RetreatPoint）

撤退ポイントはフィールド上に設定された「離脱可能エリア」を示す座標と半径のペア。ユニットがその範囲内に進入すると、そのユニットはバトルから正式に離脱する。

| フィールド | 型 | 説明 |
|---|---|---|
| `position` | `Vector3` | 撤退ポイントの座標 |
| `radius` | `float` | 有効半径（m）。この範囲に入ると離脱扱い |
| `team_id` | `str \| None` | チームIDを指定すると特定チーム専用。`None` は全チーム共通 |

**ミッション種別ごとの設定例**

| ミッション種別 | 撤退ポイント設定 |
|---|---|
| 通常ミッション（PvPvE） | 各チームの出撃ポイント付近に1つずつ配置 |
| ボス戦（2チーム） | プレイヤーチームのみに配置（任意） |
| 殲滅戦 | 設定なし → `RETREAT` 行動は選択されない |

### チーム編成

本仕様のデフォルトは **複数チーム（PvPvE）による乱戦** とする。

| 編成パターン | 説明 | 使用例 |
|---|---|---|
| **PvPvE（標準）** | 3チーム以上が独立して戦闘 | プレイヤー軍 vs 敵A vs 敵B の三つ巴 |
| **2チーム** | 特定ミッション向け | プレイヤー軍 vs 大ボス＋取り巻き |

どちらの構成も内部的には `team_id` による同一のチーム管理機構を使用する。ミッション定義で `teams` リストに指定するチーム数で切り替える。

---

## スポーン領域と障害物の配置

導入: Phase 6-3

`BattleSimulator(..., battlefield=BattleField(...))` で渡すと、障害物とスポーン領域を自動で作る。

| `BattleField` の項目 | 既定 | 内容 |
|---|---|---|
| `obstacles` | 空 | 障害物。空なら `obstacle_density` に応じて作る |
| `obstacle_density` | `MEDIUM` | `NONE` / `SPARSE` / `MEDIUM` / `DENSE`。明示しないときは環境タイプの既定値（[障害物密度](environment.md#障害物密度)） |
| `spawn_zones` | 空 | チームごとの `SpawnZone`（`team_id`・`center`・`radius`）。空なら自動で作る。`radius=0.0` は中心に固定する |

| 呼び出し方 | スポーン | 障害物 |
|---|---|---|
| `BattleSimulator(player, enemies)` | 機体の位置のまま | 作らない |
| `BattleSimulator(player, enemies, obstacles=[...])` | 機体の位置のまま | 渡したものを使う |
| `BattleSimulator(player, enemies, battlefield=BattleField(...))` | 領域内に置き直す | `NONE` 以外なら作る |

### 配置の順序

1. `_generate_obstacles()` が障害物を作る。スポーン領域は考えず、全域に置く
2. `_generate_default_spawn_zones()` がスポーン領域を決める。障害物と重なる中心は、`_find_clear_spawn_center()` が最大 `SPAWN_CENTER_JITTER_RADIUS`（300m）ずらして避ける
3. それでも重なる障害物は `_remove_obstacles_overlapping_spawn_zones()` で消す
4. `_apply_spawn_zones()` が、ユニットを領域内のランダムな位置に置く

障害物を先に置くのは、スポーン領域の周りだけが障害物の無い安全地帯になるのを防ぐため（Issue #437）。先に領域を決めると、障害物が移動経路や射線にほとんど影響しなかった。

### 対称配置のスポーン領域

`map_bounds` の大きさに合わせて、チーム数ごとに対称に置く。`W` は辺長。

| チーム数 | 配置 | スポーン中心（XZ） | 半径 |
|---|---|---|---|
| 2 | 対角 | `(500, 500)` / `(W-500, W-500)` | 400m |
| 3 | 三角形の頂点 | `(500, 500)` / `(W-500, 500)` / `(W/2, W-500)` | 400m |
| 4 | 四隅 | `(500, 500)` など | 300m |
| 5 以上 | 円周に均等 | 中心から放射状 | 300m |

領域どうしの間隔は [初期配置での索敵回避とスポーン時の初速](#初期配置での索敵回避とスポーン時の初速) で保証する。
バトルロイヤルは、この配置ではなく [バトルロイヤルの配置形式](#バトルロイヤルの配置形式) を使う。

### 障害物の密度

フィールドを N × N のマスに分け、マスごとに確率 p で障害物を 1 つ、ずらして置く（`OBSTACLE_GRID_PARAMS`）。

| `obstacle_density` | N | p | 半径 |
|---|---|---|---|
| `SPARSE` | 6 | 0.4 | 100〜200m |
| `MEDIUM` | 8 | 0.6 | 80〜150m |
| `DENSE` | 10 | 0.8 | 60〜120m |

---

## フィールドの大きさ

導入: Phase 6-5

1 機あたりの面積を一定に保つため、総ユニット数から辺長を決め、`BattleSimulator.map_bounds` に持つ。

```
辺長 = clamp(sqrt(総ユニット数 × AREA_PER_UNIT), MIN_FIELD_SIZE, MAX_FIELD_SIZE)
map_bounds = (0.0, 辺長)
```

| 定数 | 値 |
|---|---|
| `AREA_PER_UNIT` | 250,000 m²（500m × 500m） |
| `MIN_FIELD_SIZE` | 2000m（16 機以下はこの値） |
| `MAX_FIELD_SIZE` | 8000m（256 機以上はこの値） |

* 索敵範囲が広いときは、次の節のとおりさらに広げる
* 戦場の広さが要る処理では、定数 `MAP_BOUNDS` ではなく `self.map_bounds` を使う
* `BattleField.field_size` を指定すると、この計算と索敵回避のための拡張をせず、その辺長を使う（Issue #711）。
  作戦の配置（`MissionLayout.field_size`）から渡す。スポーン領域と撤退ポイントの座標が、その辺長を前提にしているため

---

## 初期配置での索敵回避とスポーン時の初速

戦闘開始の直後から敵を発見できてしまうのを防ぐため、スポーン領域の間隔が索敵範囲より広くなるようにフィールドを広げる。
あわせて、スポーン時に初速を付け、フィールドへ進入する動きにする。

### 索敵回避: フィールドサイズの動的拡張

`BattleSimulator.__init__()` で `battlefield` が明示的に渡され、かつ
`spawn_zones` が未指定（デフォルト自動生成が使われる）の場合、フィールド辺長を
以下の条件を満たすまで拡張する。

```
required_separation = max(全ユニットの sensor_range)
                       + SPAWN_DETECTION_SAFETY_MARGIN
                       + 2 × SPAWN_CENTER_JITTER_RADIUS
（異チームのスポーン領域は、中心間距離 − 両ゾーンの radius ≥ required_separation を満たす）
```

チーム配置ごとの必要フィールド辺長は `BattleSimulator._min_field_size_for_team_layout()`
で、`_generate_default_spawn_zones()` が生成する対称配置（2チーム: 対角、
3/4チーム: 均等分割、5チーム以上: 円周均等配置）それぞれの幾何から逆算する。

```python
# constants.py
SPAWN_ZONE_MAP_OFFSET: float = 500.0          # スポーン中心のマップ端からのオフセット (m)
SPAWN_DETECTION_SAFETY_MARGIN: float = 200.0  # 最大 sensor_range に上乗せする安全マージン (m)
```

> **障害物ジッターの考慮**: 障害物が生成される場合、
> スポーン中心は `_find_clear_spawn_center()`（[スポーン領域と障害物の配置](#スポーン領域と障害物の配置), #437）により最大
> `SPAWN_CENTER_JITTER_RADIUS`（300m）だけ障害物回避のためジッターしうる。
> 最悪ケース（異チームの2ゾーンが互いに近づく向きへジッター）でもガードが崩れない
> よう、`required_separation` には両ゾーン分（`2 × SPAWN_CENTER_JITTER_RADIUS`）を
> 追加で上乗せしている。`test_2team_spawn_zones_guarantee_detection_safety_with_obstacle_jitter`
> （`obstacle_density="DENSE"` で複数回試行）で回帰を検証する。

`side_len` は「[ユニット数に応じた辺長](#フィールドの大きさ)」と
「索敵回避に必要な辺長」の**大きい方**を採用し、`MAX_FIELD_SIZE` でクランプする。
チーム数が多い・`sensor_range` が非常に大きいなどの理由で `MAX_FIELD_SIZE` を
超えてしまう場合は、警告ログを出したうえでベストエフォートでフィールド上限まで
拡張する（保証を満たせない旨をログで明示する）。

> **注意**: `battlefield=None`（後方互換モード）や `spawn_zones` を明示的に渡した場合は、
> このフィールド拡張は行われない（呼び出し側が意図した配置をそのまま尊重する）。

距離の保証を変えるときは、次の点に注意する。

* 既定値ではなく、実際にバトルへ渡された機体の、改造後の索敵範囲を使う（[索敵範囲の改造](detection.md#索敵範囲の改造)）
* 円の領域では、中心間の距離ではなく、`radius` を差し引いた縁と縁の距離で判定する
* 理想の配置での距離と、ジッターした後の距離は違う。`obstacle_density="NONE"` のテストだけでは、この違いを検出できない

### スポーン時初速の付与

`BattleSimulator._apply_spawn_zones()` で、各ユニットの位置決定後に
「スポーン領域中心 → フィールド中心」方向への初速を付与する。

```python
# constants.py
SPAWN_INITIAL_SPEED_RATIO: float = 0.3  # 初速 = 各ユニットの max_speed × この比率
```

- `unit.velocity`（API/フロントエンド向けスナップショット）と
  `unit_resources[unit_id]["velocity_vec"]`（実シミュレーションが参照する内部状態）の
  両方に同じ初速ベクトルを設定する
- `movement_heading_deg` / `body_heading_deg` も初速の向きに合わせて初期化する
- フィールド中心とスポーン領域中心が一致する場合（実質的に発生しない想定だが）は
  ゼロベクトルにフォールバックする
- `battlefield=None`（後方互換モード）の場合は初速も付与されない（`unit.velocity` はゼロのまま）

### テスト

`backend/tests/unit/test_spawn_detection_avoidance.py`

- 2〜5 チームの各配置で、スポーン領域の縁と縁の距離が
  `sensor_range + SPAWN_DETECTION_SAFETY_MARGIN` 以上であること
- `MIN_FIELD_SIZE` クランプ対象の少人数戦でもフィールドが拡張されること
- 明示的な `spawn_zones` を渡した場合はフィールド拡張が行われないこと
- スポーン直後のユニットが `max_speed × SPAWN_INITIAL_SPEED_RATIO` の初速を持ち、
  フィールド中心方向を向いていること
- `unit_resources["velocity_vec"]` が `unit.velocity` と一致すること
- `battlefield` 未指定時は初速が付与されないこと（後方互換性）

---

## エリア収縮

導入: Issue #474

生存ユニットが広いフィールドに散らばると再び接敵しにくくなり、時間切れになりやすい。そこで、時間がたつとフィールドの境界を縮める。

### 設計

`BattleSimulator.step()` に「エリア収縮フェーズ」（`_area_shrink_phase()`）を新設し、
索敵フェーズより前に `self.map_bounds` を更新することで、そのステップの索敵・移動が
新しい境界を反映するようにした。

**収縮スケジュール**: `SHRINK_START_STEP`（既定300ステップ、dt=0.1sで約30秒）以降、
`SHRINK_INTERVAL_STEPS`（既定300ステップ）ごとに辺長へ `SHRINK_RATIO`（既定0.85）を
乗算する。`MIN_SHRUNK_FIELD_SIZE` を下回らせない（既定は `MIN_FIELD_SIZE` と同値の
2000m。理由は後述）。いずれの定数も `constants.py` にチューニング可能な値として定義した。

**収縮の基準点は固定中心**: 生存ユニットの重心に追従させる方式は、「移動→重心移動→
反発方向変化」という循環でオシレーションを起こすリスクがあり、`_boundary_repulsion()`
側の中心座標も毎ステップ再計算が必要になる。そのため `BattleSimulator.__init__()` で
一度だけ計算した固定中心（`self._map_center = side_len / 2.0`。初期の `map_bounds` の
中央で、スポーン領域が使う `SPAWN_ZONE_MAP_OFFSET` の基準点と同一）を採用し、収縮のたびに
`new_min = center - new_side_len/2, new_max = center + new_side_len/2` という対称な
再計算のみを行う。`_boundary_repulsion()`（`movement.py`）は元々 `self.map_bounds` を
毎回読み直す実装だったため、中心座標自体を変更する必要はなく、`map_bounds` の値のみ
更新すれば自動的に新しい境界に追従する。

**`MIN_SHRUNK_FIELD_SIZE` と `BOUNDARY_MARGIN` の関係**: `BOUNDARY_MARGIN`（200m、
`movement.py` の斥力発生距離）は既存の `MIN_FIELD_SIZE=2000m` と共存しており、これは
「マージンがフィールド辺長の10%」という現行アーキテクチャで動作実績のある比率である。
この実績比率を踏襲し、`MIN_SHRUNK_FIELD_SIZE = MIN_FIELD_SIZE` として、収縮後も
この下限を下回らせないことで、margin/field_size比が10%を超えて `_boundary_repulsion`
の効きが破綻する領域には踏み込まないようにした。

**残存ユニット数が少ない場合の停止**: いずれかのチームの生存数が
`SHRINK_PAUSE_ALIVE_THRESHOLD`（既定1）以下になった場合、そのチームを巡る決着直前の
不自然な圧縮を避けるため収縮を停止する。ただし**この判定は「消耗して少なくなった」
チームのみを対象とする**（`BattleSimulator.__init__()` で記録する
`self._initial_team_alive_counts`（開始時点のチーム人数）が `SHRINK_PAUSE_ALIVE_THRESHOLD`
を超えていたチームに限る）。1vs1ソロミッションのように開始時点からチーム人数が
1のケースをこの判定に含めてしまうと、最も頻度の高いバトル形式である1vs1で収縮が
一切発動しなくなる（`backend/tests/unit/test_area_shrink.py` の `test_shrink_not_paused_for_1v1_from_start` /
`test_shrink_pauses_when_team_depleted_from_larger_start` で両ケースを区別して検証している）。

**ログ方式**: 収縮判定はチーム生存数という状態に依存するため、毎ステップのスナップショット
ではなく、`map_bounds` の値が実際に変化した（または低生存数により変化がスキップされた）
イベント発生時のみ `BattleLog` に記録する（`action_type="AREA_SHRINK"`, `details`に
`{step, old_bounds, new_bounds, reason}`。`reason` は `"scheduled_shrink"` /
`"paused_low_survivors"`）。5000ステップ全量を出すとリプレイログが肥大化する一方、
収縮は `SHRINK_INTERVAL_STEPS` ごとの離散イベントであり、ビューア側は直近イベント値を
保持する形で `map_bounds` の推移を再構成できる。停止イベントは状態が変わらない限り
重複記録しないよう `self._shrink_paused` フラグで一度だけに制限している
（`STRATEGY_CHANGED` ログ（[戦略モードの自動遷移](strategy-mode.md#戦略モードの自動遷移)）が状態遷移時のみ記録するパターンを踏襲）。

`BattleField.area_shrink` が false のときは収縮しない（Issue #711）。作戦の戦闘（`build_mission_battle()`）は常に false にする。
エリア収縮はバトルロイヤルで接敵させる仕組みで、撤退ポイントまで逃げる作戦では戦場が縮む理由が無いため。既定は true。

配置形式を指定したバトルロイヤルでは、上の「一定間隔で 15% ずつ」ではなく、形式ごとの段階で縮む（[バトルロイヤルの配置形式](#バトルロイヤルの配置形式)）。

### 採らなかった案・していないこと

- **生存ユニットの重心に追従する:** 上の理由で、中心は固定にした
- **境界の外に残ったユニットへのペナルティ:** ダメージなどは与えない。境界の斥力が、縮んだ後の境界でも働く

### テスト

`backend/tests/unit/test_area_shrink.py`: 開始の時点、段階ごとの大きさ、中心に対する対称性、下限、少人数での停止（1vs1 では停止しない）、ログが変化のときだけ出ること。
戦闘が先に終わると収縮を確かめられないので、テスト用のユニットは HP を大きくしている（`_make_large_sim()`）。

---

## バトルロイヤルの配置形式

導入: Issue #796

### 課題

50 機の個人戦は 50 チームとして扱われ、円周上に約 440m 間隔で並んでいた。
索敵範囲（500m）より近いため、開始時点で 84% の機体の索敵範囲に敵がいた。
さらに、敵を発見していない機体も最寄りの敵の本当の位置へ向かうため、散らして置いても約 10 秒で密集した。

### 配置形式

`BattleField.spawn_layout`（`SpawnLayout`）で選ぶ。戦域マスターの `spawn_layout` から渡す。処理は `app/engine/spawn_layout.py`。

| 値 | 配置 |
|---|---|
| `SCATTERED` | 全域に 1 機ずつ離して置く |
| `CLUSTERED` | `CLUSTER_TARGET_SIZE`（3）機ずつの集団を各所に置く。余りは 1 機ずつ足すため、50 機では 3 機 × 14 と 4 機 × 2。集団の中でも全員が敵同士 |
| null | チーム数で決まる対称配置（[スポーン領域と障害物の配置](#スポーン領域と障害物の配置)）。作戦・ソロミッションはこれを使う |

* 全員が単騎のときだけ使う。味方がいる戦闘と、`spawn_zones` を指定した戦闘では使わない
* 間隔は、機体の改造後の索敵範囲（[索敵範囲の改造](detection.md#索敵範囲の改造)）にミノフスキー濃度と環境の補正を掛けた、実際の索敵範囲で決める（[バトルロイヤルの配置](detection.md#バトルロイヤルの配置)）。2 機のうち広い方の索敵範囲に、集団どうしは `SPAWN_DETECTION_SAFETY_MARGIN`（200m）、集団の中は `CLUSTER_DETECTION_MARGIN`（150m）を足す
* 置き場所は、候補から障害物に重ならず最も離れた所を選ぶ。障害物を避けるためにずらさないので、間隔が崩れない
* 広さは 1 機あたり `SPAWN_LAYOUT_AREA_PER_UNIT`。50 機で 8000m 四方（上限）になる
* 間隔が目標に届かなければ、最も広く取れた配置を使い、警告を出す。開始時に敵が索敵範囲に入りうるときだけ、[開始時に索敵が成立する配置を直す](#開始時に索敵が成立する配置を直す)
* 初速の向きは最初の行き先。`CLUSTERED` は集団の中心、`SCATTERED` は無作為な巡回地点

### 発見していない敵へ向かわない

敵が見えないときの行き先を `PatrolMixin`（`app/engine/patrol.py`）が決める。

1. 最も近い発見済みの敵
2. 最も近い最終既知座標。再発見・撃破・到着・エリア外のときは忘れる
3. 巡回地点。着くか、収縮でエリアの外になったら、エリア内から無作為に選び直す

高脅威の敵からの斥力も、発見済みの敵だけを対象にする。
全員をエリア中心へ向かわせると、30 秒後に中央で密集した（最寄りの敵 133m）ため、行き先は散らす。

作戦とソロミッションでは `BattleField.homes_on_undetected = True` にし、以前のとおり発見していない敵へも向かう。
撤退支援では追撃部隊の接敵が遅れ、戦闘時間が 38 秒から 51 秒に延びて、難易度の前提が崩れたため。

### 段階的な収縮

`SPAWN_LAYOUT_SHRINK_STAGES` の時刻に、開始時の辺長に対する比率まで縮む。`area_shrink = False` なら縮まない。

| 形式 | 時刻 | 8000m 四方のときの辺長 |
|---|---|---|
| `SCATTERED` | 40・80・120 秒 | 5000 → 3520 → 2200m |
| `CLUSTERED` | 30・60・95 秒 | 5000 → 3520 → 2200m |

### 計測

自動生成の NPC 50 機、戦域なし。変更前は 2 戦、変更後は各 3 戦。戦闘数が少ないため目安とする。
「機数」は半径 300m 以内の最大の機数（自機を含む）。

| | 変更前 | `CLUSTERED` | `SCATTERED` |
|---|---|---|---|
| 開始時の最寄りの敵（中央値） | 304m | 639m | 990m |
| 開始時に索敵範囲に敵がいる機体 | 84% | 0% | 0% |
| 最初の攻撃（中央値） | 1.0 秒 | 3.1 秒 | 16.2 秒 |
| 生存数 25 → 50 → 100 秒 | 42 → 23 → 6 | 46 → 30 → 10 | 49 → 37 → 13 |
| 機数 25 / 50 秒 | 4.0 / 3.5 | 4.0 / 3.3 | 3.7 / 5.3 |
| 25〜50 秒の移動距離（中央値） | 467m | 873m | 653m |
| 戦闘時間（中央値） | 173 秒 | 167 秒 | 219 秒 |
| ブースト（1 戦あたり） | 184 回 | 199 回 | 206 回 |
| 時間切れ（300 秒） | 0 | 0 | 0 |

* 1 集団の機数: 4 機では 50 秒時点の生存が 25 機で、3 機（30 機）より早く減った
* `CLUSTERED` の収縮を 20・50・85 秒に早めても、4 機の集団で生存数の推移はほぼ同じだった
* `DASH_TRIGGER_DISTANCE`: `CLUSTERED`（4 機）の 350・700m、`SCATTERED` の 350m で、ブーストの回数・生存数の推移に目立つ差が無かった。500m のままにする

### テスト

`backend/tests/unit/test_spawn_layout.py`

## 開始時に索敵が成立する配置を直す

フィールドは 8000m が上限なので、索敵の広い機体が増えると、1 つずつ置く方法では隙間が余って間隔が足りなくなる。
開始時に敵が索敵範囲に入りうる配置になったときだけ、`_spread_groups()` が近すぎる集団どうしを少しずつ押し離す。足りている配置は変えない。
各機は決めた位置から `SPAWN_POINT_RADIUS`（50m）までずれて出現するので、2 機分のずれも見込んで判定する。

50 機で、開始時に敵が索敵範囲へ入っていた機体の数（全機が索敵 +15%、各 12 シードの最大。直す前は 6 シード）。

| 狙撃機の数 | ソロモン: 直す前 | 直した後 | 補正の無い戦場: 直す前 | 直した後 |
|---|---|---|---|---|
| 0 | 0 | 0 | 7 | 0 |
| 5 | 2 | 0 | 16 | 0 |
| 10 | 3 | 0 | 22 | 0 |
| 20 | 10 | 0 | 27 | 0 |

全機が狙撃機でも、ソロモンと密林の各 10 シードで 0 機だった。
