import { describe, expect, it } from "vitest";
import type { Team } from "@/types/battle";
import { getEntryBlockReason, getInviteBlockReason } from "@/utils/teamStatus";

const team = (ready: boolean[], status: Team["status"] = "FORMING"): Team => ({
  id: "team-1",
  owner_user_id: "user-0",
  name: "小隊",
  status,
  members: ready.map((is_ready, i) => ({ user_id: `user-${i}`, is_ready, joined_at: "2026-12-31T00:00:00Z" })),
  created_at: "2026-12-31T00:00:00Z",
});

describe("getEntryBlockReason", () => {
  it("READY でない人数を伝える", () => {
    expect(getEntryBlockReason(team([true, false, false]), true, true)).toBe("あと2名の READY 待ち");
  });

  it("1人だけのチームでは、READY でも人数の不足を伝える", () => {
    expect(getEntryBlockReason(team([true]), true, true)).toBe("メンバーがあと1名必要です");
  });

  it("全員 READY なら、機体を選ぶ前でも妨げない", () => {
    expect(getEntryBlockReason(team([true, true], "READY"), true, true)).toBeNull();
  });

  it("機体が無いとき・リーダーでないときは、その理由を返す", () => {
    const ready = team([true, true], "READY");
    expect(getEntryBlockReason(ready, true, false)).toBe("出撃できる機体がありません");
    expect(getEntryBlockReason(ready, false, true)).toBe("エントリーできるのはリーダーだけです");
  });
});

describe("getInviteBlockReason", () => {
  it("招待できない理由を返し、招待できるなら null を返す", () => {
    expect(getInviteBlockReason(team([true]), false, 1)).toBe("招待できるのはリーダーだけです");
    expect(getInviteBlockReason(team([true, true, true]), true, 1)).toBe("チームは満員です");
    expect(getInviteBlockReason(team([true]), true, 0)).toBe("招待できるフレンドがいません");
    expect(getInviteBlockReason(team([true]), true, 1)).toBeNull();
  });
});
