import { enRecoveryHint } from "@/lib/enRecovery";

/** EN 回復量の入力欄に添える補足。値が不正なときは何も表示しない */
export default function EnRecoveryHint({ value }: { value: unknown }) {
  const hint = enRecoveryHint(value);
  if (!hint) return null;
  return <p className="mt-0.5 text-xs text-[#00ff41]/60">{hint}</p>;
}
