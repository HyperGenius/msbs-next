import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildPartGeometry, getModelGeometry } from "@/components/BattleViewer/models/buildGeometry";
import { DEFAULT_MODEL } from "@/components/BattleViewer/models/default";
import { DOM_MODEL } from "@/components/BattleViewer/models/dom";
import { GELGOOG_MODEL } from "@/components/BattleViewer/models/gelgoog";
import { GM_MODEL } from "@/components/BattleViewer/models/gm";
import { GOUF_MODEL } from "@/components/BattleViewer/models/gouf";
import { GUNDAM_MODEL } from "@/components/BattleViewer/models/gundam";
import { resolveMobileSuitModel } from "@/components/BattleViewer/models";
import { ZAKU_II_MODEL } from "@/components/BattleViewer/models/zaku_ii";
import type { MobileSuitModel } from "@/components/BattleViewer/models/types";
import { getModelHeight, MODEL_BASE_HEIGHT } from "@/components/BattleViewer/utils/modelScale";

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
    ["gundam", GUNDAM_MODEL],
    ["gelgoog", GELGOOG_MODEL],
    ["default", DEFAULT_MODEL],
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

describe("resolveMobileSuitModel", () => {
    it("機体マスターの ID を、名前より優先する", () => {
        expect(resolveMobileSuitModel({ name: "Zaku II", master_mobile_suit_id: "dom" })).toBe(DOM_MODEL);
    });

    it("練習機は元の機体の形にする", () => {
        expect(resolveMobileSuitModel({ name: "x", master_mobile_suit_id: "gm_trainer" })).toBe(GM_MODEL);
        expect(resolveMobileSuitModel({ name: "x", master_mobile_suit_id: "zaku_ii_trainer" })).toBe(ZAKU_II_MODEL);
    });

    it("ID が無いときは、NPC の印を除いた名前で探す", () => {
        expect(resolveMobileSuitModel({ name: "Zaku II (NPC)" })).toBe(ZAKU_II_MODEL);
        expect(resolveMobileSuitModel({ name: "Rick Dom (NPC)", master_mobile_suit_id: null })).toBe(DOM_MODEL);
    });

    it("未登録の ID と名前は、既定の形にする", () => {
        expect(resolveMobileSuitModel({ name: "Zaku II", master_mobile_suit_id: "unknown" })).toBe(DEFAULT_MODEL);
        expect(resolveMobileSuitModel({ name: "Acguy (NPC)" })).toBe(DEFAULT_MODEL);
        expect(resolveMobileSuitModel({ name: "constructor" })).toBe(DEFAULT_MODEL);
    });
});

describe("getModelHeight", () => {
    const FOV_DEG = 60;
    const toPx = (height: number, distance: number, viewerHeight: number) =>
        (height / (2 * distance * Math.tan(Math.PI / 6))) * viewerHeight;

    it("近くでは基準の高さのままにする", () => {
        expect(getModelHeight(30, FOV_DEG, { width: 730, height: 500 })).toBe(MODEL_BASE_HEIGHT);
    });

    it("離れても、画面上で最小の高さを保つ", () => {
        expect(toPx(getModelHeight(87, FOV_DEG, { width: 730, height: 500 }), 87, 500)).toBeCloseTo(44);
        expect(toPx(getModelHeight(87, FOV_DEG, { width: 330, height: 300 }), 87, 300)).toBeCloseTo(28);
    });
});
