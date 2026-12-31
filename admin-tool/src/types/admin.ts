import { Tactics, Weapon, WeaponSpec } from "./weapon";

/** 設計図の購入に必要な技術Lv */
export interface TechRequirement {
    tech_id: string;
    /** 1以上、技術の最大Lv以下 */
    required_lv: number;
}

/** 機体・武器マスターの設計図設定 */
export interface MasterBlueprintSettings {
    /** 標準配備品か。true なら設計図なしで購入できる */
    is_standard_issue: boolean;
    /** 入手済みの設計図を再入手したときに付与するクレジット (0以上) */
    duplicate_credit_value: number;
    /** 購入に必要な技術Lv。標準配備品では判定しない */
    tech_requirements: TechRequirement[];
}

/** 設計図設定の保存リクエスト。未指定（null・undefined）の項目は変更しない。新規作成時は初期値になる */
export interface MasterBlueprintSettingsInput {
    is_standard_issue?: boolean | null;
    duplicate_credit_value?: number | null;
    /** 指定すると、必要な技術Lvをこの内容で置き換える */
    tech_requirements?: TechRequirement[] | null;
}

/** 技術マスター。プレイヤーの技術Lvの定義（機体の beam_generator_lv とは別物） */
export interface MasterTechnology {
    /** スネークケースのID (例: beam_generator_tech) */
    id: string;
    name: string;
    description: string;
    /** Lvごとに必要な累計断片数。要素数が最大Lv。正の整数の狭義単調増加 */
    level_thresholds: number[];
    /** 最大Lvに達した後に断片を入手したときに付与するクレジット */
    overflow_credit_value: number;
}

/** 技術マスターの更新リクエスト。未指定の項目は変更しない */
export type MasterTechnologyUpdate = Partial<Omit<MasterTechnology, "id">>;

/** 管理者用マスター機体のスペック定義 */
export interface MasterMobileSuitSpec {
    max_hp: number;
    armor: number;
    mobility: number;
    sensor_range: number;
    beam_resistance: number;
    physical_resistance: number;
    max_en: number;
    /** 毎秒の EN 回復量 */
    en_recovery: number;
    melee_aptitude: number;
    shooting_aptitude: number;
    accuracy_bonus: number;
    evasion_bonus: number;
    acceleration_bonus: number;
    turning_bonus: number;
    /** 最高速度 (m/s) */
    max_speed: number;
    weapons: Weapon[];
    /** 欠損部位（HEAD/TORSO/RIGHT_ARM/LEFT_ARM/RIGHT_LEG/LEFT_LEG） */
    missing_parts?: string[];
    /** 環境タイプID → 地形適正ランク (S/A/B/C/D)。キーが無い環境は環境タイプの既定ランク */
    terrain_adaptability?: Record<string, string>;
}

/** 管理者用マスター機体エントリー（ショップ・初期配備の元データ） */
export interface MasterMobileSuit {
    id: string;
    name: string;
    /** 日本語表示名 */
    name_ja: string;
    /** 型番 (例: RGM-79) */
    model_number: string;
    price: number;
    faction: string;
    description: string;
    /** 武器スロット数 (1以上) */
    weapon_slot_count: number;
    /** ビームジェネレータLv (0以上) */
    beam_generator_lv: number;
    /** 購入画面用フレーバーテキスト（1〜2行程度）。未設定の場合は null */
    flavor_text: string | null;
    /** 練習機か。練習機はショップに並ばず、設計図を持たない。作成後は変更できない */
    is_trainer: boolean;
    /** パイロット登録時にこの練習機を配る勢力。1勢力に1機。配らない場合は null */
    starter_faction: StarterFaction | null;
    specs: MasterMobileSuitSpec;
    /** 練習機は設計図を持たないため null */
    blueprint: MasterBlueprintSettings | null;
}

/** 練習機を配れる勢力 */
export type StarterFaction = "FEDERATION" | "ZEON";

/** マスター機体の新規追加リクエスト */
export type MasterMobileSuitCreate = Omit<MasterMobileSuit, "blueprint"> & {
    blueprint?: MasterBlueprintSettingsInput;
};

/** マスター機体の部分更新リクエスト */
export interface MasterMobileSuitUpdate {
    name?: string;
    name_ja?: string;
    model_number?: string;
    price?: number;
    faction?: string;
    description?: string;
    weapon_slot_count?: number;
    beam_generator_lv?: number;
    flavor_text?: string | null;
    /** null で配る勢力を外す */
    starter_faction?: StarterFaction | null;
    specs?: MasterMobileSuitSpec;
    blueprint?: MasterBlueprintSettingsInput;
}

/** 管理者用マスター武器エントリー（武器ショップの元データ）。
 *  id/name はテーブルカラムが正のため、weapon(JSON) 側は WeaponSpec (id/nameなし) を使う */
export interface MasterWeapon {
    id: string;
    name: string;
    price: number;
    description: string;
    /** 購入画面用フレーバーテキスト（1〜2行程度）。未設定の場合は null */
    flavor_text: string | null;
    weapon: WeaponSpec;
    blueprint: MasterBlueprintSettings;
}

/** マスター武器の新規追加リクエスト */
export type MasterWeaponCreate = Omit<MasterWeapon, "blueprint"> & {
    blueprint?: MasterBlueprintSettingsInput;
};

/** マスター武器の部分更新リクエスト */
export interface MasterWeaponUpdate {
    name?: string;
    price?: number;
    description?: string;
    flavor_text?: string | null;
    weapon?: WeaponSpec;
    blueprint?: MasterBlueprintSettingsInput;
}

/** 攻撃セクタ（正面・側面・背面） */
export type AttackSector = "FRONT" | "FRONT_SIDE" | "REAR_SIDE" | "REAR";

/** シミュレーション用パイロットステータス入力 */
export interface PilotStatsInput {
    sht: number;
    mel: number;
    intel: number;
    ref: number;
    tou: number;
    luk: number;
}

export const DEFAULT_PILOT_STATS: PilotStatsInput = {
    sht: 0,
    mel: 0,
    intel: 0,
    ref: 0,
    tou: 0,
    luk: 0,
};

/** 1対1 攻撃シミュレーションリクエスト */
export interface CombatSimulationRequest {
    attacker_spec: MasterMobileSuitSpec;
    attacker_weapon_id: string;
    attacker_pilot?: PilotStatsInput;
    defender_spec: MasterMobileSuitSpec;
    defender_pilot?: PilotStatsInput;
    distance?: number;
    attack_sector?: AttackSector;
    trials?: number;
}

/** モンテカルロ試行の実測統計 */
export interface MonteCarloCombatStats {
    trials: number;
    actual_hit_rate: number;
    actual_crit_rate: number;
    avg_damage: number;
    min_damage: number;
    max_damage: number;
    perfect_evade_rate: number;
}

/** 1対1 攻撃シミュレーションレスポンス */
export interface CombatSimulationResponse {
    hit_chance: number;
    crit_chance: number;
    base_damage: number;
    crit_damage: number;
    resistance_applied_damage: number;
    monte_carlo: MonteCarloCombatStats | null;
}

/** NPCの性格タイプ */
export type NpcPersonality = "AGGRESSIVE" | "CAUTIOUS" | "SNIPER";

/** NPC所有機体エントリー（Pilot詳細に含まれる） */
export interface NpcMobileSuit {
    id: string;
    name: string;
    max_hp: number;
    current_hp: number;
    armor: number;
    mobility: number;
    sensor_range: number;
    beam_resistance: number;
    physical_resistance: number;
    max_en: number;
    en_recovery: number;
    melee_aptitude: number;
    shooting_aptitude: number;
    accuracy_bonus: number;
    evasion_bonus: number;
    acceleration_bonus: number;
    turning_bonus: number;
    /** 最高速度 (m/s) */
    max_speed: number;
    /** 戦術設定。未設定の機体では空オブジェクトになる */
    tactics: Partial<Tactics>;
    missing_parts: string[];
    weapons: Weapon[];
    /** 武器スロット数（未設定の機体は装備数と2の大きい方に解決済み） */
    weapon_slot_count: number;
    /** 元になった機体マスターのID。機体マスターから追加していない機体は null */
    master_mobile_suit_id: string | null;
    personality: NpcPersonality | null;
    is_ace: boolean;
    ace_id: string | null;
    pilot_name: string | null;
    bounty_exp: number;
    bounty_credits: number;
}

/** NPCパイロット一覧エントリー（管理者用レスポンス） */
/** プレイヤーのパイロット（`GET /api/admin/players`、読み取り専用） */
export interface AdminPlayerPilot {
    id: string;
    user_id: string;
    name: string;
    level: number;
    mobile_suit_count: number;
}

/** パイロットの所有機（`GET /api/admin/players/{id}/mobile-suits`、読み取り専用） */
export interface AdminOwnedMobileSuit {
    id: string;
    name: string;
    master_mobile_suit_id: string | null;
    /** pilots.active_mobile_suit_id の機体か。プレイヤーは設定されないことが多い */
    is_active: boolean;
}

export interface NpcPilot {
    id: string;
    user_id: string;
    name: string;
    npc_personality: NpcPersonality | null;
    /** ace_pilots マスター由来のエースパイロットかどうか（名前一致によるbest-effort判定） */
    is_ace: boolean;
    level: number;
    exp: number;
    credits: number;
    skill_points: number;
    status_points: number;
    sht: number;
    mel: number;
    intel: number;
    ref: number;
    tou: number;
    luk: number;
    awq: number;
    mobile_suit_count: number;
    /** 出撃機体ID（未設定なら次回マッチング時に所有機から1機が選ばれて保存される） */
    active_mobile_suit_id: string | null;
    created_at: string;
    updated_at: string;
}

/** NPCパイロット詳細（所有機体一覧付き） */
export interface NpcPilotDetail extends NpcPilot {
    mobile_suits: NpcMobileSuit[];
}

/** NPCパイロットの部分更新リクエスト */
export interface NpcPilotUpdate {
    npc_personality?: NpcPersonality;
    level?: number;
    exp?: number;
    credits?: number;
    skill_points?: number;
    status_points?: number;
    sht?: number;
    mel?: number;
    intel?: number;
    ref?: number;
    tou?: number;
    luk?: number;
    awq?: number;
    /** そのパイロットの所有機でない ID は 422 になる */
    active_mobile_suit_id?: string;
}

/** NPC所有機体の部分更新リクエスト */
export interface NpcMobileSuitUpdate {
    name?: string;
    max_hp?: number;
    armor?: number;
    mobility?: number;
    sensor_range?: number;
    beam_resistance?: number;
    physical_resistance?: number;
    max_en?: number;
    en_recovery?: number;
    melee_aptitude?: number;
    shooting_aptitude?: number;
    accuracy_bonus?: number;
    evasion_bonus?: number;
    acceleration_bonus?: number;
    turning_bonus?: number;
    max_speed?: number;
    tactics?: Tactics;
    missing_parts?: string[];
    weapons?: Weapon[];
    /** 武装の本数を下回る値は 422 になる */
    weapon_slot_count?: number;
}

/** NPC機体の追加リクエスト（機体マスターのスペックをコピーする） */
export interface NpcMobileSuitCreate {
    master_mobile_suit_id: string;
}

/** エースパイロットの搭乗機体スペック（ace_pilots.mobile_suit 列） */
export interface AcePilotMobileSuitSpec {
    name: string;
    max_hp: number;
    armor: number;
    mobility: number;
    sensor_range: number;
    beam_resistance: number;
    physical_resistance: number;
    max_en: number;
    en_recovery: number;
    /** 最高速度 (m/s) */
    max_speed: number;
    /** 武器スロット数。未設定（null）の雛形はマッチング時に装備数と2の大きい方になる */
    weapon_slot_count?: number | null;
    /** 取り込んだ機体マスターのID。取り込んでいない雛形は null または未設定 */
    master_mobile_suit_id?: string | null;
    weapons: Weapon[];
    tactics: Tactics;
    missing_parts: string[];
}

/** エースパイロットのマスターデータ（管理者用レスポンス） */
export interface AcePilot {
    id: string;
    /** 二つ名 (例: 赤い彗星) */
    name: string;
    pilot_name: string;
    description: string;
    personality: NpcPersonality;
    mobile_suit: AcePilotMobileSuitSpec;
    bounty_exp: number;
    bounty_credits: number;
    stats: PilotStatsInput;
    /** スキルID→レベル (例: { flanking: 3 }) */
    skills: Record<string, number>;
}

/** エースパイロットの新規追加リクエスト（AcePilotと同形） */
export type AcePilotCreate = AcePilot;

/** エースパイロットの部分更新リクエスト */
export type AcePilotUpdate = Partial<Omit<AcePilot, "id">>;

/** 設計図と、その対象の機体・武器の表示情報 */
export interface BlueprintTargetSummary {
    blueprint_id: string;
    target_type: "MOBILE_SUIT" | "WEAPON";
    target_id: string;
    /** 対象の表示名。対象のマスターが無ければ target_id */
    target_name: string;
    /** 機体の勢力。武器と共通機体は空文字 */
    faction: string;
    is_standard_issue: boolean;
}

/** ドロップテーブルのエントリーで得られる報酬の種別 */
export type DropRewardType = "BLUEPRINT" | "TECH_FRAGMENT";

/**
 * ドロップテーブルのエントリー。
 * 設計図の項目は reward_type が BLUEPRINT のとき、tech_id は TECH_FRAGMENT のときだけ入る
 */
export interface DropTableEntryDetail {
    reward_type: DropRewardType;
    blueprint_id: string | null;
    target_type: BlueprintTargetSummary["target_type"] | null;
    target_id: string | null;
    tech_id: string | null;
    /** 機体・武器・技術の表示名 */
    target_name: string;
    /** 機体の勢力。それ以外は空文字 */
    faction: string;
    /** 標準配備品の設計図か。技術断片は false */
    is_standard_issue: boolean;
    /** 抽選の重み (1以上の整数) */
    weight: number;
    /** true なら勝利時だけ抽選対象になる */
    requires_win: boolean;
}

/** ドロップテーブルの設定とエントリー */
export interface DropTableDetail {
    /** テーブルID。テーブルが未作成なら null */
    id: number | null;
    name: string;
    /** 1回のバトルで何かがドロップする確率 (0〜1) */
    drop_rate: number;
    /** 勝利時に drop_rate に掛ける倍率 (1以上)。掛けた結果は1を上限とする */
    win_rate_multiplier: number;
    entries: DropTableEntryDetail[];
    /** 要設計図なのに、このテーブルに入っていない設計図 */
    unobtainable_blueprints: BlueprintTargetSummary[];
    /** 戦域のテーブルが無く、共通テーブルで抽選しているか。true なら設定とエントリーは共通テーブルの内容 */
    uses_common_table: boolean;
}

/** ドロップテーブルの適用範囲の種別。admin-tool で編集するのは共通テーブル（BATCH）と戦域（THEATER） */
export type DropScopeType = "BATCH" | "THEATER";

/** 編集できるドロップテーブルの一覧の1件 */
export interface DropTableScopeSummary {
    scope_type: DropScopeType;
    /** 適用範囲のキー。戦域なら戦域ID */
    scope_key: string;
    /** 表示名。共通テーブルか戦域名 */
    label: string;
    /** 戦域が有効か。共通テーブルは true */
    is_active: boolean;
    /** テーブルを作成済みか。戦域で false なら共通テーブルで抽選する */
    has_table: boolean;
}

export interface DropTableEntryInput {
    reward_type: DropRewardType;
    blueprint_id?: string;
    tech_id?: string;
    weight: number;
    requires_win: boolean;
}

/** ドロップテーブルの保存リクエスト。エントリーは entries の内容で置き換える */
export interface DropTableUpdate {
    name: string;
    drop_rate: number;
    win_rate_multiplier: number;
    entries: DropTableEntryInput[];
}

/** 障害物密度 */
export type ObstacleDensity = "NONE" | "SPARSE" | "MEDIUM" | "DENSE";

/** 地形適正のランク */
export type TerrainGrade = "S" | "A" | "B" | "C" | "D";

/** BattleViewer の描画プリセット */
export type ViewerPreset = "SPACE" | "GROUND" | "COLONY" | "UNDERWATER" | "FOREST";

/** 環境タイプ。id は機体の terrain_adaptability のキーになる */
export interface MasterEnvironment {
    /** 大文字スネークケースのID (例: FOREST)。作成後は変更できない */
    id: string;
    name: string;
    description: string;
    /** 索敵範囲の倍率。0 より大きく 1 以下 */
    sensor_range_multiplier: number;
    /** 射撃命中ペナルティの係数 α (0〜1) */
    ranged_accuracy_penalty: number;
    /** 射撃命中ペナルティが最大になる距離 (m)。0 より大きい */
    ranged_penalty_ref_distance: number;
    default_obstacle_density: ObstacleDensity;
    /** 機体に地形適正の設定が無いときのランク */
    default_terrain_grade: TerrainGrade;
    viewer_preset: ViewerPreset;
}

/** 環境タイプの更新リクエスト。未指定の項目は変更しない */
export type MasterEnvironmentUpdate = Partial<Omit<MasterEnvironment, "id">>;

/** 戦域 */
export interface MasterTheater {
    /** スネークケースのID (例: solomon)。作成後は変更できない */
    id: string;
    name: string;
    environment_id: string;
    /** ミノフスキー濃度の基準値 (0〜1) */
    base_minovsky: number;
    /** ミノフスキー濃度の揺らぎ幅 (0〜0.5) */
    minovsky_variance: number;
    /** null なら環境タイプの既定値 */
    obstacle_density: ObstacleDensity | null;
    hint: string;
    description: string;
    /** ローテーション順 (昇順) */
    rotation_order: number;
    /** ローテーションに含めるか */
    is_active: boolean;
}

/** 戦域の更新リクエスト。未指定の項目は変更しない。obstacle_density は null で環境タイプの既定値に戻す */
export type MasterTheaterUpdate = Partial<Omit<MasterTheater, "id">>;

/** ローテーションの1回分の開催（公開の予報 API と同じ形） */
export interface TheaterRotationSlot {
    /** 開催予定時刻 (UTC) */
    scheduled_at: string;
    /** 作成済みの OPEN ルームの開催なら true。保存済みの値なので、戦域を変更しても変わらない */
    is_current: boolean;
    theater_id: string;
    theater_name: string;
    environment_id: string;
    environment_name: string;
    default_terrain_grade: TerrainGrade;
    minovsky_density: number;
    minovsky_level: "LOW" | "MEDIUM" | "HIGH";
    hint: string;
    description: string;
}

/** 機体マスターとの同期で変わる項目 */
export interface MobileSuitSyncChange {
  field: string;
  old: number;
  new: number;
  count: number;
}

/** 機体マスターから作成済みの機体への同期の結果。NPC 機を含めない場合、npc_changes は空、npc_updated_count は 0 */
export interface MobileSuitSyncResult {
  changes: MobileSuitSyncChange[];
  updated_count: number;
  npc_changes: MobileSuitSyncChange[];
  npc_updated_count: number;
}
