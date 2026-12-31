import type { MobileSuit } from "@/types/battle";
import { STATUS_LABELS } from "@/utils/displayUtils";

/** 改造では変えられない機体の性能 */
export default function SuitDetails({ mobileSuit }: { mobileSuit: MobileSuit }) {
  const rows = [
    [STATUS_LABELS.max_en, mobileSuit.max_en || 1000],
    [STATUS_LABELS.en_recovery, `${mobileSuit.en_recovery ?? 100}/秒`],
    [STATUS_LABELS.max_propellant, mobileSuit.max_propellant || 1000],
    [STATUS_LABELS.beam_resistance, `${((mobileSuit.beam_resistance || 0) * 100).toFixed(0)}%`],
    [STATUS_LABELS.physical_resistance, `${((mobileSuit.physical_resistance || 0) * 100).toFixed(0)}%`],
  ];
  return (
    <dl className="flex-1 min-h-0 overflow-y-auto px-4 py-1.5 sm:px-6 text-sm divide-y divide-[#00ff41]/10">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-center justify-between h-12">
          <dt>{label}</dt>
          <dd className="font-bold text-[#00f0ff]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
