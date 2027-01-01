/* frontend/src/utils/garageBriefing.ts */

import { getWeaponSlots } from "@/app/garage/constants";
import { usesBothHands } from "@/utils/weaponSlots";
import type { MobileSuit, PlayerWeapon } from "@/types/battle";
import type { Mechanic, MechanicLineKey, MechanicLineValues } from "@/types/mechanic";
import { fillLine } from "@/utils/operatorReport";

/** ガレージの状態。セリフと、次に押すボタンを決める */
export type GarageState<Suit extends MobileSuit = MobileSuit> =
  | { kind: "CHECKING" }
  /** 機体の取得に失敗した */
  | { kind: "UNAVAILABLE" }
  | { kind: "NO_SUIT" }
  /** 主役の機体を見せている */
  | { kind: "READY"; mobileSuit: Suit; isEntered: boolean };

interface GarageInput<Suit extends MobileSuit> {
  /** 機体か出撃の登録状況を取得している */
  isLoading: boolean;
  /** 機体の一覧。取得できていなければ undefined */
  mobileSuits?: Suit[];
  /** プレイヤーが選んだ機体。選ぶ前は null */
  focusedId: string | null;
  /** 出撃を登録した機体。登録していなければ null */
  enteredId: string | null;
}

/** ガレージの状態を決める。機体を選ぶ前は、出撃を登録した機体、無ければ先頭の機体を主役にする */
export function getGarageState<Suit extends MobileSuit>({
  isLoading,
  mobileSuits,
  focusedId,
  enteredId,
}: GarageInput<Suit>): GarageState<Suit> {
  if (isLoading) return { kind: "CHECKING" };
  if (!mobileSuits) return { kind: "UNAVAILABLE" };
  const find = (id: string | null) => mobileSuits.find((suit) => suit.id === id);
  const mobileSuit = find(focusedId) ?? find(enteredId) ?? mobileSuits[0];
  if (!mobileSuit) return { kind: "NO_SUIT" };
  return { kind: "READY", mobileSuit, isEntered: mobileSuit.id === enteredId };
}

function tell<K extends MechanicLineKey>(mechanic: Mechanic, key: K, values: MechanicLineValues<K>): string {
  return fillLine(mechanic.lines[key], values);
}

/** 格納庫でのセリフを作る。登録後の整備が反映されないことは、武器の空きより先に伝える */
export function createHangarMessage(mechanic: Mechanic, state: GarageState): string {
  switch (state.kind) {
    case "CHECKING":
      return tell(mechanic, "HANGAR_CHECKING", {});
    case "UNAVAILABLE":
      return tell(mechanic, "HANGAR_UNAVAILABLE", {});
    case "NO_SUIT":
      return tell(mechanic, "HANGAR_NO_SUIT", {});
    case "READY": {
      const { mobileSuit, isEntered } = state;
      const suit = mobileSuit.name;
      if (isEntered) return tell(mechanic, "HANGAR_ENTERED", { suit });
      const emptySlot = getWeaponSlots(mobileSuit.weapon_slot_count, usesBothHands(mobileSuit.weapons)).find(
        ({ index }) => !mobileSuit.weapons?.[index],
      );
      if (emptySlot) return tell(mechanic, "HANGAR_EMPTY_SLOT", { suit, slot: emptySlot.labelJa });
      return tell(mechanic, "HANGAR_READY", { suit });
    }
  }
}

/** 武器の一覧でのセリフを作る。所持武器を取得できていなければ、数には触れない */
export function createArsenalMessage(mechanic: Mechanic, playerWeapons: PlayerWeapon[] | undefined): string {
  if (!playerWeapons) return tell(mechanic, "ARSENAL_DEFAULT", {});
  if (playerWeapons.length === 0) return tell(mechanic, "ARSENAL_EMPTY", {});
  const count = playerWeapons.filter((weapon) => weapon.equipped_ms_id === null).length;
  return count > 0 ? tell(mechanic, "ARSENAL_UNUSED", { count }) : tell(mechanic, "ARSENAL_ALL_EQUIPPED", {});
}
