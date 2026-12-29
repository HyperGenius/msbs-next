/* frontend/src/components/BattleViewer/ui/ChapterTrack.tsx */
"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  IconArrowBackUp,
  IconBolt,
  IconRadar2,
  IconSkull,
  IconStarburst,
  IconSwords,
  type TablerIconProps,
} from "@/components/icons/TablerIcons";
import {
  groupChapters,
  type ChapterCategory,
  type ChapterEvent,
  type ChapterGroup,
  type ChapterKind,
} from "../hooks/useBattleChapters";

const KIND_ICON: Record<ChapterKind, React.ComponentType<TablerIconProps>> = {
  COMBO: IconSwords,
  CRITICAL: IconStarburst,
  DESTROYED_ENEMY: IconSkull,
  DESTROYED_SELF: IconSkull,
  DESTROYED_ALLY: IconSkull,
  DETECTION: IconRadar2,
  DISENGAGE: IconArrowBackUp,
  CLASH: IconBolt,
};

const CATEGORY_COLOR: Record<ChapterCategory, string> = {
  ATTACK: "#4ade80",
  DAMAGED: "#ff5555",
  DETECTION: "#22d3ee",
  DUEL: "#ffd84a",
};

/** 読み上げで内訳を並べる上限。開始時に数十件の発見がまとまることがあるため */
const MAX_SPOKEN_EVENTS = 3;

/** チップの読み上げ文。表示では省いた相手の名前やダメージを内訳として添える */
function chapterAriaLabel(group: ChapterGroup): string {
  const count = group.events.length;
  const details = group.events
    .slice(0, MAX_SPOKEN_EVENTS)
    .map((e) => (e.detail ? `${e.label} ${e.detail}` : e.label))
    .join("、");
  const rest = count > MAX_SPOKEN_EVENTS ? `、ほか${count - MAX_SPOKEN_EVENTS}件` : "";
  return `${group.timestamp.toFixed(1)}s ${group.shortLabel}${count > 1 ? ` ×${count}` : ""}（${details}${rest}）`;
}

interface ChapterTrackProps {
  chapters: ChapterEvent[];
  currentTimestamp: number;
  onSeek: (timestamp: number) => void;
}

/**
 * 3Dビューア直下に常駐する「チャプタートラック」（Issue #521）。
 * 有意なイベントのみを表示し、読むログではなくジャンプ先として機能する。
 * 狭い画面でも並べて見渡せるよう、時刻と短い文言の2段で出し、続いた同じイベントは1個にまとめる（Issue #781）。
 * 再生位置に同期して現在のチャプターをハイライトし、自動スクロールで追従する。
 */
export default function ChapterTrack({ chapters, currentTimestamp, onSeek }: ChapterTrackProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const chipRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const groups = useMemo(() => groupChapters(chapters), [chapters]);

  const currentChapterId = useMemo(() => {
    let current: ChapterGroup | null = null;
    for (const chapter of groups) {
      if (chapter.timestamp <= currentTimestamp) {
        current = chapter;
      } else {
        break;
      }
    }
    return current?.id ?? null;
  }, [groups, currentTimestamp]);

  useEffect(() => {
    if (!currentChapterId) return;
    const chip = chipRefs.current.get(currentChapterId);
    chip?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [currentChapterId]);

  if (groups.length === 0) return null;

  return (
    <div className="mt-2">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] text-gray-500 tracking-widest">CHAPTERS</span>
        <span className="text-[10px] text-gray-600">再生位置と連動・クリックでジャンプ</span>
      </div>
      <div ref={trackRef} className="flex gap-1.5 overflow-x-auto pb-1">
        {groups.map((chapter) => {
          const Icon = KIND_ICON[chapter.kind];
          const color = CATEGORY_COLOR[chapter.category];
          const isCurrent = chapter.id === currentChapterId;
          return (
            <button
              key={chapter.id}
              ref={(el) => {
                if (el) chipRefs.current.set(chapter.id, el);
                else chipRefs.current.delete(chapter.id);
              }}
              onClick={() => onSeek(chapter.timestamp)}
              aria-label={chapterAriaLabel(chapter)}
              className="flex-none rounded-md px-[7px] py-1 text-left text-[11px] leading-4 whitespace-nowrap border transition-colors"
              style={
                isCurrent
                  ? { backgroundColor: color, borderColor: color, color: "#0b0f16" }
                  : { backgroundColor: "transparent", borderColor: color, color: color }
              }
            >
              <span className="flex items-center gap-1">
                <Icon className="w-[13px] h-[13px]" />
                {chapter.timestamp.toFixed(1)}s
              </span>
              <span className="block">
                {chapter.shortLabel}
                {chapter.events.length > 1 && ` ×${chapter.events.length}`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
