import { HelpButton, HelpSteps } from "@/components/ui";

const STEPS = [
  {
    label: "勢力",
    desc: "ショップに並ぶ機体と武器が変わります。最初に配備される練習機は、どちらも同じ性能です。",
  },
  { label: "経歴", desc: "最初の能力が決まります。" },
  { label: "ボーナス", desc: "5ポイントを好きな能力に足せます。能力はレベルアップでも伸ばせます。" },
];

/** 入隊手続きとパイロット登録で共通のヘルプボタン。 */
export function RegistrationHelp() {
  return (
    <HelpButton title="登録のしかた">
      <HelpSteps steps={STEPS} />
    </HelpButton>
  );
}
