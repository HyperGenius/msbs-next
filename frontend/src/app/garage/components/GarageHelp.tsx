import { HelpSteps } from "@/components/ui";

const STEPS = [
  { label: "機体を強化する", desc: "機体を選んで「整備する」を押し、STATUS で強化します。クレジットを使います。" },
  { label: "武器を替える", desc: "LOADOUT で、スロットごとに持っている武器を選びます。" },
  { label: "戦い方を決める", desc: "TACTICS で、狙う敵・間合い・武器の持ち替え方を選びます。" },
  {
    label: "武器を改造する",
    desc: "「武器」のタブで武器を選びます。狙う部位の配分も決められます。実際に当たる部位は、敵の向きと距離でも変わります。",
  },
];

/** ガレージのヘルプの中身。 */
export default function GarageHelp() {
  return (
    <>
      <HelpSteps steps={STEPS} />
      <div className="pt-3 border-t border-[#00f0ff]/20">
        <p className="font-bold text-[#00f0ff]">地形適正</p>
        <p>その戦域での移動速度と、命中・回避に影響します。</p>
      </div>
    </>
  );
}
