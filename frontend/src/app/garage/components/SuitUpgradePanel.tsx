"use client";

import { useState, useMemo, useCallback } from "react";
import { MobileSuit, Pilot } from "@/types/battle";
import { bulkUpgradeMobileSuit } from "@/services/api";
import { SciFiBlockIndicator } from "@/components/ui";
import { MobileSuitSilhouette } from "@/components/silhouette/Silhouette";
import HoldSciFiButton from "@/components/ui/HoldSciFiButton";
import { getRankColor, getRank } from "@/utils/rankUtils";
import { STATUS_LABELS } from "@/utils/displayUtils";
import { STAT_CAPS } from "@/utils/statCaps";

type StatType =
  | "hp"
  | "armor"
  | "mobility"
  | "melee_aptitude"
  | "shooting_aptitude"
  | "accuracy_bonus"
  | "evasion_bonus"
  | "acceleration_bonus"
  | "turning_bonus";

interface StatInfo {
  label: string;
  key: StatType;
  getValue: (ms: MobileSuit) => number;
  format: (val: number) => string;
  increment: number;
  cap: number;
  baseCost: number;
  costDivisor: number;
  rankStatName?:
    | "hp"
    | "armor"
    | "mobility"
    | "melee_aptitude"
    | "shooting_aptitude"
    | "accuracy_bonus"
    | "evasion_bonus"
    | "acceleration_bonus"
    | "turning_bonus";
}

const STAT_TYPES: StatInfo[] = [
  {
    label: STATUS_LABELS.hp,
    key: "hp",
    getValue: (ms) => ms.max_hp,
    format: (val) => val.toFixed(0),
    increment: 10,
    cap: STAT_CAPS.hp,
    baseCost: 50,
    costDivisor: 200,
    rankStatName: "hp",
  },
  {
    label: STATUS_LABELS.armor,
    key: "armor",
    getValue: (ms) => ms.armor,
    format: (val) => val.toFixed(0),
    increment: 1,
    cap: STAT_CAPS.armor,
    baseCost: 100,
    costDivisor: 10,
    rankStatName: "armor",
  },
  {
    label: STATUS_LABELS.mobility,
    key: "mobility",
    getValue: (ms) => ms.mobility,
    format: (val) => val.toFixed(2),
    increment: 0.05,
    cap: STAT_CAPS.mobility,
    baseCost: 150,
    costDivisor: 2,
    rankStatName: "mobility",
  },
  {
    label: STATUS_LABELS.melee_aptitude,
    key: "melee_aptitude",
    getValue: (ms) => ms.melee_aptitude ?? 1.0,
    format: (val) => `×${val.toFixed(2)}`,
    increment: 0.05,
    cap: STAT_CAPS.melee_aptitude,
    baseCost: 200,
    costDivisor: 2,
    rankStatName: "melee_aptitude",
  },
  {
    label: STATUS_LABELS.shooting_aptitude,
    key: "shooting_aptitude",
    getValue: (ms) => ms.shooting_aptitude ?? 1.0,
    format: (val) => `×${val.toFixed(2)}`,
    increment: 0.05,
    cap: STAT_CAPS.shooting_aptitude,
    baseCost: 200,
    costDivisor: 2,
    rankStatName: "shooting_aptitude",
  },
  {
    label: STATUS_LABELS.accuracy_bonus,
    key: "accuracy_bonus",
    getValue: (ms) => ms.accuracy_bonus ?? 0.0,
    format: (val) => `${val >= 0 ? "+" : ""}${val.toFixed(1)}%`,
    increment: 0.5,
    cap: STAT_CAPS.accuracy_bonus,
    baseCost: 120,
    costDivisor: 10,
    rankStatName: "accuracy_bonus",
  },
  {
    label: STATUS_LABELS.evasion_bonus,
    key: "evasion_bonus",
    getValue: (ms) => ms.evasion_bonus ?? 0.0,
    format: (val) => `${val >= 0 ? "+" : ""}${val.toFixed(1)}%`,
    increment: 0.5,
    cap: STAT_CAPS.evasion_bonus,
    baseCost: 120,
    costDivisor: 10,
    rankStatName: "evasion_bonus",
  },
  {
    label: STATUS_LABELS.acceleration_bonus,
    key: "acceleration_bonus",
    getValue: (ms) => ms.acceleration_bonus ?? 0.0,
    format: (val) => `${val >= 0 ? "+" : ""}${val.toFixed(2)}`,
    increment: 0.05,
    cap: STAT_CAPS.acceleration_bonus,
    baseCost: 130,
    costDivisor: 2,
    rankStatName: "acceleration_bonus",
  },
  {
    label: STATUS_LABELS.turning_bonus,
    key: "turning_bonus",
    getValue: (ms) => ms.turning_bonus ?? 0.0,
    format: (val) => `${val >= 0 ? "+" : ""}${val.toFixed(2)}`,
    increment: 0.05,
    cap: STAT_CAPS.turning_bonus,
    baseCost: 130,
    costDivisor: 2,
    rankStatName: "turning_bonus",
  },
];

const STEPPER_BUTTON_CLASS =
  "shrink-0 touch-manipulation w-11 h-11 font-mono font-bold text-base border border-[#00ff41]/40 text-[#00ff41] bg-[#050505] hover:bg-[#00ff41]/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors";

/** バックエンドと同じコスト計算式 */
function calcStepCost(stat: StatInfo, value: number): number {
  return Math.floor(stat.baseCost * (1 + value / stat.costDivisor));
}

/** N ステップ分の累積コストとシミュレーション後の値を計算 */
function simulateSteps(
  stat: StatInfo,
  currentValue: number,
  steps: number
): { totalCost: number; finalValue: number } {
  let value = currentValue;
  let totalCost = 0;
  for (let i = 0; i < steps; i++) {
    if (value >= stat.cap) break;
    totalCost += calcStepCost(stat, value);
    value = Math.min(value + stat.increment, stat.cap);
  }
  return { totalCost, finalValue: value };
}

/** 所持クレジットで何ステップ踏めるか（上限: cap まで）を計算 */
function calcMaxAffordableSteps(
  stat: StatInfo,
  currentValue: number,
  credits: number
): number {
  let value = currentValue;
  let remaining = credits;
  let steps = 0;
  while (value < stat.cap) {
    const cost = calcStepCost(stat, value);
    if (remaining < cost) break;
    remaining -= cost;
    value = Math.min(value + stat.increment, stat.cap);
    steps++;
  }
  return steps;
}

/**
 * ランク文字列をすべてのステータスについて計算する。
 * rankStatName がある場合は getRank() を使用し、
 * ない場合はキャップ比率からランクを算出する。
 */
function getRankString(stat: StatInfo, value: number): string {
  if (stat.rankStatName) {
    return getRank(stat.rankStatName, value);
  }
  const pct = stat.cap > 0 ? value / stat.cap : 0;
  if (pct >= 0.9) return "S";
  if (pct >= 0.7) return "A";
  if (pct >= 0.5) return "B";
  if (pct >= 0.3) return "C";
  return "D";
}

interface SuitUpgradePanelProps {
  mobileSuit: MobileSuit;
  pilot: Pilot | undefined;
  onUpgraded: (updatedMs: MobileSuit) => void;
}

/** 機体の強化。段階を選び、まとめて長押しで確定する */
export default function SuitUpgradePanel({ mobileSuit, pilot, onUpgraded }: SuitUpgradePanelProps) {
  const [pendingSteps, setPendingSteps] = useState<Record<string, number>>({});
  const [isApplying, setIsApplying] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const getSteps = (key: string) => pendingSteps[key] ?? 0;

  const setSteps = useCallback((key: string, steps: number) => {
    setPendingSteps((prev) => ({ ...prev, [key]: steps }));
    setMessage(null);
  }, []);

  /** 全ステータスの合計確定コスト */
  const totalPendingCost = useMemo(() => {
    return STAT_TYPES.reduce((sum, stat) => {
      const steps = pendingSteps[stat.key] ?? 0;
      if (steps === 0) return sum;
      const currentValue = stat.getValue(mobileSuit);
      return sum + simulateSteps(stat, currentValue, steps).totalCost;
    }, 0);
  }, [pendingSteps, mobileSuit]);

  const hasPendingUpgrades = totalPendingCost > 0;
  const canAffordAll = pilot ? pilot.credits >= totalPendingCost : false;

  const handleApplyAll = async () => {
    if (!pilot || !hasPendingUpgrades || !canAffordAll) return;

    const upgrades: Record<string, number> = {};
    for (const stat of STAT_TYPES) {
      const steps = getSteps(stat.key);
      if (steps > 0) upgrades[stat.key] = steps;
    }

    setIsApplying(true);
    setMessage(null);

    try {
      const response = await bulkUpgradeMobileSuit({
        mobile_suit_id: mobileSuit.id,
        upgrades,
      });

      setMessage("✓ 強化完了！");
      setPendingSteps({});
      onUpgraded(response.mobile_suit);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      setMessage(`✗ エラー: ${errorMessage}`);
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 md:py-2 md:grid md:grid-cols-[16rem_minmax(0,1fr)] md:gap-6">
        {/* スマートフォンでは9項目を1画面に収めるため、格納庫にも出ている機体の絵は出さない */}
        <MobileSuitSilhouette
          name={mobileSuit.name}
          masterMobileSuitId={mobileSuit.master_mobile_suit_id}
          weapons={mobileSuit.weapons}
          missingParts={mobileSuit.missing_parts}
          className="hidden md:block md:sticky md:top-0 md:self-center md:h-80 md:w-full"
        />
        <ul className="divide-y divide-[#00ff41]/10">
          {STAT_TYPES.map((stat) => {
            const steps = getSteps(stat.key);
            const currentValue = stat.getValue(mobileSuit);
            const { totalCost: stepsCost, finalValue } = simulateSteps(stat, currentValue, steps);
            // ほかの項目で選んだ分を引いた残りで、この項目に使える段階を決める
            const maxAffordable = pilot
              ? calcMaxAffordableSteps(stat, currentValue, pilot.credits - (totalPendingCost - stepsCost))
              : 0;
            const isAtCap = finalValue >= stat.cap;
            const rank = getRankString(stat, finalValue);
            const isRankUp = rank !== getRankString(stat, currentValue);

            return (
              <li key={stat.key} className="flex items-center gap-1.5 md:gap-4 h-[45px] md:h-14">
                <div className="shrink-0 w-[60px] md:w-24 leading-tight">
                  <p className="text-[13px] md:text-sm font-bold text-[#00ff41] whitespace-nowrap">{stat.label}</p>
                  <p className="text-xs text-[#ffb000] whitespace-nowrap">
                    {isAtCap ? "MAX" : `${calcStepCost(stat, finalValue).toLocaleString()} CR`}
                  </p>
                </div>
                <span
                  className={`shrink-0 flex items-center justify-center w-6 h-[26px] text-[15px] font-bold font-mono border ${getRankColor(rank)} ${
                    isRankUp ? "border-current shadow-[0_0_8px_currentColor]" : "border-current/40"
                  }`}
                >
                  {rank}
                </span>
                <SciFiBlockIndicator
                  currentValue={currentValue}
                  cap={stat.cap}
                  pendingSteps={steps}
                  increment={stat.increment}
                  className="flex-1 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => setSteps(stat.key, Math.max(0, steps - 1))}
                  disabled={steps === 0 || isApplying}
                  className={STEPPER_BUTTON_CLASS}
                  aria-label={`${stat.label} ステップを1減らす`}
                >
                  −
                </button>
                <span
                  className={`shrink-0 w-5 text-center text-sm font-mono ${
                    steps > 0 ? "font-bold text-[#ffb000]" : "text-[#00ff41]/70"
                  }`}
                >
                  {steps}
                </span>
                <button
                  type="button"
                  onClick={() => setSteps(stat.key, Math.min(maxAffordable, steps + 1))}
                  disabled={steps >= maxAffordable || isApplying}
                  className={STEPPER_BUTTON_CLASS}
                  aria-label={`${stat.label} ステップを1増やす`}
                >
                  ＋
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="shrink-0 px-4 py-2.5 sm:px-6 sm:py-4 border-t border-[#00f0ff]/30">
        {message && (
          <p
            role="status"
            className={`mb-2 text-sm ${message.startsWith("✓") ? "text-[#00ff41]" : "text-red-300"}`}
          >
            {message}
          </p>
        )}
        <div className="flex items-center justify-between gap-3">
          {/* 所持金（現在 → 確定後） */}
          {pilot && (
            <div className="min-w-0 text-[#ffb000]">
              <p className="text-xs md:text-sm">所持クレジット</p>
              <p className="flex flex-wrap gap-x-1.5 text-base md:text-xl leading-tight font-bold">
                <span>{pilot.credits.toLocaleString()}</span>
                {hasPendingUpgrades && (
                  <span className={canAffordAll ? "text-[#00f0ff]" : "text-red-400"}>
                    → {(pilot.credits - totalPendingCost).toLocaleString()}
                  </span>
                )}
              </p>
            </div>
          )}
          <div className="shrink-0 ml-auto w-[160px] sm:w-80">
            <HoldSciFiButton
              onHoldComplete={handleApplyAll}
              disabled={!hasPendingUpgrades || !canAffordAll}
              loading={isApplying}
              loadingLabel="強化中..."
              className="h-[52px]"
            />
          </div>
        </div>
      </div>
    </>
  );
}
