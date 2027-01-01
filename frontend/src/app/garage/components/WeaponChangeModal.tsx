/* frontend/src/app/garage/components/WeaponChangeModal.tsx */
"use client";

import { MobileSuit, Weapon, WeaponListing, Pilot, PlayerWeapon } from "@/types/battle";
import { CloseButton, SciFiButton, SciFiCard, SciFiHeading, SciFiPanel } from "@/components/ui";
import { getRankColor, getWeaponRank } from "@/utils/rankUtils";
import { getWeaponSlotLabel } from "../constants";
import { usesBothHands } from "@/utils/weaponSlots";
import TwoHandedBadge from "./TwoHandedBadge";
import { WEAPON_LABELS } from "@/utils/displayUtils";
import { INLINE_ICON, IconPlayerPlayFilled } from "@/components/icons/TablerIcons";

interface WeaponChangeModalProps {
  selectedMs: MobileSuit;
  selectedWeaponSlot: number;
  weaponListings: WeaponListing[] | undefined;
  pilot: Pilot | undefined;
  ownedMobileSuits: MobileSuit[];
  playerWeapons: PlayerWeapon[] | undefined;
  previewWeaponId: string | null;
  onSetPreviewWeaponId: (id: string | null) => void;
  onEquipWeapon: (weaponId: string) => void;
  onClose: () => void;
}

const RANK_ORDER = ["S", "A", "B", "C", "D", "E"];

function resolveRank(weapon: Weapon, field: "power" | "range" | "accuracy"): string {
  if (field === "power") return weapon.power_rank ?? getWeaponRank("weapon_power", weapon.power);
  if (field === "range") return weapon.range_rank ?? getWeaponRank("weapon_range", weapon.range);
  return weapon.accuracy_rank ?? getWeaponRank("weapon_accuracy", weapon.accuracy);
}

/** ランク比較: 新ランクが上位なら正、下位なら負、同じなら0 */
function rankCompare(currentRank: string, newRank: string): number {
  return RANK_ORDER.indexOf(currentRank) - RANK_ORDER.indexOf(newRank);
}

interface RankDiffBadgeProps {
  currentRank: string | undefined;
  newRank: string;
}

function RankDiffBadge({ currentRank, newRank }: RankDiffBadgeProps) {
  const diff = currentRank ? rankCompare(currentRank, newRank) : 0;
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`font-bold ${getRankColor(newRank)}`}>{newRank}</span>
      {currentRank && diff !== 0 && (
        <span className={`text-xs ${diff > 0 ? "text-green-400" : "text-red-400"}`}>
          ({diff > 0 ? "↑" : "↓"}{currentRank}→{newRank})
        </span>
      )}
    </span>
  );
}

export default function WeaponChangeModal({
  selectedMs,
  selectedWeaponSlot,
  weaponListings,
  pilot,
  ownedMobileSuits,
  playerWeapons,
  previewWeaponId,
  onSetPreviewWeaponId,
  onEquipWeapon,
  onClose,
}: WeaponChangeModalProps) {
  const currentWeapon = selectedMs.weapons?.[selectedWeaponSlot];
  const previewPlayerWeapon = previewWeaponId
    ? playerWeapons?.find((pw) => pw.id === previewWeaponId)
    : null;
  const previewListing = previewPlayerWeapon
    ? weaponListings?.find((wl) => wl.id === previewPlayerWeapon.master_weapon_id) ?? null
    : null;

  const ownedListings = weaponListings?.filter(
    (wl) =>
      pilot?.inventory &&
      pilot.inventory[wl.id] &&
      pilot.inventory[wl.id] > 0 &&
      wl.id !== currentWeapon?.id
  );

  const hasOwnedWeapons =
    pilot?.inventory &&
    weaponListings?.some(
      (w) => pilot.inventory?.[w.id] && pilot.inventory[w.id] > 0
    );

  /**
   * 全機体の装備から weapon_id の装備数を算出する。
   * ただし装備対象スロットに既に同じ武器が入っている場合はカウントから除外する
   * （付け替えのため、そのスロットは "空き" 扱いにする）。
   */
  const calcAvailableCount = (weaponId: string): number => {
    const totalOwned = pilot?.inventory?.[weaponId] || 0;
    const totalEquipped = ownedMobileSuits.reduce((sum, ms) => {
      return sum + (ms.weapons || []).filter((w) => w.id === weaponId).length;
    }, 0);
    // 対象スロットに同じ武器が既にある場合は付け替えなので 1 戻す
    const alreadyInSlot =
      selectedMs.weapons?.[selectedWeaponSlot]?.id === weaponId ? 1 : 0;
    return totalOwned - totalEquipped + alreadyInSlot;
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[70] p-4">
      <SciFiPanel variant="accent" chiseled={true} className="w-full max-w-2xl">
        <div className="p-5 sm:p-8 max-h-[85dvh] flex flex-col">
          <div className="mb-4 flex items-center justify-between gap-3">
            <SciFiHeading level={3} variant="accent">
              武器変更（{getWeaponSlotLabel(selectedWeaponSlot, usesBothHands(selectedMs.weapons))}）
            </SciFiHeading>
            <CloseButton onClick={onClose} className="-my-2 -mr-3" />
          </div>

          {/* Preview — fixed height area to prevent layout shift */}
          <div className="mb-4 p-3 bg-gray-900 rounded border border-green-700 min-h-[80px] flex flex-col justify-center">
            {previewListing ? (() => {
              const pw = previewListing.weapon;
              return (
                <>
                  <p className="text-xs font-bold text-green-400 mb-2">
                    <IconPlayerPlayFilled className={INLINE_ICON} /> {pw.name}
                  </p>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-gray-400">{WEAPON_LABELS.power}:</span>
                      <span className="ml-1">
                        <RankDiffBadge
                          currentRank={currentWeapon ? resolveRank(currentWeapon, "power") : undefined}
                          newRank={resolveRank(pw, "power")}
                        />
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-400">{WEAPON_LABELS.range}:</span>
                      <span className="ml-1">
                        <RankDiffBadge
                          currentRank={currentWeapon ? resolveRank(currentWeapon, "range") : undefined}
                          newRank={resolveRank(pw, "range")}
                        />
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-400">{WEAPON_LABELS.accuracy}:</span>
                      <span className="ml-1">
                        <RankDiffBadge
                          currentRank={currentWeapon ? resolveRank(currentWeapon, "accuracy") : undefined}
                          newRank={resolveRank(pw, "accuracy")}
                        />
                      </span>
                    </div>
                  </div>
                </>
              );
            })() : (
              <p className="text-xs text-gray-500 text-center">
                武器が未選択
              </p>
            )}
          </div>

          {/* Weapon list */}
          <div className="space-y-3 mb-6 overflow-y-auto flex-1">
            {ownedListings?.map((weaponListing) => {
              const weapon = weaponListing.weapon;
              const totalCount = pilot?.inventory?.[weaponListing.id] || 0;
              const availableCount = calcAvailableCount(weaponListing.id);
              const isBeamLvInsufficient =
                weapon.type === "BEAM" &&
                (weapon.required_beam_generator_lv ?? 0) >
                  (selectedMs.beam_generator_lv ?? 0);
              const isWrongSlot = weapon.is_two_handed === true && selectedWeaponSlot !== 0;
              const isDisabled = availableCount <= 0 || isBeamLvInsufficient || isWrongSlot;
              const isSelected =
                previewWeaponId != null &&
                (playerWeapons?.some(
                  (pw) => pw.id === previewWeaponId && pw.master_weapon_id === weaponListing.id
                ) === true);
              return (
                <div key={weaponListing.id}>
                  <SciFiCard
                    variant="accent"
                    className={
                      isDisabled
                        ? "opacity-40 cursor-not-allowed"
                        : isSelected
                        ? "cursor-pointer border-green-400 ring-1 ring-green-400 transition-colors"
                        : "cursor-pointer hover:border-green-400 transition-colors"
                    }
                    onClick={() => {
                      if (isDisabled) return;
                      if (isSelected) {
                        onSetPreviewWeaponId(null);
                      } else {
                        const instance = playerWeapons?.find(
                          (pw) => pw.master_weapon_id === weaponListing.id && pw.equipped_ms_id === null
                        );
                        onSetPreviewWeaponId(instance?.id ?? null);
                      }
                    }}
                  >
                    <div className="p-4">
                      <div className="flex justify-between items-start mb-2">
                        <div>
                          <h4 className="font-bold text-green-300">
                            {weapon.name}
                          </h4>
                          <p className="text-xs text-green-600">
                            利用可能: {availableCount} / 所持: {totalCount}
                          </p>
                          {isBeamLvInsufficient && (
                            <p className="text-xs text-red-400">
                              要ビームジェネレータLv{weapon.required_beam_generator_lv}
                              （自機Lv{selectedMs.beam_generator_lv ?? 0}）
                            </p>
                          )}
                          {isWrongSlot && (
                            <p className="text-xs text-red-400">両手持ちの武器は右腕にだけ装備できます</p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {weapon.is_two_handed && <TwoHandedBadge />}
                          <span
                            className={`px-2 py-1 text-xs font-bold rounded ${
                              weapon.type === "BEAM"
                                ? "bg-blue-500/20 text-blue-400"
                                : "bg-yellow-500/20 text-yellow-400"
                            }`}
                          >
                            {weapon.type || "PHYSICAL"}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div>
                          <span className="text-gray-400">{WEAPON_LABELS.power}:</span>
                          <span className="ml-1">
                            <RankDiffBadge
                              currentRank={currentWeapon ? resolveRank(currentWeapon, "power") : undefined}
                              newRank={resolveRank(weapon, "power")}
                            />
                          </span>
                        </div>
                        <div>
                          <span className="text-gray-400">{WEAPON_LABELS.range}:</span>
                          <span className="ml-1">
                            <RankDiffBadge
                              currentRank={currentWeapon ? resolveRank(currentWeapon, "range") : undefined}
                              newRank={resolveRank(weapon, "range")}
                            />
                          </span>
                        </div>
                        <div>
                          <span className="text-gray-400">{WEAPON_LABELS.accuracy}:</span>
                          <span className="ml-1">
                            <RankDiffBadge
                              currentRank={currentWeapon ? resolveRank(currentWeapon, "accuracy") : undefined}
                              newRank={resolveRank(weapon, "accuracy")}
                            />
                          </span>
                        </div>
                      </div>
                    </div>
                  </SciFiCard>
                </div>
              );
            })}

            {!hasOwnedWeapons && (
              <div className="text-center py-8 text-gray-400">
                <p>所持している武器がありません</p>
                <p className="text-sm mt-2">
                  ショップで武器を購入してください
                </p>
              </div>
            )}
          </div>

          <SciFiButton
            onClick={() => {
              if (previewWeaponId) {
                onEquipWeapon(previewWeaponId);
              }
            }}
            variant="accent"
            size="md"
            className="w-full shrink-0"
            disabled={!previewWeaponId}
          >
            装備する
          </SciFiButton>
        </div>
      </SciFiPanel>
    </div>
  );
}

