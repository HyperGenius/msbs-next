"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { MobileSuit, TheaterForecast } from "@/types/battle";
import { CloseButton } from "@/components/ui";
import SciFiModal from "@/components/ui/SciFiModal";
import { getInitialSuitId, getNeighborSuit, readLastSuitId, sortByTerrainGrade } from "@/utils/sortieSuit";
import { getTerrainGradeFor } from "@/utils/theater";
import EntrySuitDetail from "./EntrySuitDetail";
import EntrySuitList from "./EntrySuitList";
import TerrainGradeBadge from "./TerrainGradeBadge";

const TITLE = "出撃する機体";

interface EntrySelectionModalProps {
  mobileSuits: MobileSuit[];
  /** 次の戦場。無くても機体は選べる */
  theater?: TheaterForecast;
  onSelect: (mobileSuitId: string) => void;
  onCancel: () => void;
  isLoading: boolean;
}

/**
 * 出撃する機体を選ぶ。一覧で機体を押すと詳細に進み、詳細から出撃する。
 * 前回出撃した機体があるときと、機体が1機だけのときは、詳細から始める。
 */
export default function EntrySelectionModal({
  mobileSuits,
  theater,
  onSelect,
  onCancel,
  isLoading,
}: EntrySelectionModalProps) {
  const [lastSuitId] = useState(readLastSuitId);
  const [viewedId, setViewedId] = useState(() => getInitialSuitId(mobileSuits, lastSuitId));
  const [isListOpen, setIsListOpen] = useState(viewedId === null);
  const [listScrollTop, setListScrollTop] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);

  const sortedSuits = useMemo(() => sortByTerrainGrade(mobileSuits, theater), [mobileSuits, theater]);
  const viewedSuit = isListOpen ? undefined : sortedSuits.find((suit) => suit.id === viewedId);
  const hasChoice = sortedSuits.length > 1;
  const isDetail = viewedSuit !== undefined;

  // 一覧と詳細を切り替えると押したボタンが消えるので、フォーカスをモーダルに戻す
  useEffect(() => {
    dialogRef.current?.focus({ preventScroll: true });
  }, [isDetail]);

  const close = () => {
    if (!isLoading) onCancel();
  };

  return (
    <SciFiModal
      isOpen
      onClose={close}
      variant="accent"
      maxWidthClass="max-w-4xl"
      fixedHeightClass="h-[min(640px,calc(100dvh-32px))]"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={TITLE}
        tabIndex={-1}
        className="flex flex-col flex-1 min-h-0 font-mono outline-none"
      >
        <div className="shrink-0 flex items-center gap-2.5 h-[52px] pl-3 pr-1 border-b border-[#00f0ff]/30">
          {viewedSuit && hasChoice && (
            <button
              type="button"
              onClick={() => setIsListOpen(true)}
              disabled={isLoading}
              className="shrink-0 h-11 -ml-1 px-2.5 font-bold text-[#00f0ff] touch-manipulation transition-colors hover:bg-[#00f0ff]/10 disabled:text-gray-500"
            >
              <span aria-hidden="true">‹ </span>一覧
            </button>
          )}
          <p className="min-w-0 truncate font-bold text-[#00f0ff]">{(viewedSuit && theater?.theater_name) || TITLE}</p>
          {viewedSuit && theater && <TerrainGradeBadge grade={getTerrainGradeFor(viewedSuit, theater)} />}
          <CloseButton onClick={close} className="ml-auto" />
        </div>

        {viewedSuit ? (
          <EntrySuitDetail
            mobileSuit={viewedSuit}
            onMove={
              hasChoice && !isLoading
                ? (offset) => setViewedId(getNeighborSuit(sortedSuits, viewedSuit.id, offset).id)
                : undefined
            }
            onEntry={() => onSelect(viewedSuit.id)}
            isLoading={isLoading}
          />
        ) : (
          <EntrySuitList
            mobileSuits={sortedSuits}
            theater={theater}
            lastSuitId={lastSuitId}
            viewedId={viewedId}
            initialScrollTop={listScrollTop}
            onSelect={(mobileSuitId, scrollTop) => {
              setViewedId(mobileSuitId);
              setListScrollTop(scrollTop);
              setIsListOpen(false);
            }}
          />
        )}
      </div>
    </SciFiModal>
  );
}
