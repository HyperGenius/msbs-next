/* frontend/src/components/BattleViewer/utils/unitMotion.ts */

import type { BattleLog, MobileSuit, PartName, Vector3, Weapon } from "@/types/battle";
import { usesBothHands } from "@/utils/weaponSlots";
import { resolveWeaponGear, type GearId } from "../models/gear";
import { findWeaponSlot, LEFT_HAND_SLOT } from "../models/loadout";
import { ACTION_WINDOW_S, type AttackArm, type Gait, type MotionState, type PoseAction } from "../models/pose";
import type { MobileSuitModel } from "../models/types";
import { MODEL_BASE_HEIGHT } from "./modelScale";

const POSITION_SCALE = 0.05;
// 右足と左足を 1 回ずつ運ぶ間に進む距離。機体の高さに対する比率で、脚の振り幅に合わせる。
const WALK_CYCLE_RATIO = 0.8;
const WALK_CYCLE_M = (MODEL_BASE_HEIGHT * WALK_CYCLE_RATIO) / POSITION_SCALE;
const MIN_MOVING_SPEED_MPS = 5;

const MELEE_GEAR: ReadonlySet<GearId> = new Set<GearId>(["saber", "axe", "rod"]);
const FLOATING_ENVIRONMENTS: ReadonlySet<string> = new Set(["SPACE", "UNDERWATER"]);
const LEGS: readonly PartName[] = ["RIGHT_LEG", "LEFT_LEG"];
const ARMS: readonly PartName[] = ["RIGHT_ARM", "LEFT_ARM"];

/** 1 機が攻撃した、または被弾した時刻。 */
export interface UnitAction {
    timestamp: number;
    kind: PoseAction["kind"];
    arm: AttackArm;
}

type WeaponRef = { id?: string; name?: string };

function toAttack(unit: MobileSuit | undefined, timestamp: number, weaponRef: WeaponRef, isMelee: boolean): UnitAction {
    const slot = unit ? findWeaponSlot(unit.weapons ?? [], weaponRef) : -1;
    const weapon = unit?.weapons?.[slot] ?? (weaponRef.name ? { name: weaponRef.name } : undefined);
    const usesMeleeWeapon = weapon !== undefined && MELEE_GEAR.has(resolveWeaponGear(weapon));
    return {
        timestamp,
        kind: isMelee || usesMeleeWeapon ? "melee" : "shoot",
        arm: slot === LEFT_HAND_SLOT && !usesBothHands(unit?.weapons) ? "LEFT_ARM" : "RIGHT_ARM",
    };
}

/** ログから、機体ごとの攻撃と被弾を時刻順に集める。 */
export function collectUnitActions(logs: readonly BattleLog[], units: readonly MobileSuit[]): Map<string, UnitAction[]> {
    const unitsById = new Map(units.map((unit) => [String(unit.id), unit]));
    const actions = new Map<string, UnitAction[]>();
    const add = (unitId: string, action: UnitAction) => {
        const list = actions.get(unitId);
        if (list) list.push(action);
        else actions.set(unitId, [action]);
    };

    for (const { action_type: type, timestamp, actor_id, target_id, damage, details, ...log } of logs) {
        const isClash = type === "MELEE_CLASH";
        if (type !== "ATTACK" && type !== "MISS" && type !== "MELEE_COMBO" && !isClash) continue;
        if (actor_id) {
            const weapon = { id: log.weapon_id, name: log.weapon_name };
            add(actor_id, toAttack(unitsById.get(actor_id), timestamp, weapon, isClash || type === "MELEE_COMBO"));
        }
        if (!target_id) continue;
        if (isClash) {
            const name = details?.target_weapon_name;
            const weapon = { name: typeof name === "string" ? name : undefined };
            add(target_id, toAttack(unitsById.get(target_id), timestamp, weapon, true));
        } else if (type !== "MISS" && damage) {
            add(target_id, { timestamp, kind: "hit", arm: "RIGHT_ARM" });
        }
    }
    return actions;
}

/** 今の姿勢に影響する動きを、攻撃と被弾から 1 つずつ選ぶ。連射では時刻が最も近いものにする。 */
function pickActions(actions: readonly UnitAction[], currentTimestamp: number): PoseAction[] {
    let attack: PoseAction | undefined;
    let hit: PoseAction | undefined;
    for (const { timestamp, kind, arm } of actions) {
        const elapsed = currentTimestamp - timestamp;
        if (elapsed < -ACTION_WINDOW_S.before) break;
        if (elapsed > ACTION_WINDOW_S.after) continue;
        const action = { kind, elapsed, arm };
        if (kind !== "hit") {
            if (!attack || Math.abs(elapsed) < Math.abs(attack.elapsed)) attack = action;
        } else if (elapsed >= 0) {
            hit = action;
        }
    }
    return [attack, hit].filter((action) => action !== undefined);
}

/** 機体の状態と環境から、その時刻の動きを決める。 */
export function getUnitMotion({
    state,
    model,
    missingParts,
    weapons,
    environment,
    actions = [],
    currentTimestamp,
}: {
    state: { velocity?: Vector3; heading?: number; isBoosting: boolean; isStepping?: boolean; travelledM: number };
    model: MobileSuitModel;
    missingParts?: readonly PartName[];
    weapons?: readonly Weapon[];
    environment: string;
    actions?: readonly UnitAction[];
    currentTimestamp: number;
}): MotionState {
    const { velocity, heading, isBoosting, isStepping, travelledM } = state;
    const isMoving = velocity !== undefined && Math.hypot(velocity.x, velocity.z) >= MIN_MOVING_SPEED_MPS;

    let forward = isBoosting ? 1 : 0;
    let side = 0;
    if (isMoving) {
        // heading は胴体の向きで、移動方向とは違う。差から前進・横移動・後退を分ける
        const offset = Math.atan2(velocity.z, velocity.x) - ((heading ?? 0) * Math.PI) / 180;
        forward = Math.cos(offset);
        side = Math.sin(offset);
    }

    let gait: Gait = "idle";
    if (isStepping) gait = "step";
    else if (isBoosting) gait = "boost";
    else if (isMoving && FLOATING_ENVIRONMENTS.has(environment)) gait = "float";
    else if (isMoving && (model.isHover || LEGS.some((leg) => missingParts?.includes(leg)))) gait = "hover";
    else if (isMoving) gait = "walk";

    return {
        gait,
        forward,
        side,
        phase: (travelledM / WALK_CYCLE_M) * Math.PI * 2,
        actions: pickActions(actions, currentTimestamp),
        holdsWithBothHands: usesBothHands(weapons) && !ARMS.some((arm) => missingParts?.includes(arm)),
    };
}
