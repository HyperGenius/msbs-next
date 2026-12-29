/* frontend/src/components/BattleViewer/models/gelgoog.ts */

import { JOINT_TONE, VISOR_TONE } from "./tones";
import type { MobileSuitModel, ModelPart } from "./types";

/** 裾が広がる片脚のパーツを返す。 */
function leg(part: "RIGHT_LEG" | "LEFT_LEG", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "box", size: [0.2, 0.05, 0.14], pos: [0.02, 0.025, side * 0.12], tone: JOINT_TONE },
        { part, shape: "cylinder", size: [0.25, 0.27, 0.22], pos: [0, 0.18, side * 0.12], taper: 0.55 },
        { part, shape: "cylinder", size: [0.13, 0.16, 0.12], pos: [0, 0.38, side * 0.1], tone: 0.8 },
    ];
}

/** 丸い肩と、釣鐘形に広がる前腕のパーツを返す。 */
function bellArm(part: "RIGHT_ARM" | "LEFT_ARM", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "cylinder", size: [0.2, 0.16, 0.2], pos: [0, 0.75, side * 0.24], taper: 0.6 },
        { part, shape: "cylinder", size: [0.08, 0.08, 0.08], pos: [0, 0.65, side * 0.24], tone: JOINT_TONE },
        { part, shape: "cylinder", size: [0.2, 0.2, 0.18], pos: [0.02, 0.53, side * 0.24], taper: 0.45 },
    ];
}

const GELGOOG_PARTS: readonly ModelPart[] = [
    // 頭と鶏冠
    { part: "HEAD", shape: "cylinder", size: [0.18, 0.1, 0.17], pos: [0, 0.84, 0] },
    { part: "HEAD", shape: "cylinder", size: [0.18, 0.05, 0.17], pos: [0, 0.91, 0], taper: 0.5 },
    { part: "HEAD", shape: "box", size: [0.06, 0.03, 0.14], pos: [0.065, 0.855, 0], tone: VISOR_TONE },
    { part: "HEAD", shape: "box", size: [0.17, 0.12, 0.045], pos: [0, 0.94, 0], taper: 0.45 },

    // 胴
    { part: "TORSO", shape: "box", size: [0.2, 0.2, 0.26], pos: [0, 0.7, 0], taper: 1.1 },
    { part: "TORSO", shape: "box", size: [0.13, 0.07, 0.16], pos: [0, 0.575, 0], tone: JOINT_TONE },
    { part: "TORSO", shape: "cylinder", size: [0.36, 0.15, 0.38], pos: [0, 0.48, 0], taper: 0.5 },

    // 右腕
    ...bellArm("RIGHT_ARM", 1),

    // 左腕
    ...bellArm("LEFT_ARM", -1),

    // 脚
    ...leg("RIGHT_LEG", 1),
    ...leg("LEFT_LEG", -1),
];

/** ゲルググ。高い鶏冠、釣鐘形の腕と腰、背中の丸い盾で見分ける。 */
export const GELGOOG_MODEL: MobileSuitModel = {
    parts: GELGOOG_PARTS,
    joints: { neck: [0, 0.79, 0], shoulder: [0, 0.75, 0.24], hip: [0, 0.45, 0.1] },
    mounts: { rightHand: [0.06, 0.44, 0.24], leftHand: [0.06, 0.44, -0.24], back: [-0.25, 0.72, 0] },
    standardShield: { gearId: "gelgoogShield", part: "TORSO", pos: [-0.17, 0.68, 0] },
};
