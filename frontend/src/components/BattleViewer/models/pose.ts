/* frontend/src/components/BattleViewer/models/pose.ts */

import * as THREE from "three";
import type { PartName } from "@/types/battle";
import { getPartPivot } from "./joints";
import type { MobileSuitModel, Vec3 } from "./types";

/** 移動のしかた。float は宇宙と水中、hover は地面の近くを滑る動き、step は横や後ろへの短い跳躍。 */
export type Gait = "idle" | "walk" | "float" | "hover" | "boost" | "step";

export type AttackArm = "RIGHT_ARM" | "LEFT_ARM";

/** 攻撃または被弾の動き。 */
export interface PoseAction {
    kind: "shoot" | "melee" | "hit";
    /** 攻撃または被弾の時刻からの秒数。負のときは、構えや振りかぶりの途中を表す。 */
    elapsed: number;
    /** 武器を使う腕。被弾では使わない。 */
    arm: AttackArm;
}

/** 姿勢を決める、ある時刻の機体の状態。 */
export interface MotionState {
    gait: Gait;
    /** 移動方向の前向き成分（-1〜1）。後退は負。 */
    forward: number;
    /** 移動方向の右向き成分（-1〜1）。 */
    side: number;
    /** 歩行の周期の中の位置（ラジアン）。 */
    phase: number;
    actions: readonly PoseAction[];
    /** 両手で武器を持つか。左手を銃に添える。 */
    holdsWithBothHands?: boolean;
}

export interface Pose {
    /** 部位を付け根で回す角度（度）。z は正で手足が前へ出て、胴と頭は後ろへ傾く。 */
    rotations: Record<PartName, Vec3>;
    /** 機体を持ち上げる高さ。機体の高さに対する比率。 */
    lift: number;
    /** 噴射で押す向き（度）。0 は前、90 は右。噴射を出さないときは undefined。 */
    thrustDeg?: number;
}

/** 部位の回転の順番。左右のひねりを、傾きより外側で掛ける。 */
export const PART_ROTATION_ORDER = "YXZ";

const WALK_SWING_DEG = 28;
const WALK_SIDE_SWING_DEG = 10;
const LEG_LENGTH = 0.48;
// 動きを抑えるときは、足を開いたまま止めて歩行だと分かるようにする。
const REDUCED_WALK_SWING = 0.6;

// 両手で銃を抱える角度。腕は曲がらないので、左手が銃身に届くよう銃を斜めにする。
const TWO_HANDED_CARRY = { rightYawDeg: 50, leftArm: [0, -20, 49] satisfies Vec3 };
// 撃つときは半身になり、左肩を前へ出す。左腕の角度は抱えるときと同じで届く。
const TWO_HANDED_AIM_TORSO_DEG = -50;

/** 動きの始まりと終わり（秒）。この範囲の外では姿勢に影響しない。 */
export const ACTION_WINDOW_S = { before: 0.4, after: 0.9 };

/** `from` で 0、`to` で 1 になる、なめらかな変化を返す。 */
function ramp(from: number, to: number, value: number): number {
    return THREE.MathUtils.smoothstep(value, from, to);
}

function applyWalk(pose: Pose, { forward, side, phase }: MotionState, isReduced: boolean) {
    const { rotations } = pose;
    const swing = isReduced ? REDUCED_WALK_SWING : Math.sin(phase);
    const legX = WALK_SIDE_SWING_DEG * swing * side;
    const legZ = WALK_SWING_DEG * swing * forward;
    rotations.RIGHT_LEG = [-legX, 0, legZ];
    rotations.LEFT_LEG = [legX, 0, -legZ];
    rotations.LEFT_ARM = [0, 0, legZ * 0.8];
    rotations.RIGHT_ARM = [0, 0, -legZ * 0.25];
    rotations.TORSO = [5 * side, 6 * swing * forward, forward >= 0 ? -7 * forward : -9 * forward];
    // 脚を開いた分だけ腰を下げ、足が地面から浮かないようにする
    const spread = THREE.MathUtils.degToRad(Math.hypot(legX, legZ));
    pose.lift = -LEG_LENGTH * (1 - Math.cos(spread));
}

function applyGlide(pose: Pose, { forward, side }: MotionState, strength: number) {
    const { rotations } = pose;
    rotations.TORSO = [9 * side * strength, 0, -15 * forward * strength];
    rotations.RIGHT_LEG = [10 * side * strength, 0, -24 * forward * strength];
    rotations.LEFT_LEG = [10 * side * strength, 0, -10 * forward * strength];
    rotations.RIGHT_ARM = [0, 0, 13 * forward * strength];
    rotations.LEFT_ARM = [0, 0, -8 * forward * strength];
    pose.lift = 0.03;
}

function applyBoost(pose: Pose, { forward, side }: MotionState) {
    const { rotations } = pose;
    rotations.TORSO = [22 * side, 0, -34 * forward];
    rotations.RIGHT_LEG = [26 * side, 0, -52 * forward];
    rotations.LEFT_LEG = [26 * side, 0, -34 * forward];
    rotations.RIGHT_ARM = [0, 0, 30 * forward];
    rotations.LEFT_ARM = [0, 0, -18 * forward];
    pose.lift = 0.05;
    pose.thrustDeg = 0;
}

function applyStep(pose: Pose, { forward, side }: MotionState) {
    const { rotations } = pose;
    // 動く側へ上体を倒し、膝をためた脚を反対側へ流す
    rotations.TORSO = [30 * side, 0, -24 * forward];
    rotations.RIGHT_LEG = [38 * side - 10, 0, 16 - 44 * forward];
    rotations.LEFT_LEG = [38 * side + 10, 0, -16 - 30 * forward];
    rotations.LEFT_ARM = [24 * side - 14, 0, 12];
    pose.lift = 0.04;
    pose.thrustDeg = THREE.MathUtils.radToDeg(Math.atan2(side, forward));
}

function applyTwoHandedCarry({ rotations }: Pose) {
    rotations.RIGHT_ARM = [0, TWO_HANDED_CARRY.rightYawDeg, 0];
    rotations.LEFT_ARM = [...TWO_HANDED_CARRY.leftArm];
}

function applyShoot(
    { rotations }: Pose,
    { elapsed, arm }: PoseAction,
    { gait, holdsWithBothHands }: MotionState,
    isReduced: boolean,
) {
    const weight = ramp(-0.3, -0.05, elapsed) * (1 - ramp(0.5, ACTION_WINDOW_S.after, elapsed));
    // 射線は撃った時刻の銃口から出る。反動はその後に始める
    const kick = isReduced || elapsed <= 0 ? 0 : Math.exp(-elapsed * 6);
    const armSide = arm === "RIGHT_ARM" ? 1 : -1;
    const { TORSO: torso, [arm]: weaponArm } = rotations;

    torso[1] = THREE.MathUtils.lerp(torso[1], holdsWithBothHands ? TWO_HANDED_AIM_TORSO_DEG : 24 * armSide, weight);
    // 胴の傾きとひねりを腕で打ち消し、銃を正面へ水平に向ける
    weaponArm[1] = THREE.MathUtils.lerp(weaponArm[1], -torso[1], weight);
    weaponArm[2] = THREE.MathUtils.lerp(weaponArm[2], -torso[2], weight) + 18 * kick;
    torso[2] += 9 * kick;
    if (holdsWithBothHands) rotations.LEFT_ARM[2] += 18 * kick;
    else if (arm === "RIGHT_ARM") rotations.LEFT_ARM[2] = THREE.MathUtils.lerp(rotations.LEFT_ARM[2], 58, weight);
    if (gait === "idle") {
        rotations.RIGHT_LEG[2] -= 14 * armSide * weight;
        rotations.LEFT_LEG[2] += 14 * armSide * weight;
    }
}

function applyMelee({ rotations }: Pose, { elapsed, arm }: PoseAction, isReduced: boolean) {
    const windUp = isReduced ? 0 : ramp(-ACTION_WINDOW_S.before, -0.12, elapsed) * (1 - ramp(-0.08, 0.06, elapsed));
    const slash = ramp(-0.08, 0.06, elapsed) * (1 - ramp(0.3, 0.7, elapsed));
    const armSide = arm === "RIGHT_ARM" ? 1 : -1;
    rotations[arm][2] += 85 * windUp - 50 * slash;
    rotations.TORSO[1] += armSide * (34 * slash - 28 * windUp);
    rotations.TORSO[2] += 8 * windUp - 20 * slash;
    rotations.RIGHT_LEG[2] += armSide * (24 * slash - 16 * windUp);
    rotations.LEFT_LEG[2] += armSide * (12 * windUp - 26 * slash);
}

function applyHit({ rotations }: Pose, { elapsed }: PoseAction) {
    if (elapsed < 0) return;
    const weight = Math.exp(-elapsed * 6);
    rotations.TORSO[2] += 20 * weight;
    rotations.LEFT_ARM[2] += 25 * weight;
    rotations.RIGHT_ARM[2] += 12 * weight;
}

/**
 * 機体の状態から、部位の角度を決める。
 *
 * 同じ状態なら必ず同じ姿勢を返す。経過を内部に持つと、シークや巻き戻しで姿勢が崩れる。
 *
 * Args:
 *   isReduced: 足踏みと反動を止め、傾きと構えだけを残す。
 */
export function computePose(state: MotionState, isReduced = false): Pose {
    const pose: Pose = {
        rotations: {
            HEAD: [0, 0, 0],
            TORSO: [0, 0, 0],
            RIGHT_ARM: [0, 0, 0],
            LEFT_ARM: [0, 0, 0],
            RIGHT_LEG: [0, 0, 0],
            LEFT_LEG: [0, 0, 0],
        },
        lift: 0,
    };
    if (state.gait === "walk") applyWalk(pose, state, isReduced);
    if (state.gait === "float") applyGlide(pose, state, 1);
    if (state.gait === "hover") applyGlide(pose, state, 0.55);
    if (state.gait === "boost") applyBoost(pose, state);
    if (state.gait === "step") applyStep(pose, state);

    // 格闘では片手を離して振るため、抱える姿勢にしない
    const holdsWithBothHands = state.holdsWithBothHands && !state.actions.some(({ kind }) => kind === "melee");
    if (holdsWithBothHands) applyTwoHandedCarry(pose);

    // 頭は胴に付いて動く。移動と構えでは、顔を正面に残す
    const travelPitch = pose.rotations.TORSO[2];
    for (const action of state.actions) {
        if (action.kind === "shoot") applyShoot(pose, action, { ...state, holdsWithBothHands }, isReduced);
        if (action.kind === "melee") applyMelee(pose, action, isReduced);
        if (action.kind === "hit" && !isReduced) applyHit(pose, action);
    }
    pose.rotations.HEAD = [0, -pose.rotations.TORSO[1], -travelPitch * 0.8];
    return pose;
}

/** 姿勢を取った腕の上の点を、機体の座標で返す。 */
export function applyArmPose(model: MobileSuitModel, pose: Pose, arm: AttackArm, point: THREE.Vector3): THREE.Vector3 {
    for (const part of [arm, "TORSO"] as const) {
        const pivot = new THREE.Vector3(...getPartPivot(model, part));
        const [x, y, z] = pose.rotations[part].map(THREE.MathUtils.degToRad);
        point.sub(pivot).applyEuler(new THREE.Euler(x, y, z, PART_ROTATION_ORDER)).add(pivot);
    }
    point.y += pose.lift;
    return point;
}
