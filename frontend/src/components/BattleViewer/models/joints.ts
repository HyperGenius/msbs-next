/* frontend/src/components/BattleViewer/models/joints.ts */

import type { PartName } from "@/types/battle";
import type { MobileSuitModel, ModelJoints, Vec3 } from "./types";

const DEFAULT_JOINTS: ModelJoints = {
    neck: [0, 0.81, 0],
    shoulder: [0, 0.745, 0.2],
    hip: [0, 0.48, 0.08],
};

/** 省略された付け根を、既定の位置で補って返す。 */
export function getJoints(model: MobileSuitModel): ModelJoints {
    return { ...DEFAULT_JOINTS, ...model.joints };
}

/** 部位を回す軸の位置を返す。胴は左右の股の中央で回す。 */
export function getPartPivot(model: MobileSuitModel, part: PartName): Vec3 {
    const { neck, shoulder, hip } = getJoints(model);
    switch (part) {
        case "HEAD":
            return neck;
        case "TORSO":
            return [hip[0], hip[1], 0];
        case "RIGHT_ARM":
            return shoulder;
        case "LEFT_ARM":
            return [shoulder[0], shoulder[1], -shoulder[2]];
        case "RIGHT_LEG":
            return hip;
        case "LEFT_LEG":
            return [hip[0], hip[1], -hip[2]];
    }
}
