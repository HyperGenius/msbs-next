import { describe, it, expect } from "vitest";
import { MINA_CRAWFORD } from "@/data/operators";
import { formatRemaining } from "@/hooks/useCountdown";
import type { AvailableMission, MobileSuit, TheaterForecast } from "@/types/battle";
import { createSortieMessage, getSortieState, type SortieState } from "@/utils/sortieBriefing";

const suit = { id: "ms-1", name: "Zaku II", terrain_adaptability: { SPACE: "D", GROUND: "A" } } as unknown as MobileSuit;
const theater = {
  environment_id: "SPACE",
  environment_name: "宇宙",
  default_terrain_grade: "A",
  hint: "射程の長い武器が有利",
} as TheaterForecast;
const retreat = {
  id: 4,
  name: "撤退支援",
  objective_type: "RETREAT_SUPPORT",
  objective_params: { required: 2 },
  ally_count: 3,
} as unknown as AvailableMission;

const input = {
  isSignedIn: true,
  isEntryLoading: false,
  isSuitsLoading: false,
  mobileSuits: [suit],
  entry: null,
  availableMissions: [retreat],
  selectedMissionId: null,
};

describe("getSortieState", () => {
  it("未ログインは、ほかの状態より優先する", () => {
    expect(getSortieState({ ...input, isSignedIn: false, isEntryLoading: true, mobileSuits: undefined }).kind).toBe("SIGNED_OUT");
  });

  it("取得中は、機体が無いとは伝えない", () => {
    expect(getSortieState({ ...input, isEntryLoading: true }).kind).toBe("CHECKING");
    expect(getSortieState({ ...input, isSuitsLoading: true, mobileSuits: undefined }).kind).toBe("CHECKING");
  });

  it("機体の取得に失敗したときと、機体が無いときを分ける", () => {
    expect(getSortieState({ ...input, mobileSuits: undefined }).kind).toBe("SUITS_UNAVAILABLE");
    expect(getSortieState({ ...input, mobileSuits: [] }).kind).toBe("NO_SUIT");
  });

  it("選んだ作戦が一覧から消えたら、バトルロイヤルに戻す", () => {
    expect(getSortieState({ ...input, selectedMissionId: 4 })).toEqual({ kind: "SELECTING", mission: retreat });
    expect(getSortieState({ ...input, selectedMissionId: 99 })).toEqual({ kind: "SELECTING", mission: null });
  });

  it("エントリー済みは、機体と作戦名を持つ。機体が見つからなくても取り消せる", () => {
    const entry = { mobile_suit_id: "ms-1", mission_id: 4 };
    expect(getSortieState({ ...input, entry })).toEqual({ kind: "ENTERED", mobileSuit: suit, missionName: "撤退支援" });
    expect(getSortieState({ ...input, entry, mobileSuits: [] })).toEqual({
      kind: "ENTERED",
      mobileSuit: undefined,
      missionName: "撤退支援",
    });
  });
});

describe("createSortieMessage", () => {
  const say = (state: SortieState, options: Partial<Parameters<typeof createSortieMessage>[2]> = {}) =>
    createSortieMessage(MINA_CRAWFORD, state, { theater, isProcessing: false, ...options });

  it("戦域のヒントと、選んだ出撃先の目的を伝える", () => {
    expect(say({ kind: "SELECTING", mission: null })).toBe(
      "射程の長い武器が有利と見ています。最後まで生き残り、敵を撃破してください。",
    );
    expect(say({ kind: "SELECTING", mission: retreat })).toContain("3機のうち2機以上を、撤退ポイントまで");
  });

  it("戦域やヒントが無ければ、目的だけを伝える", () => {
    const objective = "最後まで生き残り、敵を撃破してください。";
    expect(say({ kind: "SELECTING", mission: null }, { theater: undefined })).toBe(objective);
    expect(say({ kind: "SELECTING", mission: null }, { theater: { ...theater, hint: " " } })).toBe(objective);
  });

  it("句点で終わるヒントでも、句点が重ならない", () => {
    expect(say({ kind: "SELECTING", mission: null }, { theater: { ...theater, hint: "格闘が有利。" } })).toContain("格闘が有利と見ています。");
  });

  it("エントリー済みで地形適正が低いときだけ、ランクを伝える", () => {
    const entered = (grade: string): SortieState => ({
      kind: "ENTERED",
      mobileSuit: { ...suit, terrain_adaptability: { SPACE: grade } } as MobileSuit,
      missionName: null,
    });
    expect(say(entered("D"))).toBe(
      "Zaku II の出撃準備、完了しました。ただ、宇宙への適正は D です。機体を替えるなら、今のうちに。",
    );
    expect(say(entered("C"))).toContain("適正は C");
    expect(say(entered("B"))).toBe("Zaku II の出撃準備、完了しました。");
    expect(say(entered("D"), { theater: undefined })).toBe("Zaku II の出撃準備、完了しました。");
  });

  it("作戦にエントリーしたときは、作戦名も伝える", () => {
    expect(say({ kind: "ENTERED", mobileSuit: suit, missionName: "撤退支援" })).toContain("『撤退支援』");
  });

  it("集計中は、出撃先やエントリーの内容に触れない", () => {
    const processing = say({ kind: "SELECTING", mission: null }, { isProcessing: true });
    expect(processing).toContain("結果をまとめています");
    expect(say({ kind: "ENTERED", mobileSuit: suit, missionName: null }, { isProcessing: true })).toBe(processing);
  });
});

describe("formatRemaining", () => {
  it("時・分・秒を2桁でそろえ、過ぎた時刻は 0 にする", () => {
    expect(formatRemaining((8 * 3600 + 59 * 60 + 58) * 1000 + 999)).toBe("08:59:58");
    expect(formatRemaining(-1000)).toBe("00:00:00");
  });
});
