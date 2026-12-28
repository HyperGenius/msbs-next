/* frontend/src/components/BattleViewer/scene/MobileSuitModelMesh.tsx */

"use client";

import { getModelGeometry } from "../models/buildGeometry";
import type { MobileSuitModel } from "../models/types";

/** 機体モデルを 1 色で描く。大きさと向きは親の group で決める。 */
export function MobileSuitModelMesh({
    model,
    color,
    emissiveIntensity = 0.3,
}: {
    model: MobileSuitModel;
    color: string;
    emissiveIntensity?: number;
}) {
    return (
        <mesh geometry={getModelGeometry(model)}>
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
