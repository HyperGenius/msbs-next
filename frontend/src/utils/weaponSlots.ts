/* frontend/src/utils/weaponSlots.ts */

import type { Weapon } from "@/types/battle";

/** 右腕の武器を両手で持つか。左手がふさがり、2番目以降のスロットはすべてラックになる。 */
export function usesBothHands(weapons: readonly Pick<Weapon, "is_two_handed">[] | undefined): boolean {
  return weapons?.[0]?.is_two_handed ?? false;
}
