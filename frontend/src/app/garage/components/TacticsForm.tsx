"use client";

import type { ComponentProps, FormEvent } from "react";
import { SciFiButton } from "@/components/ui";
import TacticsSelector from "./TacticsSelector";

interface TacticsFormProps extends ComponentProps<typeof TacticsSelector> {
  isSaving: boolean;
  successMessage: string | null;
  onSubmit: (e: FormEvent) => void;
}

/** 戦術の選択と保存。保存ボタンはモーダルの下に固定する */
export default function TacticsForm({ tactics, isSaving, successMessage, onChange, onSubmit }: TacticsFormProps) {
  return (
    <form onSubmit={onSubmit} className="flex flex-col flex-1 min-h-0">
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
        <TacticsSelector tactics={tactics} onChange={onChange} />
      </div>
      <div className="shrink-0 px-4 py-2.5 sm:px-6 sm:py-4 border-t border-[#00f0ff]/30">
        {successMessage && (
          <p role="status" className="mb-2 text-sm text-[#00ff41]">
            {successMessage}
          </p>
        )}
        <SciFiButton type="submit" disabled={isSaving} variant="accent" size="lg" className="w-full">
          {isSaving ? "保存中..." : "戦術を保存"}
        </SciFiButton>
      </div>
    </form>
  );
}
