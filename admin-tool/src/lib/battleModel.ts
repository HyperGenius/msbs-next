import { WeaponSpec } from "@/types/weapon";

// 正本は frontend/src/components/BattleViewer/models/ の index.ts と gear.ts。
// admin-tool からは import できないため写しを持つ。ずれは battleModel.test.ts で検出する。

/** 3D モデルを登録済みの機体マスターの ID。 */
export const MODELED_MOBILE_SUIT_IDS: ReadonlySet<string> = new Set([
  "gundam",
  "gm",
  "gm_trainer",
  "gm_sniper_custom",
  "zaku_ii",
  "zaku_ii_trainer",
  "gouf",
  "dom",
  "gelgoog",
  "rick_dom",
  "acguy",
  "z_gok",
  "gyan",
]);

/** 3D の形が決まる武器名。 */
export const MODELED_WEAPON_NAME_PATTERNS: readonly RegExp[] = [
  /hawk|\baxe|ホーク|アックス/i,
  /\brod\b|whip|ロッド|ウィップ/i,
  /saber|sword|blade|knife|naginata|サーベル|ソード|ブレード|ナイフ|ナギナタ|剣/i,
  /bazooka|cannon|launcher|バズーカ|バズ|キャノン|ランチャー|砲/i,
  /spray|pistol|スプレー|ピストル/i,
  /machine ?gun|gatling|マシンガン|ガトリング/i,
  /snip(?:er|ing)|スナイパー|狙撃/i,
  /rifle|ライフル/i,
];

/** 3D モデルが無い機体に出す説明を返す。モデルがあれば null。 */
export function getMissingMobileSuitModelNote(masterId: string): string | null {
  if (MODELED_MOBILE_SUIT_IDS.has(masterId)) return null;
  return "3Dモデルなし（バトルビューアでは既定の人型で表示）";
}

/** 専用の形が無い武器に出す説明を返す。形があれば null。 */
export function getMissingWeaponModelNote(
  name: string,
  spec: Pick<WeaponSpec, "is_melee" | "weapon_type">
): string | null {
  if (MODELED_WEAPON_NAME_PATTERNS.some((pattern) => pattern.test(name))) return null;
  const fallback = spec.is_melee || spec.weapon_type === "MELEE" ? "剣" : "ライフル";
  return `3Dモデルなし（バトルビューアでは${fallback}の形で表示）`;
}
