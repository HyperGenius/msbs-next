import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { StatAllocationRow } from "./StatAllocationRow";

const meta: Meta<typeof StatAllocationRow> = {
  title: "Onboarding/StatAllocationRow",
  component: StatAllocationRow,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="w-96 bg-[#050505] p-4 font-mono">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    stat: {
      control: "select",
      options: ["SHT", "MEL", "INT", "REF", "TOU", "LUK"],
    },
    onDecrement: { action: "decremented" },
    onIncrement: { action: "incremented" },
  },
};

export default meta;
type Story = StoryObj<typeof StatAllocationRow>;

/** SHT — ボーナス0（デフォルト） */
export const SHTDefault: Story = {
  args: {
    stat: "SHT",
    bonus: 0,
    canDecrement: false,
    canIncrement: true,
    onDecrement: fn(),
    onIncrement: fn(),
  },
};

/** INT — ボーナス割り振り済み */
export const INTWithBonus: Story = {
  args: {
    stat: "INT",
    bonus: 3,
    canDecrement: true,
    canIncrement: true,
    onDecrement: fn(),
    onIncrement: fn(),
  },
};

/** REF — ポイント上限到達（インクリメント無効） */
export const REFMaxReached: Story = {
  args: {
    stat: "REF",
    bonus: 2,
    canDecrement: true,
    canIncrement: false,
    onDecrement: fn(),
    onIncrement: fn(),
  },
};

/** TOU */
export const TOU: Story = {
  args: {
    stat: "TOU",
    bonus: 1,
    canDecrement: true,
    canIncrement: true,
    onDecrement: fn(),
    onIncrement: fn(),
  },
};

/** LUK */
export const LUK: Story = {
  args: {
    stat: "LUK",
    bonus: 2,
    canDecrement: true,
    canIncrement: false,
    onDecrement: fn(),
    onIncrement: fn(),
  },
};
