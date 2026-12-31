/* frontend/src/components/BattleViewer/models/gm_sniper_custom.ts */

import { JOINT_TONE, VISOR_TONE } from "./tones";
import type { MobileSuitModel, ModelPart } from "./types";

/** 片脚のパーツを返す。ふくらはぎの補助推進器で、下が太い輪郭にする。 */
function leg(part: "RIGHT_LEG" | "LEFT_LEG", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "box", size: [0.2, 0.06, 0.12], pos: [0.025, 0.03, side * 0.1], taper: 0.8, tone: 0.75 },
        { part, shape: "box", size: [0.15, 0.24, 0.14], pos: [0, 0.175, side * 0.098], taper: 0.75 },
        { part, shape: "box", size: [0.09, 0.2, 0.12], pos: [-0.1, 0.19, side * 0.1], taper: 0.7, tone: 0.7 },
        { part, shape: "box", size: [0.13, 0.06, 0.09], pos: [0.01, 0.31, side * 0.086], tone: JOINT_TONE },
        { part, shape: "box", size: [0.11, 0.16, 0.1], pos: [0, 0.4, side * 0.078] },
    ];
}

/** 肩・上腕・前腕のパーツを返す。 */
function arm(part: "RIGHT_ARM" | "LEFT_ARM", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "box", size: [0.17, 0.12, 0.15], pos: [0, 0.725, side * 0.215], taper: 0.8 },
        { part, shape: "box", size: [0.08, 0.14, 0.08], pos: [0, 0.61, side * 0.205], tone: JOINT_TONE },
    ];
}

const GM_SNIPER_CUSTOM_PARTS: readonly ModelPart[] = [
    // 頭。前へ張り出すひさしと、片側に立つ照準センサー
    { part: "HEAD", shape: "box", size: [0.15, 0.13, 0.14], pos: [0, 0.845, 0], taper: 0.85 },
    { part: "HEAD", shape: "box", size: [0.03, 0.04, 0.12], pos: [0.072, 0.84, 0], tone: VISOR_TONE },
    { part: "HEAD", shape: "box", size: [0.13, 0.035, 0.16], pos: [0.075, 0.9, 0] },
    { part: "HEAD", shape: "box", size: [0.05, 0.11, 0.035], pos: [-0.02, 0.945, 0.075], tone: 0.8 },

    // 胴
    { part: "TORSO", shape: "cylinder", size: [0.08, 0.06, 0.08], pos: [0, 0.77, 0], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.18, 0.2, 0.25], pos: [0, 0.67, 0], taper: 1.12 },
    { part: "TORSO", shape: "box", size: [0.03, 0.05, 0.14], pos: [0.095, 0.71, 0], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.11, 0.08, 0.15], pos: [0, 0.55, 0], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.17, 0.1, 0.24], pos: [0, 0.485, 0], taper: 0.75 },

    // 背部。左右へ張り出す推進器で、ジムより奥行きを出す
    { part: "TORSO", shape: "box", size: [0.12, 0.18, 0.18], pos: [-0.14, 0.7, 0], tone: 0.7 },
    { part: "TORSO", shape: "box", size: [0.12, 0.26, 0.08], pos: [-0.22, 0.68, 0.13], rot: [0, 0, -20], taper: 0.6, tone: 0.8 },
    { part: "TORSO", shape: "box", size: [0.12, 0.26, 0.08], pos: [-0.22, 0.68, -0.13], rot: [0, 0, -20], taper: 0.6, tone: 0.8 },

    // 右腕
    ...arm("RIGHT_ARM", 1),
    { part: "RIGHT_ARM", shape: "box", size: [0.2, 0.09, 0.09], pos: [0.07, 0.53, 0.205] },

    // 左腕
    ...arm("LEFT_ARM", -1),
    { part: "LEFT_ARM", shape: "box", size: [0.1, 0.18, 0.1], pos: [0.01, 0.49, -0.205] },

    // 脚
    ...leg("RIGHT_LEG", 1),
    ...leg("LEFT_LEG", -1),
];

/** ジムスナイパーカスタム。盾が無く、頭のひさしとセンサー、張り出した背部とふくらはぎでジムと見分ける。 */
export const GM_SNIPER_CUSTOM_MODEL: MobileSuitModel = {
    parts: GM_SNIPER_CUSTOM_PARTS,
    joints: { neck: [0, 0.78, 0], shoulder: [0, 0.725, 0.205] },
    mounts: { rightHand: [0.15, 0.53, 0.205], leftHand: [0.04, 0.4, -0.205], back: [-0.27, 0.7, 0] },
};
