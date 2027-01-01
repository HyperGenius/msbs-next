import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MobileSuit, TheaterForecast } from "@/types/battle";
import {
  getInitialSuitId,
  getNeighborSuit,
  readLastSuitId,
  saveLastSuitId,
  sortByTerrainGrade,
} from "@/utils/sortieSuit";

const suit = (id: string, SPACE?: string) => ({ id, terrain_adaptability: SPACE ? { SPACE } : {} }) as unknown as MobileSuit;
const THEATER = { environment_id: "SPACE", default_terrain_grade: "B" } as TheaterForecast;
const ids = (suits: MobileSuit[]) => suits.map(({ id }) => id);

describe("sortByTerrainGrade", () => {
  it("適正が高い順に並べ、設定が無い機体は環境の既定ランクで比べる", () => {
    const suits = [suit("d", "D"), suit("default"), suit("s", "S"), suit("c", "C"), suit("a", "A")];
    expect(ids(sortByTerrainGrade(suits, THEATER))).toEqual(["s", "a", "default", "c", "d"]);
  });

  it("同じ適正の中では元の順を保ち、渡した配列は変えない", () => {
    const suits = [suit("c", "C"), suit("a1", "A"), suit("a2", "A")];
    expect(ids(sortByTerrainGrade(suits, THEATER))).toEqual(["a1", "a2", "c"]);
    expect(ids(suits)).toEqual(["c", "a1", "a2"]);
  });

  it("戦域が無ければ元の順のまま", () => {
    expect(ids(sortByTerrainGrade([suit("d", "D"), suit("s", "S")]))).toEqual(["d", "s"]);
  });
});

describe("getInitialSuitId", () => {
  it("機体が1機だけなら、その詳細から始める", () => {
    expect(getInitialSuitId([suit("a")], null)).toBe("a");
  });

  it("前回の機体を持っていれば、その詳細から始める", () => {
    expect(getInitialSuitId([suit("a"), suit("b")], "b")).toBe("b");
  });

  it("前回の機体が無いか手放していれば、一覧から始める", () => {
    expect(getInitialSuitId([suit("a"), suit("b")], null)).toBeNull();
    expect(getInitialSuitId([suit("a"), suit("b")], "sold")).toBeNull();
  });
});

describe("getNeighborSuit", () => {
  it("両端では反対の端に回る", () => {
    const suits = [suit("a"), suit("b"), suit("c")];
    expect(getNeighborSuit(suits, "b", 1).id).toBe("c");
    expect(getNeighborSuit(suits, "c", 1).id).toBe("a");
    expect(getNeighborSuit(suits, "a", -1).id).toBe("c");
  });
});

describe("前回の機体の記録", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("保存した機体を読み出せる", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
    expect(readLastSuitId()).toBeNull();
    saveLastSuitId("a");
    expect(readLastSuitId()).toBe("a");
  });

  it("保存できないブラウザでも例外を出さない", () => {
    const fail = () => {
      throw new Error("denied");
    };
    vi.stubGlobal("localStorage", { getItem: fail, setItem: fail });
    expect(() => saveLastSuitId("a")).not.toThrow();
    expect(readLastSuitId()).toBeNull();
  });
});
