"use client";

import { ReactNode, useId } from "react";
import { createPortal } from "react-dom";
import SciFiButton from "./SciFiButton";
import SciFiHeading from "./SciFiHeading";
import SciFiModal from "./SciFiModal";

interface TitledModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  /** 閉じるボタンの文言 */
  closeLabel?: string;
  children: ReactNode;
}

/**
 * 見出しと「閉じる」だけの小さなモーダル。補足の情報を見せるときに使う。
 * 固定ヘッダーの中から開いても下部ナビに隠れないよう、body の直下に描く。
 */
export default function TitledModal({ isOpen, onClose, title, closeLabel = "閉じる", children }: TitledModalProps) {
  const titleId = useId();
  if (!isOpen) return null;

  return createPortal(
    <SciFiModal isOpen={isOpen} onClose={onClose} variant="accent" maxWidthClass="max-w-lg">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="p-6 text-sm text-[#00f0ff]/80">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div id={titleId}>
            <SciFiHeading level={4} variant="accent">
              {title}
            </SciFiHeading>
          </div>
          <SciFiButton autoFocus variant="accent" size="sm" className="shrink-0" onClick={onClose}>
            {closeLabel}
          </SciFiButton>
        </div>
        {children}
      </div>
    </SciFiModal>,
    document.body,
  );
}
