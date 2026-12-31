"use client";

import { Pilot } from "@/types/battle";
import { KeyedMutator } from "swr";
import { CloseButton } from "@/components/ui";
import SciFiModal from "@/components/ui/SciFiModal";
import ParameterTuningPanel from "./ParameterTuningPanel";

interface ParameterTuningModalProps {
  pilot: Pilot;
  mutatePilot: KeyedMutator<Pilot>;
  onClose: () => void;
}

/**
 * パラメータチューニングパネルをモーダルとして表示するラッパー。
 * モバイルではボトムシート、sm 以上では中央寄せで表示される。
 */
export default function ParameterTuningModal({ pilot, mutatePilot, onClose }: ParameterTuningModalProps) {
  return (
    <SciFiModal isOpen onClose={onClose} variant="secondary" maxWidthClass="max-w-3xl">
      <div className="relative">
        {/* 閉じるボタン */}
        <CloseButton onClick={onClose} className="absolute top-3 right-3 z-10" />

        <ParameterTuningPanel pilot={pilot} mutatePilot={mutatePilot} />
      </div>
    </SciFiModal>
  );
}
