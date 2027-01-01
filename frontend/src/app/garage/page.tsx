/* frontend/src/app/garage/page.tsx */
"use client";

import Link from "next/link";
import Scene from "@/components/scene/Scene";
import { MobileSuitSilhouette } from "@/components/silhouette/Silhouette";
import { HelpButton } from "@/components/ui";
import { GASTON_BECK } from "@/data/mechanics";
import { createArsenalMessage, createHangarMessage } from "@/utils/garageBriefing";
import { type MaintenanceKind, useGarageEditor } from "./hooks/useGarageEditor";
import EnteredTag from "./components/EnteredTag";
import GarageHelp from "./components/GarageHelp";
import MobileSuitList from "./components/MobileSuitList";
import WeaponInventoryList from "./components/WeaponInventoryList";
import LoadoutManager from "./components/LoadoutManager";
import MaintenanceModal from "./components/MaintenanceModal";
import SuitDetails from "./components/SuitDetails";
import SuitUpgradePanel from "./components/SuitUpgradePanel";
import TacticsForm from "./components/TacticsForm";
import TerrainGrades from "./components/TerrainGrades";
import WeaponChangeModal from "./components/WeaponChangeModal";

const TABS = [
  { key: "MOBILE_SUITS", label: "機体" },
  { key: "WEAPONS", label: "武器" },
] as const;

/** 格納庫から選ぶ整備。確定のしかたが違うので、モーダルを分ける */
const MAINTENANCE_ACTIONS = ["UPGRADE", "LOADOUT", "TACTICS"] as const;

const MAINTENANCE_TITLES: Record<MaintenanceKind, string> = {
  UPGRADE: "改造",
  LOADOUT: "武装",
  TACTICS: "戦術",
  DETAILS: "詳細",
};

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
    maintenance,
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
    handleOpenMaintenance,
    handleCloseMaintenance,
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
              <div className="mt-1 md:mt-2 flex flex-wrap items-center gap-x-3">
                <h2 className="text-[21px] md:text-3xl leading-tight font-bold text-[#00f0ff]">{focusedMs.name}</h2>
                {focusedMs.id === enteredMsId && <EnteredTag className="text-xs" />}
                <button
                  type="button"
                  onClick={() => handleOpenMaintenance(focusedMs, "DETAILS")}
                  className="group flex items-center"
                >
                  <span className="px-2.5 py-0.5 text-[13px] border border-[#00f0ff]/60 bg-[#050505]/70 text-[#00f0ff] group-hover:bg-[#00f0ff]/20 transition-colors">
                    詳細
                  </span>
                </button>
                <div className="w-full">
                  <TerrainGrades mobileSuit={focusedMs} />
                </div>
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
            <div className="grid grid-cols-3 gap-2">
              {MAINTENANCE_ACTIONS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => handleOpenMaintenance(focusedMs, kind)}
                  className={PRIMARY_CLASS}
                >
                  {MAINTENANCE_TITLES[kind]}
                </button>
              ))}
            </div>
          </div>
        )}
      </Scene>

      {maintenance && selectedMs && (
        <MaintenanceModal
          title={MAINTENANCE_TITLES[maintenance]}
          suitName={selectedMs.name}
          maxWidthClass={maintenance === "DETAILS" ? "max-w-md" : undefined}
          // 390×664 の画面で、改造の10項目と確定ボタンをスクロールせずに収める
          maxHeightClass={maintenance === "UPGRADE" ? "max-h-[90dvh]" : undefined}
          // 武器変更モーダルを重ねている間は、Esc で下の「武装」だけが閉じないようにする
          onClose={showWeaponModal ? handleCloseWeaponModal : handleCloseMaintenance}
        >
          {maintenance === "UPGRADE" && (
            <SuitUpgradePanel mobileSuit={selectedMs} pilot={pilot} onUpgraded={handleUpgraded} />
          )}
          {maintenance === "LOADOUT" && (
            <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-6">
              <LoadoutManager selectedMs={selectedMs} onOpenWeaponModal={handleOpenWeaponModal} />
            </div>
          )}
          {maintenance === "TACTICS" && (
            <TacticsForm
              tactics={formData.tactics}
              isSaving={isSaving}
              successMessage={successMessage}
              onChange={(tactics) => setFormData({ ...formData, tactics })}
              onSubmit={handleSubmit}
            />
          )}
          {maintenance === "DETAILS" && <SuitDetails mobileSuit={selectedMs} />}
        </MaintenanceModal>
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
