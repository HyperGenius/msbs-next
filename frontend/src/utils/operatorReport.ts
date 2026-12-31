/* frontend/src/utils/operatorReport.ts */
import { BattleResult, BuildFinding } from "@/types/battle";
import { Operator, OperatorLineKey, OperatorLineValues } from "@/types/operator";

const DAMAGE_TYPE_LABELS = { BEAM: "ビーム", PHYSICAL: "実弾" } as const;

const BLOCKED_REASON_LABELS = {
  EN_SHORTAGE: "EN 不足",
  OUT_OF_AMMO: "弾切れ",
  WEAPON_SWITCH: "武装の持ち替え",
} as const;

export interface FindingCard {
  direction: BuildFinding["direction"];
  line: string;
  evidence: string;
}

export interface Debriefing {
  message: string;
  cards: FindingCard[];
}

/** セリフのテンプレートに値を差し込む */
export function fillLine(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    name in values ? String(values[name]) : placeholder
  );
}

/** オペレーターのセリフに値を差し込む */
export function speak<K extends OperatorLineKey>(
  operator: Operator,
  key: K,
  values: OperatorLineValues<K>
): string {
  return fillLine(operator.lines[key], values);
}

const toPercent = (ratio: number) => Math.round(ratio * 100);

function rangeCard(operator: Operator, finding: Extract<BuildFinding, { kind: "ENGAGEMENT_RANGE" }>): Omit<FindingCard, "direction"> {
  const { weapon_name: weapon, avg_distance_gap: gap, avg_hit_chance, avg_optimal_hit_chance } = finding.evidence;
  const distance_m = Math.round(Math.abs(gap));
  const distance = distance_m === 0 ? "最適距離" : `最適距離より平均${distance_m}m ${gap > 0 ? "遠い" : "近い"}`;
  const line =
    finding.direction === "STRENGTH"
      ? speak(operator, "RANGE_STRENGTH", { weapon })
      : speak(operator, gap > 0 ? "RANGE_TOO_FAR" : "RANGE_TOO_CLOSE", { weapon, distance_m });
  return {
    line,
    evidence: `${weapon}: ${distance}、平均命中率 ${Math.round(avg_hit_chance)}%（最適距離なら ${Math.round(avg_optimal_hit_chance)}%）`,
  };
}

function damageCard(operator: Operator, finding: Extract<BuildFinding, { kind: "DAMAGE_TYPE" }>): Omit<FindingCard, "direction"> {
  const { damage, total_damage, resistance, prevented_damage } = finding.evidence;
  const damage_type = DAMAGE_TYPE_LABELS[finding.evidence.damage_type];
  if (finding.direction === "STRENGTH") {
    return {
      line: speak(operator, "DAMAGE_TYPE_STRENGTH", { damage_type }),
      evidence: `${damage_type}の被ダメージ ${damage.toLocaleString()}、耐性 ${toPercent(resistance)}% で ${(prevented_damage ?? 0).toLocaleString()} を軽減`,
    };
  }
  return {
    line: speak(operator, "DAMAGE_TYPE_IMPROVEMENT", { damage_type }),
    evidence: `被ダメージの${toPercent(damage / total_damage)}%が${damage_type}、対${damage_type}の耐性 ${toPercent(resistance)}%`,
  };
}

function battlefieldCard(operator: Operator, finding: Extract<BuildFinding, { kind: "BATTLEFIELD" }>): Omit<FindingCard, "direction"> {
  const { terrain_grade, avg_minovsky_multiplier, avg_environment_multiplier } = finding.evidence;
  const terrain = `地形適性 ${terrain_grade}`;
  if (finding.direction === "STRENGTH") {
    return { line: speak(operator, "TERRAIN_STRENGTH", { terrain_grade }), evidence: terrain };
  }
  // 射撃の命中率が原因のときだけ、`MELEE_BUILD` が入る。
  if (!finding.suggestions.includes("MELEE_BUILD")) {
    return { line: speak(operator, "TERRAIN_IMPROVEMENT", { terrain_grade }), evidence: terrain };
  }
  const penalty_percent = toPercent(1 - (avg_minovsky_multiplier ?? 1) * (avg_environment_multiplier ?? 1));
  const penalty = `ミノフスキー粒子と環境で、射撃の命中率が${penalty_percent}%低下`;
  if (!finding.suggestions.includes("MOBILE_SUIT")) {
    return { line: speak(operator, "RANGED_PENALTY", { penalty_percent }), evidence: penalty };
  }
  return {
    line: speak(operator, "TERRAIN_AND_RANGED_PENALTY", { terrain_grade, penalty_percent }),
    evidence: `${terrain}。${penalty}`,
  };
}

function cardContent(operator: Operator, finding: BuildFinding): Omit<FindingCard, "direction"> {
  switch (finding.kind) {
    case "ENGAGEMENT_RANGE":
      return rangeCard(operator, finding);
    case "BLOCKED_ATTACK": {
      const { reason, count, attempts } = finding.evidence;
      return {
        line: speak(operator, reason, { count }),
        evidence: `${BLOCKED_REASON_LABELS[reason]}で撃てなかった回数 ${count}回（攻撃 ${attempts}回）`,
      };
    }
    case "DAMAGE_TYPE":
      return damageCard(operator, finding);
    case "BATTLEFIELD":
      return battlefieldCard(operator, finding);
  }
}

/** デブリーフィングの内容を作る。所見の集計が無いバトルでは null */
export function createDebriefing(operator: Operator, findings: BuildFinding[] | null | undefined): Debriefing | null {
  if (findings == null) return null;
  return {
    message: speak(operator, findings.length > 0 ? "DEBRIEFING_OPENING" : "DEBRIEFING_NO_FINDINGS", {}),
    cards: findings.map((finding) => ({ direction: finding.direction, ...cardContent(operator, finding) })),
  };
}

/** 戦果タブに出す総評を作る。所見の集計が無いバトルでは null */
export function createSummaryMessage(
  operator: Operator,
  battle: Pick<BattleResult, "win_loss" | "kills" | "build_findings">
): string | null {
  if (battle.build_findings == null) return null;
  const kills = battle.kills ?? 0;
  if (battle.win_loss === "DRAW") return speak(operator, "SUMMARY_DRAW", {});
  if (battle.win_loss === "WIN") {
    return kills > 0 ? speak(operator, "SUMMARY_WIN", { kills }) : speak(operator, "SUMMARY_WIN_NO_KILLS", {});
  }
  return kills > 0 ? speak(operator, "SUMMARY_LOSE", { kills }) : speak(operator, "SUMMARY_LOSE_NO_KILLS", {});
}
