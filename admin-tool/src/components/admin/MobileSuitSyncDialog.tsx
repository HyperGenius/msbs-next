"use client";

import { MobileSuitSyncChange, MobileSuitSyncResult } from "@/types/admin";

const FIELD_LABELS: Record<string, string> = {
  max_en: "最大 EN",
  en_recovery: "EN 回復量 (/秒)",
  max_speed: "最高速度 (m/s)",
  sensor_range: "索敵範囲",
};

interface MobileSuitSyncDialogProps {
  mobileSuitName: string;
  preview: MobileSuitSyncResult;
  includeNpc: boolean;
  /** 差分の取得中か */
  isLoading: boolean;
  isApplying: boolean;
  onIncludeNpcChange: (includeNpc: boolean) => void;
  onApply: () => void;
  onClose: () => void;
}

/** 反映先ごとの差分の表 */
function SyncChangeSection({
  label,
  changes,
  updatedCount,
}: {
  label: string;
  changes: MobileSuitSyncChange[];
  updatedCount: number;
}) {
  return (
    <section className="mb-5">
      <h3 className="text-sm mb-2">
        {label}: {updatedCount > 0 ? `${updatedCount} 機` : "変更なし"}
      </h3>
      {changes.length > 0 && (
        <table className="w-full text-sm border-y border-[#00ff41]/20">
          <tbody>
            {changes.map((c) => (
              <tr key={`${c.field}-${c.old}-${c.new}`}>
                <td className="py-1.5">{FIELD_LABELS[c.field] ?? c.field}</td>
                <td className="py-1.5 px-2 whitespace-nowrap">
                  {c.old} → <span className="font-bold">{c.new}</span>
                </td>
                <td className="py-1.5 text-right whitespace-nowrap">{c.count} 機</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** 作成済みの機体へ反映する前に、変わる値を見せるダイアログ */
export default function MobileSuitSyncDialog({
  mobileSuitName,
  preview,
  includeNpc,
  isLoading,
  isApplying,
  onIncludeNpcChange,
  onApply,
  onClose,
}: MobileSuitSyncDialogProps) {
  const hasChanges = preview.updated_count > 0 || preview.npc_updated_count > 0;
  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sync-dialog-title"
        className="bg-[#050505] border border-[#00f0ff]/50 p-6 w-full max-w-md max-h-full overflow-y-auto font-mono text-[#00ff41]"
      >
        <h2 id="sync-dialog-title" className="text-base font-bold text-[#00f0ff] mb-3">
          作成済みの機体にも反映
        </h2>
        <p className="text-sm mb-3">{mobileSuitName}</p>
        <SyncChangeSection label="プレイヤー機" changes={preview.changes} updatedCount={preview.updated_count} />
        <label className="flex items-center gap-2 text-sm mb-5 cursor-pointer">
          <input
            type="checkbox"
            checked={includeNpc}
            onChange={(e) => onIncludeNpcChange(e.target.checked)}
            disabled={isLoading || isApplying}
            className="accent-[#00f0ff]"
          />
          NPC 機も含める（個別に調整した値も上書きする）
        </label>
        {includeNpc && (
          <SyncChangeSection label="NPC 機" changes={preview.npc_changes} updatedCount={preview.npc_updated_count} />
        )}
        <div className="flex gap-3">
          {hasChanges && (
            <button
              type="button"
              onClick={onApply}
              disabled={isLoading || isApplying}
              className="flex-1 border border-[#00f0ff] text-[#00f0ff] py-2 text-sm font-bold hover:bg-[#00f0ff]/10 disabled:opacity-50"
            >
              {isApplying ? "反映中..." : "反映する"}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            disabled={isApplying}
            className="flex-1 border border-[#00ff41]/30 text-[#00ff41]/60 py-2 text-sm hover:border-[#00ff41]/60 disabled:opacity-50"
          >
            {hasChanges ? "キャンセル" : "閉じる"}
          </button>
        </div>
      </div>
    </div>
  );
}
