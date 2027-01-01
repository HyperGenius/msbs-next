import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import useSWR, { type SWRConfiguration } from "swr";
import { useNdjsonBattleLogs } from "@/services/battle";
import type { BattleLog } from "@/types/battle";

// DOM の無い環境なので、フックが SWR に渡す引数を調べる。実際の SWR での動きは BattleLogRefetch.stories.tsx で確かめる。
vi.mock("swr", async () => {
  const actual = await vi.importActual<typeof import("swr")>("swr");
  return { ...actual, default: vi.fn(() => ({ data: undefined, error: undefined, isValidating: false })) };
});

type LogFetcher = (url: string) => Promise<BattleLog[]>;

/** フックを 1 回呼び、SWR に渡した fetcher と設定を返す。 */
const openReplay = (url: string | null) => {
  // eslint-disable-next-line react-hooks/rules-of-hooks -- useSWR をモックしているため、コンポーネントの外でも呼べる。
  useNdjsonBattleLogs(url);
  const [, fetcher, config] = vi.mocked(useSWR).mock.lastCall as unknown as [string, LogFetcher, SWRConfiguration];
  return { fetcher, config };
};

const toNdjson = (lineCount: number) =>
  Array.from({ length: lineCount }, (_, i) => `{"timestamp":${i},"actor_id":"a","action_type":"MOVE"}\n`).join("");

/** lineCount 行を送る Response を作る。isInterrupted なら、送ったあとに通信が切れる。 */
const logResponse = (lineCount: number, isInterrupted = false): Response => {
  let hasSent = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (!hasSent) {
        hasSent = true;
        controller.enqueue(new TextEncoder().encode(toNdjson(lineCount)));
      } else if (isInterrupted) {
        controller.error(new TypeError("network error"));
      } else {
        controller.close();
      }
    },
  });
  return new Response(body);
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useNdjsonBattleLogs の取り直しの条件", () => {
  it("読み終える前は取り直し、読み終えたログは取り直さない", async () => {
    const url = "http://example.com/complete/logs";
    vi.mocked(fetch).mockResolvedValue(logResponse(600));

    const { fetcher, config } = openReplay(url);
    expect(config.revalidateIfStale).toBe(true);
    await expect(fetcher(url)).resolves.toHaveLength(600);

    expect(openReplay(url).config.revalidateIfStale).toBe(false);
  });

  it("途中で通信が切れたログは取り直し、次に読み終えたら取り直さない", async () => {
    const url = "http://example.com/interrupted/logs";
    vi.mocked(fetch).mockResolvedValueOnce(logResponse(600, true)).mockResolvedValueOnce(logResponse(700));

    await expect(openReplay(url).fetcher(url)).rejects.toThrow("network error");
    const reopened = openReplay(url);
    expect(reopened.config.revalidateIfStale).toBe(true);

    await reopened.fetcher(url);
    expect(openReplay(url).config.revalidateIfStale).toBe(false);
  });

  it("別のバトルのログには影響しない", async () => {
    const url = "http://example.com/battle-a/logs";
    vi.mocked(fetch).mockResolvedValue(logResponse(1));
    await openReplay(url).fetcher(url);

    expect(openReplay("http://example.com/battle-b/logs").config.revalidateIfStale).toBe(true);
  });
});
