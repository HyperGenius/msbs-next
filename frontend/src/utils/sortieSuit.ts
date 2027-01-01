/* frontend/src/utils/sortieSuit.ts */

import type { MobileSuit, TheaterForecast } from "@/types/battle";
import { getTerrainGradeFor } from "@/utils/theater";

const LAST_SUIT_KEY = "msbs_last_sortie_suit_id";
const GRADE_ORDER = ["S", "A", "B", "C", "D", "E"];

/** 次の戦場への適正が高い順に並べる。同じ適正の中と、戦域が無いときは元の順を保つ */
export function sortByTerrainGrade(mobileSuits: MobileSuit[], theater?: TheaterForecast): MobileSuit[] {
  if (!theater) return mobileSuits;
  const order = (suit: MobileSuit) => {
    const index = GRADE_ORDER.indexOf(getTerrainGradeFor(suit, theater));
    return index < 0 ? GRADE_ORDER.length : index;
  };
  return [...mobileSuits].sort((a, b) => order(a) - order(b));
}

/** 最初に詳細を開く機体を返す。一覧から始めるときは null */
export function getInitialSuitId(mobileSuits: MobileSuit[], lastSuitId: string | null): string | null {
  if (mobileSuits.length === 1) return mobileSuits[0].id;
  return mobileSuits.some((suit) => suit.id === lastSuitId) ? lastSuitId : null;
}

/** 隣の機体を返す。端まで来たら反対の端に回る */
export function getNeighborSuit(mobileSuits: MobileSuit[], currentId: string, offset: 1 | -1): MobileSuit {
  const index = mobileSuits.findIndex((suit) => suit.id === currentId);
  return mobileSuits[(index + offset + mobileSuits.length) % mobileSuits.length];
}

/** このブラウザで最後に出撃を登録した機体の ID */
export function readLastSuitId(): string | null {
  try {
    return localStorage.getItem(LAST_SUIT_KEY);
  } catch {
    return null;
  }
}

/** ブラウザの設定で保存できなくても、出撃の登録は止めない */
export function saveLastSuitId(mobileSuitId: string): void {
  try {
    localStorage.setItem(LAST_SUIT_KEY, mobileSuitId);
  } catch {
    // 次に開いたとき、一覧から始まるだけで済む
  }
}
