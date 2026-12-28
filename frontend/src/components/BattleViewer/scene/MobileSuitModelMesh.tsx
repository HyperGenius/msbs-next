/* frontend/src/components/BattleViewer/scene/MobileSuitModelMesh.tsx */

"use client";

import type { Ref } from "react";
import type * as THREE from "three";
import { getModelGeometry } from "../models/buildGeometry";
import type { MobileSuitModel } from "../models/types";

/** 機体モデルを 1 色で描く。大きさと向きは親の group で決める。 */
export function MobileSuitModelMesh({
    model,
    color,
    emissiveIntensity = 0.3,
    ref,
}: {
    model: MobileSuitModel;
    color: string;
    emissiveIntensity?: number;
    ref?: Ref<THREE.Mesh>;
}) {
    return (
        <mesh ref={ref} geometry={getModelGeometry(model)}>
            <meshStandardMaterial
                color={color}
                vertexColors
                roughness={0.5}
                metalness={0.1}
                emissive={color}
                emissiveIntensity={emissiveIntensity}
            />
        </mesh>
    );
}
