"use client";

import { useLayoutEffect, useRef } from "react";
import { MobileSuitSilhouette } from "@/components/silhouette/Silhouette";
import type { MobileSuit, TheaterForecast } from "@/types/battle";
import { getRankColor } from "@/utils/rankUtils";
import { getTerrainGradeFor } from "@/utils/theater";

/** 機体の枠の色。不向きな機体は背景にも色を付け、すぐ気づけるようにする */
const FRAME_CLASSES: Record<string, string> = {
  S: "border-green-400/70 bg-[#0b0f0c] hover:border-green-400",
  A: "border-blue-400/70 bg-[#0b0f0c] hover:border-blue-400",
  B: "border-yellow-400/70 bg-[#0b0f0c] hover:border-yellow-400",
  C: "border-orange-400 bg-orange-400/15 hover:bg-orange-400/25",
  D: "border-red-500 bg-red-500/20 hover:bg-red-500/30",
  E: "border-red-500 bg-red-500/20 hover:bg-red-500/30",
};
const DEFAULT_FRAME_CLASS = "border-[#00ff41]/20 bg-[#0b0f0c] hover:border-[#00ff41]";

interface EntrySuitListProps {
  mobileSuits: MobileSuit[];
  /** 次の戦場。無ければ適正を出さない */
  theater?: TheaterForecast;
  /** 前回出撃した機体 */
  lastSuitId: string | null;
  /** 直前に詳細で見ていた機体 */
  viewedId: string | null;
  /** 開いたときのスクロール位置 */
  initialScrollTop: number;
  onSelect: (mobileSuitId: string, scrollTop: number) => void;
}

/** 出撃する機体の一覧。押すと詳細に進む */
export default function EntrySuitList({
  mobileSuits,
  theater,
  lastSuitId,
  viewedId,
  initialScrollTop,
  onSelect,
}: EntrySuitListProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const viewedRef = useRef<HTMLButtonElement>(null);

  // 詳細で隣の機体に移ると、元の位置では見ていた機体が隠れることがある
  useLayoutEffect(() => {
    if (scrollerRef.current) scrollerRef.current.scrollTop = initialScrollTop;
    viewedRef.current?.scrollIntoView({ block: "nearest" });
  }, [initialScrollTop]);

  return (
    <div ref={scrollerRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 sm:p-4">
      <ul aria-label="機体" className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
        {mobileSuits.map((suit) => {
          const grade = theater && getTerrainGradeFor(suit, theater);
          return (
            <li key={suit.id}>
              <button
                ref={suit.id === viewedId ? viewedRef : undefined}
                type="button"
                onClick={() => onSelect(suit.id, scrollerRef.current?.scrollTop ?? 0)}
                className={`flex flex-col items-center w-full h-[136px] md:h-[164px] p-1 border-2 text-[#00ff41] touch-manipulation transition-colors active:bg-[#0b2413] ${
                  (grade && FRAME_CLASSES[grade]) || DEFAULT_FRAME_CLASS
                } ${suit.id === viewedId ? "outline-2 outline-white/80" : ""}`}
              >
                <span className="flex items-center w-full h-6 px-0.5 text-xs font-bold">
                  {suit.id === lastSuitId && <span className="text-[#ffb000]">前回</span>}
                  {grade && <span className={`ml-auto text-sm ${getRankColor(grade)}`}>地形 {grade}</span>}
                </span>
                <MobileSuitSilhouette
                  name={suit.name}
                  masterMobileSuitId={suit.master_mobile_suit_id}
                  weapons={suit.weapons}
                  missingParts={suit.missing_parts}
                  className="flex-1 min-h-0 w-full py-1"
                />
                <span className="w-full truncate text-center text-xs font-bold">{suit.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
