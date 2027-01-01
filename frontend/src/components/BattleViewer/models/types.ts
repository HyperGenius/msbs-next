/* frontend/src/components/BattleViewer/models/types.ts */

import type { PartName } from "@/types/battle";
import type { GearId } from "./gear";

export type Vec3 = [number, number, number];

/** 形を組み立てる箱または円柱 1 個。 */
export interface ShapePart {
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
    /** ビームの刃か。ガレージなどの静止画では描かない。 */
    isBeam?: boolean;
}

/** 機体を組み立てるパーツ 1 個。 */
export interface ModelPart extends ShapePart {
    /** 属する部位。手に持つ武器と盾は含めない。 */
    part: PartName;
}

/** 武器または盾の形。 */
export interface GearModel {
    parts: readonly ShapePart[];
    /** 射線の始点。盾には無い。 */
    muzzle?: Vec3;
    /** 手に持つときに、先を上げる角度（度）。 */
    handTiltDeg?: number;
    /** 肩に担ぐ武器か。 */
    isShouldered?: boolean;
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
    /** 地上でも歩かず、滑って移動する機体か。 */
    isHover?: boolean;
    /** 省略した付け根は、既定の位置（`DEFAULT_JOINTS`）になる。 */
    joints?: Partial<ModelJoints>;
    /** 武器の取り付け位置。手は握る位置、背中は武器の中心。省略すると肩の位置から決まる。 */
    mounts?: Partial<Record<"rightHand" | "leftHand" | "back", Vec3>>;
    /** 標準で持つ盾。盾の装備データができたら、それを優先する。 */
    standardShield?: { gearId: GearId; part: PartName; pos: Vec3 };
}
