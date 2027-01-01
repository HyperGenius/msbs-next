"use client";

import { useLayoutEffect, useRef } from "react";
import { MobileSuitSilhouette } from "@/components/silhouette/Silhouette";
import type { MobileSuit, TheaterForecast } from "@/types/battle";
import { getTerrainGradeFor } from "@/utils/theater";
import TerrainGradeBadge from "./TerrainGradeBadge";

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
        {mobileSuits.map((suit) => (
          <li key={suit.id}>
            <button
              ref={suit.id === viewedId ? viewedRef : undefined}
              type="button"
              onClick={() => onSelect(suit.id, scrollerRef.current?.scrollTop ?? 0)}
              className={`flex flex-col items-center w-full h-[136px] md:h-[164px] p-1 border-2 bg-[#0b0f0c] text-[#00ff41] touch-manipulation transition-colors hover:border-[#00ff41] active:border-[#00ff41] active:bg-[#0b2413] ${
                suit.id === viewedId ? "border-[#00ff41]/70" : "border-[#00ff41]/20"
              }`}
            >
              <span className="flex items-center justify-between w-full h-6">
                {theater && <TerrainGradeBadge grade={getTerrainGradeFor(suit, theater)} />}
                {suit.id === lastSuitId && <span className="ml-auto text-xs font-bold text-[#ffb000]">前回</span>}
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
        ))}
      </ul>
    </div>
  );
}
