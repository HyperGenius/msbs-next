/* frontend/src/components/scene/backdrops.ts */

import type { ComponentType } from "react";
import type { ImageAsset } from "@/types/imageAsset";
import DefaultBackdrop from "./DefaultBackdrop";
import SpaceBackdrop from "./SpaceBackdrop";

/** 画像の背景。`phone` は画面の幅が 768px 未満のときに使う。無ければ `pc` を使う */
export interface BackdropImage {
  pc: ImageAsset;
  phone?: ImageAsset;
}

/** 画像か、絵を描く部品 */
export type Backdrop = BackdropImage | ComponentType;

/**
 * 背景の登録。キーは戦域 ID・環境 ID・場所の ID のどれか。
 * 専用の絵を足すときは、ここに1件足す。使う側のコードは変えない。
 */
export const BACKDROPS: Record<string, Backdrop> = {
  SPACE: SpaceBackdrop,
  HANGAR: {
    pc: { src: "/backdrops/hangar-pc.webp", width: 1800, height: 1050 },
    phone: { src: "/backdrops/hangar-phone.webp", width: 780, height: 1572 },
  },
};

/**
 * 背景を選ぶ。細かい場所から順に渡す（例: 戦域 ID、環境 ID）。
 * どれも登録が無ければ、共通の背景にする。
 */
export function resolveBackdrop(
  placeIds: readonly (string | null | undefined)[],
  backdrops: Record<string, Backdrop> = BACKDROPS,
): Backdrop {
  const found = placeIds.find((id) => id != null && Object.hasOwn(backdrops, id));
  return found == null ? DefaultBackdrop : backdrops[found];
}
