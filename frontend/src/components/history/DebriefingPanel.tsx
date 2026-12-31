/* frontend/src/components/history/DebriefingPanel.tsx */
import { Operator } from "@/types/operator";
import { Debriefing } from "@/utils/operatorReport";
import OperatorMessage from "@/components/operator/OperatorMessage";

const HEADINGS = {
  IMPROVEMENT: { label: "伸びしろ", className: "text-amber-400" },
  STRENGTH: { label: "持ち味", className: "text-green-400" },
} as const;

interface DebriefingPanelProps {
  operator: Operator;
  debriefing: Debriefing;
}

/** バトル詳細の「デブリーフィング」タブの中身。オペレーターが所見と次の一手を伝える */
export default function DebriefingPanel({ operator, debriefing }: DebriefingPanelProps) {
  return (
    <div className="flex flex-col gap-4">
      <OperatorMessage operator={operator} message={debriefing.message} />
      {debriefing.cards.length > 0 && (
        <ul className="flex flex-col sm:flex-row gap-2">
          {debriefing.cards.map((card) => (
            <li
              key={card.line}
              className="flex-1 min-w-0 flex flex-col gap-1 bg-gray-900 border border-gray-700 rounded px-3 py-2.5"
            >
              <h4 className={`text-xs font-bold ${HEADINGS[card.direction].className}`}>
                {HEADINGS[card.direction].label}
              </h4>
              <p className="text-sm text-gray-200 break-words">「{card.line}」</p>
              <p className="text-xs text-gray-400 break-words">{card.evidence}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
