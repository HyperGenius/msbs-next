/* frontend/src/components/BattleViewer/__stories__/battleLogFixtures.ts */

import { BattleLog, MobileSuit, Vector3, Weapon } from "@/types/battle";

// Storybook 専用のバトルログ生成ヘルパー。
// message の文言は backend/app/engine/combat.py の出力に合わせる。
// 演出判定が message の文字列に依存するため、文言がずれると本番で出ない演出を再現してしまう。

export const PLAYER_ID = "story-player";
export const ENEMY_ID = "story-enemy";

/** 自機の初期位置（フィールド中央付近）。 */
export const PLAYER_ORIGIN: Vector3 = { x: 2300, y: 0, z: 2500 };

export const WEAPONS = {
    BEAM_RIFLE: {
        id: "beam_rifle",
        name: "ビームライフル",
        power: 300,
        range: 600,
        accuracy: 70,
        type: "BEAM",
        weapon_type: "RANGED",
        en_cost: 50,
    },
    MACHINE_GUN: {
        id: "zaku_mg",
        name: "ザクマシンガン",
        power: 60,
        range: 400,
        accuracy: 60,
        type: "PHYSICAL",
        weapon_type: "RANGED",
        max_ammo: 30,
    },
    BEAM_SABER: {
        id: "beam_saber",
        name: "ビームサーベル",
        power: 250,
        range: 50,
        accuracy: 80,
        type: "BEAM",
        weapon_type: "MELEE",
        is_melee: true,
    },
    HEAT_HAWK: {
        id: "heat_hawk",
        name: "ヒートホーク",
        power: 200,
        range: 50,
        accuracy: 75,
        type: "PHYSICAL",
        weapon_type: "MELEE",
        is_melee: true,
    },
    SPRAY_GUN: {
        id: "beam_spray_gun",
        name: "Beam Spray Gun",
        power: 180,
        range: 400,
        accuracy: 70,
        type: "BEAM",
        weapon_type: "RANGED",
    },
    SNIPER_RIFLE: {
        id: "sniper_rifle",
        name: "スナイパーライフル",
        power: 480,
        range: 1100,
        accuracy: 90,
        type: "BEAM",
        weapon_type: "RANGED",
        is_two_handed: true,
    },
    GIANT_BAZOOKA: {
        id: "giant_bazooka",
        name: "Giant Bazooka",
        power: 180,
        range: 450,
        accuracy: 55,
        type: "PHYSICAL",
        weapon_type: "RANGED",
    },
    HEAT_ROD: {
        id: "heat_rod",
        name: "Heat Rod",
        power: 140,
        range: 300,
        accuracy: 70,
        type: "PHYSICAL",
        weapon_type: "MELEE",
        is_melee: true,
    },
} satisfies Record<string, Weapon>;

export type WeaponKey = keyof typeof WEAPONS;

export function makeMobileSuit(overrides: Partial<MobileSuit> & Pick<MobileSuit, "id" | "name" | "side">): MobileSuit {
    return {
        max_hp: 1000,
        current_hp: 1000,
        armor: 20,
        mobility: 1.5,
        sensor_range: 800,
        position: { x: 0, y: 0, z: 0 },
        weapons: [WEAPONS.BEAM_RIFLE, WEAPONS.BEAM_SABER],
        tactics: { priority: "CLOSEST", range: "BALANCED" },
        max_en: 1000,
        ...overrides,
    };
}

function baseLog(timestamp: number, actor: MobileSuit, pos: Vector3): BattleLog {
    return {
        timestamp,
        actor_id: actor.id,
        action_type: "WAIT",
        message: "",
        position_snapshot: pos,
    };
}

/** backend の _get_damage_description と同じ閾値でダメージ表現を返す。 */
function damageDescription(damage: number, target: MobileSuit): string {
    const ratio = damage / Math.max(1, target.max_hp);
    if (ratio >= 0.2) return "致命的なヒット";
    if (ratio >= 0.1) return "手痛いダメージ";
    if (ratio >= 0.05) return "ダメージ";
    return "軽微なダメージ";
}

function attackLogBase(actor: MobileSuit, weapon: Weapon, hitChance: number): string {
    return `${actor.name}が[${weapon.name}]で攻撃！ (命中: ${hitChance}%)`;
}

export function moveLog(
    timestamp: number,
    actor: MobileSuit,
    pos: Vector3,
    velocity?: Vector3,
    heading?: number,
): BattleLog {
    return {
        ...baseLog(timestamp, actor, pos),
        action_type: "MOVE",
        message: `${actor.name}が移動中`,
        velocity_snapshot: velocity,
        heading,
    };
}

export function detectionLog(timestamp: number, actor: MobileSuit, target: MobileSuit, pos: Vector3): BattleLog {
    return {
        ...baseLog(timestamp, actor, pos),
        action_type: "DETECTION",
        target_id: target.id,
        message: `${actor.name}が中距離に${target.name}を発見！`,
    };
}

export function attackHitLog(params: {
    timestamp: number;
    actor: MobileSuit;
    target: MobileSuit;
    actorPos: Vector3;
    weapon: Weapon;
    damage: number;
    isCrit?: boolean;
    /** EN 武器の場合は消費後の EN 残量を { en } で渡す（Issue #533） */
    details?: Record<string, unknown>;
}): BattleLog {
    const { timestamp, actor, target, actorPos, weapon, damage, isCrit = false, details } = params;
    const desc = damageDescription(damage, target);
    const hitText = isCrit ? " -> ★★ クリティカルヒット！！" : " -> 命中！";
    const damageText = isCrit
        ? ` 弱点を的確に捉え、${target.name}に${damage}ダメージ！（${desc}）`
        : ` ${target.name}に${damage}ダメージ！（${desc}）`;
    return {
        ...baseLog(timestamp, actor, actorPos),
        action_type: "ATTACK",
        target_id: target.id,
        damage,
        target_max_hp: target.max_hp,
        message: `${attackLogBase(actor, weapon, 65)}${hitText}${damageText}`,
        weapon_name: weapon.name,
        weapon_id: weapon.id,
        is_crit: isCrit,
        details,
    };
}

export function missLog(params: {
    timestamp: number;
    actor: MobileSuit;
    target: MobileSuit;
    actorPos: Vector3;
    weapon: Weapon;
}): BattleLog {
    const { timestamp, actor, target, actorPos, weapon } = params;
    return {
        ...baseLog(timestamp, actor, actorPos),
        action_type: "MISS",
        target_id: target.id,
        message: `${attackLogBase(actor, weapon, 40)} -> ${target.name}に回避された！`,
        weapon_name: weapon.name,
        weapon_id: weapon.id,
    };
}

export function meleeComboLog(params: {
    timestamp: number;
    actor: MobileSuit;
    target: MobileSuit;
    actorPos: Vector3;
    weapon: Weapon;
    comboCount: number;
    totalDamage: number;
}): BattleLog {
    const { timestamp, actor, target, actorPos, weapon, comboCount, totalDamage } = params;
    const comboMessage = `${comboCount}Combo ${totalDamage}ダメージ!!`;
    return {
        ...baseLog(timestamp, actor, actorPos),
        action_type: "MELEE_COMBO",
        target_id: target.id,
        damage: totalDamage,
        target_max_hp: target.max_hp,
        message: `${actor.name} の格闘コンボ！ ${comboMessage}`,
        weapon_name: weapon.name,
        weapon_id: weapon.id,
        combo_count: comboCount,
        combo_message: comboMessage,
    };
}

/** message と details は backend/app/engine/melee_clash.py の `_log_melee_clash` に合わせる。 */
export function meleeClashLog(params: {
    timestamp: number;
    actor: MobileSuit;
    target: MobileSuit;
    actorPos: Vector3;
    actorWeapon: Weapon;
    targetWeapon: Weapon;
    actorPush: number;
    targetPush: number;
}): BattleLog {
    const { timestamp, actor, target, actorPos, actorWeapon, targetWeapon, actorPush, targetPush } = params;
    let outcome = " 両機が弾かれて間合いが開く";
    if (actorPush > targetPush * 1.2) outcome = ` ${actor.name}が押し負けて弾き飛ばされる`;
    else if (targetPush > actorPush * 1.2) outcome = ` ${target.name}が押し負けて弾き飛ばされる`;
    return {
        ...baseLog(timestamp, actor, actorPos),
        action_type: "MELEE_CLASH",
        target_id: target.id,
        damage: 0,
        message: `${actor.name}の[${actorWeapon.name}]と${target.name}の[${targetWeapon.name}]が鍔迫り合い！${outcome}`,
        weapon_name: actorWeapon.name,
        weapon_id: actorWeapon.id,
        details: {
            target_weapon_name: targetWeapon.name,
            target_weapon_id: targetWeapon.id,
            actor_push_m: actorPush,
            target_push_m: targetPush,
        },
    };
}

/** message と details は backend/app/engine/ai_decision.py の DISENGAGE ログに合わせる。 */
export function disengageLog(timestamp: number, actor: MobileSuit, target: MobileSuit, pos: Vector3): BattleLog {
    return {
        ...baseLog(timestamp, actor, pos),
        action_type: "DISENGAGE",
        target_id: target.id,
        message: `${actor.name}は${target.name}との攻防を互角と見て距離を取り、仕切り直す`,
        details: { reason: "STALEMATE", stalemate: 0.62, dominance: 0.0, target_distance: 120.0 },
    };
}

// EN 関連ログの message / details は backend の action_handler.py / movement.py / combat.py に合わせる（Issue #533）
export function boostStartLog(timestamp: number, actor: MobileSuit, pos: Vector3, en: number): BattleLog {
    return {
        ...baseLog(timestamp, actor, pos),
        action_type: "BOOST_START",
        message: `${actor.name} がブーストダッシュを開始した！`,
        details: { en },
    };
}

export function boostEndLog(timestamp: number, actor: MobileSuit, pos: Vector3, en: number): BattleLog {
    const depleted = en <= 0;
    const reason = depleted ? "EN 枯渇" : "最大継続時間";
    return {
        ...baseLog(timestamp, actor, pos),
        action_type: "BOOST_END",
        message: `${actor.name} のブーストが終了した (理由: ${reason})`,
        details: depleted ? { reason, en, reason_code: "EN_DEPLETED" } : { reason, en },
    };
}

/** ステップの種類。値は backend/app/engine/step_move.py の STEP_* に合わせる。 */
export type StepKind = "EVADE" | "LUNGE" | "BACKSTEP";

const STEP_DURATION_S = 0.3;

/** ステップの開始と終了のログ。動いている間、backend は MOVE ログを出さない。 */
export function stepLogs(params: {
    timestamp: number;
    actor: MobileSuit;
    step: StepKind;
    from: Vector3;
    to: Vector3;
    heading: number;
}): BattleLog[] {
    const { timestamp, actor, step, from, to, heading } = params;
    const velocity = { x: (to.x - from.x) / STEP_DURATION_S, y: 0, z: (to.z - from.z) / STEP_DURATION_S };
    const distance = Math.hypot(to.x - from.x, to.z - from.z);
    return [
        {
            ...baseLog(timestamp, actor, from),
            action_type: "STEP",
            message: `${actor.name}がステップ`,
            velocity_snapshot: velocity,
            heading,
            details: { step, open_ratio: 1, distance_m: distance, duration_sec: STEP_DURATION_S },
        },
        {
            ...baseLog(timestamp + STEP_DURATION_S, actor, to),
            action_type: "STEP_END",
            message: `${actor.name}がステップを終えた`,
            velocity_snapshot: { x: 0, y: 0, z: 0 },
            heading,
            details: { step, moved_m: distance, interrupted: false },
        },
    ];
}

export function enShortageWaitLog(timestamp: number, actor: MobileSuit, pos: Vector3, weapon: Weapon): BattleLog {
    return {
        ...baseLog(timestamp, actor, pos),
        message: `${actor.name}はENが枯渇し、[${weapon.name}]を使えず待機中`,
        details: { reason_code: "EN_SHORTAGE" },
    };
}

export function destroyedLog(timestamp: number, unit: MobileSuit, pos: Vector3): BattleLog {
    return {
        ...baseLog(timestamp, unit, pos),
        action_type: "DESTROYED",
        message: `${unit.name} は爆散した...`,
    };
}

// backend/app/engine/constants.py の COMBO_DAMAGE_MULTIPLIER と揃える。
const COMBO_DAMAGE_MULTIPLIER = 1.5;

export type EffectKind = "HIT" | "CRITICAL" | "MISS" | "MELEE_COMBO" | "RAPID_FIRE" | "MELEE_CLASH" | "DISENGAGE";

/** RAPID_FIRE で同時刻に出す命中ログの数。数字が縦に積まれることを確認するため。 */
const RAPID_FIRE_HITS = 3;

export interface EffectScenarioOptions {
    effect: EffectKind;
    attacker: "PLAYER" | "ENEMY";
    weapon: WeaponKey;
    /** 自機と敵機の距離（m）。 */
    distance: number;
    damage: number;
    /** effect が MELEE_COMBO のときだけ使う。 */
    comboCount: number;
}

export interface EffectScenario {
    logs: BattleLog[];
    player: MobileSuit;
    enemies: MobileSuit[];
    /** 演出ログを置いたタイムスタンプ（秒）。 */
    eventTimestamp: number;
}

// 0 秒は演出なしの待機状態にする。
// 再生ラッパーが 0 秒と演出時刻を往復して演出を繰り返し発火させるため。
const EFFECT_EVENT_TIMESTAMP = 0.5;

/** 1 対 1 で演出を 1 回だけ発生させるログ一式を作る。 */
export function buildEffectScenario(options: EffectScenarioOptions): EffectScenario {
    const { effect, attacker, weapon: weaponKey, distance, damage, comboCount } = options;
    const weapon = WEAPONS[weaponKey];
    const playerPos = PLAYER_ORIGIN;
    const enemyPos = { x: PLAYER_ORIGIN.x + distance, y: 0, z: PLAYER_ORIGIN.z };

    const player = makeMobileSuit({
        id: PLAYER_ID,
        name: "ガンダム",
        side: "PLAYER",
        position: playerPos,
        weapons: [weapon],
    });
    const enemy = makeMobileSuit({
        id: ENEMY_ID,
        name: "ザクII (NPC)",
        side: "ENEMY",
        position: enemyPos,
        weapons: [weapon],
        is_npc: true,
    });

    const [actor, target, actorPos, targetPos] =
        attacker === "PLAYER"
            ? [player, enemy, playerPos, enemyPos]
            : [enemy, player, enemyPos, playerPos];

    const t = EFFECT_EVENT_TIMESTAMP;
    const logs: BattleLog[] = [
        // 敵機は自機の DETECTION ログが無いと描画されない
        detectionLog(0, player, enemy, playerPos),
        moveLog(0, player, playerPos),
        moveLog(0, enemy, enemyPos),
        moveLog(t, target, targetPos),
    ];

    switch (effect) {
        case "HIT":
            logs.push(attackHitLog({ timestamp: t, actor, target, actorPos, weapon, damage }));
            break;
        case "CRITICAL":
            logs.push(attackHitLog({ timestamp: t, actor, target, actorPos, weapon, damage, isCrit: true }));
            break;
        case "MISS":
            logs.push(missLog({ timestamp: t, actor, target, actorPos, weapon }));
            break;
        case "RAPID_FIRE":
            for (let i = 0; i < RAPID_FIRE_HITS; i++) {
                logs.push(attackHitLog({ timestamp: t, actor, target, actorPos, weapon, damage }));
            }
            break;
        case "MELEE_COMBO":
            // backend は格闘命中の ATTACK を出した直後に MELEE_COMBO を出す
            logs.push(attackHitLog({ timestamp: t, actor, target, actorPos, weapon, damage }));
            logs.push(
                meleeComboLog({
                    timestamp: t,
                    actor,
                    target,
                    actorPos,
                    weapon,
                    comboCount,
                    totalDamage: Math.floor(damage * COMBO_DAMAGE_MULTIPLIER) * comboCount,
                }),
            );
            break;
        case "MELEE_CLASH":
            logs.push(
                meleeClashLog({
                    timestamp: t,
                    actor,
                    target,
                    actorPos,
                    actorWeapon: weapon,
                    // 両機の武器名が出ることを確かめるため、相手は別の格闘武器にする
                    targetWeapon: weaponKey === "HEAT_HAWK" ? WEAPONS.BEAM_SABER : WEAPONS.HEAT_HAWK,
                    actorPush: 45,
                    targetPush: 55,
                }),
            );
            break;
        case "DISENGAGE":
            // attacker の側が仕切り直す。ENEMY のときは何も出ないことを確かめる
            logs.push(disengageLog(t, actor, target, actorPos));
            break;
    }

    return { logs, player, enemies: [enemy], eventTimestamp: t };
}
