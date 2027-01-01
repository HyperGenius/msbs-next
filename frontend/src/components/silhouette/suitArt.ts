/* frontend/src/components/silhouette/suitArt.ts */

import type { GearId } from "@/components/BattleViewer/models/gear";
import type { ShapePart } from "@/components/BattleViewer/models/types";
import type { ImageAsset } from "@/types/imageAsset";
import { BAZOOKA_DETAIL, GUNDAM_DETAIL, GUNDAM_SHIELD_DETAIL, RIFLE_DETAIL } from "./gundamDetail";

/** 機体の配色。 */
export interface SuitPalette {
  /** 手足と頭。 */
  main: string;
  /** 胴と背中。 */
  sub: string;
  /** 盾や足先の差し色。 */
  accent: string;
  /** 角や排気口など、小さい飾り。 */
  trim: string;
  /** 目とバイザー。 */
  sensor: string;
  joint: string;
  dark: string;
}

/** 配色の役割を持つパーツ。省略した役割は、明るさ（`tone`）と部位から決まる。 */
export type ArtPart = ShapePart & { part?: string; role?: keyof SuitPalette };

/** 機体の見た目。 */
export interface SuitArt {
  palette: SuitPalette;
  /** 細部まで作った形。無ければ、バトルビューアと同じ形を使う。 */
  parts?: readonly ArtPart[];
  /** 完成した絵。形より優先する。装備中の武器と失った部位は、絵に反映されない。 */
  image?: ImageAsset;
}

const COMMON = { trim: "#f2b632", joint: "#5b6b73", dark: "#1b262b" };
const FEDERATION = { ...COMMON, sensor: "#9dfbff" };
const ZEON = { ...COMMON, sensor: "#ff6f9c" };

export const DEFAULT_SUIT_ART: SuitArt = {
  palette: { ...FEDERATION, main: "#9fb0b4", sub: "#5d7178", accent: "#5d7178" },
};

/** 機体マスターの ID → 見た目。機体の絵は、ここを変えて差し替える。 */
export const SUIT_ART: Record<string, SuitArt> = {
  gundam: {
    palette: { ...FEDERATION, main: "#e3e9e4", sub: "#2b5f9e", accent: "#d1452f" },
    parts: GUNDAM_DETAIL,
  },
  gm: { palette: { ...FEDERATION, main: "#e3e9e4", sub: "#c8402f", accent: "#c8402f" } },
  gm_trainer: { palette: { ...FEDERATION, main: "#e3e9e4", sub: "#e07a2b", accent: "#e07a2b" } },
  gm_sniper_custom: { palette: { ...FEDERATION, main: "#dfe6df", sub: "#4f8a80", accent: "#4f8a80" } },
  zaku_ii: { palette: { ...ZEON, main: "#7f9f52", sub: "#4a6b3d", accent: "#4a6b3d" } },
  zaku_ii_trainer: { palette: { ...ZEON, main: "#d9a23b", sub: "#8a6230", accent: "#8a6230" } },
  gouf: { palette: { ...ZEON, main: "#4f8ccb", sub: "#2c5384", accent: "#2c5384" } },
  dom: { palette: { ...ZEON, main: "#7a6a9c", sub: "#433d5c", accent: "#433d5c" } },
  rick_dom: { palette: { ...ZEON, main: "#8a6a94", sub: "#4c3a58", accent: "#4c3a58" } },
  gelgoog: { palette: { ...ZEON, main: "#a3adb0", sub: "#557a5c", accent: "#557a5c" } },
  acguy: { palette: { ...ZEON, main: "#a06c48", sub: "#6d4630", accent: "#6d4630" } },
  z_gok: { palette: { ...ZEON, main: "#6ea3bd", sub: "#3f6c86", accent: "#3f6c86" } },
  gyan: { palette: { ...ZEON, main: "#a9aecb", sub: "#62688f", accent: "#62688f" } },
};

/** 武器と盾の細部。無いものは、バトルビューアと同じ形を使う。 */
export const GEAR_ART: Partial<Record<GearId, readonly ArtPart[]>> = {
  rifle: RIFLE_DETAIL,
  bazooka: BAZOOKA_DETAIL,
  gundamShield: GUNDAM_SHIELD_DETAIL,
};

export function getSuitArt(masterId: string | undefined): SuitArt {
  return masterId && Object.hasOwn(SUIT_ART, masterId) ? SUIT_ART[masterId] : DEFAULT_SUIT_ART;
}
