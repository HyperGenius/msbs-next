/* frontend/src/components/BattleViewer/ui/CommEffect.tsx */

"use client";

import { RefObject, useCallback, useRef } from "react";
import { ReportScreenPosition } from "../scene/ScreenPositionReporter";
import { COMM_COLOR } from "../utils";

/** 機体から通信欄へ伸びる線を出しておく時間（ゲーム内秒）。 */
const LINK_SECONDS = 0.6;
const RING_RADIUS_PX = 26;

/**
 * 通信エフェクトの SVG を、機体の画面上の位置に合わせて動かす。
 * 毎フレーム動くため、React の state を通さず DOM を直接書き換える。
 */
export function useCommEffect(latestLineRef: RefObject<HTMLDivElement | null>) {
    const svgRef = useRef<SVGSVGElement>(null);

    const reportScreenPosition = useCallback<ReportScreenPosition>((point) => {
        const svg = svgRef.current;
        if (!svg) return;
        svg.style.visibility = point ? "visible" : "hidden";
        if (!point) return;
        svg.querySelector("g")?.setAttribute("transform", `translate(${point.x} ${point.y})`);

        const link = svg.querySelector("line");
        const panelLine = latestLineRef.current;
        if (!link || !panelLine) return;
        const origin = svg.getBoundingClientRect();
        const target = panelLine.getBoundingClientRect();
        const end = { x: target.left - origin.left, y: target.top - origin.top + target.height / 2 };
        link.setAttribute("x1", String(point.x));
        link.setAttribute("y1", String(point.y));
        link.setAttribute("x2", String(end.x));
        link.setAttribute("y2", String(end.y));
    }, [latestLineRef]);

    return { svgRef, reportScreenPosition };
}

/** 話した機体から広がるリングと、通信欄へ伸びる破線。age はセリフが出てからのゲーム内秒。 */
export function CommEffect({ svgRef, age }: { svgRef: RefObject<SVGSVGElement | null>; age: number }) {
    return (
        <svg
            ref={svgRef}
            className="absolute inset-0 h-full w-full pointer-events-none"
            // 位置が決まる前の 1 フレームに、左上へ出さない
            style={{ visibility: "hidden" }}
            fill="none"
            stroke={COMM_COLOR}
            aria-hidden="true"
        >
            <g strokeWidth={2.5}>
                <circle r={RING_RADIUS_PX} className="bv-comm-ring" />
                <circle r={RING_RADIUS_PX} className="bv-comm-ring" style={{ animationDelay: "-0.6s" }} />
            </g>
            {age < LINK_SECONDS && (
                <line strokeWidth={2} strokeDasharray="5 4" opacity={1 - (age / LINK_SECONDS) * 0.7} />
            )}
        </svg>
    );
}
