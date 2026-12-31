/* frontend/src/components/BattleViewer/__stories__/battleScenarioFixtures.ts */

import { BattleLog, MobileSuit, Obstacle, Vector3, Weapon } from "@/types/battle";
import {
    attackHitLog,
    boostEndLog,
    boostStartLog,
    destroyedLog,
    detectionLog,
    enShortageWaitLog,
    makeMobileSuit,
    meleeClashLog,
    meleeComboLog,
    missLog,
    moveLog,
    PLAYER_ID,
    stepLogs,
    type StepKind,
    WEAPONS,
} from "./battleLogFixtures";

/** [時刻（秒）, 位置] の組。間は線形補間する。 */
type Keyframe = [number, Vector3];

// MOVE ログの出力間隔（秒）。
// getBattleSnapshot の速度外挿は 1 秒で打ち切られるため、それより短くする。
const MOVE_LOG_INTERVAL_S = 0.5;

function positionAt(keyframes: Keyframe[], t: number): Vector3 {
    const next = keyframes.findIndex(([kt]) => kt >= t);
    if (next === -1) return keyframes[keyframes.length - 1][1];
    if (next === 0) return keyframes[0][1];
    const [t0, p0] = keyframes[next - 1];
    const [t1, p1] = keyframes[next];
    const r = (t - t0) / (t1 - t0);
    return { x: p0.x + (p1.x - p0.x) * r, y: p0.y + (p1.y - p0.y) * r, z: p0.z + (p1.z - p0.z) * r };
}

function velocityAt(keyframes: Keyframe[], t: number): Vector3 {
    const next = keyframes.findIndex(([kt]) => kt > t);
    if (next <= 0) return { x: 0, y: 0, z: 0 };
    const [t0, p0] = keyframes[next - 1];
    const [t1, p1] = keyframes[next];
    const dt = t1 - t0;
    return { x: (p1.x - p0.x) / dt, y: (p1.y - p0.y) / dt, z: (p1.z - p0.z) / dt };
}

/**
 * 生存中の各時刻について、キーフレーム上の位置と速度を持つ MOVE ログを作る。
 * `facingDeg` を省くと、移動方向を向く。
 */
function moveLogs(unit: MobileSuit, keyframes: Keyframe[], until: number, facingDeg?: number): BattleLog[] {
    const logs: BattleLog[] = [];
    for (let i = 0; i * MOVE_LOG_INTERVAL_S <= until + 1e-9; i++) {
        const t = Math.round(i * MOVE_LOG_INTERVAL_S * 10) / 10;
        const velocity = velocityAt(keyframes, t);
        const isMoving = velocity.x !== 0 || velocity.z !== 0;
        const heading = facingDeg ?? (isMoving ? (Math.atan2(velocity.z, velocity.x) * 180) / Math.PI : undefined);
        logs.push(moveLog(t, unit, positionAt(keyframes, t), velocity, heading));
    }
    return logs;
}

export interface BattleScenario {
    logs: BattleLog[];
    player: MobileSuit;
    enemies: MobileSuit[];
}

/** 時刻・種別ごとの NPC のセリフ。文言は backend の BATTLE_CHATTER に合わせる。 */
const SKIRMISH_CHATTER: { timestamp: number; action: BattleLog["action_type"]; text: string }[] = [
    { timestamp: 1.5, action: "MISS", text: "ちっ、外したか！" },
    { timestamp: 2.5, action: "ATTACK", text: "くっ…！" },
    { timestamp: 3.0, action: "ATTACK", text: "当たれ！" },
    { timestamp: 3.5, action: "ATTACK", text: "落ちろォォ！" },
    { timestamp: 4.5, action: "DESTROYED", text: "こんなところで…" },
];

/**
 * 自機 1 機と敵 2 機の短いバトルを作る。
 * Hit / Miss / Critical / 格闘コンボ / 撃破 / 途中索敵 / NPC のセリフを一通り含む。
 */
export function buildSkirmishScenario(): BattleScenario {
    const playerPath: Keyframe[] = [
        [0, { x: 2200, y: 0, z: 2500 }],
        [4.5, { x: 2488, y: 0, z: 2500 }],
        [7.0, { x: 2560, y: 0, z: 2740 }],
        [8.0, { x: 2560, y: 0, z: 2740 }],
    ];
    const zakuPath: Keyframe[] = [
        [0, { x: 2800, y: 0, z: 2500 }],
        [4.5, { x: 2512, y: 0, z: 2500 }],
    ];
    const rickDomPath: Keyframe[] = [
        [0, { x: 2700, y: 0, z: 2950 }],
        [7.0, { x: 2580, y: 0, z: 2760 }],
    ];

    const player = makeMobileSuit({
        id: PLAYER_ID,
        name: "ガンダム",
        side: "PLAYER",
        position: playerPath[0][1],
        weapons: [WEAPONS.BEAM_RIFLE, WEAPONS.BEAM_SABER],
    });
    const zaku = makeMobileSuit({
        id: "story-enemy-zaku",
        name: "ザクII (NPC)",
        pilot_name: "Jin Reyes",
        side: "ENEMY",
        position: zakuPath[0][1],
        weapons: [WEAPONS.MACHINE_GUN, WEAPONS.HEAT_HAWK],
        is_npc: true,
    });
    const rickDom = makeMobileSuit({
        id: "story-enemy-rickdom",
        name: "リック・ドム (NPC)",
        pilot_name: "Elena Voss",
        side: "ENEMY",
        position: rickDomPath[0][1],
        weapons: [WEAPONS.MACHINE_GUN, WEAPONS.HEAT_HAWK],
        is_npc: true,
    });

    const pp = (t: number) => positionAt(playerPath, t);
    const zp = (t: number) => positionAt(zakuPath, t);
    const rp = (t: number) => positionAt(rickDomPath, t);
    const { BEAM_RIFLE, BEAM_SABER, MACHINE_GUN } = WEAPONS;

    const events: BattleLog[] = [
        detectionLog(0, player, zaku, pp(0)),
        attackHitLog({ timestamp: 1.0, actor: player, target: zaku, actorPos: pp(1.0), weapon: BEAM_RIFLE, damage: 150 }),
        missLog({ timestamp: 1.5, actor: zaku, target: player, actorPos: zp(1.5), weapon: MACHINE_GUN }),
        detectionLog(2.0, player, rickDom, pp(2.0)),
        attackHitLog({ timestamp: 2.5, actor: player, target: zaku, actorPos: pp(2.5), weapon: BEAM_RIFLE, damage: 350, isCrit: true }),
        attackHitLog({ timestamp: 3.0, actor: rickDom, target: player, actorPos: rp(3.0), weapon: MACHINE_GUN, damage: 60 }),
        attackHitLog({ timestamp: 3.5, actor: zaku, target: player, actorPos: zp(3.5), weapon: MACHINE_GUN, damage: 40 }),
        attackHitLog({ timestamp: 4.5, actor: player, target: zaku, actorPos: pp(4.5), weapon: BEAM_SABER, damage: 250 }),
        meleeComboLog({ timestamp: 4.5, actor: player, target: zaku, actorPos: pp(4.5), weapon: BEAM_SABER, comboCount: 2, totalDamage: 750 }),
        destroyedLog(4.5, zaku, zp(4.5)),
        missLog({ timestamp: 5.5, actor: rickDom, target: player, actorPos: rp(5.5), weapon: MACHINE_GUN }),
        attackHitLog({ timestamp: 6.0, actor: player, target: rickDom, actorPos: pp(6.0), weapon: BEAM_RIFLE, damage: 200 }),
        attackHitLog({ timestamp: 7.0, actor: player, target: rickDom, actorPos: pp(7.0), weapon: BEAM_SABER, damage: 250 }),
        meleeComboLog({ timestamp: 7.0, actor: player, target: rickDom, actorPos: pp(7.0), weapon: BEAM_SABER, comboCount: 3, totalDamage: 1125 }),
        destroyedLog(7.0, rickDom, rp(7.0)),
    ].map((log) => {
        const line = SKIRMISH_CHATTER.find((c) => c.timestamp === log.timestamp && c.action === log.action_type);
        if (!line) return log;
        // 話し手は敵だけ。自機が攻撃した行では、撃たれた敵が話す
        const speaker = log.actor_id === player.id ? log.target_id : log.actor_id;
        return { ...log, chatter: line.text, chatter_actor_id: speaker };
    });

    // 同時刻では MOVE ログを演出ログより前に並べる（sort は安定ソート）
    const logs = [
        ...moveLogs(player, playerPath, 8.0),
        ...moveLogs(zaku, zakuPath, 4.5),
        ...moveLogs(rickDom, rickDomPath, 7.0),
        ...events,
    ].sort((a, b) => a.timestamp - b.timestamp);

    return { logs, player, enemies: [zaku, rickDom] };
}

/**
 * EN ゲージの追従・赤色表示・点滅を確認するバトル（Issue #534）。
 * 自機の max_en を小さくし、ビームライフル連射 → ブーストで EN 枯渇 → EN 不足で待機 → 回復 の順に進む。
 */
export function buildEnShortageScenario(): BattleScenario {
    const playerPath: Keyframe[] = [
        [0, { x: 2300, y: 0, z: 2500 }],
        [2.5, { x: 2300, y: 0, z: 2500 }],
        [5.3, { x: 2300, y: 0, z: 2750 }],
        [10.0, { x: 2300, y: 0, z: 2750 }],
    ];
    const enemyPos: Vector3 = { x: 2750, y: 0, z: 2600 };

    // EN の推移: 回復 40/s・ブースト消費 50/s・ビームライフル 50/回
    const player = makeMobileSuit({
        id: PLAYER_ID,
        name: "ガンダム",
        side: "PLAYER",
        position: playerPath[0][1],
        weapons: [WEAPONS.BEAM_RIFLE, WEAPONS.BEAM_SABER],
        max_en: 300,
        en_recovery: 40,
        boost_en_cost: 50,
    });
    const zaku = makeMobileSuit({
        id: "story-enemy-zaku",
        name: "ザクII (NPC)",
        side: "ENEMY",
        position: enemyPos,
        weapons: [WEAPONS.MACHINE_GUN, WEAPONS.HEAT_HAWK],
        max_hp: 3000,
        is_npc: true,
    });

    const pp = (t: number) => positionAt(playerPath, t);
    const { BEAM_RIFLE } = WEAPONS;
    const rifle = (timestamp: number, en: number) =>
        attackHitLog({ timestamp, actor: player, target: zaku, actorPos: pp(timestamp), weapon: BEAM_RIFLE, damage: 100, details: { en } });

    const events: BattleLog[] = [
        detectionLog(0, player, zaku, pp(0)),
        rifle(0.5, 250),
        rifle(1.0, 220),
        rifle(1.5, 190),
        rifle(2.0, 160),
        boostStartLog(2.5, player, pp(2.5), 140),
        boostEndLog(5.3, player, pp(5.3), 0),
        enShortageWaitLog(6.0, player, pp(6.0), BEAM_RIFLE),
        // 点滅中に次のイベントが来たら最初から点滅し直す
        enShortageWaitLog(6.3, player, pp(6.3), BEAM_RIFLE),
        rifle(9.0, 98),
    ];

    const logs = [
        ...moveLogs(player, playerPath, 10.0),
        ...moveLogs(zaku, [[0, enemyPos]], 10.0),
        ...events,
    ].sort((a, b) => a.timestamp - b.timestamp);

    return { logs, player, enemies: [zaku] };
}

/**
 * 自機と格闘機の斬り合い（鍔迫り合いを含む）。
 * 正面から突っ込んだ 2 機が鍔迫り合いで押し離され、自機がライフルに切り替えて仕留める。
 * 押し離しは backend と同じく、0.8 秒で減速しながら離れる動きにする。
 */
export function buildMeleeClashScenario(): BattleScenario {
    const playerPath: Keyframe[] = [
        [0, { x: 2100, y: 0, z: 2500 }],
        [2.0, { x: 2440, y: 0, z: 2500 }],
        [2.4, { x: 2410, y: 0, z: 2500 }],
        [2.8, { x: 2400, y: 0, z: 2500 }],
        [6.0, { x: 2400, y: 0, z: 2560 }],
    ];
    const gelgoogPath: Keyframe[] = [
        [0, { x: 2900, y: 0, z: 2500 }],
        [2.0, { x: 2560, y: 0, z: 2500 }],
        [2.4, { x: 2601, y: 0, z: 2500 }],
        [2.8, { x: 2615, y: 0, z: 2500 }],
        [5.0, { x: 2560, y: 0, z: 2480 }],
    ];

    const player = makeMobileSuit({
        id: PLAYER_ID,
        name: "ガンダム",
        side: "PLAYER",
        position: playerPath[0][1],
        weapons: [WEAPONS.BEAM_SABER, WEAPONS.BEAM_RIFLE],
    });
    const gelgoog = makeMobileSuit({
        id: "story-enemy-gelgoog",
        name: "ゲルググ (NPC)",
        side: "ENEMY",
        position: gelgoogPath[0][1],
        weapons: [WEAPONS.HEAT_HAWK, WEAPONS.MACHINE_GUN],
        max_hp: 900,
        is_npc: true,
    });

    const pp = (t: number) => positionAt(playerPath, t);
    const gp = (t: number) => positionAt(gelgoogPath, t);
    const { BEAM_RIFLE, BEAM_SABER, HEAT_HAWK, MACHINE_GUN } = WEAPONS;

    const events: BattleLog[] = [
        detectionLog(0, player, gelgoog, pp(0)),
        missLog({ timestamp: 1.0, actor: gelgoog, target: player, actorPos: gp(1.0), weapon: MACHINE_GUN }),
        meleeClashLog({
            timestamp: 2.0,
            actor: player,
            target: gelgoog,
            actorPos: pp(2.0),
            actorWeapon: BEAM_SABER,
            targetWeapon: HEAT_HAWK,
            actorPush: 40,
            targetPush: 55,
        }),
        attackHitLog({ timestamp: 3.5, actor: player, target: gelgoog, actorPos: pp(3.5), weapon: BEAM_RIFLE, damage: 300 }),
        missLog({ timestamp: 4.0, actor: gelgoog, target: player, actorPos: gp(4.0), weapon: MACHINE_GUN }),
        attackHitLog({ timestamp: 5.0, actor: player, target: gelgoog, actorPos: pp(5.0), weapon: BEAM_RIFLE, damage: 600, isCrit: true }),
        destroyedLog(5.0, gelgoog, gp(5.0)),
    ];

    const logs = [
        ...moveLogs(player, playerPath, 6.0),
        ...moveLogs(gelgoog, gelgoogPath, 5.0),
        ...events,
    ].sort((a, b) => a.timestamp - b.timestamp);

    return { logs, player, enemies: [gelgoog] };
}

/**
 * 自機が撃破されるバトル。撃破は 5.0 秒で、その後も敵機は 10.0 秒まで動き続ける。
 * 撃破の通知と、猶予秒数を過ぎた先を見せないことの確認に使う。
 */
export function buildPlayerDestroyedScenario(): BattleScenario {
    const playerPath: Keyframe[] = [
        [0, { x: 2200, y: 0, z: 2500 }],
        [5.0, { x: 2400, y: 0, z: 2500 }],
    ];
    const zakuPath: Keyframe[] = [
        [0, { x: 2800, y: 0, z: 2500 }],
        [5.0, { x: 2550, y: 0, z: 2500 }],
        [10.0, { x: 2450, y: 0, z: 2560 }],
    ];

    const player = makeMobileSuit({
        id: PLAYER_ID,
        name: "ガンダム",
        side: "PLAYER",
        position: playerPath[0][1],
        max_hp: 300,
        weapons: [WEAPONS.BEAM_RIFLE, WEAPONS.BEAM_SABER],
    });
    const zaku = makeMobileSuit({
        id: "story-enemy-zaku",
        name: "ザクII (NPC)",
        side: "ENEMY",
        position: zakuPath[0][1],
        weapons: [WEAPONS.MACHINE_GUN, WEAPONS.HEAT_HAWK],
        is_npc: true,
    });

    const pp = (t: number) => positionAt(playerPath, t);
    const zp = (t: number) => positionAt(zakuPath, t);
    const { BEAM_RIFLE, MACHINE_GUN } = WEAPONS;

    const events: BattleLog[] = [
        detectionLog(0, player, zaku, pp(0)),
        attackHitLog({ timestamp: 1.0, actor: player, target: zaku, actorPos: pp(1.0), weapon: BEAM_RIFLE, damage: 120 }),
        attackHitLog({ timestamp: 2.0, actor: zaku, target: player, actorPos: zp(2.0), weapon: MACHINE_GUN, damage: 90 }),
        attackHitLog({ timestamp: 3.0, actor: zaku, target: player, actorPos: zp(3.0), weapon: MACHINE_GUN, damage: 90 }),
        attackHitLog({ timestamp: 4.0, actor: player, target: zaku, actorPos: pp(4.0), weapon: BEAM_RIFLE, damage: 120 }),
        attackHitLog({ timestamp: 5.0, actor: zaku, target: player, actorPos: zp(5.0), weapon: MACHINE_GUN, damage: 120 }),
        destroyedLog(5.0, player, pp(5.0)),
        missLog({ timestamp: 7.0, actor: zaku, target: player, actorPos: zp(7.0), weapon: MACHINE_GUN }),
    ];

    const logs = [
        ...moveLogs(player, playerPath, 5.0),
        ...moveLogs(zaku, zakuPath, 10.0),
        ...events,
    ].sort((a, b) => a.timestamp - b.timestamp);

    return { logs, player, enemies: [zaku] };
}

/** 障害物を 1 つ作る。高さはバックエンドの自動生成と同じく半径の 1.5 倍にする。 */
function obstacle(id: string, x: number, z: number, radius: number): Obstacle {
    return { obstacle_id: id, position: { x, y: 0, z }, radius, height: radius * 1.5 };
}

/**
 * buildSkirmishScenario の戦場に置く障害物。
 * story-grove-los は 2 秒時点の自機とリック・ドムの間にあり、LOS を ON にすると遮断表示になる。
 */
export function buildSkirmishObstacles(): Obstacle[] {
    return [
        obstacle("story-grove-los", 2420, 2760, 110),
        obstacle("story-grove-1", 2000, 2300, 150),
        obstacle("story-grove-2", 2650, 2250, 90),
        obstacle("story-grove-3", 2900, 2800, 100),
        obstacle("story-grove-4", 2450, 3050, 80),
        obstacle("story-grove-5", 2100, 2800, 120),
        obstacle("story-grove-6", 2950, 2350, 140),
    ];
}

/**
 * 機体の動きを並べて見比べるバトル。全機が +X を向き、手前から順に
 * 射撃・歩行・後退・ブースト・ホバー・格闘と被弾を続ける。
 */
export function buildMotionScenario(): BattleScenario {
    const durationS = 8;
    const { BEAM_RIFLE, BEAM_SABER, MACHINE_GUN, HEAT_HAWK, SPRAY_GUN, GIANT_BAZOOKA } = WEAPONS;
    const unit = (id: string, name: string, x: number, z: number, speed: number, weapons: Weapon[]) => {
        const start: Vector3 = { x, y: 0, z };
        const path: Keyframe[] = [[0, start], [durationS, { ...start, x: x + speed * durationS }]];
        const isPlayer = id === PLAYER_ID;
        const ms = makeMobileSuit({ id, name, side: isPlayer ? "PLAYER" : "ENEMY", position: start, weapons, is_npc: !isPlayer });
        return { ms, path, at: (t: number) => positionAt(path, t) };
    };
    const shooter = unit(PLAYER_ID, "ガンダム", 2500, 2500, 0, [BEAM_RIFLE, BEAM_SABER]);
    const walker = unit("story-walk", "RGM-79 GM", 2550, 2200, 40, [SPRAY_GUN]);
    const backpedaler = unit("story-back", "ザクII (NPC)", 2875, 2350, -30, [MACHINE_GUN]);
    const booster = unit("story-boost", "ゲルググ (NPC)", 2000, 2700, 120, [BEAM_RIFLE]);
    const hoverer = unit("story-hover", "ドム (NPC)", 2150, 2400, 60, [GIANT_BAZOOKA]);
    const slasher = unit("story-melee", "グフ (NPC)", 2700, 2600, 0, [HEAT_HAWK, MACHINE_GUN]);
    const victim = unit("story-hit", "ザクII (NPC)", 2780, 2600, 0, [MACHINE_GUN]);
    const others = [walker, backpedaler, booster, hoverer, slasher, victim];

    const logs = [shooter, ...others].flatMap(({ ms, path }) => moveLogs(ms, path, durationS, 0));
    others.forEach(({ ms }) => logs.push(detectionLog(0, shooter.ms, ms, shooter.at(0))));
    logs.push(boostStartLog(1, booster.ms, booster.at(1), 900), boostEndLog(6, booster.ms, booster.at(6), 300));
    for (let t = 1; t < durationS; t += 1.5) {
        logs.push(
            missLog({ timestamp: t, actor: shooter.ms, target: victim.ms, actorPos: shooter.at(t), weapon: BEAM_RIFLE }),
            attackHitLog({ timestamp: t, actor: slasher.ms, target: victim.ms, actorPos: slasher.at(t), weapon: HEAT_HAWK, damage: 50 }),
        );
    }
    return { logs: logs.sort((a, b) => a.timestamp - b.timestamp), player: shooter.ms, enemies: others.map(({ ms }) => ms) };
}

const STEP_START_S = 2.4;
const STEP_END_S = 2.7;

/**
 * ステップを並べて見比べるバトル。全機が +X を向き、2.4 秒から 2.7 秒まで動く。
 * 自機は左へ、ほかは右・左後ろへの回避、踏み込んでの格闘、斬った後のバックステップをする。
 */
export function buildStepScenario(): BattleScenario {
    const durationS = 6;
    const { BEAM_RIFLE, BEAM_SABER, MACHINE_GUN, HEAT_HAWK, SPRAY_GUN } = WEAPONS;
    const unit = (id: string, name: string, step: StepKind | null, from: [number, number], move: [number, number], weapons: Weapon[]) => {
        const start: Vector3 = { x: from[0], y: 0, z: from[1] };
        const end: Vector3 = { x: from[0] + move[0], y: 0, z: from[1] + move[1] };
        const isPlayer = id === PLAYER_ID;
        const ms = makeMobileSuit({ id, name, side: isPlayer ? "PLAYER" : "ENEMY", position: start, weapons, is_npc: !isPlayer });
        const path: Keyframe[] = [[0, start], [STEP_START_S, start], [STEP_END_S, end], [durationS, end]];
        const logs = moveLogs(ms, path, durationS, 0).filter(({ timestamp: t }) => t < STEP_START_S || t > STEP_END_S);
        if (step) logs.push(...stepLogs({ timestamp: STEP_START_S, actor: ms, step, from: start, to: end, heading: 0 }));
        return { ms, start, end, logs };
    };
    const left = unit(PLAYER_ID, "ガンダム", "EVADE", [2500, 2525], [0, -50], [BEAM_RIFLE, BEAM_SABER]);
    const right = unit("story-step-right", "RGM-79 GM", "EVADE", [2480, 2625], [0, 50], [SPRAY_GUN]);
    const back = unit("story-step-back", "ザクII (NPC)", "EVADE", [2400, 2480], [-35, -35], [MACHINE_GUN]);
    const lunge = unit("story-step-lunge", "グフ (NPC)", "LUNGE", [2590, 2400], [50, 0], [HEAT_HAWK]);
    const backstep = unit("story-step-backstep", "ゲルググ (NPC)", "BACKSTEP", [2660, 2580], [-50, 0], [BEAM_SABER]);
    const lungeTarget = unit("story-step-target-1", "ザクII (NPC)", null, [2670, 2400], [0, 0], [MACHINE_GUN]);
    const backstepTarget = unit("story-step-target-2", "RGM-79 GM", null, [2690, 2580], [0, 0], [SPRAY_GUN]);
    const others = [right, back, lunge, backstep, lungeTarget, backstepTarget];

    const logs = [left, ...others].flatMap((u) => u.logs);
    others.forEach(({ ms }) => logs.push(detectionLog(0, left.ms, ms, left.start)));
    logs.push(
        attackHitLog({ timestamp: STEP_END_S, actor: lunge.ms, target: lungeTarget.ms, actorPos: lunge.end, weapon: HEAT_HAWK, damage: 100 }),
        attackHitLog({ timestamp: STEP_START_S, actor: backstep.ms, target: backstepTarget.ms, actorPos: backstep.start, weapon: BEAM_SABER, damage: 100 }),
    );
    return { logs: logs.sort((a, b) => a.timestamp - b.timestamp), player: left.ms, enemies: others.map(({ ms }) => ms) };
}

/** 自動生成の NPC だけに出る機種を、自機のまわりに並べたバトル。機種ごとの形を見比べる。 */
export function buildNpcLineupScenario(): BattleScenario {
    const durationS = 6;
    const { BEAM_SABER, HEAT_HAWK, MACHINE_GUN } = WEAPONS;
    // 初期カメラから見て横一列になるよう、斜めに並べる
    const lineup: [name: string, x: number, z: number, weapons: Weapon[]][] = [
        ["Rick Dom (NPC)", 2370, 2630, [MACHINE_GUN]],
        ["Acguy (NPC)", 2435, 2565, [MACHINE_GUN]],
        ["Z'Gok (NPC)", 2565, 2435, [HEAT_HAWK]],
        ["Gyan (NPC)", 2630, 2370, [BEAM_SABER]],
    ];
    const start: Vector3 = { x: 2500, y: 0, z: 2500 };
    const player = makeMobileSuit({ id: PLAYER_ID, name: "Gundam", master_mobile_suit_id: "gundam", side: "PLAYER", position: start });
    const logs = moveLogs(player, [[0, start], [durationS, { ...start, x: start.x + 60 }]], durationS);
    const enemies = lineup.map(([name, x, z, weapons], i) => {
        const from: Vector3 = { x, y: 0, z };
        const enemy = makeMobileSuit({ id: `story-lineup-${i}`, name, weapons, side: "ENEMY", position: from, is_npc: true });
        logs.push(detectionLog(0, player, enemy, start));
        logs.push(...moveLogs(enemy, [[0, from], [durationS, { ...from, x: x + 60 }]], durationS));
        return enemy;
    });
    return { logs: logs.sort((a, b) => a.timestamp - b.timestamp), player, enemies };
}

/** 50 機のバトルに出す機体。名前は backend の機体マスターと、自動生成の NPC の名前に合わせる。 */
const CROWD_UNITS: { name: string; masterId?: string; weapons: Weapon[] }[] = [
    { name: "Zaku II", masterId: "zaku_ii", weapons: [WEAPONS.MACHINE_GUN, WEAPONS.HEAT_HAWK] },
    { name: "RGM-79 GM", masterId: "gm", weapons: [WEAPONS.SPRAY_GUN, WEAPONS.BEAM_SABER] },
    { name: "Dom", masterId: "dom", weapons: [WEAPONS.GIANT_BAZOOKA] },
    { name: "Gouf", masterId: "gouf", weapons: [WEAPONS.HEAT_ROD] },
    { name: "Gelgoog", masterId: "gelgoog", weapons: [WEAPONS.BEAM_RIFLE, WEAPONS.BEAM_SABER] },
    { name: "Zaku II (NPC)", weapons: [WEAPONS.HEAT_HAWK, WEAPONS.MACHINE_GUN] },
    { name: "Acguy (NPC)", weapons: [WEAPONS.MACHINE_GUN] },
];
const CROWD_CENTER_M = 2500;
const CROWD_DURATION_S = 10;
// 隣り合う番号の機体を離して置く角度（黄金角）。
const GOLDEN_ANGLE_RAD = 2.4;

/** 自機と敵 49 機が動き続けるバトル。見分けやすさと描画の速さを確かめる。 */
export function buildCrowdScenario(enemyCount = 49): BattleScenario {
    const center: Vector3 = { x: CROWD_CENTER_M, y: 0, z: CROWD_CENTER_M };
    const playerPath: Keyframe[] = [[0, center], [CROWD_DURATION_S, { ...center, x: center.x + 200 }]];
    const player = makeMobileSuit({
        id: PLAYER_ID,
        name: "Gundam",
        master_mobile_suit_id: "gundam",
        side: "PLAYER",
        position: center,
    });

    const logs = moveLogs(player, playerPath, CROWD_DURATION_S);
    const enemies = Array.from({ length: enemyCount }, (_, i) => {
        const { name, masterId, weapons } = CROWD_UNITS[i % CROWD_UNITS.length];
        const angle = i * GOLDEN_ANGLE_RAD;
        const radius = 260 + 1000 * Math.sqrt(i / enemyCount);
        const start = { x: center.x + Math.cos(angle) * radius, y: 0, z: center.z + Math.sin(angle) * radius };
        const end = { x: start.x + Math.cos(i) * 300, y: 0, z: start.z + Math.sin(i) * 300 };
        const enemy = makeMobileSuit({
            id: `story-crowd-${i}`,
            name,
            master_mobile_suit_id: masterId ?? null,
            weapons,
            side: "ENEMY",
            position: start,
            is_npc: true,
        });
        logs.push(detectionLog(0, player, enemy, center));
        logs.push(...moveLogs(enemy, [[0, start], [CROWD_DURATION_S, end]], CROWD_DURATION_S));
        // 残り HP を 3 段階に散らし、緑・黄・赤が混ざるようにする
        const damage = [0, 0, 0, 600, 850][i % 5];
        if (damage > 0) logs.push({ ...moveLog(0, enemy, start), action_type: "DAMAGE", damage });
        return enemy;
    });
    logs.push({ ...moveLog(0, player, center), action_type: "TARGET_SELECTION", target_id: enemies[2]?.id });

    return { logs: logs.sort((a, b) => a.timestamp - b.timestamp), player, enemies };
}
