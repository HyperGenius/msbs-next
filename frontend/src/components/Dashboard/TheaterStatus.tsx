/* frontend/src/components/Dashboard/TheaterStatus.tsx */
import { MinovskyLevel, TheaterForecast } from "@/types/battle";
import { getEnvironmentVisual, getMinovskyLevelLabel } from "@/utils/theater";

const MINOVSKY_LEVEL_COLORS: Record<MinovskyLevel, string> = {
  LOW: "text-[#00ff41]",
  MEDIUM: "text-[#ffb000]",
  HIGH: "text-red-400",
};

/** 今回の戦域の名前・環境・ミノフスキー濃度。画面の左上に2行で置く */
export default function TheaterStatus({ theater }: { theater: TheaterForecast }) {
  const visual = getEnvironmentVisual(theater.environment_id);
  return (
    <div className="flex gap-2.5">
      <visual.icon className={`w-[26px] h-[26px] shrink-0 ${visual.textClass}`} />
      <div className="min-w-0">
        <p className={`text-[21px] md:text-3xl leading-tight font-bold ${visual.textClass}`}>{theater.theater_name}</p>
        <p className="mt-1 text-[13px]">
          {theater.environment_name}・ミノフスキー{" "}
          <span className={`font-bold ${MINOVSKY_LEVEL_COLORS[theater.minovsky_level]}`}>
            {getMinovskyLevelLabel(theater.minovsky_level)}
          </span>
        </p>
      </div>
    </div>
  );
}
