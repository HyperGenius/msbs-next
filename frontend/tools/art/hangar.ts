/* frontend/tools/art/hangar.ts */

import * as THREE from "three";
import { createChamferedBox, paint } from "@/components/silhouette/paintedGeometry";
import { addStyleLights, createToonMaterial } from "@/components/silhouette/toon";

type Vec3 = [number, number, number];

const COLORS = {
  wall: "#1f4a4b",
  wallLight: "#2a5d5b",
  steel: "#2f6d68",
  floor: "#234845",
  door: "#2a6470",
  warning: "#f2a81d",
  crate: "#a8692a",
  drum: "#d1452f",
  lamp: "#eaffff",
};
const OUTLINE = "#123334";
const HAZE = "#0e2c31";
const BACK_Z = -1.7;
/** これより高い所にある梁や照明は、影を落とさない。機体の立つ所まで暗くなるため。 */
const CEILING_Y = 1.5;

export interface HangarView {
  width: number;
  height: number;
  /** 書き出す画像の、表示に対する倍率。 */
  scale: number;
  fovDeg: number;
  /** 絵を左と上へずらす量（px）。機体と人物の位置に床を合わせる。 */
  offset: [number, number];
}

function buildHangar(): THREE.Group {
  const hall = new THREE.Group();
  const toon = createToonMaterial();
  const lamp = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const line = new THREE.LineBasicMaterial({ color: OUTLINE, transparent: true, opacity: 0.55 });

  const add = (geometry: THREE.BufferGeometry, color: keyof typeof COLORS, pos: Vec3, rot: Vec3 = [0, 0, 0]) => {
    const isLamp = color === "lamp";
    const mesh = new THREE.Mesh(paint(geometry, COLORS[color]), isLamp ? lamp : toon);
    mesh.position.set(...pos);
    mesh.rotation.set(...(rot.map(THREE.MathUtils.degToRad) as Vec3));
    mesh.castShadow = !isLamp && pos[1] < CEILING_Y;
    mesh.receiveShadow = !isLamp;
    if (!isLamp) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 38), line));
    hall.add(mesh);
  };
  const box = (color: keyof typeof COLORS, size: Vec3, pos: Vec3, rot?: Vec3) =>
    add(createChamferedBox(size, { chamferRatio: 0.06 }), color, pos, rot);

  // 床と、奥の扉の前の警告線
  box("floor", [9, 0.02, 7], [0, -0.011, 0.4]);
  for (let i = -6; i <= 6; i++) box("steel", [0.006, 0.004, 7], [i * 0.5, 0.002, 0.4]);
  for (let i = 0; i < 9; i++) box("steel", [9, 0.004, 0.006], [0, 0.002, 1.6 - i * 0.42]);
  for (let i = 0; i < 9; i++) box("warning", [0.08, 0.004, 0.05], [(i - 4) * 0.15, 0.004, BACK_Z + 0.3]);

  // 壁と天井
  box("wall", [9, 2.7, 0.05], [0, 1.3, BACK_Z - 0.1]);
  box("wall", [9, 0.03, 6], [0, 1.9, -0.4]);
  box("wallLight", [1.5, 0.2, 0.07], [0, 1.72, BACK_Z + 0.02]);
  for (let i = 0; i < 5; i++) box("steel", [9, 0.09, 0.07], [0, 1.77, 0.6 - i * 0.55]);

  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const x = side * (1.02 + i * 0.48);
      box(i % 2 ? "wall" : "wallLight", [0.44, 0.5, 0.04], [x, 0.27, BACK_Z - 0.03]);
      box(i % 2 ? "wallLight" : "wall", [0.44, 0.56, 0.04], [x, 0.84, BACK_Z - 0.03]);
      box("wall", [0.44, 0.5, 0.04], [x, 1.4, BACK_Z - 0.03]);
    }

    // 扉と枠
    box("steel", [0.12, 2.4, 0.16], [side * 0.73, 1.2, BACK_Z + 0.03]);
    for (let j = 0; j < 6; j++) box("steel", [0.15, 0.03, 0.19], [side * 0.73, 0.2 + j * 0.34, BACK_Z + 0.03]);
    for (let j = 0; j < 4; j++) {
      for (let k = 0; k < 2; k++) {
        const x = side * (0.17 + k * 0.325);
        box("door", [0.315, 0.37, 0.05], [x, 0.2 + j * 0.395, BACK_Z]);
        box("steel", [0.2, 0.02, 0.02], [x, 0.1 + j * 0.395, BACK_Z + 0.035]);
      }
    }

    // 整備の足場
    for (const x of [0.6, 1]) for (const z of [-0.75, -0.2]) box("steel", [0.05, 2.3, 0.05], [side * x, 1.15, z]);
    for (const y of [0.42, 0.84, 1.26]) {
      box("steel", [0.5, 0.03, 0.66], [side * 0.8, y, -0.48]);
      for (const z of [-0.2, -0.76]) {
        box(y === 0.84 ? "warning" : "steel", [0.48, 0.012, 0.012], [side * 0.8, y + 0.13, z]);
        box("steel", [0.48, 0.008, 0.008], [side * 0.8, y + 0.075, z]);
      }
      for (let k = 0; k < 5; k++) box("steel", [0.01, 0.13, 0.01], [side * (0.57 + k * 0.115), y + 0.07, -0.2]);
      box("steel", [0.02, 0.58, 0.02], [side * 0.8, y - 0.2, -0.2], [0, 0, side * 44]);
    }
    box("steel", [0.2, 0.05, 0.1], [side * 0.5, 0.86, -0.42]);
    box("warning", [0.03, 0.07, 0.12], [side * 0.39, 0.86, -0.42]);

    // 資材
    box("crate", [0.3, 0.2, 0.26], [side * 1.42, 0.1, -0.35], [0, side * 12, 0]);
    box("crate", [0.22, 0.15, 0.2], [side * 1.4, 0.275, -0.36], [0, side * -9, 0]);
    box("crate", [0.26, 0.17, 0.22], [side * 1.82, 0.085, -0.1], [0, side * -18, 0]);
    for (let k = 0; k < 3; k++) {
      const drum = new THREE.CylinderGeometry(0.055, 0.055, 0.17, 14).toNonIndexed();
      add(drum, k === 1 ? "drum" : "steel", [side * (1.15 + k * 0.125), 0.085, -0.95]);
    }

    // 天井のレールと照明
    box("steel", [0.09, 0.09, 5], [side * 1.5, 1.72, -0.2]);
    box("steel", [0.05, 0.05, 5], [side * 1.32, 1.66, -0.2]);
    for (let k = 0; k < 4; k++) {
      box("lamp", [0.3, 0.014, 0.06], [side * 0.42, 1.655, 0.5 - k * 0.62]);
      box("steel", [0.36, 0.05, 0.1], [side * 0.42, 1.69, 0.5 - k * 0.62]);
    }
    for (let k = 0; k < 3; k++) box("lamp", [0.02, 0.14, 0.014], [side * 0.855, 0.4 + k * 0.5, BACK_Z + 0.05]);
  }
  return hall;
}

/** 格納庫を描き、WebP の data URL で返す。 */
export function renderHangar({ width, height, scale, fovDeg, offset }: HangarView): string {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = true;
  // 輪郭線を滑らかにするため、表示の 2 倍で描いてから縮める
  renderer.setSize(width * 2, height * 2, false);
  renderer.setClearColor(HAZE);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 3.4, 7.2);
  scene.add(buildHangar());
  addStyleLights(scene, 2.4);

  const camera = new THREE.PerspectiveCamera(fovDeg, width / height, 0.1, 30);
  camera.position.set(0, 0.74, 3.15);
  camera.lookAt(0, 0.6, 0);
  camera.setViewOffset(width, height, ...offset, width, height);
  renderer.render(scene, camera);

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(renderer.domElement, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/webp", 0.86);
}

Object.assign(window, { renderHangar });
