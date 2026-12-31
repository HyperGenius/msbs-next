"use client";

import { MobileSuitSyncResult } from "@/types/admin";

const FIELD_LABELS: Record<string, string> = {
  max_en: "最大 EN",
  en_recovery: "EN 回復量 (/秒)",
  max_speed: "最高速度 (m/s)",
  sensor_range: "索敵範囲",
};

interface MobileSuitSyncDialogProps {
  mobileSuitName: string;
  preview: MobileSuitSyncResult;
  isApplying: boolean;
  onApply: () => void;
  onClose: () => void;
}

/** 作成済みの機体へ反映する前に、変わる値を見せるダイアログ */
export default function MobileSuitSyncDialog({
  mobileSuitName,
  preview,
  isApplying,
  onApply,
  onClose,
}: MobileSuitSyncDialogProps) {
  const hasChanges = preview.updated_count > 0;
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
        {hasChanges ? (
          <>
            <p className="text-sm mb-3">
              {mobileSuitName}: プレイヤー機 {preview.updated_count} 機
            </p>
            <table className="w-full text-sm mb-5 border-y border-[#00ff41]/20">
              <tbody>
                {preview.changes.map((c) => (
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
          </>
        ) : (
          <p className="text-sm mb-5">変更なし</p>
        )}
        <div className="flex gap-3">
          {hasChanges && (
            <button
              type="button"
              onClick={onApply}
              disabled={isApplying}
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
