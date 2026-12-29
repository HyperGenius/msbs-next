/* frontend/src/components/BattleViewer/scene/BoostFlame.tsx */

"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HIT_EFFECT_COLORS } from "../utils";

// 背中から後ろ下へ伸びる 2 本の噴射。胴の付け根が原点で、1 回で描けるよう結合する。
const FLAME_GEOMETRY = mergeGeometries(
    [-0.06, 0.06].map((z) =>
        new THREE.ConeGeometry(0.065, 0.55, 8).rotateZ(THREE.MathUtils.degToRad(112)).translate(-0.42, 0.12, z),
    ),
);

/**
 * ブーストとステップの噴射。胴の骨の子に置く。
 *
 * `thrustDeg` は機体を押す向きで、噴射はその反対側へ出る。0 は前、90 は右。
 */
export function BoostFlame({ thrustDeg, isReduced }: { thrustDeg: number; isReduced: boolean }) {
    const ref = useRef<THREE.Mesh>(null);
    useFrame(({ clock }) => {
        if (ref.current) ref.current.scale.x = isReduced ? 1 : 1 + 0.15 * Math.sin(clock.elapsedTime * 40);
    });
    return (
        <mesh ref={ref} geometry={FLAME_GEOMETRY} rotation={[0, -THREE.MathUtils.degToRad(thrustDeg), 0]}>
            {/* 離れた機体でも色がくすまないよう、霧の影響を受けない */}
            <meshBasicMaterial
                color={HIT_EFFECT_COLORS.tracerBeam}
                transparent
                opacity={0.9}
                depthWrite={false}
                fog={false}
                toneMapped={false}
            />
        </mesh>
    );
}
