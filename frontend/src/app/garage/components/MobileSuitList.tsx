/* frontend/src/app/garage/components/MobileSuitList.tsx */
"use client";

import { useEffect, useRef } from "react";
import { MobileSuitSilhouette } from "@/components/silhouette/Silhouette";
import type { MobileSuit } from "@/types/battle";
import EnteredTag from "./EnteredTag";

interface MobileSuitListProps {
  mobileSuits: MobileSuit[];
  selectedId: string;
  /** 出撃を登録した機体。登録していなければ null */
  enteredId: string | null;
  onSelect: (mobileSuitId: string) => void;
}

/** 主役にする機体を選ぶ、横に送れる小さい絵の並び */
export default function MobileSuitList({ mobileSuits, selectedId, enteredId, onSelect }: MobileSuitListProps) {
  const selectedRef = useRef<HTMLButtonElement>(null);

  // 選んでいる機体が、並びの外に隠れないようにする
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedId]);

  return (
    <ul aria-label="機体" className="flex gap-2 overflow-x-auto">
      {mobileSuits.map((suit) => {
        const isSelected = suit.id === selectedId;
        return (
          <li key={suit.id} className="shrink-0">
            <button
              ref={isSelected ? selectedRef : undefined}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelect(suit.id)}
              className={`relative flex flex-col items-center justify-end w-[104px] h-[88px] px-1 pb-1 border-2 touch-manipulation transition-colors ${
                isSelected
                  ? "border-[#00ff41] bg-[#0b2413]"
                  : "border-[#00ff41]/20 bg-[#0a0a0a]/90 text-[#00ff41]/70 hover:border-[#00ff41]/60"
              }`}
            >
              {suit.id === enteredId && <EnteredTag className="absolute left-0 top-0 text-[11px]" />}
              <MobileSuitSilhouette
                name={suit.name}
                masterMobileSuitId={suit.master_mobile_suit_id}
                weapons={suit.weapons}
                missingParts={suit.missing_parts}
                className="h-12 w-12"
              />
              <span className="w-full truncate text-center text-xs font-bold">{suit.name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
