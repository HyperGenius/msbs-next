/* frontend/src/components/BattleViewer/utils/modelScale.ts */

import * as THREE from "three";

/** 近くで見たときの機体の高さ（シーン座標）。 */
export const MODEL_BASE_HEIGHT = 5;

/** 胴の高さ。機体の高さに対する比率。射線や着弾の演出をこの高さに出す。 */
export const BODY_HEIGHT_RATIO = 0.55;

const NARROW_VIEWER_MAX_WIDTH_PX = 640;
const MIN_HEIGHT_PX = { narrow: 28, wide: 44 };

/**
 * 画面上で小さくなりすぎないように決めた、機体の高さ（シーン座標）を返す。
 *
 * Args:
 *   distance: カメラから機体までの距離。
 *   fovDeg: カメラの縦の画角。
 *   viewer: ビューアの大きさ（CSS px）。
 */
export function getModelHeight(
    distance: number,
    fovDeg: number,
    viewer: { width: number; height: number },
): number {
    const minPx = viewer.width < NARROW_VIEWER_MAX_WIDTH_PX ? MIN_HEIGHT_PX.narrow : MIN_HEIGHT_PX.wide;
    const visibleHeight = 2 * distance * Math.tan(THREE.MathUtils.degToRad(fovDeg / 2));
    return Math.max(MODEL_BASE_HEIGHT, (minPx / viewer.height) * visibleHeight);
}

/** カメラの今の位置から、シーン座標 `position` に立つ機体の高さを返す。 */
export function getModelHeightAt(
    position: THREE.Vector3,
    camera: THREE.Camera,
    viewer: { width: number; height: number },
): number {
    if (!(camera instanceof THREE.PerspectiveCamera)) return MODEL_BASE_HEIGHT;
    return getModelHeight(camera.position.distanceTo(position), camera.fov, viewer);
}
