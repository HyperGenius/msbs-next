import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import DebriefingPanel from "@/components/history/DebriefingPanel";
import { MINA_CRAWFORD } from "@/data/operators";
import type { BattlefieldFinding, BuildFinding, DamageTypeFinding, EngagementRangeFinding } from "@/types/battle";
import { LINE_PLACEHOLDERS, type Operator, type OperatorLineKey } from "@/types/operator";
import { createDebriefing, createSummaryMessage } from "@/utils/operatorReport";

const LINE_KEYS = Object.keys(LINE_PLACEHOLDERS) as OperatorLineKey[];

/** どのセリフが選ばれ、何が差し込まれたかを、そのまま読めるオペレーター */
const ECHO: Operator = {
  id: "echo",
  name: "テスト用",
  role: "オペレーター",
  icon: { viewBox: "0 0 1 1", paths: [{ d: "M0 0h1" }] },
  lines: Object.fromEntries(
    LINE_KEYS.map((key) => [key, [key, ...LINE_PLACEHOLDERS[key].map((name) => `${name}={${name}}`)].join(" ")])
  ) as Operator["lines"],
};

function range(gap: number, direction: BuildFinding["direction"] = "IMPROVEMENT"): EngagementRangeFinding {
  return {
    kind: "ENGAGEMENT_RANGE",
    direction,
    evidence: {
      weapon_id: "rifle",
      weapon_name: "ビーム・ライフル",
      attempts: 16,
      optimal_range: 400,
      avg_distance_gap: gap,
      avg_hit_chance: 21.3,
      avg_optimal_hit_chance: 30.2,
    },
    suggestions: direction === "IMPROVEMENT" ? ["TACTICS_RANGE", "WEAPON"] : [],
  };
}

function blocked(reason: "EN_SHORTAGE" | "OUT_OF_AMMO" | "WEAPON_SWITCH"): BuildFinding {
  return {
    kind: "BLOCKED_ATTACK",
    direction: "IMPROVEMENT",
    evidence: { reason, count: 9, steps: 84, attempts: 31 },
    suggestions: ["WEAPON"],
  };
}

function damage(overrides: Partial<DamageTypeFinding>, prevented_damage?: number): DamageTypeFinding {
  return {
    kind: "DAMAGE_TYPE",
    direction: "IMPROVEMENT",
    evidence: { damage_type: "BEAM", hits: 5, damage: 800, total_damage: 1000, max_hp: 1000, resistance: 0.05, prevented_damage },
    suggestions: ["MOBILE_SUIT"],
    ...overrides,
  };
}

function battlefield(terrain_grade: string, overrides: Partial<BattlefieldFinding>): BattlefieldFinding {
  return {
    kind: "BATTLEFIELD",
    direction: "IMPROVEMENT",
    evidence: { terrain_grade, ranged_attempts: 16, avg_minovsky_multiplier: 0.8, avg_environment_multiplier: 0.9 },
    suggestions: [],
    ...overrides,
  };
}

describe("createDebriefing", () => {
  it.each<[string, BuildFinding, string, string]>([
    [
      "遠い間合い",
      range(120.4),
      "RANGE_TOO_FAR weapon=ビーム・ライフル distance_m=120",
      "ビーム・ライフル: 最適距離より平均120m 遠い、平均命中率 21%（最適距離なら 30%）",
    ],
    [
      "近い間合い",
      range(-80),
      "RANGE_TOO_CLOSE weapon=ビーム・ライフル distance_m=80",
      "ビーム・ライフル: 最適距離より平均80m 近い、平均命中率 21%（最適距離なら 30%）",
    ],
    [
      "良い間合い",
      range(0.2, "STRENGTH"),
      "RANGE_STRENGTH weapon=ビーム・ライフル",
      "ビーム・ライフル: 最適距離、平均命中率 21%（最適距離なら 30%）",
    ],
    ["EN 不足", blocked("EN_SHORTAGE"), "EN_SHORTAGE count=9", "EN 不足で撃てなかった回数 9回（攻撃 31回）"],
    ["弾切れ", blocked("OUT_OF_AMMO"), "OUT_OF_AMMO count=9", "弾切れで撃てなかった回数 9回（攻撃 31回）"],
    ["持ち替え", blocked("WEAPON_SWITCH"), "WEAPON_SWITCH count=9", "武装の持ち替えで撃てなかった回数 9回（攻撃 31回）"],
    ["偏った被ダメージ", damage({}), "DAMAGE_TYPE_IMPROVEMENT damage_type=ビーム", "被ダメージの80%がビーム、対ビームの耐性 5%"],
    [
      "効いた耐性",
      damage({ direction: "STRENGTH", suggestions: [] }, 42),
      "DAMAGE_TYPE_STRENGTH damage_type=ビーム",
      "ビームの被ダメージ 800、耐性 5% で 42 を軽減",
    ],
    ["低い地形適性", battlefield("C", { suggestions: ["MOBILE_SUIT"] }), "TERRAIN_IMPROVEMENT terrain_grade=C", "地形適性 C"],
    [
      "射撃が当たりにくい戦場",
      battlefield("A", { suggestions: ["MELEE_BUILD"] }),
      "RANGED_PENALTY penalty_percent=28",
      "ミノフスキー粒子と環境で、射撃の命中率が28%低下",
    ],
    [
      "両方",
      battlefield("D", { suggestions: ["MOBILE_SUIT", "MELEE_BUILD"] }),
      "TERRAIN_AND_RANGED_PENALTY terrain_grade=D penalty_percent=28",
      "地形適性 D。ミノフスキー粒子と環境で、射撃の命中率が28%低下",
    ],
    ["高い地形適性", battlefield("S", { direction: "STRENGTH" }), "TERRAIN_STRENGTH terrain_grade=S", "地形適性 S"],
  ])("%s を、対応するセリフと根拠にする", (_, finding, line, evidence) => {
    expect(createDebriefing(ECHO, [finding])).toEqual({
      message: "DEBRIEFING_OPENING",
      cards: [{ direction: finding.direction, line, evidence }],
    });
  });

  it("所見の順番を保つ", () => {
    const cards = createDebriefing(ECHO, [blocked("EN_SHORTAGE"), range(100), damage({})])!.cards;
    expect(cards.map((card) => card.line.split(" ")[0])).toEqual(["EN_SHORTAGE", "RANGE_TOO_FAR", "DAMAGE_TYPE_IMPROVEMENT"]);
  });

  it("所見が無ければ、気になる点が無いことを伝える", () => {
    expect(createDebriefing(ECHO, [])).toEqual({ message: "DEBRIEFING_NO_FINDINGS", cards: [] });
  });

  it.each([null, undefined])("集計が無いバトル（%s）では null を返す", (findings) => {
    expect(createDebriefing(ECHO, findings)).toBeNull();
  });
});

describe("createSummaryMessage", () => {
  it.each([
    ["WIN", 2, "SUMMARY_WIN kills=2"],
    ["WIN", 0, "SUMMARY_WIN_NO_KILLS"],
    ["LOSE", 1, "SUMMARY_LOSE kills=1"],
    ["LOSE", 0, "SUMMARY_LOSE_NO_KILLS"],
    ["DRAW", 3, "SUMMARY_DRAW"],
  ] as const)("%s・%d機撃墜のセリフを選ぶ", (win_loss, kills, expected) => {
    expect(createSummaryMessage(ECHO, { win_loss, kills, build_findings: [] })).toBe(expected);
  });

  it("集計が無いバトルでは null を返す", () => {
    expect(createSummaryMessage(ECHO, { win_loss: "WIN", kills: 2, build_findings: null })).toBeNull();
  });
});

describe("オペレーターの定義", () => {
  it("JSON にしても変わらない", () => {
    expect(JSON.parse(JSON.stringify(MINA_CRAWFORD))).toEqual(MINA_CRAWFORD);
  });

  it.each(LINE_KEYS)("%s のセリフは、決めた差し込み欄だけを使う", (key) => {
    const used = [...MINA_CRAWFORD.lines[key].matchAll(/\{(.*?)\}/g)].map((match) => match[1]);
    expect(LINE_PLACEHOLDERS[key]).toEqual(expect.arrayContaining(used));
  });

  it("別の定義を渡すだけで、同じ部品の名前とセリフが変わる", () => {
    const render = (operator: Operator) =>
      renderToStaticMarkup(
        createElement(DebriefingPanel, { operator, debriefing: createDebriefing(operator, [blocked("EN_SHORTAGE")])! })
      );
    expect(render(MINA_CRAWFORD)).toContain("ミナ・クロフォード");
    const other = render(ECHO);
    expect(other).toContain("テスト用");
    expect(other).toContain("EN_SHORTAGE count=9");
    expect(other).not.toContain("ミナ・クロフォード");
  });
});
