import backgroundsData from "@/data/backgrounds.json";
import type { Background, BonusAllocation, StatKey } from "./_types";

/** 選択可能なパイロット経歴の一覧 */
export const BACKGROUNDS: Background[] = backgroundsData as Background[];

/** ボーナスポイントの合計配布数 */
export const BONUS_POINTS_TOTAL = 5;

/** ステータスポイントを割り振れるステータスキーの一覧 */
export const STAT_KEYS: StatKey[] = ["SHT", "MEL", "INT", "REF", "TOU", "LUK"];

/** ボーナス割り振りの初期状態（全ステータス0） */
export const INITIAL_BONUS: BonusAllocation = {
  SHT: 0,
  MEL: 0,
  INT: 0,
  REF: 0,
  TOU: 0,
  LUK: 0,
};

/** ステータスの表示名。戦闘での効果は画面に書かない。 */
export const STAT_LABELS: Record<StatKey, string> = {
  SHT: "射撃",
  MEL: "格闘",
  INT: "直感",
  REF: "反応",
  TOU: "耐久",
  LUK: "幸運",
};

/** 登録直後のステータス（経歴の基本値 + ボーナス）を返す。 */
export function initialStats(background: Background, bonus: BonusAllocation): Record<StatKey, number> {
  const stats = { ...background.baseStats };
  for (const key of STAT_KEYS) stats[key] += bonus[key];
  return stats;
}
