/* frontend/src/components/BattleViewer/scene/ScreenPositionReporter.tsx */

"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { Vector3 } from "@/types/battle";
import { BODY_HEIGHT_RATIO, getModelHeightAt } from "../utils/modelScale";

const POSITION_SCALE = 0.05;

/** 画面上の位置（Canvas の左上からの px）。画面の外にあるときは null。 */
export type ReportScreenPosition = (point: { x: number; y: number } | null) => void;

/**
 * 3D 上の位置を画面上の位置に直して、毎フレーム知らせる。何も描画しない。
 * カメラは React の再描画なしに動くため、描画のたびに計算する。
 */
export function ScreenPositionReporter({ position, onReport }: { position: Vector3; onReport: ReportScreenPosition }) {
    const projected = useRef(new THREE.Vector3());

    useFrame(({ camera, size }) => {
        const p = projected.current.set(
            position.x * POSITION_SCALE,
            position.y * POSITION_SCALE,
            position.z * POSITION_SCALE,
        );
        p.y += getModelHeightAt(p, camera, size) * BODY_HEIGHT_RATIO;
        p.project(camera);
        const isInView = Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && Math.abs(p.z) <= 1;
        onReport(isInView ? { x: ((p.x + 1) / 2) * size.width, y: ((1 - p.y) / 2) * size.height } : null);
    });

    return null;
}
