import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import HelpButton from "./HelpButton";

const meta: Meta<typeof HelpButton> = {
  title: "UI/HelpButton",
  component: HelpButton,
  parameters: { layout: "padded", backgrounds: { default: "dark" } },
  args: { title: "チームの使い方", children: <p>名前を付けて小隊を結成します。</p> },
};

export default meta;
type Story = StoryObj<typeof HelpButton>;

export const Closed: Story = {};

export const OpenAndClose: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "チームの使い方" });

    await userEvent.click(button);
    await expect(canvas.getByRole("dialog", { name: "チームの使い方" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "閉じる" })).toHaveFocus();

    await userEvent.keyboard("{Escape}");
    await expect(canvas.queryByRole("dialog")).toBeNull();
    await expect(button).toHaveFocus();
  },
};
