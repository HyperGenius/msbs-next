/* frontend/src/components/silhouette/renderSilhouette.ts */

import * as THREE from "three";
import type { PartName, Weapon } from "@/types/battle";
import { resolveMasterId, resolveMobileSuitModel } from "@/components/BattleViewer/models";
import { buildPartGeometry } from "@/components/BattleViewer/models/buildGeometry";
import { GEAR, resolveWeaponGear } from "@/components/BattleViewer/models/gear";
import { buildLoadout, type MountedGear } from "@/components/BattleViewer/models/loadout";
import { JOINT_TONE, VISOR_TONE, WEAPON_TONE } from "@/components/BattleViewer/models/tones";
import type { MobileSuitModel } from "@/components/BattleViewer/models/types";
import { buildPaintedPart, mergeParts } from "./paintedGeometry";
import { GEAR_ART, getSuitArt, type ArtPart, type SuitArt, type SuitPalette } from "./suitArt";
import { addStyleLights, createToonMaterial, OUTLINE_COLOR } from "./toon";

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
  yawDeg: number;
}

// 画素の密度が高い画面でもぼやけないよう、表示の約 2 倍で描く
const UNIT_VIEW: View = { width: 512, height: 512, yawDeg: -38 };
const LARGE_UNIT_VIEW: View = { ...UNIT_VIEW, width: 1024, height: 1024 };
const WEAPON_VIEW: View = { width: 384, height: 176, yawDeg: -25 };
const WEAPON_COLOR = "#ffb000";
const PITCH_DEG = 12;
/** 絵の周りに空ける余白の比率。 */
const MARGIN = 1.06;
/** これより小さい角度の折れ目には、輪郭線を引かない。 */
const OUTLINE_ANGLE_DEG = 38;
/** 機体の影が届く範囲。 */
const SHADOW_RANGE = 1.2;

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
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.shadowMap.enabled = true;
  }
  return renderer;
}

/** 描くものを枠いっぱいに収め、背景が透明な PNG の data URL で返す。光は描く側で足しておく。 */
function renderToDataUrl(scene: THREE.Scene, subject: THREE.Object3D, { width, height, yawDeg }: View): string {
  subject.rotation.set(THREE.MathUtils.degToRad(PITCH_DEG), THREE.MathUtils.degToRad(yawDeg), 0);
  scene.add(subject);

  // 頂点から測る。回す前の箱から測ると、余白が大きくなる
  const box = new THREE.Box3().setFromObject(subject, true);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const halfHeight = (Math.max(size.y, (size.x * height) / width) / 2) * MARGIN;
  const halfWidth = (halfHeight * width) / height;
  const camera = new THREE.OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 0.1, 20);
  camera.position.set(center.x, center.y, 10);

  const target = getRenderer();
  target.setSize(width, height, false);
  target.render(scene, camera);
  // 描いた直後に読む。次のフレームまで待つと、描いた内容が消える
  return target.domElement.toDataURL();
}

/** パーツの色を返す。役割の指定が無ければ、明るさと部位から決める。 */
function getPartColor({ role, tone = 1, part }: ArtPart, palette: SuitPalette): string {
  if (role) return palette[role];
  if (tone <= VISOR_TONE) return palette.sensor;
  if (tone <= WEAPON_TONE) return palette.joint;
  return part === "TORSO" || tone < 0.8 ? palette.sub : palette.main;
}

/** 装備を付けた機体を、配色に沿って塗って組み立てる。 */
function buildPaintedUnit(model: MobileSuitModel, gear: readonly MountedGear[], art: SuitArt): THREE.BufferGeometry {
  const { palette } = art;
  const body = (art.parts ?? model.parts).map((part) => buildPaintedPart(part, getPartColor(part, palette)));
  const equipment = gear.flatMap(({ gearId, matrix }) => {
    const parts: readonly ArtPart[] = GEAR_ART[gearId] ?? GEAR[gearId].parts;
    const isShield = gearId.endsWith("Shield");
    return (
      parts
        // 格納庫では、ビームの刃を出さない
        .filter((part) => !part.isBeam)
        .map((part) => {
          const fallback = isShield ? palette.accent : palette.joint;
          const color = part.role || part.tone === JOINT_TONE ? getPartColor(part, palette) : fallback;
          return buildPaintedPart(part, color).applyMatrix4(matrix);
        })
    );
  });
  return mergeParts([...body, ...equipment]);
}

/** 足元に落とす、平らな影を返す。 */
function createGroundShadow(): THREE.Mesh {
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.3, 32),
    new THREE.MeshBasicMaterial({ color: "#04110f", transparent: true, opacity: 0.55 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  return shadow;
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
  const identity = { name: unit.name, master_mobile_suit_id: unit.masterMobileSuitId };
  const masterId = resolveMasterId(identity);
  const model = resolveMobileSuitModel(identity);
  const gear = buildLoadout(model, { weapons: unit.weapons, missing_parts: unit.missingParts });
  const view = unit.isLarge ? LARGE_UNIT_VIEW : UNIT_VIEW;
  const key = ["unit", masterId, view.width, ...gear.map((item) => item.key)].join("|");

  return getOrRender(key, () => {
    const geometry = buildPaintedUnit(model, gear, getSuitArt(masterId));
    const outline = new THREE.EdgesGeometry(geometry, OUTLINE_ANGLE_DEG);
    const material = createToonMaterial();
    const lineMaterial = new THREE.LineBasicMaterial({ color: OUTLINE_COLOR });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    const shadow = createGroundShadow();
    const subject = new THREE.Group().add(mesh, new THREE.LineSegments(outline, lineMaterial));
    if (unit.isLarge) subject.add(shadow);
    const scene = new THREE.Scene();
    addStyleLights(scene, SHADOW_RANGE);
    try {
      return renderToDataUrl(scene, subject, view);
    } finally {
      disposeScene(scene);
      [geometry, outline, material, lineMaterial, shadow.geometry, shadow.material as THREE.Material].forEach((item) =>
        item.dispose(),
      );
    }
  });
}

/** 影の描画領域を解放する。 */
function disposeScene(scene: THREE.Scene) {
  scene.traverse((object) => {
    if (object instanceof THREE.DirectionalLight) object.dispose();
  });
}

/** 武器だけの絵を返す。WebGL が使えないときは例外を投げる。 */
export function renderWeaponSilhouette(weapon: SilhouetteWeapon): string {
  const gearId = resolveWeaponGear(weapon);
  return getOrRender(gearId, () => {
    const geometry = mergeParts(GEAR[gearId].parts.map(buildPartGeometry));
    const material = new THREE.MeshStandardMaterial({
      color: WEAPON_COLOR,
      vertexColors: true,
      roughness: 0.6,
      // 武器は暗く塗られているので、自ら光らせて形を見せる
      emissive: WEAPON_COLOR,
      emissiveIntensity: 0.15,
    });
    const light = new THREE.DirectionalLight("#ffffff", 2.4);
    light.position.set(2, 4, 3);
    const scene = new THREE.Scene();
    scene.add(light, new THREE.AmbientLight("#ffffff", 0.35));
    try {
      return renderToDataUrl(scene, new THREE.Mesh(geometry, material), WEAPON_VIEW);
    } finally {
      geometry.dispose();
      material.dispose();
    }
  });
}
