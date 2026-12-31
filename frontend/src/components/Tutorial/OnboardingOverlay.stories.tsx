import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent } from "storybook/test";
import OnboardingOverlay from "./OnboardingOverlay";

const meta: Meta<typeof OnboardingOverlay> = {
  title: "Tutorial/OnboardingOverlay",
  component: OnboardingOverlay,
  parameters: { layout: "fullscreen", backgrounds: { default: "dark" } },
  args: { show: true, onComplete: fn() },
};

export default meta;
type Story = StoryObj<typeof OnboardingOverlay>;

export const Default: Story = {};

/** 「はじめる」で完了を知らせる */
export const Start: Story = {
  play: async ({ args }) => {
    await userEvent.click(screen.getByRole("button", { name: "はじめる" }));
    await expect(args.onComplete).toHaveBeenCalledOnce();
  },
};
