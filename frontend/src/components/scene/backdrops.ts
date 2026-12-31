/* frontend/src/components/scene/backdrops.ts */

import type { ComponentType } from "react";
import DefaultBackdrop from "./DefaultBackdrop";
import HangarBackdrop from "./HangarBackdrop";
import SpaceBackdrop from "./SpaceBackdrop";

/**
 * 背景の登録。キーは戦域 ID・環境 ID・場所の ID のどれか。
 * 専用の絵を足すときは、ここに1件足す。使う側のコードは変えない。
 */
export const BACKDROPS: Record<string, ComponentType> = {
  SPACE: SpaceBackdrop,
  HANGAR: HangarBackdrop,
};

/**
 * 背景を選ぶ。細かい場所から順に渡す（例: 戦域 ID、環境 ID）。
 * どれも登録が無ければ、共通の背景にする。
 */
export function resolveBackdrop(
  placeIds: readonly (string | null | undefined)[],
  backdrops: Record<string, ComponentType> = BACKDROPS,
): ComponentType {
  const found = placeIds.find((id) => id != null && Object.hasOwn(backdrops, id));
  return found == null ? DefaultBackdrop : backdrops[found];
}
