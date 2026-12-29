/* frontend/src/components/BattleViewer/scene/MobileSuitMesh.tsx */

"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { getHpColor, HIT_EFFECT_COLORS } from "../utils";
import { WarningType } from "../types";
import { resolveMobileSuitModel } from "../models";
import { buildLoadout } from "../models/loadout";
import type { Pose } from "../models/pose";
import type { PartName, Weapon } from "@/types/battle";
import type { IconComponent } from "@/utils/environmentIcons";
import { BODY_HEIGHT_RATIO, getModelHeightAt } from "../utils/modelScale";
import { AnimatedSensorRing } from "./AnimatedSensorRing";
import { MobileSuitModelMesh } from "./MobileSuitModelMesh";
import { ModelHeightOffset } from "./ModelHeightOffset";
import { IconAlertTriangle, IconHourglass, IconStarburst } from "@/components/icons/TablerIcons";

// 姿勢が目標へ近づく速さ。再生時刻は 0.1 秒ごとに進むため、間をなめらかにつなぐ。
const POSE_DAMPING = 18;

// 機体に付くものの寸法は、すべて機体の高さに対する比率で書く。
// 足元のリングの高さ。0 にすると、同じ高さのグリッドと重なってちらつく。
const RING_Y = 0.03;
const HEADING_ARROW = { length: 0.8, headLength: 0.3, headWidth: 0.2 };
const HOVER_AMPLITUDE = { normal: 0.01, critical: 0.016 };
const RECOIL_AMPLITUDE = 0.06;
const EMISSIVE_INTENSITY = { normal: 0.3, targeted: 0.7 };

/** 骨と高さを `pose` へ近づける。`deltaS` が Infinity なら、すぐに合わせる。 */
function approachPose(mesh: THREE.SkinnedMesh, pose: Pose, deltaS: number) {
    const { damp, degToRad } = THREE.MathUtils;
    for (const { name, rotation } of mesh.skeleton.bones) {
        const [x, y, z] = pose.rotations[name as PartName];
        rotation.x = damp(rotation.x, degToRad(x), POSE_DAMPING, deltaS);
        rotation.y = damp(rotation.y, degToRad(y), POSE_DAMPING, deltaS);
        rotation.z = damp(rotation.z, degToRad(z), POSE_DAMPING, deltaS);
    }
    mesh.position.y = damp(mesh.position.y, pose.lift, POSE_DAMPING, deltaS);
}

/** 機体を、機種ごとの 3D モデルで表示する。`position` は足元の位置になる。 */
export function MobileSuitMesh({
    position,
    maxHp,
    currentHp,
    prevHp,
    name,
    masterMobileSuitId,
    weapons,
    missingParts,
    sensorRange,
    showSensorRange,
    warnings,
    heading,
    pose,
    isBoosting,
    isReducedMotion = false,
    isTargeted,
    isAttacking,
    isFlashing,
    isSelf,
    isSuppressed,
    allyLabel,
}: {
    position: { x: number; y: number; z: number };
    maxHp: number;
    currentHp: number;
    prevHp?: number;
    name: string;
    /** 機体マスターの ID。モデルを選ぶのに使う */
    masterMobileSuitId?: string | null;
    /** 装備中の武器。並び順で持つ場所が決まる */
    weapons?: readonly Weapon[];
    missingParts?: PartName[];
    sensorRange?: number;
    showSensorRange?: boolean;
    warnings?: WarningType[];
    /** 胴体の向き（度数法）。自機には向き矢印も出す */
    heading?: number;
    /** 今の時刻の姿勢 */
    pose: Pose;
    /** ブーストダッシュ中のとき true — 背中の噴射を出す */
    isBoosting?: boolean;
    /** 動きを減らす設定のとき true — 揺れと反動を止める */
    isReducedMotion?: boolean;
    /** ターゲットされている場合 true — ハイライトリング表示に使用 */
    isTargeted?: boolean;
    /** 現在攻撃中の場合 true — 射撃反動アニメーション用 (Issue #365) */
    isAttacking?: boolean;
    /** クリティカルヒット被弾時 true — emissiveIntensity フラッシュ用 (Issue #367) */
    isFlashing?: boolean;
    /** 自機の場合 true — 密集戦闘時の視認性向上のための常時識別マーカー表示に使用 (Issue #426) */
    isSelf?: boolean;
    /** 射撃の制圧を受けているとき true — 足元の点線リングと「制圧」ラベルを出す */
    isSuppressed?: boolean;
    /** 友軍のときの表示名（例: 「友軍 撤退中」）。指定すると友軍用の細いリングとラベルを出す */
    allyLabel?: string;
}) {
    const scale = 0.05;
    // ゲーム座標(x,z=地面平面, y=高度)→Three.js座標(x,y=高さ,z=奥行き)は x→x, y→y, z→z でそのまま対応する
    const vec = new THREE.Vector3(position.x * scale, position.y * scale, position.z * scale);
    const color = getHpColor(currentHp, maxHp);

    // ホバリングアニメーション用グループ ref (B-4)
    const hoverGroupRef = useRef<THREE.Group>(null);
    // MS名称から固定シードを生成（各機がバラバラのタイミングで揺れる）
    const seedOffset = useMemo(
        () => Array.from(name).reduce((acc, c) => acc + c.charCodeAt(0), 0),
        [name],
    );

    // 射撃反動アニメーション用内側グループ ref と経過タイマー (Issue #365)
    const innerGroupRef = useRef<THREE.Group>(null);
    const recoilTimeRef = useRef(0);
    const RECOIL_DURATION = 0.25; // 反動アニメーション持続時間（秒）

    // クリティカルフラッシュ用の材質 ref と経過タイマー (B-5)
    const materialRef = useRef<THREE.MeshStandardMaterial>(null);
    const flashTimeRef = useRef(0);
    const FLASH_DURATION = 0.4;

    // 自機識別リング用 ref（密集戦闘時の視認性向上、Issue #426）
    const selfRingRef = useRef<THREE.Mesh>(null);

    const model = useMemo(
        () => resolveMobileSuitModel({ name, master_mobile_suit_id: masterMobileSuitId }),
        [name, masterMobileSuitId],
    );
    const gear = useMemo(
        () => buildLoadout(model, { weapons, missing_parts: missingParts }),
        [model, weapons, missingParts],
    );
    const meshRef = useRef<THREE.SkinnedMesh>(null);
    // 姿勢を合わせ終えた mesh。出てきた直後の機体は、直立から動かさずに今の姿勢で見せる
    const posedMeshRef = useRef<THREE.SkinnedMesh>(null);
    // 中の長さ 1 を機体の高さに合わせるグループ。カメラが離れても見える大きさに保つ
    const unitScaleRef = useRef<THREE.Group>(null);

    useFrame((state, delta) => {
        unitScaleRef.current?.scale.setScalar(getModelHeightAt(vec, state.camera, state.size));

        if (meshRef.current) {
            const isFirst = posedMeshRef.current !== meshRef.current;
            approachPose(meshRef.current, pose, isFirst || isReducedMotion ? Infinity : delta);
            posedMeshRef.current = meshRef.current;
        }

        // B-4: ホバリングアニメーション（宇宙浮遊感）
        if (hoverGroupRef.current) {
            const hpRatio = maxHp > 0 ? currentHp / maxHp : 1;
            // HP 20% 以下: 振幅・周波数を大きくして被弾感を演出
            const amplitude = hpRatio <= 0.2 ? HOVER_AMPLITUDE.critical : HOVER_AMPLITUDE.normal;
            const frequency = hpRatio <= 0.2 ? 1.2 : 0.8;
            hoverGroupRef.current.position.y = isReducedMotion
                ? 0
                : Math.sin(state.clock.elapsedTime * frequency + seedOffset) * amplitude;
        }

        if (!innerGroupRef.current) return;

        // 射撃反動アニメーション (Issue #365)
        if (isAttacking && !isReducedMotion) {
            recoilTimeRef.current = RECOIL_DURATION;
        }
        if (recoilTimeRef.current > 0) {
            recoilTimeRef.current = Math.max(0, recoilTimeRef.current - delta);
            const t = 1 - recoilTimeRef.current / RECOIL_DURATION; // 0 → 1
            // 減衰振動: sin波 × 線形減衰
            const recoil = Math.sin(t * Math.PI * 5) * RECOIL_AMPLITUDE * (1 - t);
            innerGroupRef.current.position.x = recoil;
        } else {
            innerGroupRef.current.position.x = 0;
        }

        // B-5: クリティカルフラッシュ（emissiveIntensity を瞬間的に上げて減衰）
        if (isFlashing) flashTimeRef.current = FLASH_DURATION;
        if (materialRef.current) {
            const baseIntensity = isTargeted ? EMISSIVE_INTENSITY.targeted : EMISSIVE_INTENSITY.normal;
            if (flashTimeRef.current > 0) {
                flashTimeRef.current = Math.max(0, flashTimeRef.current - delta);
                const decay = flashTimeRef.current / FLASH_DURATION; // 1 → 0
                materialRef.current.emissiveIntensity = baseIntensity + 3.0 * decay;
            } else {
                materialRef.current.emissiveIntensity = baseIntensity;
            }
        }

        // 自機識別リングのパルスアニメーション（密集時でも常に動きで目を引くように、Issue #426）
        if (selfRingRef.current) {
            const opacity = 0.6 + Math.sin(state.clock.elapsedTime * 3) * 0.3;
            (selfRingRef.current.material as THREE.MeshBasicMaterial).opacity = opacity;
        }
    });

    // 向き矢印（ArrowHelper）の生成
    const headingArrow = useMemo(() => {
        if (heading === undefined || !isSelf) return null;
        const headingRad = (heading * Math.PI) / 180;
        // バックエンド: direction=[cos,0,sin] (game.x,z の地面平面) → Three.js座標もそのまま (cos, 0, sin)
        const dir = new THREE.Vector3(
            Math.cos(headingRad), 0, Math.sin(headingRad)
        ).normalize();
        const { length, headLength, headWidth } = HEADING_ARROW;
        return new THREE.ArrowHelper(dir, new THREE.Vector3(0, 0, 0), length, 0x4488ff, headLength, headWidth);
    }, [heading, isSelf]);

    // 撃破されたターンのみ爆発のアイコンを表示（前のターンでHPが残っていた場合のみ）
    if (currentHp <= 0) {
        const wasJustDestroyed = prevHp === undefined || prevHp > 0;
        if (!wasJustDestroyed) return null;
        return (
            <ModelHeightOffset position={position} ratio={BODY_HEIGHT_RATIO}>
                <group position={vec}>
                    <Html center>
                        <div
                            className="animate-pulse pointer-events-none select-none"
                            style={{ color: HIT_EFFECT_COLORS.flashRing, filter: "drop-shadow(0 0 8px #ff4400) drop-shadow(0 0 16px #ff8800)" }}
                        >
                            <IconStarburst className="w-9 h-9" />
                        </div>
                    </Html>
                </group>
            </ModelHeightOffset>
        );
    }

    // 警告アイコンのマッピング
    const warningIcons: Record<WarningType, { icon: IconComponent; color: string; label: string }> = {
        ammo: { icon: IconAlertTriangle, color: '#ff9800', label: '弾切れ' },
        cooldown: { icon: IconHourglass, color: '#2196f3', label: 'クールダウン' },
    };

    return (
        <group position={vec}>
            {showSensorRange && sensorRange && <AnimatedSensorRing sensorRange={sensorRange} scale={scale} />}

            <group ref={unitScaleRef}>
                {/* B-4: ホバリングアニメーション用グループ (Issue #367) */}
                <group ref={hoverGroupRef}>
                    {/* heading はゲーム座標の角度。Three.js の Y 軸回転とは向きが逆になる */}
                    <group rotation={[0, -THREE.MathUtils.degToRad(heading ?? 0), 0]}>
                        {/* 射撃反動アニメーション用内側グループ (Issue #365)。機体の前後に揺らす */}
                        <group ref={innerGroupRef}>
                            <MobileSuitModelMesh
                                materialRef={materialRef}
                                meshRef={meshRef}
                                model={model}
                                gear={gear}
                                color={color}
                                isBoosting={isBoosting}
                                isReducedMotion={isReducedMotion}
                            />
                        </group>
                    </group>
                </group>

                {/* ターゲットハイライトリング */}
                {isTargeted && (
                    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, RING_Y, 0]}>
                        <ringGeometry args={[0.28, 0.36, 32]} />
                        <meshBasicMaterial color={0xff4444} side={THREE.DoubleSide} transparent opacity={0.85} />
                    </mesh>
                )}

                {headingArrow && <primitive object={headingArrow} />}

                {/* 機体の上に出す警告アイコン */}
                {warnings && warnings.length > 0 && (
                    <Html position={[0, 1.15, 0]} center>
                        <div className="flex gap-1 items-center pointer-events-none">
                            {warnings.map((warning, idx) => {
                                const info = warningIcons[warning];
                                return (
                                    <div
                                        key={idx}
                                        className="flex flex-col items-center text-xs font-bold px-2 py-1 rounded"
                                        style={{
                                            backgroundColor: 'rgba(0, 0, 0, 0.8)',
                                            border: `2px solid ${info.color}`,
                                            color: info.color
                                        }}
                                    >
                                        <info.icon className="w-5 h-5" />
                                        <span className="text-[10px] whitespace-nowrap">{info.label}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </Html>
                )}

                {/* 自機識別リング: 機体の揺れと反動の影響を受けないよう外側に配置 (Issue #426) */}
                {/* 既存パレットの青系（向き矢印と同じ #4488ff）を使用し、isTargeted/センサーリングとは
                    太さ（幅広）とパルス点滅で区別する。新規の色を導入しない */}
                {isSelf && (
                    <mesh ref={selfRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, RING_Y, 0]}>
                        <ringGeometry args={[0.38, 0.48, 32]} />
                        <meshBasicMaterial color="#4488ff" side={THREE.DoubleSide} transparent opacity={0.8} />
                    </mesh>
                )}

                {/* 制圧中: 実弾の射線と同じ橙（HIT_EFFECT_COLORS.tracerBullet）。ラベルは他のラベルと重ならないよう足元に出す */}
                {isSuppressed && (
                    <>
                        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, RING_Y, 0]}>
                            <ringGeometry args={[0.22, 0.26, 12, 1, 0, Math.PI * 2]} />
                            <meshBasicMaterial color={HIT_EFFECT_COLORS.tracerBullet} side={THREE.DoubleSide} transparent opacity={0.85} wireframe />
                        </mesh>
                        <Html position={[0, -0.26, 0]} center>
                            <div
                                className="pointer-events-none select-none whitespace-nowrap text-[10px] font-bold px-1 bg-black/70"
                                style={{ color: HIT_EFFECT_COLORS.tracerBullet, border: `1px solid ${HIT_EFFECT_COLORS.tracerBullet}` }}
                            >
                                制圧
                            </div>
                        </Html>
                    </>
                )}

                {/* 友軍の識別: 自機リングと同じ青（#4488ff）を使い、細い実線・点滅なしで自機と区別する。
                    ラベルは既存パレットのビーム色（#6fe6ff） */}
                {allyLabel && (
                    <>
                        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, RING_Y, 0]}>
                            <ringGeometry args={[0.32, 0.35, 32]} />
                            <meshBasicMaterial color="#4488ff" side={THREE.DoubleSide} transparent opacity={0.9} />
                        </mesh>
                        <Html position={[0, 1.1, 0]} center>
                            <div
                                className="pointer-events-none select-none whitespace-nowrap text-[10px] font-bold px-1 bg-black/70"
                                style={{ color: "#6fe6ff", border: "1px solid #4488ff" }}
                            >
                                {allyLabel}
                            </div>
                        </Html>
                    </>
                )}
            </group>
        </group>
    );
}
