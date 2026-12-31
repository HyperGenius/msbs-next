import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { StepIndicator } from "./StepIndicator";

const meta: Meta<typeof StepIndicator> = {
  title: "Onboarding/StepIndicator",
  component: StepIndicator,
  parameters: {
    layout: "centered",
  },
  args: { labels: ["勢力", "経歴", "ボーナス", "確認"] },
};

export default meta;
type Story = StoryObj<typeof StepIndicator>;

/** Step 1 — 最初のステップ */
export const Step1: Story = {
  args: { currentStep: 1 },
};

/** Step 2 — 2番目のステップ */
export const Step2: Story = {
  args: { currentStep: 2 },
};

/** 最終ステップ（全バー点灯） */
export const LastStep: Story = {
  args: { currentStep: 4 },
};
