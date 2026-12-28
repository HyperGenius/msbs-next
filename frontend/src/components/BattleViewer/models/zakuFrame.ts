/* frontend/src/components/BattleViewer/models/zakuFrame.ts */

import { JOINT_TONE, VISOR_TONE } from "./tones";
import type { ModelPart } from "./types";

/** ザク系の片脚。丸いすねが裾へ広がる。 */
export function zakuLeg(part: "RIGHT_LEG" | "LEFT_LEG", side: 1 | -1): ModelPart[] {
    return [
        { part, shape: "box", size: [0.2, 0.06, 0.13], pos: [0.02, 0.03, side * 0.1], taper: 0.8, tone: 0.75 },
        { part, shape: "cylinder", size: [0.18, 0.24, 0.17], pos: [0, 0.17, side * 0.1], taper: 0.7 },
        { part, shape: "box", size: [0.13, 0.06, 0.1], pos: [0.015, 0.31, side * 0.09], tone: JOINT_TONE },
        { part, shape: "cylinder", size: [0.13, 0.17, 0.13], pos: [0, 0.41, side * 0.085] },
    ];
}

/** ザク系の頭。丸い頭に横一文字の溝があり、口元が前へ出る。 */
export function zakuHead(topY: number): ModelPart[] {
    return [
        { part: "HEAD", shape: "cylinder", size: [0.18, 0.11, 0.18], pos: [0, topY - 0.135, 0] },
        { part: "HEAD", shape: "cylinder", size: [0.18, 0.08, 0.18], pos: [0, topY - 0.04, 0], taper: 0.55 },
        { part: "HEAD", shape: "box", size: [0.06, 0.035, 0.15], pos: [0.065, topY - 0.095, 0], tone: VISOR_TONE },
        { part: "HEAD", shape: "box", size: [0.06, 0.06, 0.07], pos: [0.09, topY - 0.155, 0], tone: 0.75 },
    ];
}
