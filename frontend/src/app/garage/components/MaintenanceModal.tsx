"use client";

import { type ReactNode, useId } from "react";
import { CloseButton, SciFiHeading } from "@/components/ui";
import SciFiModal from "@/components/ui/SciFiModal";

interface MaintenanceModalProps {
  title: string;
  suitName: string;
  /** モーダル幅の上限（Tailwind クラス） */
  maxWidthClass?: string;
  /** モーダルの高さの上限（Tailwind クラス） */
  maxHeightClass?: string;
  onClose: () => void;
  /**
   * 中身。「`flex-1 min-h-0 overflow-y-auto` の中身 + `shrink-0` のフッター」で組むと、
   * 中身が長くてもフッターのボタンが見えたままになる
   */
  children: ReactNode;
}

/** 機体の整備（改造・武装・戦術・詳細）で共通のモーダルの枠 */
export default function MaintenanceModal({
  title,
  suitName,
  maxWidthClass = "max-w-4xl",
  maxHeightClass = "max-h-[85dvh]",
  onClose,
  children,
}: MaintenanceModalProps) {
  const titleId = useId();
  return (
    <SciFiModal isOpen onClose={onClose} variant="accent" maxWidthClass={maxWidthClass} fixedHeightClass={maxHeightClass}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex flex-col flex-1 min-h-0">
        <div className="shrink-0 flex items-center gap-3 h-[52px] sm:h-16 pl-4 pr-1 sm:pl-6 sm:pr-3 border-b border-[#00f0ff]/30">
          <div id={titleId} className="shrink-0">
            <SciFiHeading level={3} variant="accent" className="text-lg sm:text-xl">
              {title}
            </SciFiHeading>
          </div>
          <p className="flex-1 min-w-0 truncate text-sm text-gray-400">{suitName}</p>
          <CloseButton onClick={onClose} />
        </div>
        {children}
      </div>
    </SciFiModal>
  );
}
