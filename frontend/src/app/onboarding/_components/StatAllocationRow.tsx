import { STAT_LABELS } from "../_constants";
import type { StatKey } from "../_types";

interface StatAllocationRowProps {
  stat: StatKey;
  bonus: number;
  canDecrement: boolean;
  canIncrement: boolean;
  onDecrement: () => void;
  onIncrement: () => void;
}

export function StatAllocationRow({
  stat,
  bonus,
  canDecrement,
  canIncrement,
  onDecrement,
  onIncrement,
}: StatAllocationRowProps) {
  return (
    <div className="border border-[#00ff41]/20 bg-[#0a0a0a] px-3 py-2">
      <div className="flex items-center justify-between">
        <div>
          <span className="font-bold text-[#00ff41]">{STAT_LABELS[stat]}</span>
          <span className="text-xs text-[#00ff41]/50 ml-2">{stat}</span>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label={`${STAT_LABELS[stat]}を1減らす`}
            onClick={onDecrement}
            disabled={!canDecrement}
            className="w-11 h-11 border border-[#00ff41]/40 text-[#00ff41] disabled:opacity-30 hover:bg-[#00ff41]/10 transition-colors"
          >
            −
          </button>
          <div className="text-center min-w-[3rem]">
            <span className="text-[#ffb000] text-sm"> +{bonus}</span>
          </div>
          <button
            type="button"
            aria-label={`${STAT_LABELS[stat]}を1増やす`}
            onClick={onIncrement}
            disabled={!canIncrement}
            className="w-11 h-11 border border-[#00ff41]/40 text-[#00ff41] disabled:opacity-30 hover:bg-[#00ff41]/10 transition-colors"
          >
            ＋
          </button>
        </div>
      </div>
    </div>
  );
}
