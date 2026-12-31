/* frontend/src/components/BattleViewer/models/acguy.ts */

import { JOINT_TONE, VISOR_TONE } from "./tones";
import type { MobileSuitModel, ModelPart } from "./types";

/** 短く太い片脚のパーツを返す。 */
function leg(part: "RIGHT_LEG" | "LEFT_LEG", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "box", size: [0.24, 0.06, 0.17], pos: [0.03, 0.03, side * 0.13], taper: 0.8, tone: 0.75 },
        { part, shape: "cylinder", size: [0.2, 0.18, 0.19], pos: [0, 0.15, side * 0.13], taper: 0.8 },
        { part, shape: "cylinder", size: [0.14, 0.12, 0.14], pos: [0, 0.29, side * 0.12], tone: JOINT_TONE },
    ];
}

/** 丸い肩と、蛇腹の上腕のパーツを返す。 */
function upperArm(part: "RIGHT_ARM" | "LEFT_ARM", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "cylinder", size: [0.17, 0.15, 0.15], pos: [0, 0.7, side * 0.28], taper: 0.7 },
        { part, shape: "cylinder", size: [0.1, 0.16, 0.1], pos: [0, 0.56, side * 0.29], tone: JOINT_TONE },
    ];
}

const ACGUY_PARTS: readonly ModelPart[] = [
    // 胴と同じ幅の丸い頭
    { part: "HEAD", shape: "cylinder", size: [0.36, 0.1, 0.4], pos: [0, 0.84, 0], taper: 0.95 },
    { part: "HEAD", shape: "cylinder", size: [0.342, 0.11, 0.38], pos: [0, 0.945, 0], taper: 0.5 },
    { part: "HEAD", shape: "box", size: [0.06, 0.04, 0.26], pos: [0.155, 0.845, 0], tone: VISOR_TONE },

    // くびれの無い胴
    { part: "TORSO", shape: "cylinder", size: [0.38, 0.28, 0.42], pos: [0, 0.65, 0], taper: 0.95 },
    { part: "TORSO", shape: "cylinder", size: [0.27, 0.16, 0.32], pos: [0, 0.43, 0], taper: 1.35, tone: 0.8 },

    // 右腕
    ...upperArm("RIGHT_ARM", 1),
    { part: "RIGHT_ARM", shape: "cylinder", size: [0.14, 0.22, 0.14], pos: [0.09, 0.47, 0.29], rot: [0, 0, -90], taper: 1.1 },
    { part: "RIGHT_ARM", shape: "cylinder", size: [0.13, 0.1, 0.13], pos: [0.25, 0.47, 0.29], rot: [0, 0, -90], taper: 0.2, tone: 0.7 },

    // 左腕
    ...upperArm("LEFT_ARM", -1),
    { part: "LEFT_ARM", shape: "cylinder", size: [0.15, 0.22, 0.15], pos: [0.01, 0.39, -0.29], taper: 0.85 },
    { part: "LEFT_ARM", shape: "cylinder", size: [0.03, 0.1, 0.03], pos: [0.01, 0.235, -0.29], taper: 4.3, tone: 0.7 },

    // 脚
    ...leg("RIGHT_LEG", 1),
    ...leg("LEFT_LEG", -1),
];

/** アッガイ。頭と胴がつながった丸い体、短い脚、長い腕で見分ける。 */
export const ACGUY_MODEL: MobileSuitModel = {
    parts: ACGUY_PARTS,
    joints: { neck: [0, 0.79, 0], shoulder: [0, 0.7, 0.28], hip: [0, 0.35, 0.12] },
    mounts: { rightHand: [0.24, 0.47, 0.29], leftHand: [0.03, 0.25, -0.29], back: [-0.24, 0.68, 0] },
};
