/* frontend/src/app/garage/components/LoadoutManager.tsx */
"use client";

import { MobileSuit } from "@/types/battle";
import { getWeaponSlots } from "../constants";
import { SciFiButton } from "@/components/ui";
import { WeaponSilhouette } from "@/components/silhouette/Silhouette";
import { usesBothHands } from "@/utils/weaponSlots";
import TwoHandedBadge from "./TwoHandedBadge";
import { getRankColor, getWeaponRank } from "@/utils/rankUtils";

interface LoadoutManagerProps {
  selectedMs: MobileSuit;
  onOpenWeaponModal: (slotIndex: number) => void;
}

export default function LoadoutManager({
  selectedMs,
  onOpenWeaponModal,
}: LoadoutManagerProps) {
  const weaponSlots = getWeaponSlots(selectedMs.weapon_slot_count, usesBothHands(selectedMs.weapons));
  return (
    <div className="p-3 bg-gray-900 rounded border border-green-800">
      <div className="space-y-3">
        {weaponSlots.map((slot) => {
          const equippedWeapon = selectedMs.weapons?.[slot.index];
          return (
            <div key={slot.index} className="p-2 bg-gray-800 rounded">
              <div className="flex items-center gap-2 mb-2">
                <div>
                  <span className="text-xs font-bold text-green-400 uppercase">
                    [{slot.label}]
                  </span>
                  <span className="ml-2 text-xs text-gray-400">
                    {slot.labelJa}
                  </span>
                </div>
                {equippedWeapon && (
                  <WeaponSilhouette weapon={equippedWeapon} className="ml-auto h-11 w-24 sm:w-32" />
                )}
                <SciFiButton
                  variant="primary"
                  size="sm"
                  className={`shrink-0 ${equippedWeapon ? "" : "ml-auto"}`}
                  onClick={() => onOpenWeaponModal(slot.index)}
                >
                  変更
                </SciFiButton>
              </div>
              {equippedWeapon ? (
                <div className="text-xs space-y-1">
                  <div className="font-bold text-green-300">
                    {equippedWeapon.name}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <span
                        className={`px-1 py-0.5 text-xs font-bold rounded ${
                          equippedWeapon.type === "BEAM"
                            ? "bg-blue-500/20 text-blue-400"
                            : "bg-yellow-500/20 text-yellow-400"
                        }`}
                      >
                        {equippedWeapon.type || "PHYSICAL"}
                      </span>
                      {equippedWeapon.is_two_handed && (
                        <span className="ml-1.5">
                          <TwoHandedBadge />
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="text-gray-400">威力:</span>
                      <span className={`ml-1 font-bold ${getRankColor(equippedWeapon.power_rank ?? getWeaponRank("weapon_power", equippedWeapon.power))}`}>
                        {equippedWeapon.power_rank ?? getWeaponRank("weapon_power", equippedWeapon.power)}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-400">射程:</span>
                      <span className={`ml-1 font-bold ${getRankColor(equippedWeapon.range_rank ?? getWeaponRank("weapon_range", equippedWeapon.range))}`}>
                        {equippedWeapon.range_rank ?? getWeaponRank("weapon_range", equippedWeapon.range)}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-400">命中:</span>
                      <span className={`ml-1 font-bold ${getRankColor(equippedWeapon.accuracy_rank ?? getWeaponRank("weapon_accuracy", equippedWeapon.accuracy))}`}>
                        {equippedWeapon.accuracy_rank ?? getWeaponRank("weapon_accuracy", equippedWeapon.accuracy)}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-400">弾数:</span>
                      <span className="ml-1 font-bold text-orange-400">
                        {equippedWeapon.max_ammo != null
                          ? equippedWeapon.max_ammo
                          : "∞"}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-gray-500 py-2 text-center">
                  — 未装備 —
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
