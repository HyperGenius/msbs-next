/* frontend/src/components/Dashboard/TheaterForecastCard.tsx */
import { MinovskyLevel, TheaterForecast } from "@/types/battle";
import { getEnvironmentVisual, getMinovskyLevelLabel } from "@/utils/theater";
import { INLINE_ICON, IconPlayerPlayFilled } from "@/components/icons/TablerIcons";

interface TheaterForecastCardProps {
  /** 予報。取得前は undefined */
  forecasts?: TheaterForecast[];
}

const MINOVSKY_LEVEL_COLORS: Record<MinovskyLevel, string> = {
  LOW: "text-[#00ff41]",
  MEDIUM: "text-[#ffb000]",
  HIGH: "text-red-400",
};

/** 今回の戦域（環境・ミノフスキー濃度・ヒント）を表示するカード。次回以降の予報は出さない。 */
export default function TheaterForecastCard({ forecasts }: TheaterForecastCardProps) {
  if (!forecasts) return null;

  const current = forecasts.find((f) => f.is_current);
  if (!current) {
    return (
      <div className="bg-[#0a0a0a] border border-[#00ff41]/20 p-3 font-mono text-xs text-[#00ff41]/50">
        今回の戦域の情報はありません
      </div>
    );
  }

  const visual = getEnvironmentVisual(current.environment_id);
  return (
    <div className={`bg-[#0a0a0a] border-2 p-4 font-mono ${visual.borderClass}`}>
      <div className="flex items-center gap-3">
        <visual.icon className={`w-6 h-6 shrink-0 ${visual.textClass}`} />
        <div className={`min-w-0 font-bold text-lg ${visual.textClass}`}>{current.theater_name}</div>
        <div className="ml-auto shrink-0 text-sm text-[#00ff41]/80">{current.environment_name}</div>
      </div>

      <div className="mt-3 flex items-baseline justify-between text-xs">
        <span className="text-[#00ff41]/50">ミノフスキー濃度</span>
        <span className={`text-base font-bold ${MINOVSKY_LEVEL_COLORS[current.minovsky_level]}`}>
          {getMinovskyLevelLabel(current.minovsky_level)}
        </span>
      </div>

      {current.hint && (
        <p className="mt-2 text-xs text-[#ffb000]/80"><IconPlayerPlayFilled className={INLINE_ICON} /> {current.hint}</p>
      )}
    </div>
  );
}
