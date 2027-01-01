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

### 概要

`BattleField` モデルを拡張し、**スポーン領域の定義** と **障害物の自動生成** を実装する。

- **スポーン領域 (`SpawnZone`)**: チームごとの初期配置エリアを定義し、チーム間の距離を保証する
- **障害物の自動生成**: `obstacle_density` に応じた障害物をフィールドに自動配置する

### 新モデル: `SpawnZone`

```python
class SpawnZone(SQLModel):
    """スポーン領域定義 (Phase 6-3)."""
    team_id: str      # 使用チームID
    center: Vector3   # 領域中心座標
    radius: float     # 領域半径 (m)。ユニットはこの円内にランダム配置される
```

### `BattleField` の拡張

```python
class BattleField(SQLModel):
    obstacles: list[Obstacle] = []
    spawn_zones: list[SpawnZone] = []        # Phase 6-3: チームごとのスポーン領域
    obstacle_density: str = "MEDIUM"         # Phase 6-3: "NONE" / "SPARSE" / "MEDIUM" / "DENSE"
```

### `BattleSimulator` の変更

#### 新パラメータ

```python
def __init__(
    self,
    ...
    battlefield: BattleField | None = None,  # Phase 6-3
):
```

**`battlefield=None`（デフォルト）:** 後方互換モード。ユニット位置・障害物は変更されない。  
**`battlefield=BattleField(...)`:** 新機能が有効化される。

#### 自動生成フロー

```
BattleField を battlefield=BattleField(...) で渡した場合:
  1. obstacles が空 かつ obstacle_density != "NONE" → _generate_obstacles() で自動生成
  2. spawn_zones が空 → _generate_default_spawn_zones() でデフォルト領域を生成
     （対称配置の候補点が障害物と重なる場合、_find_clear_spawn_center() が
      近傍でジッター探索して回避する）
  3. ジッターでも回避しきれなかった障害物・明示的な spawn_zones と重複する障害物は
     _remove_obstacles_overlapping_spawn_zones() で最終的に除去する
  4. _apply_spawn_zones() で全ユニットをスポーン領域内にランダム配置
```

**Issue #437 での変更点（障害物→スポーンの順への変更）:** 旧実装ではスポーン領域を
先に確定し、障害物生成側がスポーン領域と重なるグリッドセルをスキップしていた。この
場合、常にスポーン中心の周囲だけが円形に障害物ゼロの「安全地帯」になり、障害物が
実際の交戦（移動経路・LOS）にほとんど影響しない問題があった。障害物を先に配置する
順に変更し、スポーン中心側が障害物配置に応じて（対称配置を保ったまま）ジッター移動
するようにしたことで、障害物の抜け方が毎回異なる非対称な形状になり、障害物がカバー
や進路の障壁として機能しやすくなった。

### デフォルトスポーン領域

`map_bounds` の場合（Phase 6-5 以降は動的計算値。以下は `map_bounds = (0.0, 5000.0)` の例）:

| チーム数 | 配置方式 | スポーン中心（XZ）| スポーン半径 |
|---|---|---|---|
| 2チーム | 対角 | `(500, 500)` / `(4500, 4500)` | `400m` |
| 3チーム | 三角形頂点 | `(500, 500)` / `(4500, 500)` / `(2500, 4500)` | `400m` |
| 4チーム | 四隅 | `(500, 500)` 等 | `300m` |
| 5チーム以上 | 円周均等配置 | 中心から放射状 | `300m` |

2チームの場合、スポーン中心間距離は約 `5657m`。

> **注意（Issue: 初期配置での索敵回避 / 初速付与）**: 上記は `map_bounds = (0.0, 5000.0)` 時点の目安値であり、
> 実際の間隔保証は「参加ユニットの最大 `sensor_range` + 安全マージン」を基準に動的計算される。
> 詳細は [初期配置での索敵回避とスポーン時の初速](#初期配置での索敵回避とスポーン時の初速) を参照。

### 障害物自動生成パラメータ

| `obstacle_density` | グリッド N | 配置確率 p | 障害物半径 |
|---|---|---|---|
| `"SPARSE"` | 6 | 0.4 | 100〜200m |
| `"MEDIUM"` | 8 | 0.6 | 80〜150m |
| `"DENSE"` | 10 | 0.8 | 60〜120m |
| `"NONE"` | — | — | 障害物なし |

生成方式: グリッド分割＋ランダムオフセット。障害物はスポーン領域より先に生成されるため、
生成時点ではスポーン領域を考慮しない（フィールド全体に一様分布する）。スポーン領域との
重複回避は、スポーン領域決定時のジッター探索・最終フィルタ側で行う（#437）。

### 新定数 (`constants.py`)

```python
DEFAULT_OBSTACLE_DENSITY: str = "MEDIUM"
OBSTACLE_GRID_PARAMS: dict[str, dict] = {
    "SPARSE": {"n": 6, "prob": 0.4, "radius_range": (100.0, 200.0)},
    "MEDIUM": {"n": 8, "prob": 0.6, "radius_range": (80.0, 150.0)},
    "DENSE":  {"n": 10, "prob": 0.8, "radius_range": (60.0, 120.0)},
}
SPAWN_ZONE_RADIUS_2TEAM: float = 400.0
SPAWN_ZONE_RADIUS_3TEAM: float = 400.0
SPAWN_ZONE_RADIUS_4TEAM: float = 300.0
SPAWN_ZONE_SAMPLE_MAX_TRIES: int = 50

# スポーン中心の障害物回避 (#437)
SPAWN_CENTER_JITTER_RADIUS: float = 300.0    # 障害物回避のためのジッター探索半径 (m)
SPAWN_CENTER_SEARCH_MAX_TRIES: int = 30      # 障害物回避位置の探索最大試行回数
```

### 使用例

```python
# デフォルト設定（MEDIUM 密度、スポーン領域は自動生成）
sim = BattleSimulator(player, enemies, battlefield=BattleField())

# 障害物なし（後方互換テスト用）
sim = BattleSimulator(player, enemies, battlefield=BattleField(obstacle_density="NONE"))

# 手動スポーン領域 + DENSE 障害物
bf = BattleField(
    spawn_zones=[
        SpawnZone(team_id="PT", center=Vector3(x=500, y=0, z=500), radius=0.0),  # radius=0.0 の場合、中心座標に固定配置される
        SpawnZone(team_id="ET", center=Vector3(x=4500, y=0, z=4500), radius=400.0),
    ],
    obstacle_density="DENSE",
)
sim = BattleSimulator(player, enemies, battlefield=bf)
```

### 後方互換性

| 呼び出し方 | スポーン適用 | 障害物生成 |
|---|---|---|
| `BattleSimulator(player, enemies)` | ❌ | ❌（後方互換） |
| `BattleSimulator(player, enemies, obstacles=[...])` | ❌ | ❌（明示的 obstacles 優先） |
| `BattleSimulator(player, enemies, battlefield=BattleField(...))` | ✅ | ✅（density≠NONE の場合） |

---

## フィールドの大きさ

導入: Phase 6-5

### 概要

固定だった `MAP_BOUNDS = (0.0, 5000.0)` を廃止し、**総ユニット数に応じてフィールドサイズを動的計算**する仕組みを導入する。

- **目的**: 1ユニットあたりの面積（密度）を一定に保ち、少人数戦はコンパクト、多人数戦は十分な広さを確保する
- **設計方針**: グローバル定数 `MAP_BOUNDS` は変更せず、`BattleSimulator` インスタンス変数 `self.map_bounds` として保持する

### スケーリング計算式

```
N_total  = 全チームの総ユニット数
面積     = N_total × AREA_PER_UNIT
辺長     = sqrt(面積)
map_bounds = (0.0, clamp(辺長, MIN_FIELD_SIZE, MAX_FIELD_SIZE))
```

**ユニット数と推定フィールドサイズ（参考値）:**

| 総ユニット数 | 面積 (m²) | 計算辺長 (m) | 実効辺長 (m) |
|---|---|---|---|
| 2 | 500,000 | 707 | 2,000（MIN クランプ） |
| 4 | 1,000,000 | 1,000 | 2,000（MIN クランプ） |
| 16 | 4,000,000 | 2,000 | 2,000（MIN クランプ） |
| 17 | 4,250,000 | 2,062 | 2,062 |
| 20 | 5,000,000 | 2,236 | 2,236 |
| 100 | 25,000,000 | 5,000 | 5,000 |
| 256 | 64,000,000 | 8,000 | 8,000（MAX クランプ） |
| 300+ | — | >8,660 | 8,000（MAX クランプ） |

### 新定数 (`constants.py`)

```python
# フィールドスケーリング定数 (Phase 6-5)
AREA_PER_UNIT: float = 250_000.0  # 1ユニットあたりの面積 (m²) = 500m × 500m
MIN_FIELD_SIZE: float = 2000.0    # 最小フィールド辺長 (m)
MAX_FIELD_SIZE: float = 8000.0    # 最大フィールド辺長 (m)
```

### `BattleSimulator` の変更

`__init__()` で `self.units` 確定後にフィールドサイズを計算し、インスタンス変数として保持する。

```python
# フィールドスケーリング: 総ユニット数に応じて map_bounds を動的計算 (Phase 6-5)
n_total = len(self.units)
side_len = math.sqrt(n_total * AREA_PER_UNIT)
side_len = max(MIN_FIELD_SIZE, min(MAX_FIELD_SIZE, side_len))
self.map_bounds: tuple[float, float] = (0.0, side_len)
```

> **注意**: グローバル定数 `constants.MAP_BOUNDS` への上書きは行わない。

`BattleField.field_size` を指定すると、この計算と[索敵回避のための拡張](#索敵回避-フィールドサイズの動的拡張)をせず、その辺長を使う（Issue #711）。
作戦の配置（`MissionLayout.field_size`）から渡す。スポーン領域と撤退ポイントの座標がその辺長を前提にしているため。null（既定）なら今までどおり計算する。

### 影響範囲

`self.map_bounds` に移行したメソッド:

| メソッド | 変更前 | 変更後 |
|---|---|---|
| `BattleSimulator._generate_default_spawn_zones()` | `MAP_BOUNDS` | `self.map_bounds` |
| `BattleSimulator._generate_obstacles()` | `MAP_BOUNDS` | `self.map_bounds` |
| `MovementMixin._boundary_repulsion()` | `MAP_BOUNDS` | `self.map_bounds` |

### スポーン領域との整合

`_generate_default_spawn_zones()` が `self.map_bounds` を参照するため、
フィールドサイズ変更後に自動生成されるスポーン領域も新しいマップサイズに自動追従する。

2チーム・20ユニット時（`map_bounds = (0.0, 2236.0)`）のスポーン中心例:

| チーム数 | 配置方式 | スポーン中心（XZ）| スポーン半径 |
|---|---|---|---|
| 2チーム | 対角 | `(500, 500)` / `(1736, 1736)` | `400m` |
| 3チーム | 三角形頂点 | `(500, 500)` / `(1736, 500)` / `(1118, 1736)` | `400m` |
| 4チーム | 四隅 | `(500, 500)` 等 | `300m` |
| 5チーム以上 | 円周均等配置 | 中心から放射状 | `300m` |

### 後方互換性

- グローバル定数 `MAP_BOUNDS = (0.0, 5000.0)` は変更されない
- `BattleSimulator` に `map_bounds` パラメータは追加しない（自動計算のみ）
- `MAP_BOUNDS` を直接参照していた既存のテストは `constants.MAP_BOUNDS` を引き続き使用できる
- `_boundary_repulsion()` は `self.map_bounds` を参照するため、ユニットは動的フィールド内に正しく留まる

---

## 初期配置での索敵回避とスポーン時の初速

### 概要

Phase 6-3（[スポーン領域と障害物の配置](#スポーン領域と障害物の配置)）で導入したデフォルトスポーン領域の「チーム間距離の保証」は、
`sensor_range` の**デフォルト値（500m）を固定で 2 倍した 1000m** を基準にしており、
以下 2 点を考慮していなかった。

1. 実際に参加するユニットの `sensor_range`（NPC エースは最大 900m、ミッション設定次第ではさらに大きい値も取りうる）
2. スポーン領域自体の半径（中心間距離であって、ユニットが実際に出現しうる縁と縁の距離ではない）

その結果、Phase 6-5（[フィールドの大きさ](#フィールドの大きさ)）のフィールドスケーリングでユニット数が少なく
`MIN_FIELD_SIZE=2000m` にクランプされる戦闘（1 vs 1 のソロミッションなど、
最も頻度の高いケース）では、スポーン領域の縁と縁の距離が実際の `sensor_range` を
下回り、**戦闘開始直後から敵を発見できてしまう**ケースがあった。

あわせて、「ある程度の初速を持ってフィールドに侵入していく」というゲーム体験を
実現するため、スポーン時に各ユニットへ初速を付与するようにした。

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

> **障害物ジッターの考慮（Copilotレビュー指摘対応）**: 障害物が生成される場合、
> スポーン中心は `_find_clear_spawn_center()`（[スポーン領域と障害物の配置](#スポーン領域と障害物の配置), #437）により最大
> `SPAWN_CENTER_JITTER_RADIUS`（300m）だけ障害物回避のためジッターしうる。
> 最悪ケース（異チームの2ゾーンが互いに近づく向きへジッター）でもガードが崩れない
> よう、`required_separation` には両ゾーン分（`2 × SPAWN_CENTER_JITTER_RADIUS`）を
> 追加で上乗せしている。`test_2team_spawn_zones_guarantee_detection_safety_with_obstacle_jitter`
> （`obstacle_density="DENSE"` で複数回試行）で回帰を検証する。

`side_len` は「ユニット数に応じた面積ベースの辺長（Phase 6-5, [スケーリング計算式](#スケーリング計算式)）」と
「索敵回避に必要な辺長」の**大きい方**を採用し、`MAX_FIELD_SIZE` でクランプする。
チーム数が多い・`sensor_range` が非常に大きいなどの理由で `MAX_FIELD_SIZE` を
超えてしまう場合は、警告ログを出したうえでベストエフォートでフィールド上限まで
拡張する（保証を満たせない旨をログで明示する）。

> **注意**: `battlefield=None`（後方互換モード）や `spawn_zones` を明示的に渡した場合は、
> このフィールド拡張は行われない（呼び出し側が意図した配置をそのまま尊重する）。

距離の保証を変えるときは、次の点に注意する。

* 既定値ではなく、実際にバトルへ渡された `sensor_range` を使う。今は改造で変わらないので、機体の値がそのまま実効値になる。索敵範囲を伸ばすスキルや改造を足すときは、この計算が強化後の値を使うか見直す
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

---

## エリア収縮

導入: Issue #474

### 課題

バトルロワイヤル方式（および1vs1ソロミッションを含む全対戦形式）では、`map_bounds`
（Phase 6-5 フィールドスケーリング、[フィールドの大きさ](#フィールドの大きさ)）がバトル開始時に一度決まった後は変化せず、
境界には `_boundary_repulsion()`（`movement.py`）によるソフトな斥力があるのみで
リングアウト等の強制収束メカニクスが存在しなかった。そのため初回の接敵・交戦後、
生存ユニットが広いマップ（最大 `MAX_FIELD_SIZE=8000m` 四方）に散らばると再接近を
促す力学的インセンティブが乏しく、以降ほとんど接敵が発生しないままバトルが間延びし、
最悪の場合 `_MAX_STEPS=5000` 到達で引き分け終了してしまうことがあった。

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
一切発動しなくなってしまう（実装中にテストで実際にこの不具合を発見し修正した。
`backend/tests/unit/test_area_shrink.py` の `test_shrink_not_paused_for_1v1_from_start` /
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

### 今回スコープ外とした事項

- **生存ユニット重心への追従方式**: [設計](#設計)の理由により固定中心をMVPとして採用した。
  再接触率の改善効果が不十分な場合、Phase2として別Issueで検討する。
- **フロントエンド（BattleViewer）でのフィールド境界収縮の可視化**: バックエンドの
  ログ設計（イベント単位の`AREA_SHRINK`ログ）は将来の対応を見据えているが、実際の
  描画対応は別Issueとする。
- **境界外に取り残されたユニットへの追加ペナルティ**: `_boundary_repulsion()` の
  押し戻し力を強化する、あるいはダメージを与える等の追加対応は行っていない。既存の
  斥力式（`3.0 * direction / max(dist, 1.0)`）が収縮後の境界でも機能することを
  `backend/tests/unit/test_area_shrink.py` で確認済みだが、極端な収縮直後にユニットが
  大きく境界外に取り残されるケースの挙動チューニングは今後の課題とする。

### テスト

`backend/tests/unit/test_area_shrink.py` で以下を検証:

1. `SHRINK_START_STEP` に到達するまでは `map_bounds` が変化しないこと
2. `SHRINK_START_STEP` 以降、`SHRINK_INTERVAL_STEPS` ごとに `SHRINK_RATIO` を乗算した
   辺長へ段階的に収縮すること（2回分の収縮を検証）
3. 収縮が固定中心（`self._map_center`）を基準に対称であること
4. `MIN_SHRUNK_FIELD_SIZE` を下回らないこと（多数の収縮間隔を経過させて検証）
5. 開始時3機だったチームが1機まで消耗した場合は収縮が停止すること、および
   1vs1ソロミッションでは開始時点から人数が少なくても収縮が正常に発動すること
6. `AREA_SHRINK` ログがイベント単位（毎ステップではなく）で記録されること、
   停止イベントも一度だけ記録されること

いずれのテストも、ステップ経過中にバトルが決着してしまうと収縮ロジックを検証できない
ため、テスト用ユニットの HP を大きく確保している（`_make_large_sim()` 参照）。
既存の `backend/tests/unit/test_field_scaling.py`・`test_phase_6_3_field_init.py`・
`test_spawn_detection_avoidance.py`・`test_potential_field.py`・`test_simulation.py`
がすべて変更なくパスすることを確認し、初期化時の `map_bounds` 計算（[フィールドの大きさ](#フィールドの大きさ)）や
スポーン領域生成にリグレッションがないことを確認した。

既存の `tests/unit` 全体が変更後もすべてパスすることを確認済み。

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
* 間隔は、機体の `sensor_range` にミノフスキー濃度と環境の補正を掛けた、実際の索敵範囲で決める（[バトルロイヤルの配置](detection.md#バトルロイヤルの配置)）。2 機のうち広い方の索敵範囲に、集団どうしは `SPAWN_DETECTION_SAFETY_MARGIN`（200m）、集団の中は `CLUSTER_DETECTION_MARGIN`（150m）を足す
* 置き場所は、候補から障害物に重ならず最も離れた所を選ぶ。置いた後にずらさないため、間隔が崩れない
* 広さは 1 機あたり `SPAWN_LAYOUT_AREA_PER_UNIT`。50 機で 8000m 四方（上限）になる
* 間隔が目標に届かなければ、最も広く取れた配置を使い、警告を出す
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
