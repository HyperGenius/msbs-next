/* frontend/tests/unit/battleEnding.test.ts */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BattleEndingWindow } from "@/components/BattleViewer/ui/BattleEndingWindow";
import {
  getEndingLineKey,
  hasReachedLogEnd,
  resolveBattleOutcome,
} from "@/components/BattleViewer/utils/battleEnding";
import { MINA_CRAWFORD } from "@/data/operators";
import { BattleLog } from "@/types/battle";

const logAt = (timestamp: number): BattleLog => ({
  timestamp,
  actor_id: "player-001",
  action_type: "MOVE",
  message: "",
  position_snapshot: { x: 0, y: 0, z: 0 },
});

describe("resolveBattleOutcome", () => {
  it("作戦の結果が無ければ、自機が撃破されたかで決める", () => {
    expect(resolveBattleOutcome(null, false)).toBe("SURVIVED");
    expect(resolveBattleOutcome(undefined, true)).toBe("WITHDRAWN");
  });

  it("作戦は、自機が撃破されていても作戦の結果で決める", () => {
    expect(resolveBattleOutcome("SUCCESS", true)).toBe("SUCCESS");
    expect(resolveBattleOutcome("FAILURE", false)).toBe("FAILURE");
    expect(resolveBattleOutcome("DRAW", false)).toBe("FAILURE");
  });
});

describe("getEndingLineKey", () => {
  it("作戦のセリフは、自機の生死で変わる", () => {
    expect(getEndingLineKey("SUCCESS", false)).toBe("ENDING_SUCCESS");
    expect(getEndingLineKey("SUCCESS", true)).toBe("ENDING_SUCCESS_DESTROYED");
    expect(getEndingLineKey("FAILURE", false)).toBe("ENDING_FAILURE");
    expect(getEndingLineKey("FAILURE", true)).toBe("ENDING_FAILURE_DESTROYED");
  });
});

describe("hasReachedLogEnd", () => {
  const logs = [logAt(0), logAt(8)];

  it("末尾に達したら true、手前では false を返す", () => {
    expect(hasReachedLogEnd(logs, 8, true)).toBe(true);
    expect(hasReachedLogEnd(logs, 7.9, true)).toBe(false);
  });

  it("末尾の時刻に端数があっても、0.1 秒刻みの再生位置で達する", () => {
    expect(hasReachedLogEnd([logAt(8.000000000000002)], 8, true)).toBe(true);
  });

  it("ログが揃っていないか空なら false を返す", () => {
    expect(hasReachedLogEnd(logs, 8, false)).toBe(false);
    expect(hasReachedLogEnd([], 0, true)).toBe(false);
  });
});

describe("BattleEndingWindow", () => {
  const base = { operator: MINA_CRAWFORD, message: "お見事です。" };

  it("生存時は、最初から結果・セリフ・獲得量を出す", () => {
    const html = renderToStaticMarkup(
      createElement(BattleEndingWindow, { ...base, outcome: "SURVIVED", isPlayerDestroyed: false, rewards: { exp: 320, credits: 1500 } })
    );
    expect(html).toContain("生還");
    expect(html).toContain("「お見事です。」");
    expect(html).toContain("1,500 C");
  });

  it("獲得量が無ければ、獲得量だけを省く", () => {
    const html = renderToStaticMarkup(createElement(BattleEndingWindow, { ...base, outcome: "SUCCESS", isPlayerDestroyed: false }));
    expect(html).toContain("成功");
    expect(html).not.toContain("獲得EXP");
  });

  it("撃破時は、先に「撃破されました」だけを出す", () => {
    const html = renderToStaticMarkup(createElement(BattleEndingWindow, { ...base, outcome: "SUCCESS", isPlayerDestroyed: true }));
    expect(html).toContain("撃破されました");
    expect(html).not.toContain("成功");
  });
});
