/* frontend/tests/unit/battleHitEffects.test.ts */
import { describe, it, expect } from "vitest";
import { computeAttackEvents, computeAttackingUnitIds, hasDisengageLog } from "@/components/BattleViewer/hooks/useBattleEvents";
import {
  CLASH_TEXT,
  EFFECT_TIMING,
  AttackEffects,
  missTracerEnd,
  pruneExpiredEffects,
  spawnAttackEffects,
} from "@/components/BattleViewer/hooks/useAttackEffectQueue";
import {
  extractHudAttackLogs,
  attackLogEnd,
  formatHudLogLine,
  selectHudLogLines,
} from "@/components/BattleViewer/hooks/useHudAttackLog";
import { AttackEvent } from "@/components/BattleViewer/types";
import { HIT_EFFECT_COLORS } from "@/components/BattleViewer/utils";
import { BattleLog } from "@/types/battle";

const PLAYER_ID = "player";
const ENEMY_ID = "enemy";

function makeLog(overrides: Partial<BattleLog> = {}): BattleLog {
  return {
    timestamp: 1,
    actor_id: PLAYER_ID,
    target_id: ENEMY_ID,
    action_type: "ATTACK",
    message: "ガンダムが[ビームライフル]で攻撃！ -> 命中！",
    position_snapshot: { x: 0, y: 0, z: 0 },
    weapon_name: "ビームライフル",
    damage: 150,
    ...overrides,
  };
}

function makeAttack(overrides: Partial<AttackEvent> = {}): AttackEvent {
  return {
    attackerId: PLAYER_ID,
    targetId: ENEMY_ID,
    weaponName: "ビームライフル",
    tracerKind: "BEAM",
    impact: "hit",
    damage: 150,
    ...overrides,
  };
}

const CLASH_LOG = makeLog({
  action_type: "MELEE_CLASH",
  damage: 0,
  weapon_name: "ビームサーベル",
  message: "ガンダムの[ビームサーベル]とザクIIの[ヒートホーク]が鍔迫り合い！ 両機が弾かれて間合いが開く",
  details: { target_weapon_name: "ヒートホーク", actor_push_m: 50, target_push_m: 50 },
});

const EMPTY: AttackEffects = { tracers: [], labels: [], impacts: [] };
const POSITIONS = new Map([
  [PLAYER_ID, { x: 0, y: 0, z: 0 }],
  [ENEMY_ID, { x: 400, y: 0, z: 0 }],
]);

function spawn(attacks: AttackEvent[], options: { active?: AttackEffects; now?: number; positions?: Map<string, { x: number; y: number; z: number }> } = {}) {
  let id = 0;
  return spawnAttackEffects({
    active: options.active ?? EMPTY,
    attacks,
    positions: options.positions ?? POSITIONS,
    playerId: PLAYER_ID,
    now: options.now ?? 1000,
    nextId: () => `id-${id++}`,
  });
}

describe("computeAttackEvents", () => {
  it("ATTACK / MISS / MELEE_COMBO を攻撃演出に変換する", () => {
    const events = computeAttackEvents([
      makeLog(),
      makeLog({ action_type: "MISS", damage: undefined }),
      makeLog({ action_type: "MELEE_COMBO", damage: 750, combo_count: 2, weapon_name: "ビームサーベル" }),
    ]);
    expect(events.map((e) => e.impact)).toEqual(["hit", "miss", "combo"]);
    expect(events[2].comboCount).toBe(2);
  });

  it("クリティカルは message か is_crit で判定する", () => {
    const [byMessage, byFlag] = computeAttackEvents([
      makeLog({ message: "ガンダムが攻撃！ -> ★★ クリティカルヒット！！" }),
      makeLog({ is_crit: true }),
    ]);
    expect(byMessage.impact).toBe("critical");
    expect(byFlag.impact).toBe("critical");
  });

  it("武器 ID が BEAM 武器なら武器名に関係なくビーム射線にする", () => {
    const [event] = computeAttackEvents(
      [makeLog({ weapon_name: "メガ粒子砲", weapon_id: "mega" })],
      new Set(["mega"]),
    );
    expect(event.tracerKind).toBe("BEAM");
  });

  it("武器名にビームを含まない武器は実弾射線にする", () => {
    const [event] = computeAttackEvents([makeLog({ weapon_name: "ザクマシンガン" })]);
    expect(event.tracerKind).toBe("BULLET");
  });

  it("ダメージ 0 の ATTACK は演出を作らない", () => {
    expect(computeAttackEvents([makeLog({ damage: 0 })])).toEqual([]);
  });

  it("MELEE_CLASH を両機の武器を持つ鍔迫り合いの演出に変換する", () => {
    const [event] = computeAttackEvents([CLASH_LOG]);
    expect(event).toMatchObject({
      attackerId: PLAYER_ID,
      targetId: ENEMY_ID,
      impact: "clash",
      damage: 0,
      weaponName: "ビームサーベル",
      targetWeaponName: "ヒートホーク",
    });
  });
});

describe("computeAttackingUnitIds", () => {
  it("鍔迫り合いでは両機を攻撃中にする", () => {
    expect([...computeAttackingUnitIds([CLASH_LOG])].sort()).toEqual([ENEMY_ID, PLAYER_ID].sort());
  });
});

describe("spawnAttackEffects", () => {
  it("武器名は発射側に出し、被弾側には出さない", () => {
    const { labels, impacts } = spawn([makeAttack()]);
    expect(labels).toHaveLength(1);
    expect(labels[0].attackerId).toBe(PLAYER_ID);
    expect(labels[0].position).toEqual(POSITIONS.get(PLAYER_ID));
    expect(impacts[0].position).toEqual(POSITIONS.get(ENEMY_ID));
    expect(impacts[0].text).toBe("-150");
  });

  it("ビームは射線が届く時刻に着弾演出を始める", () => {
    const { tracers, impacts } = spawn([makeAttack()], { now: 1000 });
    expect(tracers[0].startAt).toBe(1000);
    expect(impacts[0].delayMs).toBe(EFFECT_TIMING.beamImpactDelayMs);
    expect(impacts[0].startAt).toBe(1000 + EFFECT_TIMING.beamImpactDelayMs);
  });

  it("実弾は飛翔時間の後に着弾し、飛翔時間は上下限に収まる", () => {
    const { tracers, impacts } = spawn([makeAttack({ tracerKind: "BULLET" })]);
    expect(tracers[0].durationMs).toBe(impacts[0].delayMs);
    expect(impacts[0].delayMs).toBeGreaterThanOrEqual(EFFECT_TIMING.bulletMinFlightMs);
    expect(impacts[0].delayMs).toBeLessThanOrEqual(EFFECT_TIMING.bulletMaxFlightMs);
  });

  it("連続ヒットの数字は段を分けて重ならない", () => {
    const { impacts } = spawn([makeAttack(), makeAttack(), makeAttack()]);
    expect(impacts.map((i) => i.slot)).toEqual([0, 1, 2]);
  });

  it("前のタイムスタンプの数字が表示中なら、その上の段に積む", () => {
    const first = spawn([makeAttack()], { now: 1000 });
    const second = spawn([makeAttack()], { active: first, now: 1100 });
    expect(second.impacts.map((i) => i.slot)).toEqual([0, 1]);
  });

  it("表示が終わった数字の段は再利用する", () => {
    const first = spawn([makeAttack()], { now: 1000 });
    const later = 1000 + EFFECT_TIMING.beamImpactDelayMs + EFFECT_TIMING.damageNumberMs + 1;
    const second = spawn([makeAttack()], { active: first, now: later });
    expect(second.impacts).toHaveLength(1);
    expect(second.impacts[0].slot).toBe(0);
  });

  it("同じ武器の連射は武器名を積まずに出し直す", () => {
    const first = spawn([makeAttack()], { now: 1000 });
    const second = spawn([makeAttack()], { active: first, now: 1100 });
    expect(second.labels).toHaveLength(1);
    expect(second.labels[0].startAt).toBe(1100);
  });

  it("格闘コンボは射線と武器名を出さず、ATTACK の着弾より後に数字を出す", () => {
    const { tracers, labels, impacts } = spawn([
      makeAttack({ weaponName: "ビームサーベル" }),
      makeAttack({ weaponName: "ビームサーベル", impact: "combo", damage: 750, comboCount: 2 }),
    ]);
    expect(tracers).toHaveLength(1);
    expect(labels).toHaveLength(1);
    expect(impacts[1].delayMs).toBe(impacts[0].delayMs + EFFECT_TIMING.comboExtraDelayMs);
    expect(impacts[1].caption).toBe("2HIT COMBO");
  });

  it("与ダメージ・被ダメージ・MISS で数字の色を分ける", () => {
    const { impacts } = spawn([
      makeAttack(),
      makeAttack({ attackerId: ENEMY_ID, targetId: PLAYER_ID }),
      makeAttack({ impact: "miss", damage: 0 }),
    ]);
    expect(impacts.map((i) => i.color)).toEqual([
      HIT_EFFECT_COLORS.dealt,
      HIT_EFFECT_COLORS.taken,
      HIT_EFFECT_COLORS.miss,
    ]);
    expect(impacts[2].text).toBe("MISS");
  });

  it("MISS の射線は目標を外れた位置へ伸びる", () => {
    const { tracers } = spawn([makeAttack({ impact: "miss", damage: 0 })]);
    expect(tracers[0].to).toEqual(missTracerEnd(POSITIONS.get(PLAYER_ID)!, POSITIONS.get(ENEMY_ID)!));
    expect(tracers[0].to).not.toEqual(POSITIONS.get(ENEMY_ID));
  });

  it("鍔迫り合いは射線を出さず、両機の武器名と両機の中間の文字を出す", () => {
    const { tracers, labels, impacts } = spawn([
      makeAttack({ impact: "clash", damage: 0, weaponName: "ビームサーベル", targetWeaponName: "ヒートホーク" }),
    ]);
    expect(tracers).toHaveLength(0);
    expect(labels.map((l) => [l.attackerId, l.weaponName])).toEqual([
      [PLAYER_ID, "ビームサーベル"],
      [ENEMY_ID, "ヒートホーク"],
    ]);
    expect(impacts).toHaveLength(1);
    expect(impacts[0]).toMatchObject({ kind: "clash", text: CLASH_TEXT, position: { x: 200, y: 0, z: 0 }, delayMs: 0 });
  });

  it("鍔迫り合いの文字はダメージ数字より長く残す", () => {
    const active = spawn([makeAttack({ impact: "clash", damage: 0 })], { now: 1000 });
    const later = 1000 + EFFECT_TIMING.damageNumberMs + 1;
    expect(pruneExpiredEffects(active, later).impacts).toHaveLength(1);
    expect(pruneExpiredEffects(active, 1000 + EFFECT_TIMING.clashTextMs).impacts).toHaveLength(0);
  });

  it("片方の位置が分からない鍔迫り合いは、中間の文字を出さない", () => {
    const positions = new Map([[PLAYER_ID, { x: 0, y: 0, z: 0 }]]);
    const { impacts } = spawn([makeAttack({ impact: "clash", damage: 0 })], { positions });
    expect(impacts).toHaveLength(0);
  });

  it("発射側の位置が分からない攻撃は、着弾演出だけを出す", () => {
    const positions = new Map([[PLAYER_ID, { x: 0, y: 0, z: 0 }]]);
    const { tracers, labels, impacts } = spawn([makeAttack({ attackerId: "unknown", targetId: PLAYER_ID })], {
      positions,
    });
    expect(tracers).toHaveLength(0);
    expect(labels).toHaveLength(0);
    expect(impacts).toHaveLength(1);
  });
});

describe("HUD ログ", () => {
  const names = new Map([
    [PLAYER_ID, "ガンダム"],
    [ENEMY_ID, "ザクII"],
  ]);

  it("発射側 ▶ 被弾側 武器名 結果 の形に整形する", () => {
    expect(formatHudLogLine(makeLog(), names, PLAYER_ID)).toEqual({
      text: "ガンダム ▶ ザクII  ビームライフル  -150",
      tone: "dealt",
    });
  });

  it("被ダメージ・MISS・コンボ・クリティカルを区別する", () => {
    const taken = formatHudLogLine(makeLog({ actor_id: ENEMY_ID, target_id: PLAYER_ID }), names, PLAYER_ID);
    const miss = formatHudLogLine(makeLog({ action_type: "MISS" }), names, PLAYER_ID);
    const combo = formatHudLogLine(makeLog({ action_type: "MELEE_COMBO", damage: 750, combo_count: 2 }), names, PLAYER_ID);
    const crit = formatHudLogLine(makeLog({ is_crit: true, damage: 350 }), names, PLAYER_ID);
    expect(taken?.tone).toBe("taken");
    expect(miss?.text.endsWith("MISS")).toBe(true);
    expect(miss?.tone).toBe("miss");
    expect(combo?.text.endsWith("-750 (2HIT COMBO)")).toBe(true);
    expect(crit?.text.endsWith("-350 CRITICAL")).toBe(true);
  });

  it("鍔迫り合いを両機の名前と結果で出す", () => {
    expect(extractHudAttackLogs([CLASH_LOG])).toHaveLength(1);
    expect(formatHudLogLine(CLASH_LOG, names, PLAYER_ID)).toEqual({
      text: "ガンダム ⚔ ザクII  鍔迫り合い",
      tone: "clash",
    });
  });

  it("名前の分からないユニットが絡むログは出さない", () => {
    expect(formatHudLogLine(makeLog({ actor_id: "hidden" }), names, PLAYER_ID)).toBeNull();
  });

  it("攻撃ログを時刻順に並べ、現在時刻より後の最初の位置を返す", () => {
    const attackLogs = extractHudAttackLogs([
      makeLog({ timestamp: 3 }),
      makeLog({ timestamp: 1 }),
      makeLog({ timestamp: 2 }),
      makeLog({ timestamp: 4 }),
      makeLog({ timestamp: 2.5, action_type: "MOVE" }),
    ]);
    expect(attackLogs.map((l) => l.timestamp)).toEqual([1, 2, 3, 4]);
    expect(attackLogEnd(attackLogs, 3)).toBe(3);
    expect(attackLogEnd(attackLogs, 0.5)).toBe(0);
  });

  describe("selectHudLogLines", () => {
    const select = (attackLogs: BattleLog[], currentTimestamp: number) =>
      selectHudLogLines({ attackLogs, currentTimestamp, names, playerId: PLAYER_ID, limit: 5, maxAgeSeconds: 3 });

    it("名前の分かる行を新しい順に最大 limit 件選び、古い順で返す", () => {
      const attackLogs = extractHudAttackLogs(
        [1, 1.2, 1.4, 1.6, 1.8, 2.0].map((timestamp) => makeLog({ timestamp, damage: timestamp * 10 })),
      );
      const lines = select(attackLogs, 2.0);
      expect(lines.map((l) => l.key)).toEqual(["hud-1", "hud-2", "hud-3", "hud-4", "hud-5"]);
      expect(lines[4].text.endsWith("-20")).toBe(true);
    });

    it("リプレイ時刻で 3 秒以上前の行は出さない", () => {
      const attackLogs = extractHudAttackLogs([makeLog({ timestamp: 1 }), makeLog({ timestamp: 2 })]);
      expect(select(attackLogs, 3.9).map((l) => l.key)).toEqual(["hud-0", "hud-1"]);
      expect(select(attackLogs, 4.0).map((l) => l.key)).toEqual(["hud-1"]);
      expect(select(attackLogs, 5.0)).toEqual([]);
    });

    it("時刻の誤差があっても、ちょうど 3 秒前の行は出さない", () => {
      // エンジンの時刻は 0.1 秒の足し算で、51.00000000000001 のような誤差を持つ
      const attackLogs = extractHudAttackLogs([makeLog({ timestamp: 51.00000000000001 }), makeLog({ timestamp: 52 })]);
      expect(select(attackLogs, 54).map((l) => l.key)).toEqual(["hud-1"]);
    });

    it("名前の分からない機体のログが何件続いても、名前の分かる行を押し出さない", () => {
      const hidden = Array.from({ length: 30 }, (_, i) =>
        makeLog({ timestamp: 17.9 + (i % 2) * 0.1, actor_id: "hidden-a", target_id: "hidden-b" }),
      );
      const attackLogs = extractHudAttackLogs([makeLog({ timestamp: 17.8, action_type: "MISS" }), ...hidden]);
      const lines = select(attackLogs, 18.0);
      expect(lines).toHaveLength(1);
      expect(lines[0].text).toBe("ガンダム ▶ ザクII  ビームライフル  MISS");
    });

    it("現在時刻より後のログは出さない", () => {
      const attackLogs = extractHudAttackLogs([makeLog({ timestamp: 1 }), makeLog({ timestamp: 2 })]);
      expect(select(attackLogs, 1.5).map((l) => l.key)).toEqual(["hud-0"]);
    });
  });
});

describe("hasDisengageLog", () => {
  const disengage = makeLog({ action_type: "DISENGAGE", target_id: ENEMY_ID, damage: undefined });

  it("指定した機体の DISENGAGE だけを拾う", () => {
    expect(hasDisengageLog([disengage], PLAYER_ID)).toBe(true);
    expect(hasDisengageLog([{ ...disengage, actor_id: ENEMY_ID }], PLAYER_ID)).toBe(false);
    expect(hasDisengageLog([makeLog()], PLAYER_ID)).toBe(false);
  });
});

describe("射線の始点", () => {
  it("銃口の位置が分かれば射線に付け、分からなければ付けない", () => {
    const muzzle = { x: 0.6, y: 0.5, z: 0.2 };
    const spawn = (weaponId: string) =>
      spawnAttackEffects({
        active: EMPTY,
        attacks: [makeAttack({ weaponId })],
        positions: POSITIONS,
        playerId: PLAYER_ID,
        muzzleOffsetOf: (attack) => (attack.weaponId === "rifle" ? muzzle : undefined),
        now: 0,
        nextId: () => "id",
      }).tracers[0];
    expect(spawn("rifle").muzzleOffset).toEqual(muzzle);
    expect(spawn("unknown").muzzleOffset).toBeUndefined();
  });

  it("ログの武器 ID を攻撃に引き継ぐ", () => {
    expect(computeAttackEvents([makeLog({ weapon_id: "w-1" })])[0].weaponId).toBe("w-1");
  });
});
