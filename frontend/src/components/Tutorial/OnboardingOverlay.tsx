"use client";

import { HelpSteps, TitledModal } from "@/components/ui";

const STEPS = [
  { label: "機体を確かめる", desc: "Garage で、配備された練習機と武器を見られます。" },
  { label: "出撃を登録する", desc: "ホームで出撃先を選び、「出撃確定」を押します。" },
  {
    label: "結果と報酬を受け取る",
    desc: "バトルは毎日21時に自動で行われます。報酬で機体を強化したり、Shop で買ったりできます。",
  },
];

interface OnboardingOverlayProps {
  show: boolean;
  onComplete: () => void;
}

/** 登録した直後に一度だけ出す、出撃までの案内。 */
export default function OnboardingOverlay({ show, onComplete }: OnboardingOverlayProps) {
  return (
    <TitledModal isOpen={show} onClose={onComplete} title="出撃の準備" closeLabel="はじめる">
      <HelpSteps steps={STEPS} />
    </TitledModal>
  );
}
