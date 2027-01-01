import { describe, expect, it } from "vitest";
import { GASTON_BECK } from "@/data/mechanics";
import type { MobileSuit, PlayerWeapon } from "@/types/battle";
import { MECHANIC_LINE_PLACEHOLDERS, type MechanicLineKey } from "@/types/mechanic";
import { createArsenalMessage, createHangarMessage, getGarageState } from "@/utils/garageBriefing";

const suit = (id: string, weapons: unknown[] = [{}, {}]) =>
  ({ id, name: id.toUpperCase(), weapons, weapon_slot_count: 2 }) as unknown as MobileSuit;
const weapon = (equipped_ms_id: string | null) => ({ equipped_ms_id }) as PlayerWeapon;

const input = { isLoading: false, mobileSuits: [suit("gm"), suit("dom")], focusedId: null, enteredId: null };

describe("getGarageState", () => {
  it("取得中・取得の失敗・機体なしを分ける", () => {
    expect(getGarageState({ ...input, isLoading: true, mobileSuits: undefined }).kind).toBe("CHECKING");
    expect(getGarageState({ ...input, mobileSuits: undefined }).kind).toBe("UNAVAILABLE");
    expect(getGarageState({ ...input, mobileSuits: [] }).kind).toBe("NO_SUIT");
  });

  it("選ぶ前は、出撃を登録した機体、無ければ先頭の機体を主役にする", () => {
    expect(getGarageState(input)).toMatchObject({ mobileSuit: { id: "gm" }, isEntered: false });
    expect(getGarageState({ ...input, enteredId: "dom" })).toMatchObject({ mobileSuit: { id: "dom" }, isEntered: true });
  });

  it("選んだ機体を優先する。一覧から消えていたら、選ぶ前に戻す", () => {
    expect(getGarageState({ ...input, focusedId: "gm", enteredId: "dom" })).toMatchObject({
      mobileSuit: { id: "gm" },
      isEntered: false,
    });
    expect(getGarageState({ ...input, focusedId: "sold", enteredId: "dom" })).toMatchObject({ mobileSuit: { id: "dom" } });
  });
});

describe("createHangarMessage", () => {
  const say = (mobileSuit: MobileSuit, isEntered = false) =>
    createHangarMessage(GASTON_BECK, { kind: "READY", mobileSuit, isEntered });

  it("出撃登録中なら、武器の空きより先に、整備が反映されないことを伝える", () => {
    expect(say(suit("gm", []), true)).toBe("GM は出撃登録済みだ。このあとの整備は、登録し直すまで反映されないぞ。");
  });

  it("武器の空きは、最初のスロットを伝える", () => {
    expect(say(suit("gm", []))).toContain("GM の右腕が空いてるぞ");
    expect(say(suit("gm", [{}]))).toContain("GM の左腕が空いてるぞ");
    expect(say(suit("gm", [{ is_two_handed: true }]))).toContain("GM のラック1が空いてるぞ");
    expect(say(suit("gm", [null, {}]))).toContain("GM の右腕が空いてるぞ");
  });

  it("空きが無ければ、出撃できると伝える", () => {
    expect(say(suit("gm"))).toBe("GM の整備は万全だ。いつでも出せるぞ。");
  });
});

describe("createArsenalMessage", () => {
  it("使っていない武器の数を伝える", () => {
    expect(createArsenalMessage(GASTON_BECK, [weapon(null), weapon("gm"), weapon(null)])).toContain("2個");
    expect(createArsenalMessage(GASTON_BECK, [weapon("gm")])).toBe(GASTON_BECK.lines.ARSENAL_ALL_EQUIPPED);
  });

  it("取得できていないときと、武器が無いときを分ける", () => {
    expect(createArsenalMessage(GASTON_BECK, undefined)).toBe(GASTON_BECK.lines.ARSENAL_DEFAULT);
    expect(createArsenalMessage(GASTON_BECK, [])).toBe(GASTON_BECK.lines.ARSENAL_EMPTY);
  });
});

it.each(Object.keys(MECHANIC_LINE_PLACEHOLDERS) as MechanicLineKey[])("%s は、決めた差し込み欄だけを使う", (key) => {
  const used = [...GASTON_BECK.lines[key].matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
  expect(MECHANIC_LINE_PLACEHOLDERS[key]).toEqual(expect.arrayContaining(used));
});
