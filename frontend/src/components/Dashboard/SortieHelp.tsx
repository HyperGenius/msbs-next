import { HelpSteps } from "@/components/ui";

const STEPS = [
  {
    label: "出撃先を選ぶ",
    desc: "デイリーバトルロイヤルは、ほかのプレイヤーや NPC と戦い、最後まで生き残りを目指します。作戦は専用の戦場で、決められた目的の達成を目指します。",
  },
  { label: "機体を選ぶ", desc: "「出撃」を押すと、前回の機体が出ます。替えるときは「一覧」から選び、「この機体で出撃」で登録します。" },
  { label: "結果を見る", desc: "時刻になると、バトルは自動で行われます。結果は「戦績」で見られます。" },
];

/** ホーム画面のヘルプの中身。 */
export default function SortieHelp() {
  return (
    <>
      <HelpSteps steps={STEPS} />
      <div className="pt-3 border-t border-[#00f0ff]/20">
        <p className="font-bold text-[#00f0ff]">ミノフスキー濃度</p>
        <p>高いほど敵を見つけにくく、射撃も当たりにくくなります。</p>
      </div>
    </>
  );
}
