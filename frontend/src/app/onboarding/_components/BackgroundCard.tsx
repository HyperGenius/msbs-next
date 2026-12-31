import { IconPlayerPlayFilled } from "@/components/icons/TablerIcons";
import { STAT_KEYS, STAT_LABELS } from "../_constants";
import type { Background } from "../_types";

/** 棒の長さの基準。経歴の基本値の最大（14）がほぼ端まで届く値にする */
const STAT_BAR_MAX = 15;

interface BackgroundCardProps {
  background: Background;
  isSelected: boolean;
  onSelect: (bg: Background) => void;
}

/** 経歴のカード。選んだカードだけ開き、説明と能力の棒を見せる。 */
export function BackgroundCard({ background, isSelected, onSelect }: BackgroundCardProps) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={() => onSelect(background)}
      className={`w-full p-4 border-2 text-left transition-all duration-200 font-mono
        ${isSelected
          ? "border-[#00ff41] bg-[#00ff41]/10 text-[#00ff41]"
          : "border-[#00ff41]/30 bg-[#0a0a0a] text-[#00ff41]/60 hover:border-[#00ff41]/60 hover:text-[#00ff41]/80"
        }`}
    >
      <span className="flex items-center gap-2 font-bold">
        {isSelected && <IconPlayerPlayFilled className="w-3 h-3 shrink-0" />}
        {background.name}
      </span>
      {isSelected && (
        <>
          <span className="mt-1 block text-sm opacity-70 leading-relaxed">{background.description}</span>
          <span className="mt-3 grid grid-cols-3 gap-x-4 gap-y-2 text-xs">
            {STAT_KEYS.map((key) => (
              <span key={key}>
                {STAT_LABELS[key]}
                <span className="mt-1 block h-1.5 bg-[#00ff41]/15">
                  <span
                    className="block h-full bg-[#00ff41]"
                    style={{ width: `${(background.baseStats[key] / STAT_BAR_MAX) * 100}%` }}
                  />
                </span>
              </span>
            ))}
          </span>
        </>
      )}
    </button>
  );
}
