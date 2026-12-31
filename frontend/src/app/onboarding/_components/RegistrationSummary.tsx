import StatusRadarChart from "@/components/pilot/StatusRadarChart";
import { FACTION_LABELS } from "@/utils/blueprintCollection";
import { STAT_LABELS, initialStats } from "../_constants";
import type { Background, BonusAllocation, Faction } from "../_types";

const NO_PENDING = { sht: 0, mel: 0, intel: 0, ref: 0, tou: 0, luk: 0 };
const CHART_LABELS = {
  sht: STAT_LABELS.SHT,
  mel: STAT_LABELS.MEL,
  intel: STAT_LABELS.INT,
  ref: STAT_LABELS.REF,
  tou: STAT_LABELS.TOU,
  luk: STAT_LABELS.LUK,
};

interface RegistrationSummaryProps {
  pilotName: string;
  faction: Faction;
  background: Background;
  bonus: BonusAllocation;
}

/** 登録前の確認。所属・経歴と、ボーナスを足した能力のチャートを見せる。 */
export function RegistrationSummary({ pilotName, faction, background, bonus }: RegistrationSummaryProps) {
  const stats = initialStats(background, bonus);
  return (
    <div className="border-2 border-[#00ff41]/40 bg-[#0a0a0a] p-4 font-mono text-[#00ff41]">
      <p className="text-xl font-bold break-words">{pilotName}</p>
      <dl className="mt-3 space-y-1">
        {[
          ["所属", FACTION_LABELS[faction]],
          ["経歴", background.name],
        ].map(([label, value]) => (
          <div key={label} className="flex items-baseline gap-3">
            <dt className="w-10 shrink-0 text-xs text-[#00ff41]/50">{label}</dt>
            <dd className="font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 h-64 border-t border-[#00ff41]/20 pt-3">
        <StatusRadarChart
          current={{
            sht: stats.SHT,
            mel: stats.MEL,
            intel: stats.INT,
            ref: stats.REF,
            tou: stats.TOU,
            luk: stats.LUK,
          }}
          pending={NO_PENDING}
          labels={CHART_LABELS}
        />
      </div>
    </div>
  );
}
