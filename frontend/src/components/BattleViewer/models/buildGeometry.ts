/* frontend/src/components/BattleViewer/models/buildGeometry.ts */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PartName } from "@/types/battle";
import type { MobileSuitModel, ModelJoints, ModelPart, Vec3 } from "./types";

const CYLINDER_SEGMENTS = 8;

// 骨の並び順。頂点の skinIndex はこの順番を指す。
const PART_NAMES: readonly PartName[] = ["HEAD", "TORSO", "RIGHT_ARM", "LEFT_ARM", "RIGHT_LEG", "LEFT_LEG"];

const DEFAULT_JOINTS: ModelJoints = {
    neck: [0, 0.81, 0],
    shoulder: [0, 0.745, 0.2],
    hip: [0, 0.48, 0.08],
};

/** パーツ 1 個のジオメトリを、機体の座標に置いて返す。 */
export function buildPartGeometry(part: ModelPart): THREE.BufferGeometry {
    const base =
        part.shape === "box"
            ? new THREE.BoxGeometry(1, 1, 1)
            : new THREE.CylinderGeometry(0.5, 0.5, 1, CYLINDER_SEGMENTS);
    // 面ごとに頂点を分ける。共有したままだと、法線が平均されて角が丸く見える。
    const geometry = base.toNonIndexed();
    base.dispose();

    const positions = geometry.getAttribute("position");
    const taper = part.taper ?? 1;
    for (let i = 0; i < positions.count; i++) {
        if (positions.getY(i) <= 0) continue;
        positions.setX(i, positions.getX(i) * taper);
        positions.setZ(i, positions.getZ(i) * taper);
    }

    const [rx, ry, rz] = (part.rot ?? [0, 0, 0]).map(THREE.MathUtils.degToRad);
    geometry.applyMatrix4(
        new THREE.Matrix4().compose(
            new THREE.Vector3(...part.pos),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
            new THREE.Vector3(...part.size),
        ),
    );
    geometry.computeVertexNormals();
    geometry.deleteAttribute("uv");

    const colors = new Float32Array(positions.count * 3).fill(part.tone ?? 1);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geometry;
}

/** 部位を回す軸の位置を返す。胴は左右の股の中央で回す。 */
export function getPartPivot(model: MobileSuitModel, part: PartName): Vec3 {
    const { neck, shoulder, hip } = { ...DEFAULT_JOINTS, ...model.joints };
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

/** 全頂点を、部位の骨 1 本だけに従わせる。 */
function bindToPart(geometry: THREE.BufferGeometry, part: PartName) {
    const count = geometry.getAttribute("position").count;
    const indices = new Uint16Array(count * 4);
    const weights = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
        indices[i * 4] = PART_NAMES.indexOf(part);
        weights[i * 4] = 1;
    }
    geometry.setAttribute("skinIndex", new THREE.BufferAttribute(indices, 4));
    geometry.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));
}

const cache = new WeakMap<MobileSuitModel, THREE.BufferGeometry>();

/**
 * 全パーツを 1 つに結合したジオメトリを返す。
 *
 * 部位ごとに mesh を分けると描画回数が増えて遅くなる。
 * 1 機を 1 回で描いたまま部位を動かせるよう、頂点を部位の骨に割り当てる。
 * 同じ機体には同じものを返す。
 */
export function getModelGeometry(model: MobileSuitModel): THREE.BufferGeometry {
    const cached = cache.get(model);
    if (cached) return cached;

    const pieces = model.parts.map((piece) => {
        const geometry = buildPartGeometry(piece);
        bindToPart(geometry, piece.part);
        return geometry;
    });
    const merged = mergeGeometries(pieces);
    pieces.forEach((piece) => piece.dispose());
    cache.set(model, merged);
    return merged;
}

/**
 * 部位の骨を持つ骨格を作る。骨は部位の名前を `name` に持ち、付け根に置く。
 *
 * 姿勢は機体ごとに違うため、共有せず 1 機に 1 つ作る。
 */
export function createModelSkeleton(model: MobileSuitModel): THREE.Skeleton {
    const bones = PART_NAMES.map((part) => {
        const bone = new THREE.Bone();
        bone.name = part;
        bone.position.set(...getPartPivot(model, part));
        return bone;
    });
    const inverses = bones.map(({ position }) => new THREE.Matrix4().makeTranslation(position.clone().negate()));
    return new THREE.Skeleton(bones, inverses);
}
