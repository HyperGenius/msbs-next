/* frontend/src/components/silhouette/toon.ts */

import * as THREE from "three";

/** 輪郭線の色。 */
export const OUTLINE_COLOR = "#15303a";

/** 明るさを 3 段に分ける表。左半分は、光の当たらない面にあたる。 */
const SHADE_STEPS = [0, 0, 135, 255];

/** 光の当たり方を 3 段に分けて塗る材質を返す。色は頂点から取る。 */
export function createToonMaterial(): THREE.MeshToonMaterial {
  const gradientMap = new THREE.DataTexture(
    new Uint8Array(SHADE_STEPS.flatMap((level) => [level, level, level, 255])),
    SHADE_STEPS.length,
    1,
  );
  gradientMap.minFilter = gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.needsUpdate = true;
  const material = new THREE.MeshToonMaterial({
    vertexColors: true,
    gradientMap,
    // 輪郭線が面に埋もれないよう、面を少し奥へずらす
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  material.addEventListener("dispose", () => gradientMap.dispose());
  return material;
}

/**
 * 共通の光を足す。主光は右上の手前、シアンの輪郭光は左奥から当てる。
 *
 * 機体と背景で同じ向きを使う。片方だけ変えると、並べたときに浮く。
 */
export function addStyleLights(scene: THREE.Scene, shadowRange: number): void {
  const key = new THREE.DirectionalLight("#fff3dd", 2.3);
  key.position.set(1.3, 2.7, 2);
  key.target.position.set(0, 0.5, 0);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -shadowRange, right: shadowRange, top: shadowRange, bottom: -shadowRange, far: 8 });
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.004;
  const rim = new THREE.DirectionalLight("#00f0ff", 2.2);
  rim.position.set(-2, 1.1, -1.2);
  scene.add(key, key.target, rim, new THREE.AmbientLight("#a9d3da", 1.25));
}
