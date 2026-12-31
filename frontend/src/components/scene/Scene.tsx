/* frontend/src/components/scene/Scene.tsx */

import { createElement, type ReactNode } from "react";
import type { Character } from "@/types/character";
import CharacterPortrait from "./CharacterPortrait";
import { resolveBackdrop } from "./backdrops";

interface SceneProps {
  /** 場所の ID。細かい順に並べる（例: 戦域 ID、環境 ID）。登録が無ければ共通の背景になる */
  placeIds: readonly (string | null | undefined)[];
  /** 話す人物 */
  speaker: Character;
  /** セリフ。かぎ括弧は付けずに渡す */
  message: ReactNode;
  /** 左上に置く場所の情報 */
  placeInfo?: ReactNode;
  /** 右上に置くボタン（ヘルプなど） */
  corner?: ReactNode;
  /** 人物の横に置く情報（残り時間など） */
  aside?: ReactNode;
  /** 場面の主役（機体など）。人物の奥に大きく置く */
  subject?: ReactNode;
  /**
   * 一覧を広く使う場面。人物とセリフを1行に縮め、aside と subject は出さない。
   * スマートフォンでは画面の高さに固定するので、children の中でスクロールさせる。
   */
  isCompact?: boolean;
  /** 操作 */
  children?: ReactNode;
}

/**
 * 「場所の背景・人物の一言・操作」の共通の型。
 * 画面の高さいっぱいに広げるため、ページのいちばん外側（`main` の直下）に置く。
 *
 * 重なりの順番をこの中に閉じるので、画面を覆うモーダルは、外に置くか body の直下に描く。
 */
export default function Scene({
  placeIds,
  speaker,
  message,
  placeInfo,
  corner,
  aside,
  subject,
  isCompact = false,
  children,
}: SceneProps) {
  const speakerName = (
    <p className="sr-only">
      {speaker.role} {speaker.name}
    </p>
  );

  return (
    <section
      className={`relative isolate flex flex-col ${isCompact ? "h-full md:h-auto" : "min-h-full"} md:min-h-[calc(100vh-60px)] overflow-hidden bg-[#050505] text-[#00ff41] font-mono`}
    >
      {/* 長い一覧でページが伸びても、背景は1画面ぶんの大きさに保つ */}
      <div aria-hidden="true" className={`absolute inset-0 -z-10 ${isCompact ? "max-h-screen" : ""}`}>
        {createElement(resolveBackdrop(placeIds))}
      </div>

      <div className="flex-1 min-h-0 flex flex-col w-full max-w-[1132px] mx-auto p-4 md:pb-9">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">{placeInfo}</div>
          {corner}
        </div>

        {isCompact ? (
          <>
            <div className="shrink-0 mt-3 flex items-end border-2 border-[#22d3ee] bg-[#07151a]/95">
              <CharacterPortrait character={speaker} className="shrink-0 ml-1 w-14 h-[58px]" />
              <div className="self-center px-3 py-2">
                {speakerName}
                <p aria-live="polite" className="text-sm md:text-base text-gray-200 [word-break:auto-phrase]">
                  「{message}」
                </p>
              </div>
            </div>
            <div className="flex-1 min-h-0 flex flex-col mt-3">{children}</div>
          </>
        ) : (
          <>
            {/* 余った高さはここで吸収し、小さい画面では絵を縮める */}
            <div className="relative flex-1 min-h-[150px] md:min-h-[290px]">
              {subject && <div className="absolute inset-y-0 right-0 left-[112px] md:inset-x-[220px]">{subject}</div>}
              <CharacterPortrait
                character={speaker}
                className={`absolute -left-2 bottom-0 h-full md:max-h-[280px] md:w-[246px] ${
                  subject ? "max-h-[150px] w-[132px]" : "max-h-[200px] w-[176px]"
                }`}
              />
              <div className="absolute right-0 bottom-3.5 text-right [text-shadow:0_0_8px_#050505]">{aside}</div>
            </div>

            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,420px)] md:gap-6">
              <div
                className={`border-2 border-[#22d3ee] bg-[#07151a]/95 px-4 py-3.5 ${subject ? "min-h-[84px]" : "min-h-[122px]"}`}
              >
                {speakerName}
                <p aria-live="polite" className="text-[15px] md:text-lg leading-[1.75] text-gray-200 [word-break:auto-phrase]">
                  「{message}」
                </p>
              </div>
              <div className="min-w-0">{children}</div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
