/* frontend/src/components/Dashboard/CountdownTimer.tsx */

interface CountdownTimerProps {
  targetTime: Date | null;
  /** 残り時間（`useCountdown()` の値）。開始時刻が無ければ null */
  remaining: string | null;
  isProcessing: boolean;
  isEntered: boolean;
}

const START_TIME_FORMAT = new Intl.DateTimeFormat("ja-JP", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** 次のバトルまでの残り時間と開始時刻。オペレーターの横に重ねて置く */
export default function CountdownTimer({ targetTime, remaining, isProcessing, isEntered }: CountdownTimerProps) {
  return (
    <>
      {!isProcessing && <p className="text-[13px]">{isEntered ? "出撃待機中" : "出撃まで"}</p>}
      <p
        role="timer"
        className={`text-[32px] md:text-[56px] leading-[1.1] font-bold tracking-[0.04em] ${
          isProcessing ? "text-[#ffb000]" : ""
        }`}
      >
        {isProcessing ? "集計中" : (remaining ?? "--:--:--")}
      </p>
      <p className="text-[13px]">{targetTime ? START_TIME_FORMAT.format(targetTime) : "毎日 21:00"}</p>
    </>
  );
}
