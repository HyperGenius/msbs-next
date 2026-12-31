/* frontend/src/components/Dashboard/SystemBootScreen.tsx */
"use client";

import { useEffect, useState } from "react";
import GameTitle from "@/components/GameTitle";

const BOOT_SEQUENCE = [
  "INITIALIZING MOBILE SUIT BATTLE SYSTEM...",
  "LOADING PILOT DATABASE...",
  "SYNCHRONIZING BATTLE RECORDS...",
  "ESTABLISHING SECURE CHANNEL...",
  "CALIBRATING COMBAT PARAMETERS...",
  "SYSTEM READY.",
];

/** この時間内に応答が揃えばブート画面を出さない（速い応答のたびに一瞬チラつくのを防ぐ） */
const BOOT_SCREEN_DELAY_MS = 400;

/** コールドスタート待ちの間に表示する起動演出。応答が速ければ何も描画しない */
export default function SystemBootScreen() {
  const [isVisible, setIsVisible] = useState(false);
  const [visibleLines, setVisibleLines] = useState<number>(0);

  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), BOOT_SCREEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isVisible || visibleLines >= BOOT_SEQUENCE.length) return;

    const timer = setTimeout(() => {
      setVisibleLines((prev) => prev + 1);
    }, 350);

    return () => clearTimeout(timer);
  }, [isVisible, visibleLines]);

  if (!isVisible) {
    return <div aria-busy="true" className="min-h-full bg-[#050505]" />;
  }

  const progress = Math.round((visibleLines / (BOOT_SEQUENCE.length || 1)) * 100);

  return (
    <div
      aria-label="システム起動中"
      className="min-h-full bg-[#050505] text-[#00ff41] p-4 sm:p-6 md:p-8 font-mono flex flex-col items-center justify-center"
    >
      <div className="w-full max-w-2xl space-y-8">
        <div className="space-y-3 text-center">
          <GameTitle />
          <p className="text-sm tracking-widest text-[#00ff41]/60">SYSTEM BOOTING</p>
        </div>

        {/* ターミナル風ログ */}
        <div className="bg-[#0a0a0a] border border-[#00ff41]/30 p-4 sm:p-6 space-y-2 min-h-[200px]">
          {BOOT_SEQUENCE.slice(0, visibleLines).map((line, i) => (
            <div key={i} className="flex items-start gap-2 text-sm">
              <span className="text-[#00ff41]/50 select-none">{">"}</span>
              <span
                className={
                  i === visibleLines - 1
                    ? "text-[#00ff41] animate-pulse"
                    : "text-[#00ff41]/70"
                }
              >
                {line}
              </span>
            </div>
          ))}
          {/* カーソル点滅 */}
          {visibleLines < BOOT_SEQUENCE.length && (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-[#00ff41]/50 select-none">{">"}</span>
              <span className="inline-block w-2 h-4 bg-[#00ff41] animate-pulse" />
            </div>
          )}
        </div>

        {/* プログレスバー */}
        <div className="space-y-2">
          <div className="flex justify-between text-xs text-[#00ff41]/50 tracking-widest">
            <span>LOADING</span>
            <span>{progress}%</span>
          </div>
          <div
            className="relative h-2 bg-[#0a0a0a] border border-[#00ff41]/30 overflow-hidden"
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full bg-[#00ff41] transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
