/* frontend/src/components/BattleViewer/models/buildGeometry.ts */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PartName } from "@/types/battle";
import { GEAR } from "./gear";
import { getPartPivot } from "./joints";
import type { MountedGear } from "./loadout";
import { PART_ROTATION_ORDER } from "./pose";
import type { MobileSuitModel, ShapePart } from "./types";

const CYLINDER_SEGMENTS = 8;

// 骨の並び順。頂点の skinIndex はこの順番を指す。
const PART_NAMES: readonly PartName[] = ["HEAD", "TORSO", "RIGHT_ARM", "LEFT_ARM", "RIGHT_LEG", "LEFT_LEG"];

const TORSO_CHILDREN: readonly PartName[] = ["HEAD", "RIGHT_ARM", "LEFT_ARM"];

/** パーツ 1 個のジオメトリを、組み立て先の座標に置いて返す。 */
export function buildPartGeometry(part: ShapePart): THREE.BufferGeometry {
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

/** 全頂点を、部位の骨 1 本だけに従わせて返す。 */
function bindToPart(geometry: THREE.BufferGeometry, part: PartName): THREE.BufferGeometry {
    const count = geometry.getAttribute("position").count;
    const indices = new Uint16Array(count * 4);
    const weights = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
        indices[i * 4] = PART_NAMES.indexOf(part);
        weights[i * 4] = 1;
    }
    geometry.setAttribute("skinIndex", new THREE.BufferAttribute(indices, 4));
    geometry.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));
    return geometry;
}

const cache = new WeakMap<MobileSuitModel, Map<string, THREE.BufferGeometry>>();

/**
 * 機体と、取り付けた武器・盾を 1 つに結合したジオメトリを返す。
 *
 * 部位ごとに mesh を分けると描画回数が増えて遅くなる。
 * 1 機を 1 回で描いたまま部位を動かせるよう、頂点を部位の骨に割り当てる。
 * 同じ機体で同じ装備なら、同じものを返す。
 */
export function getModelGeometry(model: MobileSuitModel, gear: readonly MountedGear[] = []): THREE.BufferGeometry {
    const byGear = cache.get(model) ?? new Map<string, THREE.BufferGeometry>();
    cache.set(model, byGear);
    const key = gear.map((item) => item.key).join("|");
    const cached = byGear.get(key);
    if (cached) return cached;

    const bodyPieces = model.parts.map((piece) => bindToPart(buildPartGeometry(piece), piece.part));
    const gearPieces = gear.flatMap(({ gearId, part, matrix }) =>
        GEAR[gearId].parts.map((piece) => bindToPart(buildPartGeometry(piece).applyMatrix4(matrix), part)),
    );
    const pieces = [...bodyPieces, ...gearPieces];
    const merged = mergeGeometries(pieces);
    pieces.forEach((piece) => piece.dispose());
    byGear.set(key, merged);
    return merged;
}

/**
 * 部位の骨を持つ骨格を作る。骨は部位の名前を `name` に持ち、付け根に置く。
 *
 * 頭と腕は胴の子で、胴を傾けると付いてくる。脚は胴と別に回る。
 * 姿勢は機体ごとに違うため、共有せず 1 機に 1 つ作る。
 */
export function createModelSkeleton(model: MobileSuitModel): THREE.Skeleton {
    const bones = PART_NAMES.map((part) => {
        const bone = new THREE.Bone();
        bone.name = part;
        bone.rotation.order = PART_ROTATION_ORDER;
        bone.position.set(...getPartPivot(model, part));
        return bone;
    });
    const inverses = bones.map(({ position }) => new THREE.Matrix4().makeTranslation(position.clone().negate()));
    const torso = bones[PART_NAMES.indexOf("TORSO")];
    for (const part of TORSO_CHILDREN) {
        const bone = bones[PART_NAMES.indexOf(part)];
        bone.position.sub(torso.position);
        torso.add(bone);
    }
    return new THREE.Skeleton(bones, inverses);
}

/** mesh の直下に置く骨を返す。胴の子の骨まで直下に置くと、胴に付いてこなくなる。 */
export function getRootBones(skeleton: THREE.Skeleton): THREE.Bone[] {
    return skeleton.bones.filter(({ name }) => !TORSO_CHILDREN.includes(name as PartName));
}
