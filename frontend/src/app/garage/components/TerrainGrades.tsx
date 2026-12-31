import { type EnrichedMobileSuit, TERRAIN_KEYS } from "@/utils/rankUtils";

/** 機体の地形適正。スマートフォンではアイコンとランクだけにし、PC では環境の名前も出す */
export default function TerrainGrades({ mobileSuit }: { mobileSuit: EnrichedMobileSuit }) {
  return (
    <ul aria-label="地形適正" className="flex gap-1 md:gap-2">
      {TERRAIN_KEYS.map((env) => {
        const { icon: Icon, label, rank, colorClass } = mobileSuit.display.terrain[env];
        return (
          <li
            key={env}
            className="flex md:flex-col items-center gap-[3px] md:w-14 px-[5px] py-1 md:px-0 md:py-1.5 bg-[#050505]/85"
          >
            <Icon className="w-[18px] h-[18px] md:w-[22px] md:h-[22px]" />
            <span className="sr-only md:not-sr-only md:text-xs md:text-[#00ff41]/70 md:whitespace-nowrap">{label}</span>
            <span className={`text-[15px] leading-5 font-bold ${colorClass}`}>{rank}</span>
          </li>
        );
      })}
    </ul>
  );
}
