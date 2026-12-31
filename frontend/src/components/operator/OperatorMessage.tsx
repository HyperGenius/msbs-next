/* frontend/src/components/operator/OperatorMessage.tsx */
import { Operator } from "@/types/operator";

interface OperatorMessageProps {
  operator: Operator;
  message: string;
  /** 狭い場所用。名前を画面に出さず、アイコンと文字を小さくする */
  compact?: boolean;
}

/** オペレーターのアイコン・名前・セリフ */
export default function OperatorMessage({ operator, message, compact = false }: OperatorMessageProps) {
  return (
    <div className={compact ? "flex items-center gap-2.5 sm:gap-3 text-left" : "flex gap-3"}>
      <svg
        viewBox={operator.icon.viewBox}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`flex-none bg-gray-900 border border-cyan-400 rounded text-cyan-300 ${
          compact ? "w-10 h-10 sm:w-14 sm:h-14" : "w-16 h-16"
        }`}
      >
        {operator.icon.paths.map(({ d, filled }) => (
          <path key={d} d={d} fill={filled ? "currentColor" : undefined} />
        ))}
      </svg>
      <div className="flex-1 min-w-0">
        <p className={compact ? "sr-only" : "text-xs font-bold text-cyan-300"}>オペレーター {operator.name}</p>
        <p className={compact ? "text-xs sm:text-sm text-gray-200 [word-break:auto-phrase]" : "mt-0.5 text-sm text-gray-200"}>「{message}」</p>
      </div>
    </div>
  );
}
