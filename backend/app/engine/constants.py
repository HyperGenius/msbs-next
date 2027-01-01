"""Constants for battle simulation."""

from pathlib import Path

# ファジィルール JSON ディレクトリ (Phase 5-2)
FUZZY_RULES_DIR: Path = Path(__file__).parent.parent.parent / "data" / "fuzzy_rules"

# 地形適正による補正係数
TERRAIN_ADAPTABILITY_MODIFIERS = {
    "S": 1.2,
    "A": 1.0,
    "B": 0.8,
    "C": 0.6,
    "D": 0.4,
}

# 地形適正による命中・回避の補正値 (%)。
# hit_chance += 攻撃側の値 − 防御側の値 として、乗算補正の後に加算する。
# 戦闘中の命中率は中央値 3.5% 程度と低い。1 ランク 5% にすると不利な側の命中率が 0 に張り付く。
# 不向きな機体でも勝てるよう、A 未満の減点は S の加点より小さくする。
TERRAIN_ADAPTABILITY_HIT_BONUS: dict[str, float] = {
    "S": 1.0,
    "A": 0.0,
    "B": -0.5,
    "C": -1.0,
    "D": -1.5,
}

# 環境プロファイルが無いときの地形適正ランク。
DEFAULT_TERRAIN_GRADE: str = "A"

# デフォルトの地形適正（標準的な機体）
DEFAULT_TERRAIN_ADAPTABILITY = {
    "SPACE": "A",
    "GROUND": "A",
    "COLONY": "A",
    "UNDERWATER": "C",
}

# 特殊環境効果の定義
SPECIAL_ENVIRONMENT_EFFECTS: dict[str, dict] = {
    # 濃度 1.0 として扱う。エンジンは MINOVSKY_* 定数で濃度から補正を計算する。
    "MINOVSKY": {
        "description": "ミノフスキー粒子: 索敵範囲が半減する",
        "sensor_range_multiplier": 0.5,
    },
    "GRAVITY_WELL": {
        "description": "重力井戸: 機動性が低下する",
        "mobility_multiplier": 0.6,
    },
    "OBSTACLE": {
        "description": "障害物: 命中率が低下する",
        "accuracy_penalty": 10.0,
    },
}

# 武器スロットの最大数
MAX_WEAPON_SLOTS = 2

# 武器スロットindex→部位ロールの対応 (Issue #502)
# index 0 = 右腕, index 1 = 左腕, index 2以降 = 武装ラック(1始まり)。
# 本フェーズはラベリングのみが目的で、持ち替えペナルティやエンジン側の武器選択
# 制約（`_select_weapon_fuzzy()`）には影響しない。腕を持たないMSの正式対応は
# スコープ外（別Issueで検討）。
WEAPON_SLOT_ROLE_RIGHT_ARM = "RIGHT_ARM"
WEAPON_SLOT_ROLE_LEFT_ARM = "LEFT_ARM"
WEAPON_SLOT_ROLE_RACK = "RACK"


def get_weapon_slot_role(slot_index: int, *, both_hands_used: bool = False) -> str:
    """スロットindexから部位ロールを返す（0=右腕, 1=左腕, 2以降=ラック）.

    `both_hands_used` は、右腕に両手持ちの武器があるか。左手がふさがるため、1 もラックになる。
    """
    if slot_index == 0:
        return WEAPON_SLOT_ROLE_RIGHT_ARM
    if slot_index == 1 and not both_hands_used:
        return WEAPON_SLOT_ROLE_LEFT_ARM
    return WEAPON_SLOT_ROLE_RACK


# 武装持ち替えポリシー (tactics["weapon_switch_policy"])
# - NEVER: 状況に関わらず一切持ち替えない
# - RACK_ONLY: 手持ち武器が使用不能（弾切れ・クールタイム中）になった時だけ強制的に持ち替える
# - BALANCED: 持ち替えの期待効果（ファジィ武器選択スコアの向上分）が拘束コストに見合う場合のみ持ち替える（「おまかせ」）
# - AGGRESSIVE: 拘束コストを無視し、より適した武装があれば毎回持ち替える（貪欲型）
WEAPON_SWITCH_POLICY_NEVER = "NEVER"
WEAPON_SWITCH_POLICY_RACK_ONLY = "RACK_ONLY"
WEAPON_SWITCH_POLICY_BALANCED = "BALANCED"
WEAPON_SWITCH_POLICY_AGGRESSIVE = "AGGRESSIVE"
DEFAULT_WEAPON_SWITCH_POLICY = WEAPON_SWITCH_POLICY_BALANCED
WEAPON_SWITCH_POLICIES = (
    WEAPON_SWITCH_POLICY_NEVER,
    WEAPON_SWITCH_POLICY_RACK_ONLY,
    WEAPON_SWITCH_POLICY_BALANCED,
    WEAPON_SWITCH_POLICY_AGGRESSIVE,
)

# 戦術設定の許容値 (tactics["priority"] / tactics["range"])
TACTICS_PRIORITIES = (
    "CLOSEST",
    "WEAKEST",
    "RANDOM",
    "STRONGEST",
    "THREAT",
    "SUPPORT",
    "PROTECT",
)
# 味方への脅威を重んじる priority（`TargetingMixin` の支援ターゲット選択）
TACTICS_PRIORITY_SUPPORT = "SUPPORT"
TACTICS_PRIORITY_PROTECT = "PROTECT"
# 支援ターゲット選択: 味方を攻撃した敵として扱う、直近の攻撃からの経過時間 (s)。値は暫定。
SUPPORT_THREAT_WINDOW_SEC: float = 5.0
# priority に最も合う敵のファジィ優先度スコアに足す値（スコアは 0〜1）。値は暫定。
PRIORITY_TARGET_SCORE_BONUS: float = 0.4
TACTICS_RANGES = ("MELEE", "RANGED", "BALANCED", "FLEE")

# 持ち替え行動不能タイムの基礎値（秒）。REF ステータスで短縮される
# （`app/engine/calculator.py::calculate_weapon_switch_lock_sec`）
WEAPON_SWITCH_LOCK_BASE_SEC = 1.5

# BALANCED ポリシーが持ち替えを実行する基準値: 候補武器のファジィスコアが
# 現在の手持ち武器のスコアよりこの値以上高い場合のみ、拘束コストに見合うとみなして持ち替える
# （weapon_score は 0.0〜1.0 のファジィ推論出力）
WEAPON_SWITCH_BALANCED_SCORE_MARGIN = 0.15


def get_weapon_slot_role_for_weapon(weapons: list, weapon_id: str) -> str | None:
    """`actor.weapons` 内でのIDから部位ロールを返す (Issue #504).

    武器選択（`_select_weapon_fuzzy()`等）は `Weapon` オブジェクトを返すのみで
    スロットindexを保持しないため、バトルログ生成箇所ではその都度
    `actor.weapons` 内の位置をIDで引き直す必要がある。`weapons` に該当IDが
    見つからない場合（例: 武器を持たないユニット）は None を返す。
    """
    for index, w in enumerate(weapons):
        if w.id == weapon_id:
            return get_weapon_slot_role(index, both_hands_used=weapons[0].is_two_handed)
    return None


# 有効な戦略モードのセット
VALID_STRATEGY_MODES: frozenset[str] = frozenset(
    {"AGGRESSIVE", "DEFENSIVE", "SNIPER", "ASSAULT", "RETREAT"}
)

# ユニットのロール。戦略モード・NPC の性格とは別の値。
# 振る舞いを持つのは撤退と、小隊の陣形（前衛・支援・狙撃）。
UNIT_ROLE_VANGUARD: str = "VANGUARD"
UNIT_ROLE_SUPPORT: str = "SUPPORT"
UNIT_ROLE_SNIPER: str = "SNIPER"
UNIT_ROLE_WITHDRAW: str = "WITHDRAW"
VALID_UNIT_ROLES: frozenset[str] = frozenset(
    {
        UNIT_ROLE_VANGUARD,
        UNIT_ROLE_SUPPORT,
        UNIT_ROLE_SNIPER,
        "COMMANDER",
        UNIT_ROLE_WITHDRAW,
    }
)

# ユニット種別ごとの慣性パラメータデフォルト値 (Phase 3-1)
INERTIA_DEFAULTS: dict[str, dict[str, float]] = {
    "NORMAL_MS": {
        "max_speed": 80.0,
        "acceleration": 30.0,
        "deceleration": 50.0,
        "max_turn_rate": 360.0,
        "body_turn_rate": 720.0,
    },
    "HIGH_MOBILITY_MS": {
        "max_speed": 150.0,
        "acceleration": 60.0,
        "deceleration": 80.0,
        "max_turn_rate": 540.0,
        "body_turn_rate": 900.0,
    },
    "MA": {
        "max_speed": 300.0,
        "acceleration": 15.0,
        "deceleration": 8.0,
        "max_turn_rate": 30.0,
        "body_turn_rate": 180.0,
    },
    "LARGE_MS": {
        "max_speed": 40.0,
        "acceleration": 10.0,
        "deceleration": 20.0,
        "max_turn_rate": 90.0,
        "body_turn_rate": 90.0,
    },
}

# ポテンシャルフィールド設定 (Phase 3-2)
ALLY_REPULSION_RADIUS: float = 150.0  # 味方斥力が働く半径 (m)
BOUNDARY_MARGIN: float = 200.0  # マップ境界からの斥力発生距離 (m)
HIGH_THREAT_THRESHOLD: float = 0.5  # 高脅威敵の閾値（脅威度スコア）
MAP_BOUNDS: tuple[float, float] = (0.0, 5000.0)  # XZ方向のマップ範囲 (m)
MOVE_LOG_MIN_DIST: float = (
    100.0  # MOVE ログを出力する最小残距離 (m) — これ未満では MOVE ログを抑制する
)

# 高脅威敵斥力の距離減衰設定 (Issue #453)
# `_threat_enemy_repulsion()` は元々 `dist >= 1.0` の範囲で距離によらずほぼ一定
# （正規化ベクトル）の斥力になる非減衰設計だった。この定数導入後は、
# (THREAT_REPULSION_DECAY_SCALE / max(dist, THREAT_REPULSION_DECAY_SCALE)) ** 2
# を係数として掛けることで、THREAT_REPULSION_DECAY_SCALE 以内は元の一定斥力を
# 維持し、それより遠いと 1/dist^2 で減衰する（典型的な武器射程・索敵範囲での
# 挙動変化を抑えつつ、無限遠まで一定という非現実的な挙動を解消する）。
#
# 減衰の指数を 2 乗（1/dist^2）にしているのは、早期打ち切り半径
# THREAT_REPULSION_CUTOFF_RADIUS を「グリッド分割で実際に候補を絞り込める」
# 現実的な大きさに抑えるため。1/dist（線形）減衰だと、5%未満まで減衰する距離が
# 20 * THREAT_REPULSION_DECAY_SCALE = 6000m となり、room_size=50/100 の
# フィールド辺長（最大 MAX_FIELD_SIZE=8000m）に対してほぼ同スケールになって
# しまい、グリッドで絞り込んでも候補がほぼ全ユニットのままO(N^2)が実質解消
# されない（PR #456 の Copilot レビューで指摘）。1/dist^2 なら同じ5%基準でも
# 打ち切り半径が sqrt(20)*300m ≈ 1342m に収まり、大半のユニットを候補から
# 除外できる。
THREAT_ENEMY_REPULSION_COEFF: float = 1.5  # 高脅威敵斥力の基準係数
THREAT_REPULSION_DECAY_SCALE: float = (
    300.0  # この距離 (m) 以内は減衰させない基準スケール（典型的な武器射程の下限帯）
)
THREAT_REPULSION_CUTOFF_RADIUS: float = (
    # 早期打ち切り半径 (m)。斥力の大きさが THREAT_ENEMY_REPULSION_COEFF の 5%
    # （= (THREAT_REPULSION_DECAY_SCALE / dist) ** 2）未満まで減衰する距離
    # = THREAT_REPULSION_DECAY_SCALE * sqrt(1 / 0.05) を基準に設定。
    THREAT_REPULSION_DECAY_SCALE * (20.0**0.5)
)

# 撤退ポイント引力係数 (Phase 3-3)
RETREAT_ATTRACTION_COEFF: float = 5.0  # 撤退ポイントへの強引力係数

# 軌道旋回（ストレイフ）定数 (Issue #366)
STRAFE_ATTRACTION_COEFF: float = 1.0  # ストレイフ引力係数
STRAFE_MIN_RANGE_RATIO: float = (
    0.8  # 射程のこの割合以内のとき発動（0.8 = 射程の80%以内）
)

# 交戦距離（間合い）制御定数。値はすべて暫定で、調整は総合バランス調整で行う。
ATTACK_TARGET_ATTRACTION_COEFF: float = 2.0  # ATTACK 中のターゲット引力係数
CLOSEST_ENEMY_ATTRACTION_COEFF: float = 1.5  # MOVE 中の最寄りの敵への引力係数
DASH_TARGET_ATTRACTION_COEFF: float = 3.0  # 突入中のターゲット引力係数
# 目標交戦距離に対する許容幅の割合（0.2 = ±20%）。
ENGAGEMENT_RANGE_TOLERANCE_RATIO: float = 0.2
# 許容幅の端での力の大きさ（引力係数に対する割合）。
# 許容幅の中ではストレイフ（STRAFE_ATTRACTION_COEFF）より弱くし、周回を主にする。
ENGAGEMENT_BAND_FORCE_RATIO: float = 0.25
# 戦略モードごとの目標交戦距離の倍率。載っていないモードは 1.0 とする。
ENGAGEMENT_RANGE_STRATEGY_MULTIPLIERS: dict[str, float] = {
    "SNIPER": 1.2,
    "ASSAULT": 0.8,
}
MELEE_ENGAGEMENT_RANGE_MIN: float = 20.0  # 格闘武器の目標交戦距離の下限 (m)
# 敵ユニット同士の最小間隔 (m)。これより近いと強い斥力が働く。
ENEMY_MIN_SEPARATION: float = 10.0
ENEMY_SEPARATION_COEFF: float = 10.0  # 最小間隔の斥力係数（距離 0 での大きさ）

# 小隊の陣形。後衛は同じ小隊の前衛の後方に位置取る。値はすべて暫定。
FORMATION_REAR_ROLES: frozenset[str] = frozenset({UNIT_ROLE_SUPPORT, UNIT_ROLE_SNIPER})
# 陣形の位置への引力の最大値。MOVE 中の最寄りの敵への引力より強くする。
FORMATION_ATTRACTION_COEFF: float = 3.0
FORMATION_ANCHOR_SLACK: float = 150.0  # 引力が最大になる陣形の位置からの距離 (m)
FORMATION_MIN_GAP: float = 100.0  # 後衛が前衛の後方にあける最小の距離 (m)
# 前衛と敵がこの距離 (m) より近いと、後衛は位置取りをやめて今の場所から撃つ。
# 格闘中の前衛は敵の周りを速く回るため、遠くの後衛は前衛の後方に追いつけない。
FORMATION_VANGUARD_CONTACT_RANGE: float = 100.0

# 戦略評価インターバル (Phase 4-2)
STRATEGY_UPDATE_INTERVAL: int = 10  # 何ステップごとに戦略評価を行うか

# バランス調整CLIツール 警告しきい値 (Phase 5-3) — チューニング可能
BALANCE_WARN_DRAW_RATE: float = 0.20  # 引き分け率がこれを超えると警告
BALANCE_WARN_WIN_RATE: float = 0.80  # 勝率がこれを超えると警告（一方的優位）
BALANCE_WARN_AVG_DURATION: float = 200.0  # 平均戦闘時間（秒）がこれを超えると警告

# 障害物システム定数 (Phase A — LOS システム)
OBSTACLE_MARGIN: float = 50.0  # 陣形の位置を障害物の縁から離す距離 (m)

# 障害物の回り込み定数。値はすべて暫定で、調整は総合バランス調整で行う。
OBSTACLE_CLEARANCE: float = 65.0  # 縁から空けて通る距離 (m)
OBSTACLE_MIN_CLEARANCE: float = 15.0  # 狭い隙間を通るときに空ける距離 (m)
# 曲がり始める距離 = 下限 + 速度 × 秒数 + 旋回半径。
OBSTACLE_LOOKAHEAD_MIN: float = 40.0  # 止まっていても先を見る距離 (m)
OBSTACLE_LOOKAHEAD_SEC: float = 1.0  # 速度に掛ける秒数 (s)
OBSTACLE_OUTWARD_ANGLE_DEG: float = 30.0  # 縁に接しているとき外へ傾ける角度 (度)
OBSTACLE_MAX_DETOUR_DEG: float = 270.0  # これより大きく曲がる側は通れないとみなす (度)

# 障害物自動生成定数 (Phase 6-3)
DEFAULT_OBSTACLE_DENSITY: str = "MEDIUM"
OBSTACLE_GRID_PARAMS: dict[str, dict] = {
    "SPARSE": {"n": 6, "prob": 0.4, "radius_range": (100.0, 200.0)},
    "MEDIUM": {"n": 8, "prob": 0.6, "radius_range": (80.0, 150.0)},
    "DENSE": {"n": 10, "prob": 0.8, "radius_range": (60.0, 120.0)},
}

# スポーン領域定数 (Phase 6-3)
SPAWN_ZONE_RADIUS_2TEAM: float = 400.0  # 2チーム時のスポーン半径 (m)
SPAWN_ZONE_RADIUS_3TEAM: float = 400.0  # 3チーム時のスポーン半径 (m)
SPAWN_ZONE_RADIUS_4TEAM: float = 300.0  # 4チーム時のスポーン半径 (m)
SPAWN_ZONE_SAMPLE_MAX_TRIES: int = 50  # 配置リサンプリングの最大試行回数
SPAWN_ZONE_MIN_DIST_RELAXATION_FACTOR: float = (
    0.5  # 最小間隔緩和係数（試行失敗時に min_dist に乗算）
)

# スポーン中心の障害物回避定数 (Issue #437: 障害物→スポーンの順に生成変更)
SPAWN_CENTER_JITTER_RADIUS: float = 300.0  # 障害物回避のためのジッター探索半径 (m)
SPAWN_CENTER_SEARCH_MAX_TRIES: int = 30  # 障害物回避位置の探索最大試行回数

# スポーン時の索敵回避定数
# デフォルトスポーン領域はマップ端から SPAWN_ZONE_MAP_OFFSET だけ内側に配置される。
# 従来はチーム間距離を「sensor_range のデフォルト値(500m)×2=1000m」という固定値で
# 保証していたが、実際の索敵範囲（ユニットごとの sensor_range）を考慮していなかった
# ため、ユニット数が少なくフィールドが MIN_FIELD_SIZE にクランプされる戦闘では
# スポーン直後から索敵が成立してしまうケースがあった。戦闘参加ユニットの最大
# sensor_range を実測して必要フィールドサイズを動的に拡張することで解決する。
# なお、障害物が生成される場合はスポーン中心が _find_clear_spawn_center() により
# 最大 SPAWN_CENTER_JITTER_RADIUS だけジッターしうるため、必要フィールドサイズの
# 計算では両ゾーン分（2 × SPAWN_CENTER_JITTER_RADIUS）を安全マージンに追加で
# 上乗せしている（`BattleSimulator.__init__` 参照）。
SPAWN_ZONE_MAP_OFFSET: float = 500.0  # スポーン中心のマップ端からのオフセット (m)
SPAWN_DETECTION_SAFETY_MARGIN: float = (
    200.0  # 最大 sensor_range に上乗せする安全マージン (m)
)

# スポーン時初速定数
# 「フィールドに侵入していく」体験を出すため、スポーン領域中心からフィールド中心へ
# 向かう方向に初速を付与する。
SPAWN_INITIAL_SPEED_RATIO: float = (
    0.3  # スポーン時の初速 = 各ユニットの max_speed × この比率
)

# 全員が単騎で戦うバトルの配置形式の定数
SPAWN_POINT_RADIUS: float = 50.0  # 1 機ごとのスポーン領域の半径 (m)
SPAWN_LAYOUT_EDGE_MARGIN: float = 300.0  # マップ端から空ける距離 (m)
CLUSTER_TARGET_SIZE: int = 3  # 小集団 1 つの機体数の目安
# 集団内の間隔 = 最大の索敵範囲 + この値。小さいほど早く接敵する。
# スポーン領域の直径より大きくしないと、開始時に索敵範囲へ入る。
CLUSTER_DETECTION_MARGIN: float = 150.0
SPAWN_LAYOUT_CANDIDATES: int = 400  # 集団 1 つの置き場所を選ぶ候補数
SPAWN_LAYOUT_MAX_ATTEMPTS: int = 30  # 間隔を満たすまで全体を置き直す最大回数
# 開始時に敵が索敵範囲に入る配置を、押し離して直す。試す配置の数、1 つの配置で動かす回数、1 回に動かす割合
SPAWN_LAYOUT_SPREAD_ATTEMPTS: int = 10
SPAWN_LAYOUT_SPREAD_ITERATIONS: int = 300
SPAWN_LAYOUT_SPREAD_STEP: float = 0.25
# 無作為に置くと格子より詰まらないため、必要な辺長に掛ける余裕。
SPAWN_LAYOUT_FILL_FACTOR: float = 1.2
SPAWN_LAYOUT_AREA_PER_UNIT: float = 1_280_000.0  # 1 機あたりの面積 (m²)
# 配置形式ごとの収縮: (経過ステップ数, 開始時の辺長に対する比率)
SPAWN_LAYOUT_SHRINK_STAGES: dict[str, tuple[tuple[int, float], ...]] = {
    "SCATTERED": ((400, 0.625), (800, 0.44), (1200, 0.275)),
    "CLUSTERED": ((300, 0.625), (600, 0.44), (950, 0.275)),
}

# 敵を発見していないときの行き先の定数
PATROL_ARRIVAL_RADIUS: float = 200.0  # 巡回地点に着いたとみなす距離 (m)
PATROL_POINT_MAX_TRIES: int = 20  # 障害物に重ならない巡回地点を探す最大回数
LAST_KNOWN_ARRIVAL_RADIUS: float = 100.0  # 最終既知座標に着いたとみなす距離 (m)

# フィールドスケーリング定数 (Phase 6-5)
AREA_PER_UNIT: float = 250_000.0  # 1ユニットあたりの面積 (m²) = 500m × 500m
MIN_FIELD_SIZE: float = 2000.0  # 最小フィールド辺長 (m)
MAX_FIELD_SIZE: float = 8000.0  # 最大フィールド辺長 (m)

# エリア収縮メカニクス定数 (Issue #474)
# 経過ステップ数に応じてマップ境界（self.map_bounds）を段階的に縮小し、初回接敵後の
# 間延び（生存ユニットが広いマップに散らばり再接近しなくなる）を解消する。
# 収縮は初期化時に固定した中心点（マップ辺長/2）を基準に対称に行う（追従方式は非採用。
# 詳細は docs/features/battle-engine/field-and-spawn.md 参照）。
SHRINK_START_STEP: int = 300  # 収縮を開始するステップ数（dt=0.1s換算で約30秒経過後）
SHRINK_INTERVAL_STEPS: int = 300  # 収縮間隔（ステップ数）
SHRINK_RATIO: float = 0.85  # 1回の収縮で辺長に乗算する係数（15%ずつ縮小）
# 収縮後の最小フィールド辺長。既存の BOUNDARY_MARGIN(200m) との比率（10%）が
# _boundary_repulsion の効きを破綻させないよう、既存実績のある MIN_FIELD_SIZE と
# 同値に固定する（これより小さくは収縮させない）
MIN_SHRUNK_FIELD_SIZE: float = MIN_FIELD_SIZE
# いずれかのチームの生存ユニット数がこの値以下になったら収縮を停止する
# （決着直前の不自然な圧縮を避けるため）
SHRINK_PAUSE_ALIVE_THRESHOLD: int = 1

# ブーストダッシュシステム定数 (Phase B)
MELEE_RANGE: float = 50.0  # 近接攻撃有効距離 (m)
MELEE_BOOST_ARRIVAL_RANGE: float = (
    100.0  # ブーストキャンセル目安距離 = MELEE_RANGE × 2 (m)
)
DEFAULT_BOOST_SPEED_MULTIPLIER: float = (
    2.0  # ブースト時速度倍率（max_speed × multiplier）
)
DEFAULT_BOOST_EN_COST: float = 5.0  # ブースト中 EN 消費量 (/s)
DEFAULT_BOOST_MAX_DURATION: float = 3.0  # 1 回のブーストの最大継続時間 (s)
DEFAULT_BOOST_COOLDOWN: float = 5.0  # ブースト終了後の再使用不可時間 (s)

# 胴体の向きと移動の向きのずれ θ による最高速度の係数。値はすべて暫定で、調整は総合バランス調整で行う。
# 前 (θ=0°)・横 (θ=90°)・後ろ (θ=180°) の値。横を小さく割り引くのは、周回しながら撃つ動きの価値を残すため。
FACING_SPEED_MODIFIER_FRONT: float = 1.0
FACING_SPEED_MODIFIER_SIDE: float = 0.85
FACING_SPEED_MODIFIER_BACK: float = 0.6
# θ がこの角度 (度) を超えている間は後退中とみなす。後退中はブーストを使えない。
BACKPEDAL_ANGLE_DEG: float = 90.0

# BattleLog.details["reason_code"] の値。フロントエンドが EN 不足イベントの判定に使う。
EN_SHORTAGE_REASON_CODE: str = "EN_SHORTAGE"  # EN 不足で武器を使えず待機した
EN_DEPLETED_REASON_CODE: str = "EN_DEPLETED"  # EN 枯渇でブーストが終了した

# 近接戦闘システム定数 (Phase C)
CLOSE_RANGE: float = 200.0  # 近距離定義 (m)
# 格闘への突入にブーストを使う最大の距離 (m)。最高速度 80 m/s の機体が 1 回のブーストで進む
# 約 370m と、踏み込みが届く MELEE_LUNGE_REACH を足した距離に近い値にする。
DASH_TRIGGER_DISTANCE: float = 500.0
# 射撃武器の射程より、この距離 (m) 以上遠い敵へ近づくときにブーストを使う。
# 射程の境目で、短いブーストを繰り返さないための幅。
RANGED_DASH_MARGIN: float = 50.0
# 移動の向きと敵の方向のずれがこの角度 (度) を超えていれば、間合いを詰めるブーストを始めない。
# 旋回している間に、ブーストの時間を使い切らないようにするため。
DASH_START_MAX_ANGLE_DEG: float = 45.0
# 間合いを詰めるブーストを使う戦略モード。
DASH_STRATEGY_MODES: frozenset[str] = frozenset({"AGGRESSIVE", "ASSAULT"})

# 射撃弧制限定数 (Phase 6-1)
DEFAULT_FIRE_ARC_DEG: float = 30.0  # 武器の射撃可能弧デフォルト値 (片側、度)

# 格闘コンボシステム定数 (Phase C)
COMBO_BASE_CHANCE: float = 0.30  # 初回コンボ発生確率（30%）
COMBO_CHAIN_DECAY: float = 0.50  # 2連目以降のコンボ継続確率倍率
COMBO_DAMAGE_MULTIPLIER: float = 1.5  # コンボ命中1回あたりのダメージ倍率
COMBO_MAX_CHAIN: int = 3  # 最大コンボ連続回数

# 命中率距離補正定数 (Phase C)
MELEE_CLOSE_ACCURACY_BONUS: float = (
    1.5  # 近接/格闘武器: d <= MELEE_RANGE 時の命中ボーナス
)
MELEE_MID_ACCURACY_BONUS: float = (
    1.2  # 近接/格闘武器: d <= CLOSE_RANGE 時の命中ボーナス
)
RANGED_CLOSE_ACCURACY_PENALTY: float = (
    0.4  # 遠距離武器: d <= MELEE_RANGE 時の命中ペナルティ
)
RANGED_MID_ACCURACY_PENALTY: float = (
    0.7  # 遠距離武器: d <= CLOSE_RANGE 時の命中ペナルティ
)

# 確率的索敵定数 (Phase 6-4)
DETECTION_FALLOFF_EXPONENT: float = 2.0  # 通常環境の距離減衰指数
DETECTION_FALLOFF_EXPONENT_MINOVSKY: float = 3.0  # ミノフスキー濃度 1.0 時の減衰指数

# ミノフスキー濃度 m (0.0〜1.0) による補正係数。
# 索敵範囲の倍率 = 1 − MINOVSKY_SENSOR_RANGE_REDUCTION·m
MINOVSKY_SENSOR_RANGE_REDUCTION: float = 0.5
# 索敵の距離減衰指数 k = DETECTION_FALLOFF_EXPONENT + MINOVSKY_FALLOFF_EXPONENT_BONUS·m
MINOVSKY_FALLOFF_EXPONENT_BONUS: float = 1.0
# 射撃の命中率倍率 = 1 − MINOVSKY_RANGED_ACCURACY_PENALTY·m·min(1, d / MINOVSKY_RANGED_PENALTY_REF_DISTANCE)
MINOVSKY_RANGED_ACCURACY_PENALTY: float = 0.4
MINOVSKY_RANGED_PENALTY_REF_DISTANCE: float = 600.0  # m
# この濃度以上のとき、索敵ログを「濃密なミノフスキー粒子の中、」の文言にする
MINOVSKY_DENSE_LOG_THRESHOLD: float = 0.5

# スキル「長距離照準」(Issue #856)
# 最適距離より遠い側の命中低下を軽くする割合 / Lv
LONG_RANGE_AIM_REDUCTION_PER_LEVEL: float = 0.1
# 射撃精度 (SHT) とスキルを合わせて、命中低下を軽くできる割合の上限
MAX_DISTANCE_PENALTY_REDUCTION: float = 0.7

# 発砲による露見
FIRING_EXPOSURE_BASE_CHANCE: float = 0.3  # 射撃 1 発で位置がばれる確率
FIRING_EXPOSURE_DURATION_SEC: float = 8.0  # 露見が続く時間 (s)
# DETECTION ログの details.source。通常の索敵には付けない
DETECTION_SOURCE_FIRING: str = "FIRING"

# 戦略遷移しきい値定数 (Phase 4-3) — ゲームバランス調整用
# AGGRESSIVE → RETREAT (T01)
AGGRESSIVE_RETREAT_HP_THRESHOLD: float = 0.30
AGGRESSIVE_RETREAT_ALIVE_THRESHOLD: float = 0.50
# AGGRESSIVE → DEFENSIVE (T02)
AGGRESSIVE_DEFENSIVE_HP_THRESHOLD: float = 0.50
AGGRESSIVE_DEFENSIVE_ALIVE_THRESHOLD: float = 0.60
# DEFENSIVE → RETREAT (T03)
DEFENSIVE_RETREAT_HP_THRESHOLD: float = 0.25
DEFENSIVE_RETREAT_ALIVE_THRESHOLD: float = 0.40
# DEFENSIVE → AGGRESSIVE (T04)
DEFENSIVE_AGGRESSIVE_HP_THRESHOLD: float = 0.65
DEFENSIVE_AGGRESSIVE_ALIVE_THRESHOLD: float = 0.70
# SNIPER → RETREAT (T05)
SNIPER_RETREAT_HP_THRESHOLD: float = 0.30
SNIPER_RETREAT_ALIVE_THRESHOLD: float = 0.50
# SNIPER → DEFENSIVE (T06)
SNIPER_DEFENSIVE_HP_THRESHOLD: float = 0.50
# ASSAULT → RETREAT (T07)
ASSAULT_RETREAT_HP_THRESHOLD: float = 0.35
ASSAULT_RETREAT_ALIVE_THRESHOLD: float = 0.50
# ASSAULT → AGGRESSIVE (T08)
ASSAULT_AGGRESSIVE_HP_THRESHOLD: float = 0.55
# RETREAT (T09) — 撤退中の維持しきい値
RETREAT_WIPE_ALIVE_THRESHOLD: float = 0.20

# ダメージ計算シグモイド定数 (Phase E-1)
# k・midpoint は balance-cli-tools で検証後に調整する（初期値）
MAX_ATTACK_BONUS: float = 0.50  # 攻撃力補正率の上限（50%）
MAX_DEFENSE_REDUCTION: float = 0.50  # 防御軽減率の上限（50%）
ATTACK_SIGMOID_K: float = 0.05  # 攻撃シグモイドの傾き
ATTACK_SIGMOID_MIDPOINT: float = 50.0  # 攻撃補正率が MAX/2 になる合計攻撃力値
DEFENSE_SIGMOID_K: float = 0.05  # 防御シグモイドの傾き
DEFENSE_SIGMOID_MIDPOINT: float = 100.0  # 防御軽減率が MAX/2 になる合計防御力値

# 攻撃角度セクタ補正 (Phase E-3)
SECTOR_ACCURACY_MODIFIERS: dict[str, float] = {
    "FRONT": 0.35,
    "FRONT_SIDE": 1.00,
    "REAR_SIDE": 1.15,
    "REAR": 1.35,
}
SECTOR_DAMAGE_MODIFIERS: dict[str, float] = {
    "FRONT": 0.50,
    "FRONT_SIDE": 1.00,
    "REAR_SIDE": 1.15,
    "REAR": 1.50,
}
SECTOR_FRONT_DEG: float = 60.0
SECTOR_FRONT_SIDE_DEG: float = 120.0
SECTOR_REAR_SIDE_DEG: float = 150.0

# 攻撃セクタ別の部位露出係数 (Issue #503 Phase 2 → Issue #505 Phase 4)
# 攻撃セクタ (FRONT/FRONT_SIDE/REAR_SIDE/REAR) ごとに、部位別の露出しやすさ
# （命中確率算出における相対的な重み）を表す。前面ほど正面装甲（頭部・胴体・腕）が、
# 背面ほど無防備な脚部が露出しやすい、という直感的な傾向を反映している。
# Issue #503 (Phase 2) 時点ではこのテーブル単体で命中部位を決定する暫定実装だったが、
# Issue #505 (Phase 4) で `app.engine.combat.determine_hit_part()` が本実装に置き換わり、
# 武器の狙う部位配分 (aim_distribution) × このセクタ露出係数 × 距離減衰
# (PART_HIT_DIFFICULTY 等) を掛け合わせた重み付き確率選択の一要素として使われる。
PART_HIT_WEIGHTS: dict[str, dict[str, float]] = {
    "FRONT": {
        "HEAD": 10.0,
        "TORSO": 35.0,
        "RIGHT_ARM": 20.0,
        "LEFT_ARM": 20.0,
        "RIGHT_LEG": 7.5,
        "LEFT_LEG": 7.5,
    },
    "FRONT_SIDE": {
        "HEAD": 8.0,
        "TORSO": 27.0,
        "RIGHT_ARM": 20.0,
        "LEFT_ARM": 20.0,
        "RIGHT_LEG": 12.5,
        "LEFT_LEG": 12.5,
    },
    "REAR_SIDE": {
        "HEAD": 5.0,
        "TORSO": 25.0,
        "RIGHT_ARM": 15.0,
        "LEFT_ARM": 15.0,
        "RIGHT_LEG": 20.0,
        "LEFT_LEG": 20.0,
    },
    "REAR": {
        "HEAD": 3.0,
        "TORSO": 22.0,
        "RIGHT_ARM": 10.0,
        "LEFT_ARM": 10.0,
        "RIGHT_LEG": 27.5,
        "LEFT_LEG": 27.5,
    },
}
# 上記テーブルに存在しない部位名（将来の拡張部位）に割り当てるデフォルト重み
DEFAULT_PART_HIT_WEIGHT: float = 1.0

# 距離による命中部位の難易度減衰 (Issue #505 Phase 4)
# 部位ごとの「狙いにくさ」係数。値が大きいほど、距離が伸びるにつれてその部位への
# 実際の命中重みが大きく減衰する（＝遠距離では頭部を狙っていてもほとんど胴体に
# 当たる、という直感的なリアリティをエンジンに反映する）。TORSO は 0.0 とし
# 距離による減衰を受けない（遠距離ほど命中が寄っていく先の受け皿として機能する）。
PART_HIT_DIFFICULTY: dict[str, float] = {
    "HEAD": 1.0,
    "TORSO": 0.0,
    "RIGHT_ARM": 0.5,
    "LEFT_ARM": 0.5,
    "RIGHT_LEG": 0.35,
    "LEFT_LEG": 0.35,
}
# 減衰が最大効果（PART_DIFFICULTY_DECAY_FLOORへの到達）に達する距離(m)。
# CLOSE_RANGE(200m)の3倍を目安に設定し、近接〜中距離では緩やかに、
# それを超える遠距離で頭部/腕/脚への配分がしっかり絞られるようにしている。
PART_DIFFICULTY_DECAY_RANGE: float = 600.0
# 最大距離減衰後も残る重み係数の下限（difficulty=1.0の部位でも0にはしない）。
PART_DIFFICULTY_DECAY_FLOOR: float = 0.1

# フランキング（背後移動）パッシブスキル定数 (Phase E-3.5)
FLANKING_OFFSET_DISTANCE: float = 30.0
FLANKING_ATTRACTION_WEIGHT: float = 1.5
FLANKING_ENERGY_COST_RATE: float = 1.5  # DEFAULT_BOOST_EN_COST に対する乗数
FLANKING_ACTIVATION_PROBS: dict[int, float] = {
    0: 0.05,  # スキルなし: 5%（偶発的な背後取得）
    1: 0.30,  # Lv.1: 30%（経験者）
    2: 0.60,  # Lv.2: 60%（ベテラン）
    3: 0.90,  # Lv.3: 90%（エース級）
}

# 交戦記録と仕切り直し（DISENGAGE）の定数。値はすべて暫定で、調整は総合バランス調整で行う。
# 相手がこの距離 (m) 以内に入ったら交戦記録を始める。
ENGAGEMENT_RECORD_RANGE: float = 250.0
# 交戦記録の距離の外にこの時間 (s) いたら記録を捨てる。
ENGAGEMENT_RECORD_RESET_SEC: float = 5.0
# 膠着度が最大になる自分の攻撃回数と経過時間 (s)。どちらも自分の最後の命中から数える。
STALEMATE_FULL_ATTACKS: int = 3
STALEMATE_FULL_ELAPSED_SEC: float = 5.0
# 優勢度の絶対値がこの値以下なら互角とみなす。上限で膠着度を 0 にする。
STALEMATE_DOMINANCE_EVEN: float = 0.15
STALEMATE_DOMINANCE_LIMIT: float = 0.3
# 両機が攻撃しないままこの時間 (s) が過ぎたら、撃たない膠着とみなす。
IDLE_STALEMATE_SEC: float = 10.0
# 仕切り直しの後退の向き。真後ろからこの角度 (度) だけ横へずらす。
DISENGAGE_LATERAL_ANGLE_DEG: float = 35.0
DISENGAGE_REPULSION_COEFF: float = 4.0
# 仕切り直しの目標距離 (m)。射撃武器が無い機体は下限まで下がる。
DISENGAGE_DISTANCE_MIN: float = 150.0
DISENGAGE_DISTANCE_MAX: float = 300.0
# 目標距離に着かなくても、この時間 (s) で仕切り直しを終える。
DISENGAGE_MAX_SEC: float = 3.0
# 仕切り直しの後、射撃武器を優先する時間 (s)。命中させたらその時点で終える。
DISENGAGE_RANGED_PREFERENCE_SEC: float = 5.0
# 仕切り直しを終えてから、次の仕切り直しを始められるまでの時間 (s)。
DISENGAGE_COOLDOWN_SEC: float = 5.0
# 射撃武器の無い機体が再突入するとき、ターゲットの側面のどこを目指すか (m)。
DISENGAGE_REENTRY_FLANK_OFFSET: float = 100.0
DISENGAGE_REENTRY_FLANK_COEFF: float = 2.0
# 撃たない膠着とみなした後、撤退先の無い RETREAT を攻撃に変える時間 (s)。
IDLE_STALEMATE_ATTACK_SEC: float = 5.0

# 戦術設定（tactics.range）とパイロット能力による交戦挙動の補正。
# 値はすべて暫定で、調整は総合バランス調整で行う。載っていない設定は補正しない（1.0 / 0.0）。
# 膠着とみなすまでの攻撃回数と経過時間に掛ける倍率。大きいほど粘る。
TACTICS_STALEMATE_PATIENCE: dict[str, float] = {
    "MELEE": 1.5,
    "RANGED": 0.6,
    "FLEE": 0.6,
}
# 仕切り直しの後に射撃武器を優先する時間に掛ける倍率。小さいほど早く再突入する。
TACTICS_RANGED_PREFERENCE_MULTIPLIERS: dict[str, float] = {
    "MELEE": 0.4,
    "RANGED": 1.6,
    "FLEE": 2.0,
}
# 武器選択で格闘武器のスコアに足す値。スコアは 0〜1。
TACTICS_MELEE_WEAPON_SCORE_BIAS: dict[str, float] = {
    "MELEE": 0.1,
    "RANGED": -0.1,
    "FLEE": -0.2,
}
# MEL 1 あたりの膠着への粘りの増分と、その上限。
PILOT_MEL_PATIENCE_PER_POINT: float = 0.02
PILOT_MEL_PATIENCE_MAX: float = 0.4
# INT 1 あたりの劣勢の見積もりの増分と、その上限。劣勢（優勢度が負）のときだけ掛ける。
PILOT_INT_CAUTION_PER_POINT: float = 0.02
PILOT_INT_CAUTION_MAX: float = 0.4
# REF 1 あたりの、仕切り直し中の旋回速度の増分と、その上限。
PILOT_REF_DISENGAGE_TURN_PER_POINT: float = 0.02
PILOT_REF_DISENGAGE_TURN_MAX: float = 0.3
# REF 1 あたりの、仕切り直しの最長時間の短縮率と、その上限。
PILOT_REF_DISENGAGE_SEC_REDUCTION_PER_POINT: float = 0.01
PILOT_REF_DISENGAGE_SEC_REDUCTION_MAX: float = 0.3

# 鍔迫り合いの定数。値はすべて暫定で、調整は総合バランス調整で行う。
# 相手の格闘がこの時間 (s) 以内に出せるなら、同時の攻撃とみなす。
MELEE_CLASH_WINDOW_SEC: float = 0.3
# 条件がそろったときに鍔迫り合いになる確率。毎回起きると単調になるため。
MELEE_CLASH_CHANCE: float = 0.3
# 鍔迫り合いの後、両機ともこの時間 (s) は次の鍔迫り合いを起こさない。
# 両機の格闘の再使用待ちがそろい、続けて起きやすくなるため。
MELEE_CLASH_COOLDOWN_SEC: float = 8.0
# 押し離しで広がる両機の間隔 (m)。この範囲から一様に選ぶ。
MELEE_CLASH_SEPARATION_MIN: float = 80.0
MELEE_CLASH_SEPARATION_MAX: float = 120.0
# 押し離しの速度が 0 になるまでの時間 (s)。
MELEE_CLASH_KNOCKBACK_SEC: float = 0.8
# 押し負けた側が受け持つ間隔の割合の上限。
MELEE_CLASH_PUSH_SHARE_MAX: float = 0.7
# 押す力に掛ける、パイロットの MEL 1 あたりの増分。
MELEE_CLASH_MEL_WEIGHT: float = 0.05

# 回避ステップ・踏み込み・バックステップの定数。値はすべて暫定で、調整は総合バランス調整で行う。
STEP_DISTANCE: float = 50.0  # 空きが十分なときに動く距離 (m)
STEP_DURATION_SEC: float = 0.3  # 動き終えるまでの時間 (s)。短いステップでも変えない
STEP_EN_COST: float = 20.0  # 回避ステップ 1 回の EN 消費
STEP_COOLDOWN_SEC: float = 3.0  # 回避ステップの再使用待ち (s)
# 空き率（動ける距離 ÷ STEP_DISTANCE）がこの値未満の向きへはステップしない。
STEP_MIN_OPEN_RATIO: float = 0.4
# ステップで他の機体との間に空ける距離 (m)。
# ENEMY_MIN_SEPARATION まで近づくと、バトルビューアでモデルが重なって見える。
STEP_UNIT_GAP: float = 30.0
# 回避ステップを踏む確率と、REF 1 あたりの増分、その上限。
STEP_BASE_CHANCE: float = 0.4
STEP_CHANCE_PER_REF: float = 0.02
STEP_CHANCE_MAX: float = 0.9
# 行動とターゲットを判断し直す間隔 (s) と、REF 1 あたりの短縮、その下限。
# 下限は 1 ステップの長さ。これより短くしても、判断の回数は増えない。
DECISION_INTERVAL_BASE_SEC: float = 0.3
DECISION_INTERVAL_REDUCTION_PER_REF: float = 0.01
DECISION_INTERVAL_MIN_SEC: float = 0.1
# 空き率 100% の回避ステップが命中率を下げる割合。空き率に比例して小さくなる。
STEP_HIT_REDUCTION: float = 0.5
# 引き撃ち中の回避ステップで、下げる割合に掛ける倍率。
# 遮蔽物のない場所で下がりながら撃つ機体が、広さで得をしないようにするため。
STEP_KITING_EFFECT: float = 0.5
# 機動性 1.0 につき命中率から引く値 (%)。
# 回避ステップの補正と二重に効くため、平均の命中率が大きく変わらない値にする。
MOBILITY_EVASION_PER_POINT: float = 7.0
# 格闘武器で踏み込みを始める距離 (m)。武器の射程のほうが短ければ、射程に従う。
MELEE_LUNGE_REACH: float = 150.0
# 詰める距離がこれより短ければ、踏み込まずにその場で斬る (m)。
MELEE_LUNGE_MIN_DISTANCE: float = 10.0

# 逃走度の定数。値はすべて暫定で、調整は総合バランス調整で行う。
# 弾薬があり、この時間 (s) 以内に EN が足りる武器があれば、攻撃手段があるとみなす。
FLEE_EN_WAIT_SEC: float = 10.0
# 再使用待ち時間が 0 の武器の DPS を求めるときの、発射間隔の下限 (s)。
FLEE_MIN_COOLDOWN_SEC: float = 0.1
# 敵の最適距離で射撃できる前提で見込み命中率を求めるため、射程外の敵も脅威に数える余裕 (m)。
FLEE_THREAT_REACH_MARGIN: float = 300.0
# 戦力比（自機が倒す時間 ÷ 倒される時間）が下限以下なら 0、上限以上なら 1 とする。
FLEE_POWER_RATIO_LOW: float = 1.0
FLEE_POWER_RATIO_HIGH: float = 4.0
# 戦略モードごとの戦力差の重み。載っていないモードは 1.0 とする。
FLEE_POWER_WEIGHTS: dict[str, float] = {
    "AGGRESSIVE": 0.8,
    "DEFENSIVE": 1.3,
    "SNIPER": 1.0,
    "ASSAULT": 0.75,
    "RETREAT": 1.5,
}
# 逃走度がこの値以上で逃走に入り、この値未満で逃走を抜ける。
FLEE_ENTER_THRESHOLD: float = 0.7
FLEE_EXIT_THRESHOLD: float = 0.4

# 射撃の制圧の定数。作戦の戦闘でだけ使う。値はすべて暫定で、調整は総合バランス調整で行う。
# 外れた 1 発が狙われた機体に加える制圧値。武器の再使用待ち 1 秒あたり。
SUPPRESSION_PER_COOLDOWN_SEC: float = 20.0
# 命中した 1 発は、外れた 1 発の何倍を加えるか。
SUPPRESSION_HIT_MULTIPLIER: float = 2.0
# 再使用待ちが 0 の武器の 1 発の量を求めるときの、再使用待ちの下限 (s)。
SUPPRESSION_MIN_COOLDOWN_SEC: float = 0.1
SUPPRESSION_MAX_VALUE: float = 100.0
# 1 秒あたりに減る制圧値の割合。
SUPPRESSION_DECAY_RATE: float = 0.3
# 制圧値が上限のときに、最高速度（ブースト中も）から引く割合。
SUPPRESSION_MAX_SPEED_PENALTY: float = 0.5
# 真なら、後退・逃走中は減速しない。格闘のバランス方針で、後退と逃走を前進と分けて扱うため。
SUPPRESSION_ADVANCE_ONLY: bool = True
# 後退・逃走とみなす行動。この行動の間は制圧で減速しない。
SUPPRESSION_SPARED_ACTIONS: frozenset[str] = frozenset(
    {"RETREAT", "DISENGAGE", "HIT_AND_AWAY"}
)
# 制圧値がこの値以上になると SUPPRESSED を、下回ると SUPPRESSION_END をログに出す。
# 境目で出し入れが続かないよう、終わりの値を低くする。
SUPPRESSION_LOG_ENTER_VALUE: float = 30.0
SUPPRESSION_LOG_EXIT_VALUE: float = 15.0
