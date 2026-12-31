/* frontend/src/components/silhouette/renderSilhouette.ts */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PartName, Weapon } from "@/types/battle";
import { resolveMobileSuitModel } from "@/components/BattleViewer/models";
import { buildPartGeometry, getModelGeometry } from "@/components/BattleViewer/models/buildGeometry";
import { GEAR, resolveWeaponGear } from "@/components/BattleViewer/models/gear";
import { buildLoadout } from "@/components/BattleViewer/models/loadout";

/** 武器の形を選ぶのに使う項目。 */
export type SilhouetteWeapon = Pick<Weapon, "name" | "is_melee" | "weapon_type">;

export interface SilhouetteUnit {
  name: string;
  masterMobileSuitId?: string | null;
  weapons?: readonly Weapon[];
  missingParts?: PartName[];
  /** 画面の主役として大きく見せるときに付ける。細かく描く */
  isLarge?: boolean;
}

interface View {
  width: number;
  height: number;
  color: string;
  yawDeg: number;
  /** 自ら光る強さ。暗く塗られた形ほど上げる。 */
  emissiveIntensity: number;
}

// 画素の密度が高い画面でもぼやけないよう、表示の約 2 倍で描く
const UNIT_VIEW: View = { width: 512, height: 512, color: "#00f0ff", yawDeg: -38, emissiveIntensity: 0.03 };
const LARGE_UNIT_VIEW: View = { ...UNIT_VIEW, width: 1024, height: 1024 };
const WEAPON_VIEW: View = { width: 384, height: 176, color: "#ffb000", yawDeg: -25, emissiveIntensity: 0.15 };
const PITCH_DEG = 12;
/** 絵の周りに空ける余白の比率。 */
const MARGIN = 1.06;

let renderer: THREE.WebGLRenderer | null = null;

/**
 * 全部のシルエットで共有する描画領域を返す。
 *
 * ブラウザは WebGL コンテキストの数に上限がある。シルエットごとに作ると、先に作ったものから消える。
 */
function getRenderer(): THREE.WebGLRenderer {
  if (renderer?.getContext().isContextLost()) {
    renderer.dispose();
    renderer = null;
  }
  renderer ??= new THREE.WebGLRenderer({ alpha: true, antialias: true });
  return renderer;
}

/** 形を枠いっぱいに描き、背景が透明な PNG の data URL で返す。 */
function renderToDataUrl(geometry: THREE.BufferGeometry, view: View): string {
  const { width, height, color, yawDeg, emissiveIntensity } = view;
  const material = new THREE.MeshStandardMaterial({
    color,
    vertexColors: true,
    roughness: 0.6,
    emissive: color,
    emissiveIntensity,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.set(THREE.MathUtils.degToRad(PITCH_DEG), THREE.MathUtils.degToRad(yawDeg), 0);

  const light = new THREE.DirectionalLight("#ffffff", 2.4);
  light.position.set(2, 4, 3);
  const scene = new THREE.Scene();
  scene.add(mesh, light, new THREE.AmbientLight("#ffffff", 0.35));

  // 頂点から測る。回す前の箱から測ると、余白が大きくなる
  const box = new THREE.Box3().setFromObject(mesh, true);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const halfHeight = (Math.max(size.y, (size.x * height) / width) / 2) * MARGIN;
  const halfWidth = (halfHeight * width) / height;
  const camera = new THREE.OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 0.1, 20);
  camera.position.set(center.x, center.y, 10);

  try {
    const target = getRenderer();
    target.setSize(width, height, false);
    target.render(scene, camera);
    // 描いた直後に読む。次のフレームまで待つと、描いた内容が消える
    return target.domElement.toDataURL();
  } finally {
    material.dispose();
  }
}

const cache = new Map<string, string>();

function getOrRender(key: string, render: () => string): string {
  const cached = cache.get(key);
  if (cached) return cached;
  const url = render();
  cache.set(key, url);
  return url;
}

/** 装備を付けた機体の絵を返す。WebGL が使えないときは例外を投げる。 */
export function renderMobileSuitSilhouette(unit: SilhouetteUnit): string {
  const model = resolveMobileSuitModel({ name: unit.name, master_mobile_suit_id: unit.masterMobileSuitId });
  const gear = buildLoadout(model, { weapons: unit.weapons, missing_parts: unit.missingParts });
  const geometry = getModelGeometry(model, gear);
  // 機体と装備が同じなら、共有のジオメトリも同じになる
  const view = unit.isLarge ? LARGE_UNIT_VIEW : UNIT_VIEW;
  return getOrRender(`${geometry.uuid}:${view.width}`, () => renderToDataUrl(geometry, view));
}

/** 武器だけの絵を返す。WebGL が使えないときは例外を投げる。 */
export function renderWeaponSilhouette(weapon: SilhouetteWeapon): string {
  const gearId = resolveWeaponGear(weapon);
  return getOrRender(gearId, () => {
    const pieces = GEAR[gearId].parts.map(buildPartGeometry);
    const geometry = mergeGeometries(pieces);
    pieces.forEach((piece) => piece.dispose());
    try {
      return renderToDataUrl(geometry, WEAPON_VIEW);
    } finally {
      geometry.dispose();
    }
  });
}
