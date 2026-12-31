import HoldSciFiButton from "@/components/ui/HoldSciFiButton";

interface UpgradeFooterProps {
  /** 所持クレジット。取得できていなければ undefined */
  credits: number | undefined;
  /** 選んだ段階の合計の値段 */
  totalCost: number;
  isApplying: boolean;
  loadingLabel: string;
  /** 結果の文。成功は「✓」で始める */
  message: string | null;
  /** 上の区切り線の色（Tailwind クラス） */
  borderClass: string;
  onApply: () => void;
}

/** 改造の残高と長押しの確定。モーダルの下に固定する。機体と武器の改造で共通 */
export default function UpgradeFooter({
  credits,
  totalCost,
  isApplying,
  loadingLabel,
  message,
  borderClass,
  onApply,
}: UpgradeFooterProps) {
  const canApply = credits !== undefined && totalCost > 0 && credits >= totalCost;
  return (
    <div className={`shrink-0 px-4 py-2.5 sm:px-6 sm:py-4 border-t ${borderClass}`}>
      {message && (
        <p role="status" className={`mb-2 text-sm ${message.startsWith("✓") ? "text-[#00ff41]" : "text-red-300"}`}>
          {message}
        </p>
      )}
      <div className="flex items-center justify-between gap-3">
        {/* 所持金（現在 → 確定後） */}
        {credits !== undefined && (
          <div className="min-w-0 text-[#ffb000]">
            <p className="text-xs md:text-sm">所持クレジット</p>
            <p className="flex flex-wrap gap-x-1.5 text-base md:text-xl leading-tight font-bold">
              <span>{credits.toLocaleString()}</span>
              {totalCost > 0 && (
                <span className={credits >= totalCost ? "text-[#00f0ff]" : "text-red-400"}>
                  → {(credits - totalCost).toLocaleString()}
                </span>
              )}
            </p>
          </div>
        )}
        <div className="shrink-0 ml-auto w-1/2 max-w-80">
          <HoldSciFiButton
            onHoldComplete={onApply}
            disabled={!canApply}
            loading={isApplying}
            loadingLabel={loadingLabel}
            className="h-[52px]"
          />
        </div>
      </div>
    </div>
  );
}
