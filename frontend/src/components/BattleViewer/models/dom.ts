/* frontend/src/components/BattleViewer/models/dom.ts */

import { JOINT_TONE, VISOR_TONE, WEAPON_TONE } from "./tones";
import type { MobileSuitModel, ModelPart } from "./types";

/** 裾の広い片脚のパーツを返す。 */
function leg(part: "RIGHT_LEG" | "LEFT_LEG", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "cylinder", size: [0.31, 0.04, 0.28], pos: [0, 0.02, side * 0.175], tone: JOINT_TONE },
        { part, shape: "cylinder", size: [0.39, 0.3, 0.34], pos: [0, 0.18, side * 0.175], taper: 0.45 },
        { part, shape: "box", size: [0.13, 0.14, 0.12], pos: [0, 0.38, side * 0.13], tone: 0.75 },
    ];
}

/** 丸い肩と上腕のパーツを返す。 */
function upperArm(part: "RIGHT_ARM" | "LEFT_ARM", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "cylinder", size: [0.21, 0.17, 0.2], pos: [0, 0.74, side * 0.25], taper: 0.7 },
        { part, shape: "box", size: [0.09, 0.12, 0.09], pos: [0, 0.61, side * 0.25], tone: JOINT_TONE },
    ];
}

const DOM_PARTS: readonly ModelPart[] = [
    // 頭
    { part: "HEAD", shape: "cylinder", size: [0.2, 0.15, 0.2], pos: [0, 0.865, 0], taper: 0.8 },
    { part: "HEAD", shape: "cylinder", size: [0.16, 0.06, 0.16], pos: [0, 0.97, 0], taper: 0.5 },
    { part: "HEAD", shape: "box", size: [0.05, 0.035, 0.14], pos: [0.075, 0.885, 0], tone: VISOR_TONE },
    { part: "HEAD", shape: "box", size: [0.05, 0.11, 0.03], pos: [0.075, 0.895, 0], tone: VISOR_TONE },

    // 胴
    { part: "TORSO", shape: "box", size: [0.24, 0.23, 0.3], pos: [0, 0.69, 0], taper: 1.1 },
    { part: "TORSO", shape: "box", size: [0.03, 0.05, 0.07], pos: [0.125, 0.74, -0.07], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.17, 0.08, 0.2], pos: [0, 0.56, 0], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.31, 0.16, 0.38], pos: [0, 0.46, 0], taper: 0.65 },
    { part: "TORSO", shape: "box", size: [0.1, 0.2, 0.22], pos: [-0.16, 0.7, 0], tone: 0.7 },
    { part: "TORSO", shape: "cylinder", size: [0.03, 0.5, 0.03], pos: [-0.22, 0.7, 0], rot: [35, 0, 0], tone: WEAPON_TONE },

    // 右腕と大砲
    ...upperArm("RIGHT_ARM", 1),
    { part: "RIGHT_ARM", shape: "box", size: [0.12, 0.24, 0.12], pos: [0.11, 0.68, 0.25], rot: [0, 0, -25] },
    { part: "RIGHT_ARM", shape: "cylinder", size: [0.1, 0.8, 0.1], pos: [0.12, 0.88, 0.25], rot: [0, 0, 90], tone: WEAPON_TONE },
    { part: "RIGHT_ARM", shape: "cylinder", size: [0.14, 0.09, 0.14], pos: [0.52, 0.88, 0.25], rot: [0, 0, 90], tone: JOINT_TONE },

    // 左腕
    ...upperArm("LEFT_ARM", -1),
    { part: "LEFT_ARM", shape: "cylinder", size: [0.15, 0.2, 0.15], pos: [0.01, 0.48, -0.25], taper: 0.75 },
    { part: "LEFT_ARM", shape: "box", size: [0.07, 0.06, 0.07], pos: [0.01, 0.36, -0.25], tone: JOINT_TONE },

    // 脚
    ...leg("RIGHT_LEG", 1),
    ...leg("LEFT_LEG", -1),
];

/** ドム。裾の広い脚、太い胴、肩に担いだ大砲で見分ける。 */
export const DOM_MODEL: MobileSuitModel = { parts: DOM_PARTS, joints: { neck: [0, 0.79, 0], shoulder: [0, 0.74, 0.25], hip: [0, 0.44, 0.13] } };
