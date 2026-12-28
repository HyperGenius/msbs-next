/* frontend/src/components/BattleViewer/utils/index.ts */

// デフォルト値定数
export const DEFAULT_MAX_EN = 1000;
export const EN_WARNING_THRESHOLD = 0.2; // EN比率がこれ未満でENゲージを赤くする
/** en_recovery 未指定時の EN 回復量 (/s)。バックエンドの MobileSuit.en_recovery の既定値に合わせる。 */
export const DEFAULT_EN_RECOVERY = 100;
/** boost_en_cost 未指定時のブースト中 EN 消費量 (/s)。バックエンドの DEFAULT_BOOST_EN_COST に合わせる。 */
export const DEFAULT_BOOST_EN_COST = 5.0;
/** ENゲージを点滅させる details.reason_code（backend/app/engine/constants.py と同じ値） */
export const EN_SHORTAGE_REASON_CODES: ReadonlySet<string> = new Set(["EN_SHORTAGE", "EN_DEPLETED"]);
export const RESIST_PATTERN = /(\d+)%軽減/; // 軽減率パターン
/** シミュレーションのステップ幅（秒）。prevSnapshot 計算に使用する。 */
export const SIMULATION_STEP_S = 0.1;

// CSS の green では、宇宙の緑のグリッドに機体が沈む。軽減表示と同じ明るい緑を使う
const HEALTHY_COLOR = "#4caf50";

// 色計算用のヘルパー
export function getHpColor(current: number, max: number) {
    const ratio = current / max;
    if (ratio > 0.5) return HEALTHY_COLOR; // 余裕
    if (ratio > 0.2) return "yellow"; // 注意
    return "red"; // 危険
}

// HPバーの色を計算
export function getHpBarColor(ratio: number): string {
    if (ratio > 0.5) return '#3b82f6'; // 青
    if (ratio > 0.2) return '#eab308'; // 黄
    return '#ef4444'; // 赤
}

// 敵のHPバーの色を計算
export function getEnemyHpBarColor(ratio: number): string {
    if (ratio > 0.5) return '#ef4444'; // 赤
    if (ratio > 0.2) return '#eab308'; // 黄
    return '#dc2626'; // 濃い赤
}

/** BattleViewer が描画を用意している環境。これ以外は SPACE として描画する。 */
const SUPPORTED_ENVIRONMENTS: ReadonlySet<string> = new Set(["SPACE", "GROUND", "COLONY", "UNDERWATER", "FOREST"]);

export function toSupportedEnvironment(environment: string): string {
    return SUPPORTED_ENVIRONMENTS.has(environment) ? environment : "SPACE";
}

/**
 * FOREST の林床の高さ（シーン座標）。
 * センサー範囲リングは機体の少し下に描くため、それより下に敷く。
 */
export const FOREST_FLOOR_Y = -2;

// 環境に応じた背景色を決定
export function getEnvironmentColor(environment: string) {
    switch (environment) {
        case "GROUND":
            return "#1a3a1a"; // 濃い緑
        case "FOREST":
            return "#1f3626"; // 深緑（EnvironmentEffects の霧と同じ色）
        case "COLONY":
            return "#2a2a3a"; // 濃い紫
        case "UNDERWATER":
            return "#0a2a3a"; // 濃い青
        case "SPACE":
        default:
            return "#000000"; // 黒
    }
}

/** ミノフスキー粒子のもやの不透明度。濃度 1 で最も濃くなる。 */
const MINOVSKY_HAZE_MAX_OPACITY = 0.55;

/**
 * ミノフスキー濃度（0〜1）からもやの不透明度を返す。
 * 濃度が 0 以下・未設定のときは 0 を返し、もやを出さない。
 */
export function getMinovskyHazeOpacity(density: number | null | undefined): number {
    if (density == null || !Number.isFinite(density) || density <= 0) return 0;
    return Math.min(1, density) * MINOVSKY_HAZE_MAX_OPACITY;
}

/** ビーム武器かどうかを weapon_name の文字列で判定する（武器 ID から型を引けない場合のフォールバック）。 */
export function isBeamWeapon(weaponName?: string): boolean {
    if (!weaponName) return false;
    const lower = weaponName.toLowerCase();
    return lower.includes("beam") || weaponName.includes("ビーム") || lower.includes("mega particle");
}

/** ヒット演出の配色。モックアップ（msbs_hit_effect_final_mockup.html）に合わせる。 */
export const HIT_EFFECT_COLORS = {
    /** 自機以外が受けたダメージ（与ダメージ） */
    dealt: "#ffd84a",
    /** 自機が受けたダメージ */
    taken: "#ff5a4e",
    miss: "#9aa0a6",
    resist: "#4caf50",
    flashCore: "#ffffff",
    flashRing: "#ffd84a",
    tracerBeam: "#6fe6ff",
    tracerBullet: "#ffb36b",
} as const;

/** NPC の通信（通信欄の印・機体のリング・破線）の色。射線・爆発・HP の色と区別する。 */
export const COMM_COLOR = "#ff8cf0";
