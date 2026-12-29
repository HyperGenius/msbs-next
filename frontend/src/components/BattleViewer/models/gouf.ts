/* frontend/src/components/BattleViewer/models/gouf.ts */

import { JOINT_TONE } from "./tones";
import type { MobileSuitModel, ModelPart } from "./types";
import { zakuHead, zakuLeg } from "./zakuFrame";

/** 肩当て、反り上がる大きなスパイク、上腕のパーツを返す。 */
function spikedShoulder(part: "RIGHT_ARM" | "LEFT_ARM", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "cylinder", size: [0.21, 0.15, 0.19], pos: [0, 0.74, side * 0.23], taper: 0.85 },
        { part, shape: "cylinder", size: [0.12, 0.13, 0.12], pos: [0, 0.81, side * 0.33], rot: [side * 65, 0, 0], taper: 0.6 },
        { part, shape: "cylinder", size: [0.075, 0.15, 0.075], pos: [0, 0.9, side * 0.415], rot: [side * 25, 0, 0], taper: 0.05 },
        { part, shape: "cylinder", size: [0.08, 0.12, 0.08], pos: [0, 0.62, side * 0.22], tone: JOINT_TONE },
    ];
}

const GOUF_PARTS: readonly ModelPart[] = [
    // 頭と角
    ...zakuHead(0.94),
    { part: "HEAD", shape: "cylinder", size: [0.035, 0.12, 0.035], pos: [0.02, 0.94, 0], taper: 0.1 },

    // 胴
    { part: "TORSO", shape: "box", size: [0.19, 0.2, 0.25], pos: [0, 0.68, 0], taper: 1.15 },
    { part: "TORSO", shape: "box", size: [0.12, 0.08, 0.16], pos: [0, 0.565, 0], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.21, 0.11, 0.28], pos: [0, 0.5, 0], taper: 0.65 },
    { part: "TORSO", shape: "box", size: [0.08, 0.16, 0.18], pos: [-0.13, 0.69, 0], tone: 0.7 },

    // 右腕と剣
    ...spikedShoulder("RIGHT_ARM", 1),
    { part: "RIGHT_ARM", shape: "box", size: [0.2, 0.1, 0.1], pos: [0.07, 0.56, 0.22] },
    { part: "RIGHT_ARM", shape: "box", size: [0.05, 0.14, 0.05], pos: [0.18, 0.56, 0.22], rot: [0, 0, -50], tone: JOINT_TONE },
    { part: "RIGHT_ARM", shape: "box", size: [0.08, 0.56, 0.03], pos: [0.44, 0.78, 0.22], rot: [0, 0, -50], taper: 0.5 },

    // 左腕と盾
    ...spikedShoulder("LEFT_ARM", -1),
    { part: "LEFT_ARM", shape: "box", size: [0.1, 0.19, 0.1], pos: [0.01, 0.48, -0.22] },
    { part: "LEFT_ARM", shape: "cylinder", size: [0.26, 0.04, 0.36], pos: [0.03, 0.49, -0.3], rot: [90, 0, 0], tone: 0.85 },

    // 脚
    ...zakuLeg("RIGHT_LEG", 1),
    ...zakuLeg("LEFT_LEG", -1),
];

/** グフ。両肩の反り上がるスパイク、前へ構えた長剣、丸い盾で見分ける。 */
export const GOUF_MODEL: MobileSuitModel = { parts: GOUF_PARTS, joints: { neck: [0, 0.75, 0], shoulder: [0, 0.74, 0.23] } };
