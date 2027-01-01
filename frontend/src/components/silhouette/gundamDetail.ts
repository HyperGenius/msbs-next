/* frontend/src/components/silhouette/gundamDetail.ts */

import type { Vec3 } from "@/components/BattleViewer/models/types";
import type { ArtPart, SuitPalette } from "./suitArt";

type Role = keyof SuitPalette;

const box = (role: Role, size: Vec3, pos: Vec3, rot?: Vec3, taper?: number): ArtPart => ({
  shape: "box",
  role,
  size,
  pos,
  rot,
  taper,
});

/** 半径と長さで円柱を返す。`topRadius` を省くと、上下が同じ太さになる。 */
const cylinder = (role: Role, radius: number, length: number, pos: Vec3, rot?: Vec3, topRadius = radius): ArtPart => ({
  shape: "cylinder",
  role,
  size: [radius * 2, length, radius * 2],
  pos,
  rot,
  taper: topRadius / radius,
});

/** 左右にあるパーツを返す。`side` は右が 1、左が -1。 */
function pair(side: 1 | -1): ArtPart[] {
  const arm = side * 0.21;
  const leg = side * 0.088;
  const shin = leg * 1.06;
  const foot = leg * 1.1;
  return [
    // 顔と角
    box("sensor", [0.012, 0.013, 0.034], [0.0735, 0.896, side * 0.024], [side * -12, 0, 0]),
    box("trim", [0.014, 0.15, 0.024], [0.074, 0.967, side * 0.067], [side * 58, 0, 0], 0.25),
    box("joint", [0.05, 0.05, 0.02], [0.005, 0.875, side * 0.069]),

    // 胸の排気口
    box("trim", [0.03, 0.055, 0.078], [0.083, 0.752, side * 0.072]),
    ...[0.736, 0.752, 0.768].map((y) => box("dark", [0.006, 0.008, 0.062], [0.099, y, side * 0.072])),

    // 腰の装甲
    box("main", [0.03, 0.12, 0.095], [0.078, 0.485, side * 0.066], [0, 0, 9], 0.86),
    box("trim", [0.012, 0.032, 0.046], [0.094, 0.502, side * 0.066], [0, 0, 9]),
    box("main", [0.11, 0.12, 0.028], [0, 0.488, side * 0.137], [side * -7, 0, 0], 0.8),
    box("main", [0.028, 0.11, 0.1], [-0.082, 0.488, side * 0.06], [0, 0, -9], 0.86),

    // 肩と上腕
    box("main", [0.145, 0.13, 0.13], [0, 0.758, arm], undefined, 0.88),
    box("main", [0.1, 0.018, 0.09], [0, 0.828, arm]),
    box("joint", [0.07, 0.05, 0.01], [0, 0.755, side * 0.279]),
    box("dark", [0.006, 0.03, 0.05], [0.072, 0.765, arm]),
    cylinder("joint", 0.04, 0.09, [0, 0.69, side * 0.2], [90, 0, 0]),
    box("main", [0.072, 0.095, 0.075], [0, 0.64, side * 0.203]),
    cylinder("joint", 0.036, 0.084, [0, 0.575, side * 0.2], [90, 0, 0]),

    // 太ももと膝
    cylinder("joint", 0.042, 0.09, [0, 0.478, leg], [90, 0, 0]),
    box("main", [0.098, 0.13, 0.098], [0, 0.415, leg], undefined, 1.06),
    box("main", [0.05, 0.085, 0.084], [0.052, 0.322, leg], [0, 0, -6], 0.8),
    box("joint", [0.01, 0.026, 0.036], [0.078, 0.318, leg]),
    cylinder("joint", 0.045, 0.1, [-0.005, 0.325, leg], [90, 0, 0]),

    // すね
    box("main", [0.13, 0.215, 0.128], [0, 0.195, shin], undefined, 0.74),
    box("main", [0.06, 0.15, 0.092], [-0.06, 0.205, shin], [0, 0, 7], 0.7),
    box("joint", [0.006, 0.09, 0.01], [0.056, 0.19, shin], [0, 0, 7]),
    box("dark", [0.05, 0.02, 0.006], [0, 0.15, shin + side * 0.061]),

    // 足
    box("main", [0.05, 0.055, 0.112], [0.066, 0.085, leg * 1.08], [0, 0, -14], 0.8),
    box("joint", [0.1, 0.05, 0.085], [0, 0.07, leg * 1.08]),
    box("accent", [0.15, 0.05, 0.12], [0.06, 0.026, foot], undefined, 0.74),
    box("accent", [0.08, 0.045, 0.1], [-0.055, 0.024, foot], undefined, 0.78),

    // 背中の剣の柄と噴射口
    cylinder("main", 0.016, 0.13, [-0.165, 0.9, side * 0.085], [side * 22, 0, -8]),
    cylinder("joint", 0.02, 0.03, [-0.155, 0.83, side * 0.065], [side * 22, 0, -8]),
    cylinder("joint", 0.045, 0.06, [-0.17, 0.6, side * 0.055], [0, 0, -20], 0.03),
  ];
}

/** ガンダムの細部。付け根と武器の位置は、バトルビューアの形に合わせる。 */
export const GUNDAM_DETAIL: readonly ArtPart[] = [
  // 頭
  box("main", [0.13, 0.1, 0.13], [0, 0.89, 0], undefined, 0.78),
  box("main", [0.05, 0.055, 0.07], [0.056, 0.862, 0]),
  box("dark", [0.03, 0.034, 0.108], [0.056, 0.896, 0]),
  box("accent", [0.026, 0.03, 0.03], [0.08, 0.836, 0]),
  box("main", [0.1, 0.045, 0.036], [-0.005, 0.95, 0], undefined, 0.72),
  box("sensor", [0.01, 0.018, 0.02], [0.046, 0.955, 0]),
  box("accent", [0.02, 0.03, 0.034], [0.072, 0.93, 0]),
  cylinder("joint", 0.042, 0.05, [0, 0.818, 0], undefined, 0.035),

  // 胴
  box("sub", [0.17, 0.135, 0.25], [0, 0.738, 0], undefined, 0.96),
  box("main", [0.13, 0.026, 0.15], [0, 0.812, 0], undefined, 0.8),
  box("sub", [0.15, 0.07, 0.15], [0.005, 0.645, 0], undefined, 1.18),
  box("accent", [0.11, 0.1, 0.1], [0.04, 0.62, 0], undefined, 1.12),
  box("dark", [0.006, 0.05, 0.05], [0.097, 0.63, 0]),
  box("joint", [0.11, 0.06, 0.12], [0, 0.575, 0]),
  box("accent", [0.045, 0.07, 0.05], [0.08, 0.512, 0], undefined, 0.8),
  box("main", [0.09, 0.185, 0.2], [-0.13, 0.715, 0], undefined, 0.92),
  box("joint", [0.03, 0.12, 0.14], [-0.18, 0.7, 0]),

  ...pair(1),
  ...pair(-1),

  // 前へ構えた右の前腕
  box("main", [0.16, 0.088, 0.092], [0.055, 0.552, 0.205], [0, 0, 4]),
  box("joint", [0.07, 0.02, 0.06], [0.05, 0.602, 0.205]),
  box("joint", [0.05, 0.058, 0.06], [0.158, 0.552, 0.205]),
  // 下ろした左の前腕
  box("main", [0.092, 0.16, 0.096], [0.008, 0.49, -0.205], undefined, 0.88),
  box("joint", [0.055, 0.055, 0.06], [0.012, 0.385, -0.205]),
];

/** ライフルの細部。握る位置が原点。 */
export const RIFLE_DETAIL: readonly ArtPart[] = [
  box("dark", [0.2, 0.062, 0.046], [0.11, 0.01, 0]),
  box("joint", [0.1, 0.045, 0.04], [-0.02, 0.01, 0]),
  box("sub", [0.1, 0.03, 0.052], [0.11, 0.022, 0]),
  cylinder("joint", 0.014, 0.2, [0.29, 0.014, 0], [0, 0, 90]),
  cylinder("dark", 0.021, 0.045, [0.38, 0.014, 0], [0, 0, 90]),
  cylinder("joint", 0.022, 0.09, [0.08, 0.066, 0], [0, 0, 90]),
  cylinder("sensor", 0.015, 0.006, [0.127, 0.066, 0], [0, 0, 90]),
  box("joint", [0.03, 0.07, 0.025], [0.15, -0.038, 0]),
];

/** バズーカの細部。砲身は、握る位置の真上に置く。 */
export const BAZOOKA_DETAIL: readonly ArtPart[] = [
  box("joint", [0.04, 0.3, 0.04], [0, 0.15, 0]),
  cylinder("joint", 0.045, 0.72, [-0.03, 0.33, 0], [0, 0, 90]),
  cylinder("dark", 0.066, 0.1, [0.35, 0.33, 0], [0, 0, 90], 0.058),
  cylinder("main", 0.053, 0.16, [-0.15, 0.33, 0], [0, 0, 90]),
  cylinder("dark", 0.06, 0.05, [-0.39, 0.33, 0], [0, 0, 90]),
  cylinder("accent", 0.0465, 0.03, [0.23, 0.33, 0], [0, 0, 90]),
];

/** ガンダムの盾の細部。-Z の面が表。 */
export const GUNDAM_SHIELD_DETAIL: readonly ArtPart[] = [
  box("main", [0.28, 0.32, 0.03], [0, 0, 0]),
  box("main", [0.198, 0.198, 0.029], [0, -0.16, 0], [0, 0, 45]),
  box("accent", [0.24, 0.28, 0.02], [0, 0, -0.012]),
  box("trim", [0.03, 0.24, 0.012], [0, 0, -0.024]),
  box("joint", [0.05, 0.16, 0.03], [0, 0, 0.025]),
];
