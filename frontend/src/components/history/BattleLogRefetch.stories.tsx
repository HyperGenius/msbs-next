import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { useNdjsonBattleLogs } from "@/services/battle";

/** SWR は、取得が終わってからこの時間内の取り直しをまとめる。過ぎてから開き直さないと、取り直しの有無を確かめられない。 */
const SWR_DEDUPING_INTERVAL_MS = 2000;

function LogCount({ url }: { url: string }) {
  const { logs, isStreaming } = useNdjsonBattleLogs(url);
  return <p role="status">{`${logs?.length ?? 0}件 ${isStreaming ? "読み込み中" : "停止"}`}</p>;
}

/** 履歴詳細のモーダルと同じく、開閉のたびにフックをマウントし直す。 */
function ReplayToggle() {
  // SWR のキャッシュはストーリーをまたいで残るため、URL を毎回変える
  const [url] = useState(() => `/story-battles/${crypto.randomUUID()}/logs`);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="text-white">
      <button type="button" onClick={() => setIsOpen((open) => !open)}>
        {isOpen ? "閉じる" : "開く"}
      </button>
      {isOpen && <LogCount url={url} />}
    </div>
  );
}

/** ログの通信を、ストーリーから 1 件ずつ進めるためのモック。 */
let requests: ReadableStreamDefaultController<Uint8Array>[] = [];

const sendLogs = (requestIndex: number, count: number) => {
  const lines = `${JSON.stringify({ timestamp: 0, actor_id: "a", action_type: "MOVE" })}\n`.repeat(count);
  requests[requestIndex].enqueue(new TextEncoder().encode(lines));
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const meta: Meta<typeof ReplayToggle> = {
  title: "History/BattleLogRefetch",
  component: ReplayToggle,
  parameters: { backgrounds: { default: "dark" } },
  beforeEach: () => {
    const originalFetch = window.fetch;
    requests = [];
    window.fetch = async (input, init) => {
      if (!String(input).startsWith("/story-battles/")) return originalFetch(input, init);
      return new Response(new ReadableStream<Uint8Array>({ start: (controller) => void requests.push(controller) }));
    };
    return () => {
      window.fetch = originalFetch;
    };
  },
};

export default meta;
type Story = StoryObj<typeof ReplayToggle>;

const open = (canvasElement: HTMLElement) =>
  userEvent.click(within(canvasElement).getByRole("button", { name: "開く" }));
const close = (canvasElement: HTMLElement) =>
  userEvent.click(within(canvasElement).getByRole("button", { name: "閉じる" }));
const expectStatus = (canvasElement: HTMLElement, text: string) =>
  waitFor(() => expect(within(canvasElement).getByRole("status")).toHaveTextContent(text));

/** 全件を読み終えたログは、開き直しても取り直さない。 */
export const ReopenAfterComplete: Story = {
  play: async ({ canvasElement }) => {
    await open(canvasElement);
    await waitFor(() => expect(requests).toHaveLength(1));
    sendLogs(0, 600);
    requests[0].close();
    await expectStatus(canvasElement, "600件 停止");

    await close(canvasElement);
    await wait(SWR_DEDUPING_INTERVAL_MS + 300);
    await open(canvasElement);
    await wait(300);

    await expectStatus(canvasElement, "600件 停止");
    await expect(requests).toHaveLength(1);
  },
};

/** 途中で通信が切れたログは、開き直したときに最後まで取り直す。 */
export const ReopenAfterInterruption: Story = {
  play: async ({ canvasElement }) => {
    await open(canvasElement);
    await waitFor(() => expect(requests).toHaveLength(1));
    sendLogs(0, 500);
    await expectStatus(canvasElement, "500件 読み込み中");
    requests[0].error(new TypeError("network error"));
    await expectStatus(canvasElement, "500件 停止");

    await close(canvasElement);
    await open(canvasElement);
    await waitFor(() => expect(requests).toHaveLength(2));
    sendLogs(1, 700);
    requests[1].close();

    await expectStatus(canvasElement, "700件 停止");
  },
};

/** 取得中に開き直したときは、進行中の取得を引き継ぐ。 */
export const ReopenWhileStreaming: Story = {
  play: async ({ canvasElement }) => {
    await open(canvasElement);
    await waitFor(() => expect(requests).toHaveLength(1));
    sendLogs(0, 500);
    await expectStatus(canvasElement, "500件 読み込み中");

    await close(canvasElement);
    await wait(SWR_DEDUPING_INTERVAL_MS + 300);
    await open(canvasElement);
    await expectStatus(canvasElement, "500件 読み込み中");
    sendLogs(0, 200);
    requests[0].close();

    await expectStatus(canvasElement, "700件 停止");
    await expect(requests).toHaveLength(1);
  },
};
