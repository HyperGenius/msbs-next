/* frontend/src/components/BattleViewer/models/gm.ts */

import { JOINT_TONE, VISOR_TONE, WEAPON_TONE } from "./tones";
import type { MobileSuitModel, ModelPart } from "./types";

/** 片脚のパーツを返す。 */
function leg(part: "RIGHT_LEG" | "LEFT_LEG", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "box", size: [0.19, 0.06, 0.11], pos: [0.025, 0.03, side * 0.09], taper: 0.8, tone: 0.75 },
        { part, shape: "box", size: [0.14, 0.24, 0.13], pos: [0, 0.175, side * 0.088], taper: 0.75 },
        { part, shape: "box", size: [0.13, 0.06, 0.09], pos: [0.01, 0.31, side * 0.082], tone: JOINT_TONE },
        { part, shape: "box", size: [0.11, 0.18, 0.1], pos: [0, 0.41, side * 0.075] },
    ];
}

/** 肩と上腕のパーツを返す。 */
function upperArm(part: "RIGHT_ARM" | "LEFT_ARM", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "box", size: [0.15, 0.13, 0.13], pos: [0, 0.745, side * 0.2] },
        { part, shape: "box", size: [0.08, 0.14, 0.08], pos: [0, 0.63, side * 0.2], tone: JOINT_TONE },
    ];
}

const GM_PARTS: readonly ModelPart[] = [
    // 頭
    { part: "HEAD", shape: "box", size: [0.16, 0.15, 0.15], pos: [0, 0.89, 0], taper: 0.88 },
    { part: "HEAD", shape: "box", size: [0.03, 0.05, 0.125], pos: [0.068, 0.9, 0], tone: VISOR_TONE },
    { part: "HEAD", shape: "box", size: [0.13, 0.05, 0.04], pos: [0, 0.975, 0], taper: 0.85 },

    // 胴
    { part: "TORSO", shape: "cylinder", size: [0.08, 0.06, 0.08], pos: [0, 0.8, 0], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.17, 0.2, 0.24], pos: [0, 0.695, 0], taper: 1.12 },
    { part: "TORSO", shape: "box", size: [0.03, 0.05, 0.06], pos: [0.085, 0.735, 0.065], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.03, 0.05, 0.06], pos: [0.085, 0.735, -0.065], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.11, 0.08, 0.15], pos: [0, 0.575, 0], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.17, 0.1, 0.24], pos: [0, 0.505, 0], taper: 0.75 },
    { part: "TORSO", shape: "box", size: [0.09, 0.18, 0.18], pos: [-0.125, 0.71, 0], tone: 0.7 },
    { part: "TORSO", shape: "cylinder", size: [0.025, 0.17, 0.025], pos: [-0.14, 0.84, 0.065], rot: [0, 0, 12] },

    // 右腕とライフル
    ...upperArm("RIGHT_ARM", 1),
    { part: "RIGHT_ARM", shape: "box", size: [0.2, 0.09, 0.09], pos: [0.07, 0.55, 0.2] },
    { part: "RIGHT_ARM", shape: "box", size: [0.24, 0.08, 0.045], pos: [0.25, 0.56, 0.2], tone: WEAPON_TONE },
    { part: "RIGHT_ARM", shape: "cylinder", size: [0.03, 0.14, 0.03], pos: [0.43, 0.57, 0.2], rot: [0, 0, 90], tone: WEAPON_TONE },
    { part: "RIGHT_ARM", shape: "box", size: [0.07, 0.03, 0.03], pos: [0.23, 0.61, 0.2], tone: WEAPON_TONE },

    // 左腕と盾
    ...upperArm("LEFT_ARM", -1),
    { part: "LEFT_ARM", shape: "box", size: [0.1, 0.19, 0.1], pos: [0.01, 0.5, -0.2] },
    { part: "LEFT_ARM", shape: "box", size: [0.32, 0.42, 0.035], pos: [0.03, 0.57, -0.27], tone: 0.85 },
    { part: "LEFT_ARM", shape: "box", size: [0.18, 0.13, 0.035], pos: [0.03, 0.3, -0.27], taper: 1.78, tone: 0.85 },

    // 脚
    ...leg("RIGHT_LEG", 1),
    ...leg("LEFT_LEG", -1),
];

/** GM。四角い頭と肩、横長のバイザー、縦長の盾で見分ける。 */
export const GM_MODEL: MobileSuitModel = { parts: GM_PARTS };
