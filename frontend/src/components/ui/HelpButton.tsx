"use client";

import { ReactNode, useCallback, useId, useRef, useState } from "react";
import { IconQuestionMark } from "@/components/icons/TablerIcons";
import SciFiButton from "./SciFiButton";
import SciFiHeading from "./SciFiHeading";
import SciFiModal from "./SciFiModal";

interface HelpButtonProps {
  /** モーダルの見出し（例: 「チームの使い方」） */
  title: string;
  /** モーダルに出す説明 */
  children: ReactNode;
}

/** 画面の説明をモーダルで開くボタン。画面の見出しの横に1つ置く。 */
export default function HelpButton({ title, children }: HelpButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  const close = useCallback(() => {
    setIsOpen(false);
    buttonRef.current?.focus();
  }, []);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={title}
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
        className="w-11 h-11 shrink-0 flex items-center justify-center border border-[#00f0ff] text-[#00f0ff] transition-colors hover:bg-[#00f0ff] hover:text-black focus-visible:bg-[#00f0ff] focus-visible:text-black focus-visible:outline-none"
      >
        <IconQuestionMark className="w-5 h-5" />
      </button>
      <SciFiModal isOpen={isOpen} onClose={close} variant="accent" maxWidthClass="max-w-lg">
        <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="p-6 text-sm text-[#00f0ff]/80">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div id={titleId}>
              <SciFiHeading level={4} variant="accent">
                {title}
              </SciFiHeading>
            </div>
            <SciFiButton autoFocus variant="accent" size="sm" className="shrink-0" onClick={close}>
              閉じる
            </SciFiButton>
          </div>
          {children}
        </div>
      </SciFiModal>
    </>
  );
}
