import { SciFiBlockIndicator } from "@/components/ui";
import { getRankColor } from "@/utils/rankUtils";

interface UpgradeStatRowProps {
  label: string;
  /** 次の1段階の値段。上限に達していれば null */
  nextStepCost: number | null;
  /** 選んだ段階を反映したランク */
  rank: string;
  isRankUp: boolean;
  currentValue: number;
  cap: number;
  increment: number;
  steps: number;
  /** 所持クレジットと上限の範囲で選べる段階の数 */
  maxSteps: number;
  isBusy: boolean;
  onChange: (steps: number) => void;
}

const STEPPER_BUTTON_CLASS =
  "shrink-0 touch-manipulation w-11 h-11 font-mono font-bold text-base border border-[#00ff41]/40 text-[#00ff41] bg-[#050505] hover:bg-[#00ff41]/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors";

/** 改造する項目の1行。機体と武器の改造で共通 */
export default function UpgradeStatRow({
  label,
  nextStepCost,
  rank,
  isRankUp,
  currentValue,
  cap,
  increment,
  steps,
  maxSteps,
  isBusy,
  onChange,
}: UpgradeStatRowProps) {
  return (
    <li className="flex items-center gap-1.5 md:gap-4 h-[45px] md:h-14">
      <div className="shrink-0 w-[60px] md:w-24 leading-tight">
        <p className="text-[13px] md:text-sm font-bold text-[#00ff41] whitespace-nowrap">{label}</p>
        <p className="text-xs text-[#ffb000] whitespace-nowrap">
          {nextStepCost === null ? "MAX" : `${nextStepCost.toLocaleString()} CR`}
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
        cap={cap}
        pendingSteps={steps}
        increment={increment}
        className="flex-1 min-w-0"
      />
      <button
        type="button"
        onClick={() => onChange(Math.max(0, steps - 1))}
        disabled={steps === 0 || isBusy}
        className={STEPPER_BUTTON_CLASS}
        aria-label={`${label} ステップを1減らす`}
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
        onClick={() => onChange(Math.min(maxSteps, steps + 1))}
        disabled={steps >= maxSteps || isBusy}
        className={STEPPER_BUTTON_CLASS}
        aria-label={`${label} ステップを1増やす`}
      >
        ＋
      </button>
    </li>
  );
}
