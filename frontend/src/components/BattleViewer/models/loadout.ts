/* frontend/src/components/BattleViewer/models/loadout.ts */

import * as THREE from "three";
import type { MobileSuit, PartName, Weapon } from "@/types/battle";
import { usesBothHands } from "@/utils/weaponSlots";
import { GEAR, resolveWeaponGear, type GearId } from "./gear";
import { getJoints } from "./joints";
import { applyArmPose, type Pose } from "./pose";
import type { GearModel, MobileSuitModel, Vec3 } from "./types";

/** 機体に取り付けた武器または盾 1 個。 */
export interface MountedGear {
    gearId: GearId;
    /** 一緒に動く部位。 */
    part: PartName;
    /** 武器の座標を、機体の座標に直す行列。 */
    matrix: THREE.Matrix4;
    /** 同じ取り付け方かを見分けるための文字列。 */
    key: string;
    /** 武器スロットの番号。盾には無い。 */
    slot?: number;
}

type LoadoutSource = Pick<MobileSuit, "missing_parts"> & { weapons?: readonly Weapon[] };

const RIGHT_HAND_SLOT = 0;
export const LEFT_HAND_SLOT = 1;
// 背中の武器は X 字に交差させる。3 本目からは隠れて見えないので出さない。
const BACK_TILTS_DEG = [35, -35];

function matrixOf([x, y, z]: Vec3, [rx, ry, rz]: Vec3): THREE.Matrix4 {
    const euler = new THREE.Euler(...[rx, ry, rz].map(THREE.MathUtils.degToRad));
    return new THREE.Matrix4().makeRotationFromEuler(euler).setPosition(x, y, z);
}

/** 省略された取り付け位置を、肩の位置から決めて返す。 */
function getMounts(model: MobileSuitModel): Record<"rightHand" | "leftHand" | "back", Vec3> {
    const shoulderZ = getJoints(model).shoulder[2];
    return {
        rightHand: [0.15, 0.55, shoulderZ],
        leftHand: [0.04, 0.42, -shoulderZ],
        back: [-0.22, 0.72, 0],
        ...model.mounts,
    };
}

/** 武器を囲む箱の中心を返す。背中では、握る位置ではなく中心で合わせる。 */
function centerOf(gear: GearModel): Vec3 {
    const box = new THREE.Box3();
    gear.parts.forEach(({ size, pos, rot = [0, 0, 0] }) => {
        const [x, y, z] = size;
        const part = new THREE.Box3(new THREE.Vector3(-x / 2, -y / 2, -z / 2), new THREE.Vector3(x / 2, y / 2, z / 2));
        box.union(part.applyMatrix4(matrixOf(pos, rot)));
    });
    return box.getCenter(new THREE.Vector3()).toArray();
}

/** スロットの役割（右腕・左腕・背中の順。両手持ちなら 2 番目から背中）に合わせて武器を取り付ける。 */
function mountWeapon(model: MobileSuitModel, weapon: Weapon, slot: number, bothHandsUsed: boolean): MountedGear | null {
    const gearId = resolveWeaponGear(weapon);
    const gear: GearModel = GEAR[gearId];
    const { rightHand, leftHand, back } = getMounts(model);

    if (slot === RIGHT_HAND_SLOT || (slot === LEFT_HAND_SLOT && !bothHandsUsed)) {
        const isRight = slot === RIGHT_HAND_SLOT;
        const [x, y, z] = isRight ? rightHand : leftHand;
        // 担ぐ武器は、下ろした左手に合わせると砲身が肩より低くなる
        const height = gear.isShouldered ? rightHand[1] : y;
        return {
            gearId,
            part: isRight ? "RIGHT_ARM" : "LEFT_ARM",
            matrix: matrixOf([x, height, z], [0, 0, gear.handTiltDeg ?? 0]),
            key: `${gearId}@${isRight ? "right" : "left"}`,
            slot,
        };
    }

    const firstBackSlot = bothHandsUsed ? LEFT_HAND_SLOT : LEFT_HAND_SLOT + 1;
    const tilt = BACK_TILTS_DEG[slot - firstBackSlot];
    if (tilt === undefined) return null;
    const [cx, cy, cz] = centerOf(gear);
    return {
        gearId,
        part: "TORSO",
        matrix: matrixOf(back, [tilt, 0, 90]).multiply(new THREE.Matrix4().makeTranslation(-cx, -cy, -cz)),
        key: `${gearId}@back${tilt}`,
        slot,
    };
}

/**
 * 装備中の武器と盾を、機体に取り付けた状態で返す。
 *
 * 失っている部位に付くものは含めない。盾はまだ装備データが無いため、機体の標準の盾を付ける。
 */
export function buildLoadout(model: MobileSuitModel, unit: LoadoutSource): MountedGear[] {
    const bothHandsUsed = usesBothHands(unit.weapons);
    const mounted = (unit.weapons ?? []).map((weapon, slot) => mountWeapon(model, weapon, slot, bothHandsUsed));
    if (model.standardShield) {
        const { gearId, part, pos } = model.standardShield;
        mounted.push({ gearId, part, matrix: matrixOf(pos, [0, 0, 0]), key: `${gearId}@shield` });
    }
    return mounted.filter((gear) => gear !== null).filter((gear) => !unit.missing_parts?.includes(gear.part));
}

/** 武器を ID、武器名の順に探し、スロットの番号を返す。無ければ -1。 */
export function findWeaponSlot(weapons: readonly Weapon[], weapon: { id?: string; name?: string }): number {
    const slotById = weapons.findIndex(({ id }) => id === weapon.id);
    return slotById >= 0 ? slotById : weapons.findIndex(({ name }) => name === weapon.name);
}

/**
 * 射線の始点を、機体の足元からのずれで返す。単位は機体の高さで、向きはシーンの軸に合わせる。
 *
 * 手に持つ武器だけに使える。背中の武器や、どの武器か分からない攻撃では undefined を返す。
 */
export function getMuzzleOffset(
    model: MobileSuitModel,
    unit: LoadoutSource,
    weapon: { id?: string; name?: string },
    headingDeg = 0,
    pose?: Pose,
): { x: number; y: number; z: number } | undefined {
    const slot = findWeaponSlot(unit.weapons ?? [], weapon);
    const mounted = buildLoadout(model, unit).find((gear) => gear.slot === slot && gear.part !== "TORSO");
    const muzzle = mounted && (GEAR[mounted.gearId] as GearModel).muzzle;
    if (!mounted || !muzzle) return undefined;

    const point = new THREE.Vector3(...muzzle).applyMatrix4(mounted.matrix);
    if (pose) applyArmPose(model, pose, mounted.part === "LEFT_ARM" ? "LEFT_ARM" : "RIGHT_ARM", point);
    const { x, y, z } = point.applyAxisAngle(new THREE.Vector3(0, 1, 0), -THREE.MathUtils.degToRad(headingDeg));
    return { x, y, z };
}
