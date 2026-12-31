/* frontend/src/types/mechanic.ts */
import type { Character } from "./character";

/**
 * 整備長のセリフごとの、テンプレートで使える差し込み欄。
 * セリフの種類を増やすときは、ここに足す。足りないセリフと値は型エラーになる。
 */
export const MECHANIC_LINE_PLACEHOLDERS = {
  HANGAR_CHECKING: [],
  HANGAR_UNAVAILABLE: [],
  HANGAR_NO_SUIT: [],
  HANGAR_ENTERED: ["suit"],
  HANGAR_EMPTY_SLOT: ["suit", "slot"],
  HANGAR_READY: ["suit"],
  ARSENAL_DEFAULT: [],
  ARSENAL_EMPTY: [],
  ARSENAL_UNUSED: ["count"],
  ARSENAL_ALL_EQUIPPED: [],
} as const satisfies Record<string, readonly string[]>;

export type MechanicLineKey = keyof typeof MECHANIC_LINE_PLACEHOLDERS;

/** 差し込み欄に入れる値 */
export type MechanicLineValues<K extends MechanicLineKey> = Record<
  (typeof MECHANIC_LINE_PLACEHOLDERS)[K][number],
  string | number
>;

/** 整備長の定義 */
export interface Mechanic extends Character {
  /** `{suit}` のような差し込み欄を持つテンプレート。使える欄は MECHANIC_LINE_PLACEHOLDERS */
  lines: Record<MechanicLineKey, string>;
}
