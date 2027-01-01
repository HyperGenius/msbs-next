/* frontend/src/components/silhouette/paintedGeometry.ts */

import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ShapePart } from "@/components/BattleViewer/models/types";

/** 角を落とす幅の、いちばん短い辺に対する比率。 */
const CHAMFER_RATIO = 0.16;
const CYLINDER_SEGMENTS = 14;

/** 角を落とした箱を返す。落とした面が光を受け、輪郭が締まって見える。 */
export function createChamferedBox(
  [x, y, z]: readonly [number, number, number],
  { taper = 1, chamferRatio = CHAMFER_RATIO } = {},
): THREE.BufferGeometry {
  const chamfer = Math.min(x, y, z) * chamferRatio;
  const points: THREE.Vector3[] = [];
  for (const i of [-1, 1]) {
    for (const j of [-1, 1]) {
      for (const k of [-1, 1]) {
        const scale = j > 0 ? taper : 1;
        const halfX = (x / 2) * scale;
        const halfY = y / 2;
        const halfZ = (z / 2) * scale;
        points.push(
          new THREE.Vector3(i * (halfX - chamfer), j * (halfY - chamfer), k * halfZ),
          new THREE.Vector3(i * halfX, j * (halfY - chamfer), k * (halfZ - chamfer)),
          new THREE.Vector3(i * (halfX - chamfer), j * halfY, k * (halfZ - chamfer)),
        );
      }
    }
  }
  return new ConvexGeometry(points);
}

/** 全頂点を 1 色で塗って返す。 */
export function paint(geometry: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const { r, g, b } = new THREE.Color(color);
  const colors = new Float32Array(geometry.getAttribute("position").count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i);
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** パーツ 1 個を、色を付けて組み立て先の座標に置いて返す。 */
export function buildPaintedPart(part: ShapePart, color: string): THREE.BufferGeometry {
  const { shape, size, pos, rot = [0, 0, 0], taper = 1 } = part;
  let geometry: THREE.BufferGeometry;
  if (shape === "box") {
    geometry = createChamferedBox(size, { taper });
  } else {
    const cylinder = new THREE.CylinderGeometry(0.5 * taper, 0.5, 1, CYLINDER_SEGMENTS);
    // 箱と結合できるよう、頂点の持ち方をそろえる
    geometry = cylinder.toNonIndexed().scale(...size);
    geometry.deleteAttribute("uv");
    cylinder.dispose();
  }
  const euler = new THREE.Euler(...rot.map(THREE.MathUtils.degToRad));
  geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(euler).setPosition(...pos));
  return paint(geometry, color);
}

/** パーツを 1 つに結合する。元のパーツは破棄する。 */
export function mergeParts(pieces: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(pieces);
  pieces.forEach((piece) => piece.dispose());
  return merged;
}
