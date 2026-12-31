/* frontend/src/app/garage/components/WeaponUpgradePanel.tsx */
"use client";

import { useMemo, useState } from "react";
import { PlayerWeapon, Pilot } from "@/types/battle";
import { upgradePlayerWeapon } from "@/services/api";
import { getWeaponRank } from "@/utils/rankUtils";
import {
  WEAPON_UPGRADE_STATS,
  bonusCap,
  calcMaxAffordableSteps,
  calcStepCost,
  simulateSteps,
} from "../weaponUpgrade";
import UpgradeFooter from "./UpgradeFooter";
import UpgradeStatRow from "./UpgradeStatRow";

interface WeaponUpgradePanelProps {
  playerWeapon: PlayerWeapon;
  pilot: Pilot | undefined;
  /** 改造成功時に呼ばれる（更新後の PlayerWeapon を渡す） */
  onUpgraded: (updated: PlayerWeapon) => void;
}

/** 武器改造モーダルの「改造」タブ。中身をスクロールさせ、長押し確定ボタンはフッターに固定する。 */
export default function WeaponUpgradePanel({
  playerWeapon,
  pilot,
  onUpgraded,
}: WeaponUpgradePanelProps) {
  const [pendingSteps, setPendingSteps] = useState<Record<string, number>>({});
  const [isApplying, setIsApplying] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const getSteps = (key: string) => pendingSteps[key] ?? 0;
  const setSteps = (key: string, steps: number) => {
    setPendingSteps((prev) => ({ ...prev, [key]: steps }));
    setMessage(null);
  };

  /** 全ステータスの合計確定コスト */
  const totalPendingCost = useMemo(() => {
    return WEAPON_UPGRADE_STATS.reduce((sum, stat) => {
      const steps = pendingSteps[stat.key] ?? 0;
      if (steps === 0) return sum;
      const base = stat.getBase(playerWeapon);
      const bonus = stat.getBonus(playerWeapon);
      return sum + simulateSteps(stat, base, bonus, steps).totalCost;
    }, 0);
  }, [pendingSteps, playerWeapon]);

  const hasPendingUpgrades = totalPendingCost > 0;
  const canAffordAll = pilot ? pilot.credits >= totalPendingCost : false;

  // 武器改造には bulk エンドポイントが無いため、ステータスごとに順次 upgrade API を呼ぶ
  // （同一 player_weapon_id への逐次呼び出しのため、後続の呼び出しは先の更新を含んだ状態を返す）
  const handleApplyAll = async () => {
    if (!pilot || !hasPendingUpgrades || !canAffordAll) return;

    setIsApplying(true);
    setMessage(null);

    try {
      let latestPlayerWeapon = playerWeapon;
      for (const stat of WEAPON_UPGRADE_STATS) {
        const steps = getSteps(stat.key);
        if (steps === 0) continue;
        const response = await upgradePlayerWeapon(playerWeapon.id, {
          target_stat: stat.key,
          steps,
        });
        latestPlayerWeapon = response.player_weapon;
      }

      setMessage("✓ 改造完了！");
      setPendingSteps({});
      onUpgraded(latestPlayerWeapon);
    } catch (error) {
      setMessage(`✗ エラー: ${error instanceof Error ? error.message : "改造に失敗しました"}`);
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-2 sm:px-6">
        <ul className="divide-y divide-[#00ff41]/10">
          {WEAPON_UPGRADE_STATS.map((stat) => {
            const steps = getSteps(stat.key);
            const base = stat.getBase(playerWeapon);
            const currentBonus = stat.getBonus(playerWeapon);
            const cap = bonusCap(stat, base);
            const { totalCost: stepsCost, finalBonus } = simulateSteps(stat, base, currentBonus, steps);
            // ほかの項目で選んだ分を引いた残りで、この項目に使える段階を決める
            const maxAffordable = pilot
              ? calcMaxAffordableSteps(stat, base, currentBonus, pilot.credits - (totalPendingCost - stepsCost))
              : 0;
            const rank = getWeaponRank(stat.rankStatName, base + finalBonus);

            return (
              <UpgradeStatRow
                key={stat.key}
                label={stat.label}
                nextStepCost={finalBonus >= cap ? null : calcStepCost(stat, finalBonus)}
                rank={rank}
                isRankUp={rank !== getWeaponRank(stat.rankStatName, base + currentBonus)}
                currentValue={currentBonus}
                cap={cap}
                increment={stat.increment}
                steps={steps}
                maxSteps={maxAffordable}
                isBusy={isApplying}
                onChange={(next) => setSteps(stat.key, next)}
              />
            );
          })}
        </ul>
      </div>

      <UpgradeFooter
        credits={pilot?.credits}
        totalCost={totalPendingCost}
        isApplying={isApplying}
        loadingLabel="改造中..."
        message={message}
        borderClass="border-[#00ff41]/20"
        onApply={handleApplyAll}
      />
    </>
  );
}
