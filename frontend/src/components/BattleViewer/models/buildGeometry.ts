/* frontend/src/components/BattleViewer/models/buildGeometry.ts */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { MobileSuitModel, ModelPart } from "./types";

const CYLINDER_SEGMENTS = 8;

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

const cache = new WeakMap<MobileSuitModel, THREE.BufferGeometry>();

/**
 * 全パーツを 1 つに結合したジオメトリを返す。
 *
 * 1 機を 1 回の描画で済ませるために結合する。同じ機体には同じものを返す。
 */
export function getModelGeometry(model: MobileSuitModel): THREE.BufferGeometry {
    const cached = cache.get(model);
    if (cached) return cached;

    const parts = model.map(buildPartGeometry);
    const merged = mergeGeometries(parts);
    parts.forEach((part) => part.dispose());
    cache.set(model, merged);
    return merged;
}
