/* frontend/src/components/BattleViewer/__stories__/ModelPreviewStage.tsx */

"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { MountedGear } from "../models/loadout";
import { PART_ROTATION_ORDER, type Pose } from "../models/pose";
import type { MobileSuitModel } from "../models/types";
import { MobileSuitModelMesh } from "../scene/MobileSuitModelMesh";

interface EquippedModel {
    model: MobileSuitModel;
    gear: readonly MountedGear[];
}

interface PreviewProps extends EquippedModel {
    color: string;
    emissiveIntensity: number;
}

// 初期カメラは自機から (50, 50, 50) の位置にあり、この角度で見下ろす。
const BATTLE_CAMERA_PITCH_DEG = THREE.MathUtils.radToDeg(Math.atan(1 / Math.SQRT2));

/** ビューアの環境光に、立体を見せるための平行光源を足した照明。 */
function PreviewLights() {
    return (
        <>
            <ambientLight intensity={0.5} />
            <directionalLight position={[2, 4, 3]} intensity={1.4} />
        </>
    );
}

// 手足を振る向き。左右を逆に振ると、付け根のずれが見えやすい。
const LIMB_SWING = { RIGHT_ARM: 1, LEFT_ARM: -1, RIGHT_LEG: -1, LEFT_LEG: 1, HEAD: 0.5 };

/** 子の機体の手足と頭を、付け根で前後に回す。 */
function SwungLimbs({ swingDeg, children }: { swingDeg: number; children: ReactNode }) {
    const ref = useRef<THREE.Group>(null);
    useLayoutEffect(() => {
        for (const [part, direction] of Object.entries(LIMB_SWING)) {
            const limb = ref.current?.getObjectByName(part);
            if (limb) limb.rotation.z = THREE.MathUtils.degToRad(swingDeg * direction);
        }
    });
    return <group ref={ref}>{children}</group>;
}

/** 子の機体に、戦闘中と同じ姿勢を取らせる。 */
function PosedLimbs({ pose, children }: { pose: Pose; children: ReactNode }) {
    const ref = useRef<THREE.Group>(null);
    useLayoutEffect(() => {
        for (const [part, angles] of Object.entries(pose.rotations)) {
            const [x, y, z] = angles.map(THREE.MathUtils.degToRad);
            ref.current?.getObjectByName(part)?.rotation.set(x, y, z, PART_ROTATION_ORDER);
        }
    });
    return <group ref={ref}>{children}</group>;
}

/** 指定した向きと見下ろし角でモデルを置く。yawDeg が 0 のとき正面がカメラを向く。 */
function PosedModel({
    yawDeg,
    pitchDeg,
    swingDeg = 0,
    pose,
    ...preview
}: PreviewProps & { yawDeg: number; pitchDeg: number; swingDeg?: number; pose?: Pose }) {
    const mesh = <MobileSuitModelMesh {...preview} />;
    return (
        <group rotation={[THREE.MathUtils.degToRad(pitchDeg), 0, 0]}>
            <group rotation={[0, THREE.MathUtils.degToRad(yawDeg - 90), 0]}>
                <group position={[0, -0.5, 0]}>
                    {pose ? (
                        <PosedLimbs pose={pose}>{mesh}</PosedLimbs>
                    ) : (
                        <SwungLimbs swingDeg={swingDeg}>{mesh}</SwungLimbs>
                    )}
                </group>
            </group>
        </group>
    );
}

/** 1 画面分の Canvas。1 単位が 1px になる正投影で描く。 */
function PixelCanvas({ width, height, children }: { width: number; height: number; children: ReactNode }) {
    return (
        <div style={{ width, height }}>
            <Canvas orthographic camera={{ position: [0, 0, 1000], zoom: 1, near: 1, far: 2000 }} dpr={[1, 2]}>
                <PreviewLights />
                {children}
            </Canvas>
        </div>
    );
}

/** ドラッグで回しながら形を確かめる。 */
export function ModelTurntable({ autoRotate, ...preview }: PreviewProps & { autoRotate: boolean }) {
    return (
        <div style={{ height: 560 }}>
            <Canvas camera={{ position: [1.5, 1.2, 1.5], fov: 40 }} dpr={[1, 2]}>
                <PreviewLights />
                <gridHelper args={[4, 16, "#2f6f4f", "#16351f"]} />
                <MobileSuitModelMesh {...preview} />
                <OrbitControls target={[0, 0.5, 0]} autoRotate={autoRotate} minDistance={1} maxDistance={6} />
            </Canvas>
        </div>
    );
}

const VIEWS = [
    { label: "正面", yawDeg: 0, pitchDeg: 0 },
    { label: "右側面", yawDeg: 90, pitchDeg: 0 },
    { label: "背面", yawDeg: 180, pitchDeg: 0 },
    { label: "斜め上（初期カメラの角度）", yawDeg: -45, pitchDeg: BATTLE_CAMERA_PITCH_DEG },
];
const VIEW_CELL_PX = 280;
const VIEW_MODEL_PX = 230;

/** 4 方向から並べて見る。`swingDeg` で手足を付け根から振る。`pose` を渡すと、その姿勢にする。 */
export function ModelViews(preview: PreviewProps & { swingDeg?: number; pose?: Pose }) {
    const width = VIEW_CELL_PX * VIEWS.length;
    return (
        <div className="p-4 overflow-x-auto text-sm text-gray-200">
            <div className="flex" style={{ width }}>
                {VIEWS.map(({ label }) => (
                    <div key={label} className="text-center" style={{ width: VIEW_CELL_PX }}>{label}</div>
                ))}
            </div>
            <PixelCanvas width={width} height={300}>
                {VIEWS.map(({ label, ...angle }, i) => (
                    <group key={label} position={[(i + 0.5) * VIEW_CELL_PX - width / 2, 0, 0]} scale={VIEW_MODEL_PX}>
                        <PosedModel {...preview} {...angle} />
                    </group>
                ))}
            </PixelCanvas>
        </div>
    );
}

const SIZE_ROWS = [
    { px: 58, label: "58px：PC で最も寄ったとき" },
    { px: 35, label: "35px：PC の最小サイズ" },
    { px: 22, label: "22px：スマホの最小サイズ" },
    { px: 20, label: "20px：PC の初期カメラ、拡大なし" },
    { px: 12, label: "12px：スマホの初期カメラ、拡大なし" },
];
const SIZE_ROW_PX = 96;
const SIZE_COLUMN_PX = 84;
const YAW_STEPS_DEG = [0, 45, 90, 135, 180, 225, 270, 315];

interface SizeRow extends EquippedModel {
    label: string;
    px: number;
}

/** 1 行に 1 機種・1 サイズを割り当て、初期カメラの角度で 8 方向を並べる。 */
function SizeGrid({ rows, color, emissiveIntensity }: Omit<PreviewProps, keyof EquippedModel> & { rows: SizeRow[] }) {
    const width = SIZE_COLUMN_PX * YAW_STEPS_DEG.length;
    const height = SIZE_ROW_PX * rows.length;
    return (
        <div className="p-4 flex gap-4 overflow-x-auto text-sm text-gray-200">
            <PixelCanvas width={width} height={height}>
                {rows.map(({ label, px, model, gear }, row) =>
                    YAW_STEPS_DEG.map((yawDeg, column) => (
                        <group
                            key={`${label}-${yawDeg}`}
                            position={[
                                (column + 0.5) * SIZE_COLUMN_PX - width / 2,
                                height / 2 - (row + 0.5) * SIZE_ROW_PX,
                                0,
                            ]}
                            scale={px}
                        >
                            <PosedModel
                                model={model}
                                gear={gear}
                                color={color}
                                emissiveIntensity={emissiveIntensity}
                                yawDeg={yawDeg}
                                pitchDeg={BATTLE_CAMERA_PITCH_DEG}
                            />
                        </group>
                    )),
                )}
            </PixelCanvas>
            <div className="shrink-0">
                {rows.map(({ label }) => (
                    <div key={label} className="flex items-center" style={{ height: SIZE_ROW_PX }}>{label}</div>
                ))}
            </div>
        </div>
    );
}

/** 戦闘中の大きさごとに、1 機種の見え方を確かめる。 */
export function ModelSizes({ model, gear, ...look }: PreviewProps) {
    return <SizeGrid {...look} rows={SIZE_ROWS.map((row) => ({ ...row, model, gear }))} />;
}

const COMPARISON_SIZES_PX = [35, 22];

/** 全機種を最小サイズで並べ、互いに見分けられるかを確かめる。 */
export function ModelComparison({
    models,
    ...look
}: Omit<PreviewProps, keyof EquippedModel> & { models: Record<string, EquippedModel> }) {
    const rows = COMPARISON_SIZES_PX.flatMap((px) =>
        Object.entries(models).map(([id, equipped]) => ({ label: `${px}px：${id}`, px, ...equipped })),
    );
    return <SizeGrid {...look} rows={rows} />;
}

const LOADOUT_MODEL_PX = 72;

/** 1 機種に武器を持ち替えさせ、持ち方と形を確かめる。 */
export function ModelLoadouts({
    loadouts,
    ...look
}: Omit<PreviewProps, keyof EquippedModel> & { loadouts: Record<string, EquippedModel> }) {
    const rows = Object.entries(loadouts).map(([label, equipped]) => ({ label, px: LOADOUT_MODEL_PX, ...equipped }));
    return <SizeGrid {...look} rows={rows} />;
}
