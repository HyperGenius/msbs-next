/* frontend/src/components/BattleViewer/models/z_gok.ts */

import { JOINT_TONE, VISOR_TONE } from "./tones";
import type { MobileSuitModel, ModelPart, Vec3 } from "./types";

/** 裾の広がる片脚のパーツを返す。 */
function leg(part: "RIGHT_LEG" | "LEFT_LEG", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "box", size: [0.25, 0.05, 0.16], pos: [0.03, 0.025, side * 0.12], tone: JOINT_TONE },
        { part, shape: "cylinder", size: [0.22, 0.22, 0.2], pos: [0, 0.16, side * 0.12], taper: 0.65 },
        { part, shape: "cylinder", size: [0.13, 0.16, 0.13], pos: [0, 0.34, side * 0.1], tone: 0.75 },
    ];
}

/** 大きく張り出す丸い肩と、細い上腕のパーツを返す。 */
function upperArm(part: "RIGHT_ARM" | "LEFT_ARM", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "cylinder", size: [0.27, 0.12, 0.25], pos: [0, 0.72, side * 0.31] },
        { part, shape: "cylinder", size: [0.27, 0.08, 0.25], pos: [0, 0.82, side * 0.31], taper: 0.5 },
        { part, shape: "cylinder", size: [0.09, 0.12, 0.09], pos: [0, 0.61, side * 0.31], tone: JOINT_TONE },
    ];
}

/** 開いた 3 本の爪を返す。center は爪の根元、isForward は前へ向ける腕か。 */
function claws(part: "RIGHT_ARM" | "LEFT_ARM", center: Vec3, isForward: boolean): ModelPart[] {
    const [x, y, z] = center;
    return [-1, 0, 1].map((i) => ({
        part,
        shape: "box",
        size: [0.055, 0.17, 0.045],
        pos: isForward ? [x + 0.07, y, z + i * 0.065] : [x, y - 0.07, z + i * 0.065],
        rot: isForward ? [0, -i * 15, -90] : [180 - i * 15, 0, 0],
        taper: 0.15,
        tone: 0.7,
    }));
}

const Z_GOK_PARTS: readonly ModelPart[] = [
    // 首が無く、上へとがる頭
    { part: "HEAD", shape: "cylinder", size: [0.27, 0.09, 0.27], pos: [0, 0.825, 0], taper: 0.92 },
    { part: "HEAD", shape: "cylinder", size: [0.248, 0.13, 0.248], pos: [0, 0.935, 0], taper: 0.3 },
    { part: "HEAD", shape: "box", size: [0.06, 0.035, 0.2], pos: [0.11, 0.83, 0], tone: VISOR_TONE },

    // 肩から腰へ絞る胴
    { part: "TORSO", shape: "cylinder", size: [0.22, 0.25, 0.25], pos: [0, 0.665, 0], taper: 1.5 },
    { part: "TORSO", shape: "cylinder", size: [0.27, 0.13, 0.31], pos: [0, 0.48, 0], taper: 0.75 },
    { part: "TORSO", shape: "box", size: [0.1, 0.18, 0.22], pos: [-0.17, 0.72, 0], tone: 0.7 },

    // 右腕
    ...upperArm("RIGHT_ARM", 1),
    { part: "RIGHT_ARM", shape: "cylinder", size: [0.13, 0.23, 0.13], pos: [0.09, 0.52, 0.31], rot: [0, 0, -90], taper: 1.45 },
    ...claws("RIGHT_ARM", [0.2, 0.52, 0.31], true),

    // 左腕
    ...upperArm("LEFT_ARM", -1),
    { part: "LEFT_ARM", shape: "cylinder", size: [0.19, 0.23, 0.19], pos: [0.01, 0.46, -0.31], taper: 0.65 },
    ...claws("LEFT_ARM", [0.01, 0.35, -0.31], false),

    // 脚
    ...leg("RIGHT_LEG", 1),
    ...leg("LEFT_LEG", -1),
];

/** ズゴック。上へとがる頭、大きく張り出す丸い肩、3 本の爪で見分ける。 */
export const Z_GOK_MODEL: MobileSuitModel = {
    parts: Z_GOK_PARTS,
    joints: { neck: [0, 0.79, 0], shoulder: [0, 0.74, 0.31], hip: [0, 0.42, 0.1] },
    mounts: { rightHand: [0.24, 0.52, 0.31], leftHand: [0.03, 0.3, -0.31], back: [-0.26, 0.72, 0] },
};
