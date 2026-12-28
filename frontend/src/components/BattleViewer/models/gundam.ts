/* frontend/src/components/BattleViewer/models/gundam.ts */

import { JOINT_TONE, VISOR_TONE, WEAPON_TONE } from "./tones";
import type { MobileSuitModel, ModelPart } from "./types";

/** 角ばった片脚のパーツを返す。 */
function leg(part: "RIGHT_LEG" | "LEFT_LEG", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "box", size: [0.2, 0.06, 0.12], pos: [0.025, 0.03, side * 0.1], taper: 0.75, tone: 0.75 },
        { part, shape: "box", size: [0.15, 0.25, 0.14], pos: [0, 0.18, side * 0.098], taper: 0.72 },
        { part, shape: "box", size: [0.15, 0.07, 0.09], pos: [0.015, 0.32, side * 0.09] },
        { part, shape: "box", size: [0.11, 0.16, 0.1], pos: [0, 0.42, side * 0.08], tone: 0.85 },
    ];
}

/** 肩、上腕、背中から突き出る剣の柄のパーツを返す。 */
function shoulder(part: "RIGHT_ARM" | "LEFT_ARM", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "box", size: [0.16, 0.13, 0.14], pos: [0, 0.745, side * 0.205], taper: 0.9 },
        { part, shape: "box", size: [0.08, 0.14, 0.08], pos: [0, 0.63, side * 0.2], tone: JOINT_TONE },
        { part: "TORSO", shape: "cylinder", size: [0.04, 0.24, 0.04], pos: [-0.17, 0.86, side * 0.1], rot: [side * 25, 0, 0] },
    ];
}

const GUNDAM_PARTS: readonly ModelPart[] = [
    // 頭と角
    { part: "HEAD", shape: "box", size: [0.15, 0.14, 0.14], pos: [0, 0.88, 0], taper: 0.85 },
    { part: "HEAD", shape: "box", size: [0.03, 0.03, 0.1], pos: [0.066, 0.89, 0], tone: VISOR_TONE },
    { part: "HEAD", shape: "box", size: [0.06, 0.06, 0.04], pos: [0.02, 0.97, 0], tone: 0.75 },
    { part: "HEAD", shape: "box", size: [0.03, 0.17, 0.035], pos: [0.075, 0.955, 0.07], rot: [62, 0, 0], taper: 0.3 },
    { part: "HEAD", shape: "box", size: [0.03, 0.17, 0.035], pos: [0.075, 0.955, -0.07], rot: [-62, 0, 0], taper: 0.3 },

    // 胴
    { part: "TORSO", shape: "cylinder", size: [0.08, 0.05, 0.08], pos: [0, 0.8, 0], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.17, 0.2, 0.24], pos: [0, 0.695, 0], taper: 1.15 },
    { part: "TORSO", shape: "box", size: [0.03, 0.05, 0.07], pos: [0.09, 0.735, 0.07], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.03, 0.05, 0.07], pos: [0.09, 0.735, -0.07], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.12, 0.08, 0.15], pos: [0, 0.575, 0], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.18, 0.11, 0.25], pos: [0, 0.505, 0], taper: 0.7 },
    { part: "TORSO", shape: "box", size: [0.09, 0.19, 0.2], pos: [-0.13, 0.71, 0], tone: 0.7 },

    // 右腕とライフル
    ...shoulder("RIGHT_ARM", 1),
    { part: "RIGHT_ARM", shape: "box", size: [0.2, 0.09, 0.09], pos: [0.07, 0.55, 0.2] },
    { part: "RIGHT_ARM", shape: "box", size: [0.3, 0.08, 0.05], pos: [0.27, 0.56, 0.2], tone: WEAPON_TONE },
    { part: "RIGHT_ARM", shape: "cylinder", size: [0.035, 0.22, 0.035], pos: [0.52, 0.57, 0.2], rot: [0, 0, 90], tone: WEAPON_TONE },
    { part: "RIGHT_ARM", shape: "box", size: [0.09, 0.05, 0.04], pos: [0.25, 0.62, 0.2], tone: WEAPON_TONE },

    // 左腕と盾
    ...shoulder("LEFT_ARM", -1),
    { part: "LEFT_ARM", shape: "box", size: [0.1, 0.19, 0.1], pos: [0.01, 0.5, -0.2] },
    { part: "LEFT_ARM", shape: "box", size: [0.28, 0.32, 0.035], pos: [0.03, 0.63, -0.28], tone: 0.85 },
    { part: "LEFT_ARM", shape: "box", size: [0.198, 0.198, 0.034], pos: [0.03, 0.47, -0.28], rot: [0, 0, 45], tone: 0.85 },

    // 脚
    ...leg("RIGHT_LEG", 1),
    ...leg("LEFT_LEG", -1),
];

/** ガンダム。V 字の角、背中の柄 2 本、先の尖った盾、長いライフルで見分ける。 */
export const GUNDAM_MODEL: MobileSuitModel = { parts: GUNDAM_PARTS };
