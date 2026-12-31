import type { Faction } from "@/app/onboarding/_types";

/** 勢力ごとの初期配備機体名 */
export const FACTION_UNIT_NAME: Record<Faction, string> = {
  FEDERATION: "RGM-79T GM Trainer",
  ZEON: "MS-06T Zaku II Trainer",
};

/** フェーズインジケーターに表示するフェーズ名 */
export const PHASE_LABELS = [
  "勢力",
  "連絡先",
  "認証",
  "パイロット",
  "確認",
  "入隊許可",
];

/** ウィザードのフェーズ番号（1〜6） */
export type WizardPhase = 1 | 2 | 3 | 4 | 5 | 6;

/** UIテーマバリアント（勢力に対応: ZEON=secondary, FEDERATION=accent） */
export type ThemeVariant = "secondary" | "accent";

/** テーマバリアントに対応する説明テキストの色クラスを返す */
export function themeTextClass(v: ThemeVariant): string {
  return v === "accent" ? "text-[#00f0ff]/70" : "text-[#ffb000]/70";
}

/** テーマバリアントに対応するラベルテキストの色クラスを返す */
export function themeLabelClass(v: ThemeVariant): string {
  return v === "accent" ? "text-[#00f0ff]/80" : "text-[#ffb000]/80";
}

/** テーマバリアントに対応するボーダー＋背景クラスを返す */
export function themeBorderBgClass(v: ThemeVariant): string {
  return v === "accent"
    ? "border-[#00f0ff]/40 bg-[#00f0ff]/5"
    : "border-[#ffb000]/40 bg-[#ffb000]/5";
}
