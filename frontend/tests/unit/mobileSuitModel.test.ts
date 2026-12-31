import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
    buildPartGeometry,
    createModelSkeleton,
    getModelGeometry,
    getRootBones,
} from "@/components/BattleViewer/models/buildGeometry";
import { getPartPivot } from "@/components/BattleViewer/models/joints";
import { ACGUY_MODEL } from "@/components/BattleViewer/models/acguy";
import { DEFAULT_MODEL } from "@/components/BattleViewer/models/default";
import { DOM_MODEL } from "@/components/BattleViewer/models/dom";
import { GELGOOG_MODEL } from "@/components/BattleViewer/models/gelgoog";
import { GM_MODEL } from "@/components/BattleViewer/models/gm";
import { GM_SNIPER_CUSTOM_MODEL } from "@/components/BattleViewer/models/gm_sniper_custom";
import { GOUF_MODEL } from "@/components/BattleViewer/models/gouf";
import { GUNDAM_MODEL } from "@/components/BattleViewer/models/gundam";
import { GYAN_MODEL } from "@/components/BattleViewer/models/gyan";
import { resolveMobileSuitModel } from "@/components/BattleViewer/models";
import { Z_GOK_MODEL } from "@/components/BattleViewer/models/z_gok";
import { ZAKU_II_MODEL } from "@/components/BattleViewer/models/zaku_ii";
import type { MobileSuitModel } from "@/components/BattleViewer/models/types";
import { getModelHeight, MODEL_BASE_HEIGHT } from "@/components/BattleViewer/utils/modelScale";

const PART_NAMES = ["HEAD", "TORSO", "RIGHT_ARM", "LEFT_ARM", "RIGHT_LEG", "LEFT_LEG"] as const;
// 今の球体（32×32 分割）の三角形の数
const SPHERE_TRIANGLES = 1984;

/** 指定した部位（省略時は全体）を囲む箱を返す。 */
function boundsOf(model: MobileSuitModel, partName?: (typeof PART_NAMES)[number]): THREE.Box3 {
    const box = new THREE.Box3();
    model.parts
        .filter((part) => !partName || part.part === partName)
        .forEach((part) => {
            const geometry = buildPartGeometry(part);
            geometry.computeBoundingBox();
            box.union(geometry.boundingBox!);
        });
    return box;
}

/** 骨格を付けた機体を返す。 */
function skinnedMeshOf(model: MobileSuitModel): THREE.SkinnedMesh {
    const mesh = new THREE.SkinnedMesh(getModelGeometry(model));
    const skeleton = createModelSkeleton(model);
    mesh.add(...getRootBones(skeleton));
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.updateMatrixWorld(true);
    return mesh;
}

describe.each([
    ["gm", GM_MODEL],
    ["gm_sniper_custom", GM_SNIPER_CUSTOM_MODEL],
    ["dom", DOM_MODEL],
    ["zaku_ii", ZAKU_II_MODEL],
    ["gouf", GOUF_MODEL],
    ["gundam", GUNDAM_MODEL],
    ["gelgoog", GELGOOG_MODEL],
    ["acguy", ACGUY_MODEL],
    ["z_gok", Z_GOK_MODEL],
    ["gyan", GYAN_MODEL],
    ["default", DEFAULT_MODEL],
])("機体モデル %s", (_id, model) => {
    it("足元が 0、全高が 1 である", () => {
        const box = boundsOf(model);
        expect(box.min.y).toBeCloseTo(0, 5);
        expect(box.max.y).toBeCloseTo(1, 5);
    });

    it("6 部位がすべてある", () => {
        expect(new Set(model.parts.map((part) => part.part))).toEqual(new Set(PART_NAMES));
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

    it("骨を動かさなければ、元の形のままになる", () => {
        const mesh = skinnedMeshOf(model);
        const positions = mesh.geometry.getAttribute("position");
        for (let i = 0; i < positions.count; i++) {
            const original = new THREE.Vector3().fromBufferAttribute(positions, i);
            expect(mesh.getVertexPosition(i, new THREE.Vector3()).distanceTo(original)).toBeLessThan(1e-6);
        }
    });

    it("付け根が、部位の中かすぐそばにある", () => {
        PART_NAMES.forEach((part) => {
            const pivot = new THREE.Vector3(...getPartPivot(model, part));
            expect(boundsOf(model, part).distanceToPoint(pivot), part).toBeLessThan(0.02);
        });
    });
});

describe("createModelSkeleton", () => {
    it("骨を回すと、その部位だけが付け根を中心に回る", () => {
        const mesh = skinnedMeshOf(GM_MODEL);
        const arm = mesh.getObjectByName("RIGHT_ARM")!;
        const pivot = new THREE.Vector3(...getPartPivot(GM_MODEL, "RIGHT_ARM"));
        arm.rotation.z = Math.PI / 2;
        mesh.updateMatrixWorld(true);

        const positions = mesh.geometry.getAttribute("position");
        const skinIndex = mesh.geometry.getAttribute("skinIndex");
        for (let i = 0; i < positions.count; i++) {
            const original = new THREE.Vector3().fromBufferAttribute(positions, i);
            const isArm = skinIndex.getX(i) === PART_NAMES.indexOf("RIGHT_ARM");
            const expected = isArm
                ? original.clone().sub(pivot).applyAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2).add(pivot)
                : original;
            expect(mesh.getVertexPosition(i, new THREE.Vector3()).distanceTo(expected)).toBeLessThan(1e-6);
        }
    });

    it("胴を傾けると、頭と腕は付いてきて、脚は残る", () => {
        const mesh = skinnedMeshOf(GM_MODEL);
        const before = PART_NAMES.map((part) => mesh.getObjectByName(part)!.getWorldPosition(new THREE.Vector3()));
        mesh.getObjectByName("TORSO")!.rotation.z = -0.5;
        mesh.updateMatrixWorld(true);
        const moved = PART_NAMES.filter(
            (part, i) => mesh.getObjectByName(part)!.getWorldPosition(new THREE.Vector3()).distanceTo(before[i]) > 0.01,
        );
        expect(moved).toEqual(["HEAD", "RIGHT_ARM", "LEFT_ARM"]);
    });

    it("姿勢を分けられるよう、呼ぶたびに別の骨を作る", () => {
        expect(createModelSkeleton(GM_MODEL).bones[0]).not.toBe(createModelSkeleton(GM_MODEL).bones[0]);
    });

    it("パーツの無い部位があっても作れる", () => {
        const parts = GM_MODEL.parts.filter(({ part }) => part !== "LEFT_ARM");
        const mesh = skinnedMeshOf({ parts });
        expect(mesh.geometry.getAttribute("position").count).toBeLessThan(getModelGeometry(GM_MODEL).getAttribute("position").count);
        expect(mesh.getObjectByName("LEFT_ARM")).toBeDefined();
    });
});

describe("getPartPivot", () => {
    it("左の付け根は、右を左右反転した位置になる", () => {
        const model: MobileSuitModel = { parts: [], joints: { shoulder: [0.1, 0.7, 0.3] } };
        expect(getPartPivot(model, "RIGHT_ARM")).toEqual([0.1, 0.7, 0.3]);
        expect(getPartPivot(model, "LEFT_ARM")).toEqual([0.1, 0.7, -0.3]);
    });
});

describe("buildPartGeometry", () => {
    it("taper は上面だけをすぼめる", () => {
        const geometry = buildPartGeometry({ shape: "box", size: [2, 2, 2], pos: [0, 0, 0], taper: 0.5 });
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

    it.each([
        ["rick_dom", "Rick Dom", DOM_MODEL],
        ["acguy", "Acguy", ACGUY_MODEL],
        ["z_gok", "Z'Gok", Z_GOK_MODEL],
        ["gyan", "Gyan", GYAN_MODEL],
        ["gm_sniper_custom", "GM Sniper Custom", GM_SNIPER_CUSTOM_MODEL],
    ])("%s は、ID が無い NPC と同じ形になる", (masterId, name, model) => {
        expect(resolveMobileSuitModel({ name: `${name} (NPC)`, master_mobile_suit_id: masterId })).toBe(model);
        expect(resolveMobileSuitModel({ name: `${name} (NPC)`, master_mobile_suit_id: null })).toBe(model);
    });

    it("ID が無いときは、NPC の印を除いた名前で探す", () => {
        expect(resolveMobileSuitModel({ name: "Zaku II (NPC)" })).toBe(ZAKU_II_MODEL);
        expect(resolveMobileSuitModel({ name: "Rick Dom (NPC)", master_mobile_suit_id: null })).toBe(DOM_MODEL);
    });

    it("未登録の ID と名前は、既定の形にする", () => {
        expect(resolveMobileSuitModel({ name: "Zaku II", master_mobile_suit_id: "unknown" })).toBe(DEFAULT_MODEL);
        expect(resolveMobileSuitModel({ name: "Unknown (NPC)" })).toBe(DEFAULT_MODEL);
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
        expect(toPx(getModelHeight(87, FOV_DEG, { width: 730, height: 500 }), 87, 500)).toBeCloseTo(35);
        expect(toPx(getModelHeight(87, FOV_DEG, { width: 330, height: 300 }), 87, 300)).toBeCloseTo(22);
    });
});
