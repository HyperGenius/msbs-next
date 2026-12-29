/* frontend/src/components/BattleViewer/models/default.ts */

import type { MobileSuitModel, ModelPart } from "./types";

/** 片腕と片脚のパーツを返す。 */
function limbs(arm: "RIGHT_ARM" | "LEFT_ARM", leg: "RIGHT_LEG" | "LEFT_LEG", side: 1 | -1): ModelPart[] {
    return [
        { part: arm, shape: "cylinder", size: [0.12, 0.38, 0.12], pos: [0.02, 0.6, side * 0.2], taper: 1.1 },
        { part: leg, shape: "cylinder", size: [0.14, 0.46, 0.14], pos: [0, 0.23, side * 0.09] },
    ];
}

const DEFAULT_PARTS: readonly ModelPart[] = [
    { part: "HEAD", shape: "cylinder", size: [0.16, 0.16, 0.16], pos: [0, 0.92, 0], taper: 0.8 },
    { part: "HEAD", shape: "box", size: [0.05, 0.05, 0.1], pos: [0.06, 0.92, 0], tone: 0.12 },
    { part: "TORSO", shape: "cylinder", size: [0.2, 0.38, 0.26], pos: [0, 0.64, 0], taper: 1.1 },
    { part: "TORSO", shape: "box", size: [0.09, 0.18, 0.16], pos: [-0.12, 0.7, 0], tone: 0.7 },
    ...limbs("RIGHT_ARM", "RIGHT_LEG", 1),
    ...limbs("LEFT_ARM", "LEFT_LEG", -1),
];

/** 形の用意が無い機体に使う、特徴の無い人型。前後が分かるよう、顔と背中だけを付ける。 */
export const DEFAULT_MODEL: MobileSuitModel = {
    parts: DEFAULT_PARTS,
    joints: { neck: [0, 0.84, 0], hip: [0, 0.45, 0.09] },
    mounts: { rightHand: [0.06, 0.42, 0.2], leftHand: [0.06, 0.42, -0.2] },
};
