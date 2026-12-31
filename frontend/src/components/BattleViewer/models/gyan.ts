/* frontend/src/components/BattleViewer/models/gyan.ts */

import { JOINT_TONE, VISOR_TONE } from "./tones";
import type { MobileSuitModel, ModelPart } from "./types";

/** 細い太ももと、膝当ての付いたすねのパーツを返す。 */
function leg(part: "RIGHT_LEG" | "LEFT_LEG", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "box", size: [0.21, 0.05, 0.11], pos: [0.03, 0.025, side * 0.09], taper: 0.7, tone: 0.75 },
        { part, shape: "cylinder", size: [0.15, 0.24, 0.14], pos: [0, 0.165, side * 0.09], taper: 0.7 },
        { part, shape: "box", size: [0.05, 0.1, 0.09], pos: [0.065, 0.3, side * 0.09], taper: 0.5 },
        { part, shape: "cylinder", size: [0.095, 0.16, 0.095], pos: [0, 0.36, side * 0.08], tone: JOINT_TONE },
    ];
}

/** 外へ広がる半球の肩当てと、細い上腕のパーツを返す。 */
function upperArm(part: "RIGHT_ARM" | "LEFT_ARM", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "cylinder", size: [0.23, 0.14, 0.21], pos: [0, 0.75, side * 0.22], rot: [side * 15, 0, 0], taper: 0.35 },
        { part, shape: "cylinder", size: [0.075, 0.13, 0.075], pos: [0, 0.63, side * 0.21], tone: JOINT_TONE },
    ];
}

const GYAN_PARTS: readonly ModelPart[] = [
    // 西洋の兜の形の頭と、前後に長い飾り
    { part: "HEAD", shape: "cylinder", size: [0.14, 0.12, 0.13], pos: [0, 0.84, 0] },
    { part: "HEAD", shape: "cylinder", size: [0.14, 0.04, 0.13], pos: [0, 0.92, 0], taper: 0.5 },
    { part: "HEAD", shape: "box", size: [0.05, 0.12, 0.05], pos: [0.065, 0.835, 0], taper: 0.6, tone: 0.75 },
    { part: "HEAD", shape: "box", size: [0.05, 0.02, 0.11], pos: [0.055, 0.86, 0], tone: VISOR_TONE },
    { part: "HEAD", shape: "box", size: [0.1, 0.13, 0.03], pos: [-0.03, 0.935, 0], taper: 1.9 },

    // 細い胴と、裾の広い腰の鎧
    { part: "TORSO", shape: "box", size: [0.15, 0.19, 0.2], pos: [0, 0.69, 0], taper: 1.25 },
    { part: "TORSO", shape: "cylinder", size: [0.1, 0.09, 0.12], pos: [0, 0.56, 0], tone: JOINT_TONE },
    { part: "TORSO", shape: "cylinder", size: [0.28, 0.14, 0.32], pos: [0, 0.465, 0], taper: 0.4 },
    { part: "TORSO", shape: "box", size: [0.07, 0.15, 0.14], pos: [-0.12, 0.7, 0], tone: 0.7 },

    // 右腕
    ...upperArm("RIGHT_ARM", 1),
    { part: "RIGHT_ARM", shape: "cylinder", size: [0.075, 0.2, 0.075], pos: [0.07, 0.56, 0.21], rot: [0, 0, -90], taper: 1.3 },

    // 左腕
    ...upperArm("LEFT_ARM", -1),
    { part: "LEFT_ARM", shape: "cylinder", size: [0.095, 0.2, 0.095], pos: [0.01, 0.48, -0.21], taper: 0.8 },

    // 脚
    ...leg("RIGHT_LEG", 1),
    ...leg("LEFT_LEG", -1),
];

/** ギャン。細い体、兜の飾り、左腕の大きな丸い盾で見分ける。 */
export const GYAN_MODEL: MobileSuitModel = {
    parts: GYAN_PARTS,
    joints: { neck: [0, 0.785, 0], shoulder: [0, 0.75, 0.22], hip: [0, 0.43, 0.08] },
    mounts: { rightHand: [0.15, 0.56, 0.21], leftHand: [0.04, 0.4, -0.21], back: [-0.2, 0.72, 0] },
    standardShield: { gearId: "gyanShield", part: "LEFT_ARM", pos: [0.05, 0.53, -0.3] },
};
