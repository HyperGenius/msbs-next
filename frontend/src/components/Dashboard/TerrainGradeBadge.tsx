import { getRankColor } from "@/utils/rankUtils";

/** 不向きな適正は塗りつぶし、一覧の中でもすぐ気づけるようにする */
const WARNING_CLASSES: Record<string, string> = {
  C: "border-orange-400 bg-orange-400 text-black",
  D: "border-red-500 bg-red-500 text-black",
  E: "border-red-500 bg-red-500 text-black",
};

/** 次の戦場への地形適正。色で向き・不向きを表す */
export default function TerrainGradeBadge({ grade, className = "" }: { grade: string; className?: string }) {
  return (
    <span
      className={`shrink-0 inline-block whitespace-nowrap border px-1.5 text-sm leading-[22px] font-bold ${
        WARNING_CLASSES[grade] ?? `border-current bg-[#050505] ${getRankColor(grade)}`
      } ${className}`}
    >
      適正 {grade}
    </span>
  );
}
