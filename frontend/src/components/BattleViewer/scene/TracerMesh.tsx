/* frontend/src/components/BattleViewer/scene/TracerMesh.tsx */

"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import { TracerKind } from "../types";
import { HIT_EFFECT_COLORS } from "../utils";
import { BODY_HEIGHT_RATIO, getModelHeightAt } from "../utils/modelScale";

const POSITION_SCALE = 0.05;

// ビームは射線全体の表示時間のうち、この割合で伸び切り、この割合からフェードを始める
const BEAM_GROW_RATIO = 0.27;
const BEAM_FADE_START_RATIO = 0.36;
/** 実弾の弾体の長さ（Three.js 座標）。 */
const BULLET_LENGTH = 2;

// 射線は緑のグリッドと重なると埋もれる。
// 暗い縁取り（halo）の上に本体を重ね、ビームは白い芯も足してグリッドと輝度差を付ける。
// 線幅は px。下の層から順に描く。
const TRACER_LAYERS: Record<TracerKind, { width: number; color: "halo" | "body" | "core"; opacity: number }[]> = {
    BEAM: [
        { width: 8, color: "halo", opacity: 0.75 },
        { width: 3.5, color: "body", opacity: 1 },
        { width: 1.2, color: "core", opacity: 1 },
    ],
    BULLET: [
        { width: 7, color: "halo", opacity: 0.75 },
        { width: 3, color: "body", opacity: 1 },
    ],
};
// 長さ 1 の線。向きと長さは group で変える。弾体は先頭が原点で、後ろへ伸びる
const LINE_POINTS: Record<TracerKind, [number, number, number][]> = {
    BEAM: [[0, 0, 0], [1, 0, 0]],
    BULLET: [[0, 0, 0], [-1, 0, 0]],
};
const X_AXIS = new THREE.Vector3(1, 0, 0);
const HALO_COLOR = "#000000";
// グリッド（透過描画）より後に、深度を無視して描く。射線がグリッドや障害物の下に隠れないようにする
const TRACER_RENDER_ORDER = 10;

interface TracerMeshProps {
    /** 発射側の足元（ゲーム座標） */
    from: { x: number; y: number; z: number };
    /** 銃口の位置。`from` からのずれを機体の高さの比率で表す。省略すると胴から出す */
    muzzleOffset?: { x: number; y: number; z: number };
    /** 被弾側の足元（ゲーム座標） */
    to: { x: number; y: number; z: number };
    kind: TracerKind;
    color: string;
    /** Date.now() 基準の開始時刻。 */
    startAt: number;
    durationMs: number;
    onComplete: () => void;
}

function toScene(p: { x: number; y: number; z: number }): THREE.Vector3 {
    return new THREE.Vector3(p.x * POSITION_SCALE, p.y * POSITION_SCALE, p.z * POSITION_SCALE);
}

/** 発射側から被弾側への射線。ビームは直線が伸びてフェードし、実弾は短い弾体が飛ぶ。 */
export function TracerMesh({ from, muzzleOffset, to, kind, color, startAt, durationMs, onComplete }: TracerMeshProps) {
    const groupRef = useRef<THREE.Group>(null);
    // drei の Line は Line2 を返す。線幅はピクセル単位のため、group を拡縮しても太さは変わらない
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lineRefs = useRef<any[]>([]);
    const completedRef = useRef(false);

    const { fromFoot, toFoot } = useMemo(() => ({ fromFoot: toScene(from), toFoot: toScene(to) }), [from, to]);

    useFrame(({ camera, size }) => {
        const group = groupRef.current;
        if (completedRef.current || !group) return;
        const t = Math.min(Math.max((Date.now() - startAt) / durationMs, 0), 1);

        // 機体の高さはカメラの距離で変わるため、銃口と胴の位置を毎フレーム求める
        const fromHeight = getModelHeightAt(fromFoot, camera, size);
        // 至近距離では銃口が相手を追い越し、射線が逆を向く。そのときは胴から出す
        const reach = muzzleOffset ? Math.hypot(muzzleOffset.x, muzzleOffset.z) * fromHeight : 0;
        const canUseMuzzle = reach < Math.hypot(toFoot.x - fromFoot.x, toFoot.z - fromFoot.z);
        const muzzle = muzzleOffset && canUseMuzzle ? muzzleOffset : { x: 0, y: BODY_HEIGHT_RATIO, z: 0 };
        const start = new THREE.Vector3(muzzle.x, muzzle.y, muzzle.z).multiplyScalar(fromHeight).add(fromFoot);
        const end = toFoot.clone();
        end.y += getModelHeightAt(toFoot, camera, size) * BODY_HEIGHT_RATIO;
        const direction = end.clone().sub(start);
        const length = direction.length();
        group.quaternion.setFromUnitVectors(X_AXIS, direction.normalize());

        if (kind === "BEAM") {
            // 始点から終点へ伸ばす
            group.position.copy(start);
            group.scale.setScalar(Math.max(length * Math.min(1, t / BEAM_GROW_RATIO), 0.001));
            const fade = t <= BEAM_FADE_START_RATIO ? 1 : 1 - (t - BEAM_FADE_START_RATIO) / (1 - BEAM_FADE_START_RATIO);
            TRACER_LAYERS.BEAM.forEach((layer, i) => {
                const material = lineRefs.current[i]?.material;
                if (material) material.opacity = layer.opacity * fade;
            });
        } else {
            // 弾体の先頭を、始点から終点へ動かす
            group.position.lerpVectors(start, end, t);
            group.scale.setScalar(Math.max(Math.min(BULLET_LENGTH, length), 0.001));
        }

        if (t >= 1) {
            completedRef.current = true;
            onComplete();
        }
    });

    return (
        <group ref={groupRef} position={fromFoot} scale={0.001}>
            {TRACER_LAYERS[kind].map((layer, i) => (
                <Line
                    key={layer.color}
                    ref={(el) => {
                        lineRefs.current[i] = el;
                    }}
                    points={LINE_POINTS[kind]}
                    color={layer.color === "halo" ? HALO_COLOR : layer.color === "core" ? HIT_EFFECT_COLORS.flashCore : color}
                    lineWidth={layer.width}
                    opacity={layer.opacity}
                    transparent
                    depthTest={false}
                    depthWrite={false}
                    renderOrder={TRACER_RENDER_ORDER + i}
                />
            ))}
        </group>
    );
}
