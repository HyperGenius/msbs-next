/* frontend/src/components/BattleViewer/scene/ModelHeightOffset.tsx */

"use client";

import { useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { getModelHeightAt } from "../utils/modelScale";

const POSITION_SCALE = 0.05;

/**
 * 子を、機体の足元から高さの `ratio` 倍だけ持ち上げる。
 *
 * ログの位置は機体の足元を指す。機体の高さはカメラの距離で変わるため、毎フレーム計算する。
 */
export function ModelHeightOffset({
    position,
    ratio,
    children,
}: {
    /** 機体の位置（ゲーム座標） */
    position: { x: number; y: number; z: number };
    ratio: number;
    children: ReactNode;
}) {
    const groupRef = useRef<THREE.Group>(null);
    const scenePosition = useMemo(
        () => new THREE.Vector3(position.x, position.y, position.z).multiplyScalar(POSITION_SCALE),
        [position.x, position.y, position.z],
    );

    useFrame(({ camera, size }) => {
        if (groupRef.current) groupRef.current.position.y = getModelHeightAt(scenePosition, camera, size) * ratio;
    });

    return <group ref={groupRef}>{children}</group>;
}
