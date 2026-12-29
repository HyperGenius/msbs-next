/* frontend/src/components/history/ModalHeader.tsx */
"use client";

import { BattleResult } from "@/types/battle";
import { IconX } from "@/components/icons/TablerIcons";

interface ModalHeaderProps {
  battle: BattleResult;
  missionName: string;
  onClose: () => void;
}

const WIN_LOSS_CLASS: Record<BattleResult["win_loss"], string> = {
  WIN: "bg-green-900 text-green-300",
  LOSE: "bg-red-900 text-red-300",
  DRAW: "bg-yellow-900 text-yellow-300",
};

export default function ModalHeader({ battle, missionName, onClose }: ModalHeaderProps) {
  return (
    <div className="flex flex-none items-center gap-2.5 pl-4 pr-1">
      <span className={`flex-none px-2 py-0.5 rounded font-bold text-xs ${WIN_LOSS_CLASS[battle.win_loss]}`}>
        {battle.win_loss}
      </span>
      <h3 className="flex-1 min-w-0 truncate font-bold text-base sm:text-lg" title={missionName}>
        {missionName}
      </h3>
      <button
        onClick={onClose}
        className="flex-none inline-flex items-center justify-center w-11 h-11 text-gray-400 hover:text-white transition-colors"
        aria-label="閉じる"
      >
        <IconX className="w-6 h-6" />
      </button>
    </div>
  );
}
