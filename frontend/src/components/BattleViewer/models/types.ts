/* frontend/src/components/BattleViewer/models/types.ts */

import type { PartName } from "@/types/battle";

type Vec3 = [number, number, number];

/** 機体を組み立てるパーツ 1 個。 */
export interface ModelPart {
    /** 属する部位。武器と盾は、持っている腕に含める。 */
    part: PartName;
    shape: "box" | "cylinder";
    /** x（前後）・y（上下）・z（左右）の長さ。円柱は y が軸になる。 */
    size: Vec3;
    /** パーツの中心の位置。 */
    pos: Vec3;
    /** x・y・z 軸まわりの回転（度）。 */
    rot?: Vec3;
    /** 下面に対する上面の比率。1 より小さいと上がすぼまる。 */
    taper?: number;
    /** 機体色に掛ける明るさ（0〜1）。省略時は 1。 */
    tone?: number;
}

/**
 * 機体モデル。
 *
 * 足元が原点、正面が +X、上が +Y、右手側が +Z。全高は 1。
 * 正面は heading 0 度の向きと同じである。
 */
export type MobileSuitModel = readonly ModelPart[];
