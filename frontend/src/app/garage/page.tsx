/* frontend/src/app/garage/page.tsx */
"use client";

import Link from "next/link";
import Scene from "@/components/scene/Scene";
import { MobileSuitSilhouette } from "@/components/silhouette/Silhouette";
import { HelpButton } from "@/components/ui";
import { GASTON_BECK } from "@/data/mechanics";
import { createArsenalMessage, createHangarMessage } from "@/utils/garageBriefing";
import { useGarageEditor } from "./hooks/useGarageEditor";
import EnteredTag from "./components/EnteredTag";
import GarageHelp from "./components/GarageHelp";
import MobileSuitList from "./components/MobileSuitList";
import WeaponInventoryList from "./components/WeaponInventoryList";
import CustomizationModal from "./components/CustomizationModal";
import WeaponChangeModal from "./components/WeaponChangeModal";

const TABS = [
  { key: "MOBILE_SUITS", label: "機体" },
  { key: "WEAPONS", label: "武器" },
] as const;

const PRIMARY_CLASS =
  "flex items-center justify-center w-full h-[56px] text-lg font-bold transition-colors bg-[#00ff41] text-black hover:bg-[#00cc33] sf-glow-green";

/** 格納庫。整備長が機体と武器の状況を伝え、整備する機体を選ぶ */
export default function GaragePage() {
  const {
    mobileSuits,
    garageState,
    enteredMsId,
    pilot,
    weaponListings,
    playerWeapons,
    selectedMs,
    showCustomizationModal,
    isSaving,
    successMessage,
    showWeaponModal,
    selectedWeaponSlot,
    previewWeaponId,
    formData,
    activeTab,
    setFocusedMsId,
    setFormData,
    setPreviewWeaponId,
    setActiveTab,
    reloadMobileSuits,
    handleSelectMs,
    handleCloseCustomizationModal,
    handleUpgraded,
    handleSubmit,
    handleOpenWeaponModal,
    handleCloseWeaponModal,
    handleEquipWeapon,
    handleNavigateToEquippedMs,
    handleEquipFromInventory,
    handleWeaponUpgraded,
  } = useGarageEditor();

  const focusedMs = garageState.kind === "READY" ? garageState.mobileSuit : null;
  // 機体を取得できていない間は、武器のタブでもその状況を伝える
  const isArsenal = activeTab === "WEAPONS" && (garageState.kind === "READY" || garageState.kind === "NO_SUIT");

  return (
    <>
      <Scene
        placeIds={["HANGAR"]}
        speaker={GASTON_BECK}
        message={
          isArsenal ? createArsenalMessage(GASTON_BECK, playerWeapons) : createHangarMessage(GASTON_BECK, garageState)
        }
        isCompact={isArsenal}
        placeInfo={
          <>
            <h1 className="sr-only">ガレージ</h1>
            <div className="inline-flex border-2 border-[#00ff41]/25 bg-[#050505]/75">
              {TABS.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={activeTab === key}
                  onClick={() => setActiveTab(key)}
                  className={`h-10 px-5 text-sm font-bold transition-colors ${
                    activeTab === key ? "bg-[#00ff41] text-black" : "text-[#00ff41]/60 hover:text-[#00ff41]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {!isArsenal && focusedMs && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 className="text-[21px] md:text-3xl leading-tight font-bold text-[#00f0ff]">{focusedMs.name}</h2>
                {focusedMs.id === enteredMsId && <EnteredTag className="text-xs" />}
              </div>
            )}
          </>
        }
        corner={
          <HelpButton title="ガレージの使い方">
            <GarageHelp />
          </HelpButton>
        }
        subject={
          focusedMs && (
            <MobileSuitSilhouette
              name={focusedMs.name}
              masterMobileSuitId={focusedMs.master_mobile_suit_id}
              weapons={focusedMs.weapons}
              missingParts={focusedMs.missing_parts}
              isLarge
              className="h-full"
            />
          )
        }
      >
        {isArsenal && (
          <div className="max-w-3xl mx-auto w-full flex flex-col flex-1 min-h-0">
            <WeaponInventoryList
              mobileSuits={mobileSuits}
              isBusy={isSaving}
              pilot={pilot}
              onNavigateToEquippedMs={handleNavigateToEquippedMs}
              onEquip={handleEquipFromInventory}
              onWeaponUpgraded={handleWeaponUpgraded}
            />
          </div>
        )}
        {!isArsenal && garageState.kind === "NO_SUIT" && (
          <Link href="/shop" className={PRIMARY_CLASS}>
            ショップへ
          </Link>
        )}
        {garageState.kind === "UNAVAILABLE" && (
          <button type="button" onClick={reloadMobileSuits} className={PRIMARY_CLASS}>
            もう一度読み込む
          </button>
        )}
        {!isArsenal && focusedMs && (
          <div className="space-y-3">
            <MobileSuitList
              mobileSuits={mobileSuits ?? []}
              selectedId={focusedMs.id}
              enteredId={enteredMsId}
              onSelect={setFocusedMsId}
            />
            <button type="button" onClick={() => handleSelectMs(focusedMs)} className={PRIMARY_CLASS}>
              整備する
            </button>
          </div>
        )}
      </Scene>

      {/* Customization Modal */}
      {showCustomizationModal && selectedMs && (
        <CustomizationModal
          mobileSuit={selectedMs}
          pilot={pilot}
          formData={formData}
          isSaving={isSaving}
          successMessage={successMessage}
          onFormDataChange={setFormData}
          onSubmit={handleSubmit}
          onOpenWeaponModal={handleOpenWeaponModal}
          onUpgraded={handleUpgraded}
          onClose={handleCloseCustomizationModal}
        />
      )}

      {/* Weapon Change Modal */}
      {showWeaponModal && selectedMs && (
        <WeaponChangeModal
          selectedMs={selectedMs}
          selectedWeaponSlot={selectedWeaponSlot}
          weaponListings={weaponListings}
          pilot={pilot}
          ownedMobileSuits={mobileSuits || []}
          playerWeapons={playerWeapons}
          previewWeaponId={previewWeaponId}
          onSetPreviewWeaponId={setPreviewWeaponId}
          onEquipWeapon={handleEquipWeapon}
          onClose={handleCloseWeaponModal}
        />
      )}
    </>
  );
}
