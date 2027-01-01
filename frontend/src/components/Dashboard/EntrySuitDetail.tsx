"use client";

import { useState } from "react";
import { MobileSuitSilhouette } from "@/components/silhouette/Silhouette";
import type { MobileSuit } from "@/types/battle";
import { STATUS_LABELS } from "@/utils/displayUtils";
import { getAbilityRanks, getMobileSuitRanks, getRankColor, getWeaponPowerRank, getWeaponRank } from "@/utils/rankUtils";
import RankGauge from "./RankGauge";

const TABS = [
  { id: "main", label: "主要" },
  { id: "weapons", label: "武装" },
  { id: "abilities", label: "能力" },
] as const;
type TabId = (typeof TABS)[number]["id"];

interface EntrySuitDetailProps {
  mobileSuit: MobileSuit;
  /** 隣の機体に移る。機体が1機だけなら渡さない */
  onMove?: (offset: 1 | -1) => void;
  onEntry: () => void;
  isLoading: boolean;
}

/** 出撃する機体の詳細。見るだけで、武装や改造は変えられない */
export default function EntrySuitDetail({ mobileSuit, onMove, onEntry, isLoading }: EntrySuitDetailProps) {
  const [tab, setTab] = useState<TabId>("main");

  return (
    <div className="flex-1 min-h-0 flex flex-col md:grid md:grid-cols-2 md:grid-rows-1">
      <div className="relative flex-1 min-h-[96px] md:min-h-0">
        <MobileSuitSilhouette
          name={mobileSuit.name}
          masterMobileSuitId={mobileSuit.master_mobile_suit_id}
          weapons={mobileSuit.weapons}
          missingParts={mobileSuit.missing_parts}
          isLarge
          className="absolute inset-x-12 inset-y-2 md:inset-y-10"
        />
        {onMove && (
          <>
            <MoveButton label="前の機体" symbol="‹" className="left-0" onClick={() => onMove(-1)} />
            <MoveButton label="次の機体" symbol="›" className="right-0" onClick={() => onMove(1)} />
          </>
        )}
      </div>

      <div className="shrink-0 md:min-h-0 flex flex-col px-4 pb-4 md:pt-5">
        <p aria-live="polite" className="truncate py-1 text-lg md:text-xl font-bold text-[#00ff41]">
          {mobileSuit.name}
        </p>
        <div className="shrink-0 grid grid-cols-3 border-b border-[#00f0ff]/30">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
              className={`h-11 border-b-2 text-sm touch-manipulation transition-colors ${
                tab === id ? "border-[#00f0ff] font-bold text-[#00f0ff]" : "border-transparent text-gray-400 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {/* タブや機体を替えても出撃ボタンの位置が動かないよう、高さを固定する */}
        <div className="h-[136px] md:h-auto md:flex-1 md:min-h-0 overflow-y-auto py-2.5">
          {tab === "main" && <MainRanks mobileSuit={mobileSuit} />}
          {tab === "weapons" && <WeaponRanks mobileSuit={mobileSuit} />}
          {tab === "abilities" && <AbilityRanks mobileSuit={mobileSuit} />}
        </div>
        <button
          type="button"
          onClick={onEntry}
          disabled={isLoading}
          className="shrink-0 w-full h-14 text-lg font-bold bg-[#00ff41] text-black touch-manipulation transition-colors hover:bg-[#00cc33] disabled:bg-gray-700 disabled:text-gray-400 disabled:cursor-not-allowed"
        >
          {isLoading ? "処理中..." : "この機体で出撃"}
        </button>
      </div>
    </div>
  );
}

function MoveButton({
  label,
  symbol,
  className,
  onClick,
}: {
  label: string;
  symbol: string;
  className: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`absolute inset-y-0 w-12 flex items-center justify-center text-3xl text-[#00f0ff] touch-manipulation transition-colors hover:bg-[#00f0ff]/10 active:bg-[#00f0ff]/20 ${className}`}
    >
      <span aria-hidden="true">{symbol}</span>
    </button>
  );
}

function MainRanks({ mobileSuit }: { mobileSuit: MobileSuit }) {
  const ranks = getMobileSuitRanks(mobileSuit);
  return (
    <dl>
      <RankGauge label={STATUS_LABELS.hp} rank={ranks.hp} />
      <RankGauge label={STATUS_LABELS.armor} rank={ranks.armor} />
      <RankGauge label={STATUS_LABELS.mobility} rank={ranks.mobility} />
    </dl>
  );
}

function WeaponRanks({ mobileSuit }: { mobileSuit: MobileSuit }) {
  if (mobileSuit.weapons.length === 0) return <p className="py-2 text-sm text-gray-400">武装なし</p>;
  return (
    <ul className="text-sm divide-y divide-[#00ff41]/10">
      {mobileSuit.weapons.map((weapon, index) => (
        <li key={index} className="flex items-center gap-3 h-9">
          <span className="flex-1 min-w-0 truncate text-gray-200">{weapon.name}</span>
          <RankText label="威力" rank={getWeaponPowerRank(weapon)} />
          {/* 格闘武器の射程は必ず低いランクになり、弱点に見えてしまう */}
          {!weapon.is_melee && (
            <RankText label="射程" rank={weapon.range_rank ?? getWeaponRank("weapon_range", weapon.range)} />
          )}
        </li>
      ))}
    </ul>
  );
}

function AbilityRanks({ mobileSuit }: { mobileSuit: MobileSuit }) {
  return (
    <ul className="grid grid-cols-2 gap-x-6 text-sm">
      {getAbilityRanks(mobileSuit).map(({ key, rank }) => (
        <li key={key} className="flex h-[29px] md:h-9 items-center border-b border-[#00ff41]/10">
          <RankText label={key === "sensor_range_bonus" ? STATUS_LABELS.sensor_range : STATUS_LABELS[key]} rank={rank} className="flex-1 justify-between" />
        </li>
      ))}
    </ul>
  );
}

function RankText({ label, rank, className = "" }: { label: string; rank: string; className?: string }) {
  return (
    <span className={`flex shrink-0 items-center gap-1.5 text-gray-300 ${className}`}>
      {label}
      <span className={`font-bold ${getRankColor(rank)}`}>{rank}</span>
    </span>
  );
}
