/* frontend/src/components/history/OperatorMessage.tsx */
import { Operator } from "@/types/operator";

interface OperatorMessageProps {
  operator: Operator;
  message: string;
}

/** オペレーターのアイコン・名前・セリフ */
export default function OperatorMessage({ operator, message }: OperatorMessageProps) {
  return (
    <div className="flex gap-3">
      <svg
        viewBox={operator.icon.viewBox}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="flex-none w-16 h-16 bg-gray-900 border border-cyan-400 rounded text-cyan-300"
      >
        {operator.icon.paths.map(({ d, filled }) => (
          <path key={d} d={d} fill={filled ? "currentColor" : undefined} />
        ))}
      </svg>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-cyan-300">オペレーター {operator.name}</p>
        <p className="mt-0.5 text-sm text-gray-200">「{message}」</p>
      </div>
    </div>
  );
}
