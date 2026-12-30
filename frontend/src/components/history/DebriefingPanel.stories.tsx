import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import DebriefingPanel from "./DebriefingPanel";
import { MINA_CRAWFORD } from "@/data/operators";
import { BuildFinding } from "@/types/battle";
import { Operator } from "@/types/operator";
import { createDebriefing } from "@/utils/operatorReport";

const FINDINGS: BuildFinding[] = [
  {
    kind: "BLOCKED_ATTACK",
    direction: "IMPROVEMENT",
    evidence: { reason: "EN_SHORTAGE", count: 9, steps: 84, attempts: 31 },
    suggestions: ["WEAPON", "MOBILE_SUIT"],
  },
  {
    kind: "BATTLEFIELD",
    direction: "IMPROVEMENT",
    evidence: { terrain_grade: "C", ranged_attempts: 16, avg_minovsky_multiplier: 0.8, avg_environment_multiplier: 0.9 },
    suggestions: ["MOBILE_SUIT", "MELEE_BUILD"],
  },
  {
    kind: "DAMAGE_TYPE",
    direction: "STRENGTH",
    evidence: { damage_type: "PHYSICAL", hits: 5, damage: 280, total_damage: 351, max_hp: 1000, resistance: 0.35, prevented_damage: 151 },
    suggestions: [],
  },
];

/** 定義だけを差し替えて、部品を変えずに切り替わることを確かめる */
const ANOTHER_OPERATOR: Operator = {
  ...MINA_CRAWFORD,
  id: "another",
  name: "別のオペレーター",
  icon: { viewBox: "0 0 64 64", paths: [{ d: "M32 12a14 14 0 1 0 0 28a14 14 0 1 0 0-28z" }, { d: "M8 62c2-10 11-14 24-14s22 4 24 14" }] },
  lines: { ...MINA_CRAWFORD.lines, DEBRIEFING_OPENING: "戻ったか。気づいたことを話すぞ。" },
};

function argsFor(operator: Operator, findings: BuildFinding[]) {
  return { operator, debriefing: createDebriefing(operator, findings)! };
}

const meta: Meta<typeof DebriefingPanel> = {
  title: "History/DebriefingPanel",
  component: DebriefingPanel,
  parameters: { layout: "padded", backgrounds: { default: "dark" } },
  decorators: [
    (Story) => (
      <div className="max-w-3xl bg-gray-800 p-4">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof DebriefingPanel>;

export const ThreeFindings: Story = { args: argsFor(MINA_CRAWFORD, FINDINGS) };
export const OneFinding: Story = { args: argsFor(MINA_CRAWFORD, FINDINGS.slice(0, 1)) };
export const NoFindings: Story = { args: argsFor(MINA_CRAWFORD, []) };
export const AnotherOperator: Story = { args: argsFor(ANOTHER_OPERATOR, FINDINGS) };
