/* frontend/src/components/BattleViewer/scene/MobileSuitModelMesh.tsx */

"use client";

import { memo, useEffect, useMemo, type Ref } from "react";
import type * as THREE from "three";
import { createModelSkeleton, getModelGeometry, getRootBones } from "../models/buildGeometry";
import type { MountedGear } from "../models/loadout";
import type { MobileSuitModel } from "../models/types";
import { BoostFlame } from "./BoostFlame";

/**
 * 機体モデルを 1 色で描く。大きさと向きは親の group で決める。
 *
 * 部位の名前（`PartName`）を `name` に持つ骨を子に持つ。骨を回すと、部位が付け根で回る。
 * 再生中は親が毎回描き直されるため、形・装備・色が同じなら描き直さない。
 */
export const MobileSuitModelMesh = memo(function MobileSuitModelMesh({
    model,
    gear,
    color,
    emissiveIntensity = 0.3,
    materialRef,
    meshRef,
    thrustDeg,
    isReducedMotion = false,
}: {
    model: MobileSuitModel;
    /** 取り付ける武器と盾。描き直しを避けるため、同じ装備なら同じ配列を渡す */
    gear?: readonly MountedGear[];
    color: string;
    emissiveIntensity?: number;
    /** 機体の材質。発光を変えるのに使う */
    materialRef?: Ref<THREE.MeshStandardMaterial>;
    /** 機体の mesh。姿勢を変えるのに使う */
    meshRef?: Ref<THREE.SkinnedMesh>;
    /** 噴射で押す向き（度）。省くと噴射を出さない */
    thrustDeg?: number;
    isReducedMotion?: boolean;
}) {
    const skeleton = useMemo(() => createModelSkeleton(model), [model]);
    useEffect(() => () => skeleton.dispose(), [skeleton]);

    return (
        <skinnedMesh ref={meshRef} geometry={getModelGeometry(model, gear)} skeleton={skeleton}>
            {getRootBones(skeleton).map((bone) => (
                <primitive key={bone.uuid} object={bone}>
                    {thrustDeg !== undefined && bone.name === "TORSO" && (
                        <BoostFlame thrustDeg={thrustDeg} isReduced={isReducedMotion} />
                    )}
                </primitive>
            ))}
            <meshStandardMaterial
                ref={materialRef}
                color={color}
                vertexColors
                roughness={0.5}
                metalness={0.1}
                emissive={color}
                emissiveIntensity={emissiveIntensity}
            />
        </skinnedMesh>
    );
});
