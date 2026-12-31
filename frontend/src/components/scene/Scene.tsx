/* frontend/src/components/scene/Scene.tsx */

import { createElement, type ReactNode } from "react";
import type { Operator } from "@/types/operator";
import OperatorPortrait from "@/components/operator/OperatorPortrait";
import { resolveBackdrop } from "./backdrops";

interface SceneProps {
  /** 場所の ID。細かい順に並べる（例: 戦域 ID、環境 ID）。登録が無ければ共通の背景になる */
  placeIds: readonly (string | null | undefined)[];
  operator: Operator;
  /** セリフ。かぎ括弧は付けずに渡す */
  message: ReactNode;
  /** 左上に置く場所の情報 */
  placeInfo?: ReactNode;
  /** 右上に置くボタン（ヘルプなど） */
  corner?: ReactNode;
  /** オペレーターの横に置く情報（残り時間など） */
  aside?: ReactNode;
  /** 操作 */
  children?: ReactNode;
}

/**
 * 「場所の背景・オペレーターの一言・操作」の共通の型。
 * 画面の高さいっぱいに広げるため、ページのいちばん外側（`main` の直下）に置く。
 */
export default function Scene({ placeIds, operator, message, placeInfo, corner, aside, children }: SceneProps) {
  return (
    <section className="relative isolate flex flex-col min-h-full md:min-h-[calc(100vh-60px)] overflow-hidden bg-[#050505] text-[#00ff41] font-mono">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {createElement(resolveBackdrop(placeIds))}
      </div>

      <div className="flex-1 flex flex-col w-full max-w-[1132px] mx-auto p-4 md:pb-9">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">{placeInfo}</div>
          {corner}
        </div>

        {/* 余った高さはここで吸収し、小さい画面では絵を縮める */}
        <div className="relative flex-1 min-h-[150px] md:min-h-[290px]">
          <OperatorPortrait
            operator={operator}
            className="absolute -left-2 bottom-0 h-full max-h-[200px] md:max-h-[280px] w-[176px] md:w-[246px]"
          />
          <div className="absolute right-0 bottom-3.5 text-right [text-shadow:0_0_8px_#050505]">{aside}</div>
        </div>

        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,420px)] md:gap-6">
          <div className="border-2 border-[#22d3ee] bg-[#07151a]/95 px-4 py-3.5 min-h-[122px]">
            <p className="sr-only">オペレーター {operator.name}</p>
            <p aria-live="polite" className="text-[15px] md:text-lg leading-[1.75] text-gray-200 [word-break:auto-phrase]">
              「{message}」
            </p>
          </div>
          <div>{children}</div>
        </div>
      </div>
    </section>
  );
}
