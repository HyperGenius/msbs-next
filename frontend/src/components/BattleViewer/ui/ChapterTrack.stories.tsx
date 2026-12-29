import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import TurnController from "@/components/history/TurnController";
import type { ChapterEvent } from "../hooks/useBattleChapters";
import ChapterTrack from "./ChapterTrack";

const CHAPTERS: ChapterEvent[] = [
  { id: "1", timestamp: 0.5, kind: "DETECTION", category: "DETECTION", shortLabel: "MSを発見", label: "ザクIIを発見" },
  { id: "2", timestamp: 0.8, kind: "DETECTION", category: "DETECTION", shortLabel: "MSを発見", label: "グフを発見" },
  { id: "3", timestamp: 2, kind: "CRITICAL", category: "ATTACK", shortLabel: "クリティカル", label: "ビームライフル クリティカルヒット", detail: "-350" },
  { id: "4", timestamp: 3, kind: "CRITICAL", category: "DAMAGED", shortLabel: "被クリティカル", label: "ザクマシンガン 被クリティカル", detail: "-120" },
  { id: "5", timestamp: 4, kind: "CLASH", category: "DUEL", shortLabel: "鍔迫り合い", label: "ザクIIと鍔迫り合い" },
  { id: "6", timestamp: 5, kind: "DISENGAGE", category: "DUEL", shortLabel: "仕切り直し", label: "ザクIIから仕切り直し" },
  { id: "7", timestamp: 6, kind: "COMBO", category: "ATTACK", shortLabel: "格闘コンボ", label: "3HIT格闘コンボ", detail: "-240" },
  { id: "8", timestamp: 6, kind: "DESTROYED_ENEMY", category: "ATTACK", shortLabel: "MSを撃破", label: "ザクIIを撃破" },
  { id: "9", timestamp: 7, kind: "DESTROYED_ALLY", category: "DAMAGED", shortLabel: "僚機を喪失", label: "僚機ジムが撃破された" },
  { id: "10", timestamp: 8, kind: "DESTROYED_SELF", category: "DAMAGED", shortLabel: "撃破された", label: "自機が撃破された" },
];

/** チャプターと再生ボタンを、3D の画面なしで組み合わせる */
function ReplayControls() {
  const [timestamp, setTimestamp] = useState(0);
  return (
    <div className="p-4 max-w-3xl mx-auto">
      <ChapterTrack chapters={CHAPTERS} currentTimestamp={timestamp} onSeek={setTimestamp} />
      <TurnController currentTimestamp={timestamp} maxTimestamp={10} onTimestampChange={setTimestamp} />
    </div>
  );
}

const meta: Meta<typeof ReplayControls> = {
  title: "BattleViewer/ChapterTrack",
  component: ReplayControls,
  parameters: { layout: "fullscreen", backgrounds: { default: "dark" } },
};

export default meta;
type Story = StoryObj<typeof ReplayControls>;

/** 全種別を並べる。 */
export const AllKinds: Story = {};

/** チャプターでのジャンプと、再生・一時停止・停止を確かめる。 */
export const SeekAndPlay: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const slider = canvas.getByRole("slider");

    // まとめたチャプターは最初の1件の時刻へ移る
    await userEvent.click(canvas.getByRole("button", { name: "0.5s MSを発見 ×2（ザクIIを発見、グフを発見）" }));
    await expect(slider).toHaveValue("0.5");
    await userEvent.click(canvas.getByRole("button", { name: /鍔迫り合い/ }));
    await expect(slider).toHaveValue("4");

    await userEvent.click(canvas.getByRole("button", { name: "再生" }));
    // 並列実行で描画が遅れることがあるため、既定の 1 秒より長く待つ
    await waitFor(() => expect(Number((slider as HTMLInputElement).value)).toBeGreaterThan(4), { timeout: 10000 });
    await userEvent.click(canvas.getByRole("button", { name: "一時停止" }));
    await expect(canvas.getByRole("button", { name: "再生" })).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "停止" }));
    await expect(slider).toHaveValue("0");
  },
};
