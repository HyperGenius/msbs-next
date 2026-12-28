import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildPartGeometry, getModelGeometry } from "@/components/BattleViewer/models/buildGeometry";
import { DOM_MODEL } from "@/components/BattleViewer/models/dom";
import { GM_MODEL } from "@/components/BattleViewer/models/gm";
import { GOUF_MODEL } from "@/components/BattleViewer/models/gouf";
import { ZAKU_II_MODEL } from "@/components/BattleViewer/models/zaku_ii";
import type { MobileSuitModel } from "@/components/BattleViewer/models/types";

const PART_NAMES = ["HEAD", "TORSO", "RIGHT_ARM", "LEFT_ARM", "RIGHT_LEG", "LEFT_LEG"] as const;
// 今の球体（32×32 分割）の三角形の数
const SPHERE_TRIANGLES = 1984;

/** 指定した部位（省略時は全体）を囲む箱を返す。 */
function boundsOf(model: MobileSuitModel, partName?: (typeof PART_NAMES)[number]): THREE.Box3 {
    const box = new THREE.Box3();
    model
        .filter((part) => !partName || part.part === partName)
        .forEach((part) => {
            const geometry = buildPartGeometry(part);
            geometry.computeBoundingBox();
            box.union(geometry.boundingBox!);
        });
    return box;
}

describe.each([
    ["gm", GM_MODEL],
    ["dom", DOM_MODEL],
    ["zaku_ii", ZAKU_II_MODEL],
    ["gouf", GOUF_MODEL],
])("機体モデル %s", (_id, model) => {
    it("足元が 0、全高が 1 である", () => {
        const box = boundsOf(model);
        expect(box.min.y).toBeCloseTo(0, 5);
        expect(box.max.y).toBeCloseTo(1, 5);
    });

    it("6 部位がすべてある", () => {
        expect(new Set(model.map((part) => part.part))).toEqual(new Set(PART_NAMES));
    });

    it("右の部位は +Z 側、左の部位は -Z 側にある", () => {
        expect(boundsOf(model, "RIGHT_ARM").min.z).toBeGreaterThan(0);
        expect(boundsOf(model, "RIGHT_LEG").min.z).toBeGreaterThan(0);
        expect(boundsOf(model, "LEFT_ARM").max.z).toBeLessThan(0);
        expect(boundsOf(model, "LEFT_LEG").max.z).toBeLessThan(0);
    });

    it("三角形の数が、今の球体より少ない", () => {
        expect(getModelGeometry(model).getAttribute("position").count / 3).toBeLessThan(SPHERE_TRIANGLES);
    });

    it("同じ機体には同じジオメトリを返す", () => {
        expect(getModelGeometry(model)).toBe(getModelGeometry(model));
    });
});

describe("buildPartGeometry", () => {
    it("taper は上面だけをすぼめる", () => {
        const geometry = buildPartGeometry({ part: "TORSO", shape: "box", size: [2, 2, 2], pos: [0, 0, 0], taper: 0.5 });
        const positions = geometry.getAttribute("position");
        for (let i = 0; i < positions.count; i++) {
            expect(Math.abs(positions.getX(i))).toBeCloseTo(positions.getY(i) > 0 ? 0.5 : 1, 5);
        }
    });
});
