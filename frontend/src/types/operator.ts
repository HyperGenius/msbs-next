/* frontend/src/types/operator.ts */

/**
 * セリフごとの、テンプレートで使える差し込み欄。
 * セリフの種類を増やすときは、ここに足す。足りないセリフと値は型エラーになる。
 */
export const LINE_PLACEHOLDERS = {
  SUMMARY_WIN: ["kills"],
  SUMMARY_WIN_NO_KILLS: [],
  SUMMARY_LOSE: ["kills"],
  SUMMARY_LOSE_NO_KILLS: [],
  SUMMARY_DRAW: [],
  ENDING_SURVIVED: [],
  ENDING_WITHDRAWN: [],
  ENDING_SUCCESS: [],
  ENDING_SUCCESS_DESTROYED: [],
  ENDING_FAILURE: [],
  ENDING_FAILURE_DESTROYED: [],
  DEBRIEFING_OPENING: [],
  DEBRIEFING_NO_FINDINGS: [],
  RANGE_TOO_FAR: ["weapon", "distance_m"],
  RANGE_TOO_CLOSE: ["weapon", "distance_m"],
  RANGE_STRENGTH: ["weapon"],
  EN_SHORTAGE: ["count"],
  OUT_OF_AMMO: ["count"],
  WEAPON_SWITCH: ["count"],
  DAMAGE_TYPE_IMPROVEMENT: ["damage_type"],
  DAMAGE_TYPE_STRENGTH: ["damage_type"],
  TERRAIN_IMPROVEMENT: ["terrain_grade"],
  RANGED_PENALTY: ["penalty_percent"],
  TERRAIN_AND_RANGED_PENALTY: ["terrain_grade", "penalty_percent"],
  TERRAIN_STRENGTH: ["terrain_grade"],
} as const satisfies Record<string, readonly string[]>;

export type OperatorLineKey = keyof typeof LINE_PLACEHOLDERS;

/** 差し込み欄に入れる値 */
export type OperatorLineValues<K extends OperatorLineKey> = Record<
  (typeof LINE_PLACEHOLDERS)[K][number],
  string | number
>;

/** オペレーターの定義。DB などに移せるよう、JSON にできる値だけを持つ */
export interface Operator {
  id: string;
  name: string;
  /** 線画のアイコン */
  icon: {
    viewBox: string;
    paths: { d: string; filled?: boolean }[];
  };
  /** `{distance_m}` のような差し込み欄を持つテンプレート。使える欄は LINE_PLACEHOLDERS */
  lines: Record<OperatorLineKey, string>;
}
