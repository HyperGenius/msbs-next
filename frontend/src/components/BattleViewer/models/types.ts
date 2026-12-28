/* frontend/src/components/BattleViewer/models/types.ts */

import type { PartName } from "@/types/battle";

export type Vec3 = [number, number, number];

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

/** 部位を回す軸になる、付け根の位置。肩と股は右側の値で、左側は z を反転して使う。 */
export interface ModelJoints {
    neck: Vec3;
    shoulder: Vec3;
    hip: Vec3;
}

/**
 * 機体モデル。
 *
 * 足元が原点、正面が +X、上が +Y、右手側が +Z。全高は 1。
 * 正面は heading 0 度の向きと同じである。
 */
export interface MobileSuitModel {
    parts: readonly ModelPart[];
    /** 省略した付け根は、既定の位置（`DEFAULT_JOINTS`）になる。 */
    joints?: Partial<ModelJoints>;
}
