/* frontend/src/components/BattleViewer/ui/CommPanel.tsx */

"use client";

import { Ref } from "react";
import { MobileSuit } from "@/types/battle";
import { ChatterEvent, getSpeakerName } from "../hooks/useBattleChatter";
import { COMM_COLOR } from "../utils";

/** 通信欄の 1 件。speaker は話し手の機体。 */
export interface CommLine {
    event: ChatterEvent;
    speaker: MobileSuit;
}

/**
 * NPC のセリフを出す通信欄。古い順に並べ、最新の 1 件だけ目立たせる。
 * 長いセリフは 2 行で省略する。長い名前は、機体名を先に省略してパイロット名を残す。
 */
export function CommPanel({ lines, latestRef }: { lines: CommLine[]; latestRef: Ref<HTMLDivElement> }) {
    if (lines.length === 0) return null;
    return (
        <div className="max-w-full space-y-1 bg-black/80 px-1.5 py-1 sm:px-2 text-[10px] sm:text-xs leading-snug font-mono text-white rounded border border-green-900/50">
            {lines.map(({ event, speaker }, i) => {
                const isLatest = i === lines.length - 1;
                const { suit, pilot } = getSpeakerName(speaker);
                return (
                    <div
                        key={event.key}
                        ref={isLatest ? latestRef : undefined}
                        className={`border-l-2 pl-1.5 ${isLatest ? "animate-fade-in" : "opacity-60"}`}
                        style={{ borderColor: isLatest ? COMM_COLOR : "transparent" }}
                    >
                        <div className="flex text-[9px] sm:text-[10px] font-bold text-red-400">
                            <span className="min-w-0 truncate">{suit}</span>
                            {pilot && <span className="max-w-[70%] shrink-0 truncate">（{pilot}）</span>}
                        </div>
                        <div className="line-clamp-2 [overflow-wrap:anywhere]">「{event.text}」</div>
                    </div>
                );
            })}
        </div>
    );
}
