const HINT_SECONDS = 100;

/** 毎秒の EN 回復量を 100 秒あたりの文言にする。フォームで保存できない値なら null */
export function enRecoveryHint(perSecond: unknown): string | null {
  if (typeof perSecond !== "number" || !Number.isInteger(perSecond) || perSecond < 0) return null;
  return `${HINT_SECONDS}秒あたり ${(perSecond * HINT_SECONDS).toLocaleString("ja-JP")}`;
}
