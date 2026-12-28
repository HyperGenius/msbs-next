import { describe, expect, it } from "vitest";
import {
  extractPlayerChatter,
  getSpeakerName,
  selectChatter,
} from "@/components/BattleViewer/hooks/useBattleChatter";
import type { BattleLog } from "@/types/battle";

const log = (fields: Partial<BattleLog>): BattleLog => ({
  timestamp: 1,
  actor_id: "zaku",
  action_type: "ATTACK",
  target_id: "me",
  message: "",
  position_snapshot: { x: 0, y: 0, z: 0 },
  ...fields,
});
const texts = (logs: BattleLog[], at: number, canShow: (id: string) => boolean = () => true) =>
  selectChatter(extractPlayerChatter(logs, "me"), at, canShow).map((e) => `${e.speakerId}:${e.text}`);

describe("extractPlayerChatter", () => {
  it("自機を攻撃した敵と、自機の攻撃を受けた敵のセリフを、話し手つきで抜き出す", () => {
    const logs = [
      log({ chatter: "当たれ", chatter_actor_id: "zaku" }),
      log({ actor_id: "me", target_id: "dom", chatter: "くっ", chatter_actor_id: "dom" }),
    ];
    expect(extractPlayerChatter(logs, "me").map((e) => e.speakerId)).toEqual(["zaku", "dom"]);
  });

  it("話し手の記録が無いログでは、自機の相手を話し手にする", () => {
    const logs = [log({ chatter: "当たれ" }), log({ actor_id: "me", target_id: "dom", chatter: "くっ" })];
    expect(extractPlayerChatter(logs, "me").map((e) => e.speakerId)).toEqual(["zaku", "dom"]);
  });

  it("自機が関わらない行と、直前の攻撃と同じセリフを持つコンボの行は除く", () => {
    const logs = [log({ target_id: "ally", chatter: "a" }), log({ action_type: "MELEE_COMBO", chatter: "b" })];
    expect(extractPlayerChatter(logs, "me")).toEqual([]);
  });

  it("撃破のセリフは、自機が撃破した敵のものだけ抜き出す", () => {
    const destroyed = log({ action_type: "DESTROYED", target_id: undefined, chatter: "無念" });
    const mine = [log({ actor_id: "me", target_id: "zaku" }), destroyed];
    const others = [log({ actor_id: "ally", target_id: "zaku" }), destroyed];
    expect(extractPlayerChatter(mine, "me")).toMatchObject([{ speakerId: "zaku", isKill: true }]);
    expect(extractPlayerChatter(others, "me")).toEqual([]);
  });
});

describe("selectChatter", () => {
  const say = (timestamp: number, actor_id: string, chatter: string) => log({ timestamp, actor_id, chatter });

  it("2.5秒で消え、まだ話していない時刻には出さない", () => {
    const logs = [say(1, "zaku", "a")];
    expect(texts(logs, 0.9)).toEqual([]);
    expect(texts(logs, 1)).toEqual(["zaku:a"]);
    expect(texts(logs, 3.4)).toEqual(["zaku:a"]);
    expect(texts(logs, 3.5)).toEqual([]);
  });

  it("同じ機体のセリフは最新のものに置き換える", () => {
    expect(texts([say(1, "zaku", "a"), say(2, "zaku", "b")], 2)).toEqual(["zaku:b"]);
  });

  it("新しい2件を古い順に並べる", () => {
    expect(texts([say(1, "a", "1"), say(1.5, "b", "2"), say(2, "c", "3")], 2)).toEqual(["b:2", "c:3"]);
  });

  it("自機が撃破した敵のセリフは、後から2件話しても残す", () => {
    const logs = [
      log({ actor_id: "me", target_id: "zaku" }),
      log({ action_type: "DESTROYED", target_id: undefined, chatter: "無念" }),
      say(1.5, "b", "2"),
      say(2, "c", "3"),
    ];
    expect(texts(logs, 2)).toEqual(["zaku:無念", "c:3"]);
  });

  it("出せない機体（未索敵など）は飛ばす", () => {
    expect(texts([say(1, "zaku", "a"), say(1.5, "hidden", "b")], 2, (id) => id !== "hidden")).toEqual(["zaku:a"]);
  });
});

describe("getSpeakerName", () => {
  it("機体名の (NPC) を外し、パイロット名を分けて返す", () => {
    expect(getSpeakerName({ name: "Zaku II (NPC)", pilot_name: "Jin Reyes" })).toEqual({
      suit: "Zaku II",
      pilot: "Jin Reyes",
    });
  });

  it("パイロット名が無い、または機体名と同じなら、機体名だけにする", () => {
    expect(getSpeakerName({ name: "Zaku II (NPC)", pilot_name: null }).pilot).toBeNull();
    expect(getSpeakerName({ name: "Zaku II (NPC)", pilot_name: "Zaku II (NPC)" }).pilot).toBeNull();
  });
});
