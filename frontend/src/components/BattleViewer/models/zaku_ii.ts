/* frontend/src/components/BattleViewer/models/zaku_ii.ts */

import { JOINT_TONE, WEAPON_TONE } from "./tones";
import type { MobileSuitModel, ModelPart } from "./types";
import { zakuHead, zakuLeg } from "./zakuFrame";

const ZAKU_II_PARTS: readonly ModelPart[] = [
    ...zakuHead(1),

    // 胴
    { part: "TORSO", shape: "box", size: [0.18, 0.2, 0.24], pos: [0, 0.7, 0], taper: 1.1 },
    { part: "TORSO", shape: "box", size: [0.12, 0.08, 0.16], pos: [0, 0.575, 0], tone: JOINT_TONE },
    { part: "TORSO", shape: "box", size: [0.2, 0.11, 0.27], pos: [0, 0.505, 0], taper: 0.7 },
    { part: "TORSO", shape: "box", size: [0.09, 0.17, 0.2], pos: [-0.13, 0.71, 0], tone: 0.7 },

    // 右腕、肩の盾、銃
    { part: "RIGHT_ARM", shape: "cylinder", size: [0.13, 0.13, 0.12], pos: [0, 0.735, 0.195] },
    { part: "RIGHT_ARM", shape: "box", size: [0.28, 0.32, 0.04], pos: [-0.01, 0.77, 0.3], rot: [12, 0, 0] },
    { part: "RIGHT_ARM", shape: "cylinder", size: [0.08, 0.13, 0.08], pos: [0, 0.62, 0.19], tone: JOINT_TONE },
    { part: "RIGHT_ARM", shape: "box", size: [0.2, 0.09, 0.09], pos: [0.07, 0.55, 0.19] },
    { part: "RIGHT_ARM", shape: "box", size: [0.26, 0.06, 0.045], pos: [0.27, 0.56, 0.19], tone: WEAPON_TONE },
    { part: "RIGHT_ARM", shape: "cylinder", size: [0.16, 0.045, 0.16], pos: [0.26, 0.61, 0.19], tone: JOINT_TONE },
    { part: "RIGHT_ARM", shape: "cylinder", size: [0.03, 0.12, 0.03], pos: [0.45, 0.565, 0.19], rot: [0, 0, 90], tone: WEAPON_TONE },

    // 左腕と肩のスパイク
    { part: "LEFT_ARM", shape: "cylinder", size: [0.18, 0.16, 0.17], pos: [0, 0.75, -0.22], taper: 0.8 },
    { part: "LEFT_ARM", shape: "cylinder", size: [0.06, 0.1, 0.06], pos: [0, 0.86, -0.24], rot: [-20, 0, 0], taper: 0.05 },
    { part: "LEFT_ARM", shape: "cylinder", size: [0.06, 0.1, 0.06], pos: [0.05, 0.78, -0.335], rot: [-80, 0, 0], taper: 0.05 },
    { part: "LEFT_ARM", shape: "cylinder", size: [0.06, 0.1, 0.06], pos: [-0.05, 0.78, -0.335], rot: [-80, 0, 0], taper: 0.05 },
    { part: "LEFT_ARM", shape: "cylinder", size: [0.08, 0.12, 0.08], pos: [0, 0.62, -0.21], tone: JOINT_TONE },
    { part: "LEFT_ARM", shape: "cylinder", size: [0.12, 0.2, 0.12], pos: [0.01, 0.48, -0.21], taper: 0.8 },

    // 脚
    ...zakuLeg("RIGHT_LEG", 1),
    ...zakuLeg("LEFT_LEG", -1),
];

/** ザクII。右肩の板状の盾、左肩のスパイク、円盤形の弾倉が付いた銃で見分ける。 */
export const ZAKU_II_MODEL: MobileSuitModel = { parts: ZAKU_II_PARTS };
