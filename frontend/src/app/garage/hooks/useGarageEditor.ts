/* frontend/src/app/garage/hooks/useGarageEditor.ts */
"use client";

import { useState } from "react";
import {
  useMobileSuits,
  useEntryStatus,
  updateMobileSuit,
  usePilot,
  useWeaponListings,
  equipWeapon,
} from "@/services/api";
import { usePlayerWeapons } from "@/hooks/usePlayerWeapons";
import { MobileSuit } from "@/types/battle";
import { getGarageState } from "@/utils/garageBriefing";
import { EnrichedMobileSuit, enrichMobileSuit } from "@/utils/rankUtils";

/** 機体の整備で開くモーダル */
export type MaintenanceKind = "UPGRADE" | "LOADOUT" | "TACTICS" | "DETAILS";

/**
 * ガレージ編集画面の状態管理・API呼び出しをまとめたカスタムフック
 */
export function useGarageEditor() {
  const { mobileSuits, isLoading, isError, mutate } = useMobileSuits();
  const { entryStatus, isLoading: isEntryLoading, isError: isEntryError } = useEntryStatus();
  const { pilot, mutate: mutatePilot } = usePilot();
  const { weaponListings } = useWeaponListings();
  const { playerWeapons, mutate: mutatePlayerWeapons } = usePlayerWeapons();

  const [selectedMs, setSelectedMs] = useState<EnrichedMobileSuit | null>(null);
  // 格納庫で主役にしている機体（null ならまだ選んでいない）
  const [focusedMsId, setFocusedMsId] = useState<string | null>(null);
  // 開いている整備のモーダル（null なら閉じている）
  const [maintenance, setMaintenance] = useState<MaintenanceKind | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showWeaponModal, setShowWeaponModal] = useState(false);
  const [selectedWeaponSlot, setSelectedWeaponSlot] = useState(0);
  const [previewWeaponId, setPreviewWeaponId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"MOBILE_SUITS" | "WEAPONS">(
    "MOBILE_SUITS"
  );

  const [formData, setFormData] = useState({
    name: "",
    max_hp: 0,
    armor: 0,
    mobility: 0,
    tactics: {
      priority: "CLOSEST" as
        | "CLOSEST"
        | "WEAKEST"
        | "RANDOM"
        | "STRONGEST"
        | "THREAT"
        | "SUPPORT"
        | "PROTECT",
      range: "BALANCED" as "MELEE" | "RANGED" | "BALANCED" | "FLEE",
      weapon_switch_policy: "BALANCED" as
        | "NEVER"
        | "RACK_ONLY"
        | "BALANCED"
        | "AGGRESSIVE",
    },
  });

  // 整備のモーダルを開く
  const handleOpenMaintenance = (ms: EnrichedMobileSuit, kind: MaintenanceKind) => {
    setSelectedMs(ms);
    setFocusedMsId(ms.id);
    setFormData({
      name: ms.name,
      max_hp: ms.max_hp,
      armor: ms.armor,
      mobility: ms.mobility,
      // 既存の tactics キーを保持しつつ、既知キーだけデフォルト補完する
      // （将来 tactics に追加されるキーをここで黙って消さないため）
      tactics: {
        ...ms.tactics,
        priority: ms.tactics?.priority ?? "CLOSEST",
        range: ms.tactics?.range ?? "BALANCED",
        weapon_switch_policy: ms.tactics?.weapon_switch_policy ?? "BALANCED",
      },
    });
    setSuccessMessage(null);
    setMaintenance(kind);
  };

  // 整備のモーダルを閉じる
  const handleCloseMaintenance = () => {
    setMaintenance(null);
    setSuccessMessage(null);
  };

  // Engineering強化完了時の処理
  const handleUpgraded = (updatedMs: MobileSuit) => {
    setSelectedMs(enrichMobileSuit(updatedMs));
    mutate();
    mutatePilot();
  };

  // フォーム送信処理
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMs) return;

    setIsSaving(true);
    setSuccessMessage(null);

    try {
      const updatedData = await updateMobileSuit(selectedMs.id, formData);
      setSuccessMessage("機体データを更新しました");
      mutate();
      setSelectedMs(enrichMobileSuit(updatedData));
    } catch (error) {
      console.error("Update error:", error);
      alert("更新に失敗しました。");
    } finally {
      setIsSaving(false);
    }
  };

  // 武器変更モーダルを開く
  const handleOpenWeaponModal = (slotIndex: number) => {
    setSelectedWeaponSlot(slotIndex);
    setPreviewWeaponId(null);
    setShowWeaponModal(true);
  };

  // 武器変更モーダルを閉じる
  const handleCloseWeaponModal = () => {
    setShowWeaponModal(false);
    setPreviewWeaponId(null);
  };

  // 武器を装備
  const handleEquipWeapon = async (playerWeaponId: string) => {
    if (!selectedMs) return;

    setIsSaving(true);
    try {
      const updatedMs = await equipWeapon(selectedMs.id, {
        player_weapon_id: playerWeaponId,
        slot_index: selectedWeaponSlot,
      });
      setSuccessMessage("武器を装備しました");
      setShowWeaponModal(false);
      setPreviewWeaponId(null);
      mutate();
      mutatePlayerWeapons();
      setSelectedMs(enrichMobileSuit(updatedMs));
    } catch (error) {
      console.error("Equip error:", error);
      alert(
        error instanceof Error ? error.message : "武器の装備に失敗しました"
      );
    } finally {
      setIsSaving(false);
    }
  };

  // 所持武器一覧の「装備しているMSへ移動」操作: 対象機体の「武装」を開く
  // （どのスロットを操作するかはユーザー自身に選ばせるため、武器変更モーダルまでは自動遷移しない）
  const handleNavigateToEquippedMs = (msId: string) => {
    const ms = mobileSuits?.find((m) => m.id === msId);
    if (!ms) return;
    handleOpenMaintenance(ms, "LOADOUT");
  };

  // 武器改造モーダルでの改造完了時: パイロットのクレジット残高を再検証する
  // （所持武器一覧のSWRキャッシュは WeaponInventoryList 側が自身の現在のフィルタ状態
  //   に対応するキーで mutate 済みのため、ここで重ねて mutatePlayerWeapons() を呼ぶと
  //   フィルタOFF時に同一キーへの再検証が二重に走ってしまう。ここでは pilot のみ担当する）
  const handleWeaponUpgraded = () => {
    mutatePilot();
  };

  // 所持武器一覧から直接、指定機体・スロットへ武器を装備する。
  // 失敗はここで通知済みなので、呼び出し元には成否だけを返す。
  const handleEquipFromInventory = async (
    playerWeaponId: string,
    msId: string,
    slotIndex: number
  ): Promise<boolean> => {
    setIsSaving(true);
    try {
      await equipWeapon(msId, {
        player_weapon_id: playerWeaponId,
        slot_index: slotIndex,
      });
      mutate();
      mutatePlayerWeapons();
      return true;
    } catch (error) {
      console.error("Equip error:", error);
      alert(
        error instanceof Error ? error.message : "武器の装備に失敗しました"
      );
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const enteredMsId = entryStatus?.is_entered ? (entryStatus.entry?.mobile_suit_id ?? null) : null;
  const garageState = getGarageState({
    // SWR は失敗した後の再取得でも isLoading を true にする。エラーの表示と交互に出ないよう、失敗後は待たない
    isLoading: (isLoading && !isError) || (isEntryLoading && !isEntryError),
    mobileSuits,
    focusedId: focusedMsId,
    enteredId: enteredMsId,
  });

  return {
    // data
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
    // setters
    setFocusedMsId,
    setFormData,
    setPreviewWeaponId,
    setActiveTab,
    // handlers
    reloadMobileSuits: () => mutate(),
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
  };
}
