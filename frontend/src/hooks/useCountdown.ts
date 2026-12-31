/* frontend/src/hooks/useCountdown.ts */
"use client";

import { useEffect, useState } from "react";

const pad = (value: number) => String(value).padStart(2, "0");

/** 残り時間を「08:59:58」の形式にする。過ぎていれば「00:00:00」 */
export function formatRemaining(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(pad).join(":");
}

/** 開始時刻までの残り時間。1秒ごとに更新する */
export function useCountdown(targetTime: Date | null): {
  /** 残り時間。開始時刻が無ければ null */
  remaining: string | null;
  /** 開始時刻を過ぎ、結果を待っているか */
  isProcessing: boolean;
} {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  if (!targetTime) return { remaining: null, isProcessing: false };
  const diff = targetTime.getTime() - now;
  return { remaining: formatRemaining(diff), isProcessing: diff <= 0 };
}
