/* frontend/src/app/page.tsx */
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { BattleResult, BattleRewards, LootItem, MobileSuit, ObjectiveSummary } from "@/types/battle";
import {
  useMissions,
  useMobileSuits,
  useEntryStatus,
  useEntryCount,
  usePilot,
  useBattleHistory,
  useUnreadBattleResults,
  useTheaterForecast,
  useAvailableMissions,
  markBattleAsRead,
} from "@/services/api";
import BattleViewer from "@/components/BattleViewer";
import { findPlayerDestroyedAt, getPlaybackLimit } from "@/components/BattleViewer/utils/playerDestruction";
import CountdownTimer from "@/components/Dashboard/CountdownTimer";
import EntryDashboard from "@/components/Dashboard/EntryDashboard";
import BattleResultModal from "@/components/Dashboard/BattleResultModal";
import BattleDetailModal from "@/components/history/BattleDetailModal";
import EntrySelectionModal from "@/components/Dashboard/EntrySelectionModal";
import OnboardingOverlay from "@/components/Tutorial/OnboardingOverlay";
import { SciFiHeading } from "@/components/ui";
import DevSimulationPanel from "@/components/Dashboard/DevSimulationPanel";
import BattleResultAnnouncer from "@/components/Dashboard/BattleResultAnnouncer";
import RewardPanel from "@/components/Dashboard/RewardPanel";
import TurnController from "@/components/Dashboard/TurnController";
import SystemBootScreen from "@/components/Dashboard/SystemBootScreen";
import { useOnboarding } from "@/hooks/useOnboarding";
import { useBattleSimulation } from "@/hooks/useBattleSimulation";
import { useUnreadBattleQueue } from "@/hooks/useUnreadBattleQueue";
import { useEntryAction } from "@/hooks/useEntryAction";
import { getMissionName } from "@/utils/missionName";

type ModalResult = {
  winLoss: "WIN" | "LOSE" | "DRAW";
  rewards: BattleRewards | null;
  msSnapshot?: MobileSuit | null;
  kills?: number;
  loot?: LootItem[] | null;
  theaterLabel?: string | null;
  objective?: ObjectiveSummary | null;
  missionName?: string | null;
};

export default function Home() {
  const router = useRouter();
  const { getToken, isSignedIn, isLoaded } = useAuth();
  const { missions, isLoading: missionsLoading } = useMissions();
  const { mobileSuits, isLoading: mobileSuitsLoading, mutate: mutateMobileSuits } = useMobileSuits();
  const { entryStatus, isLoading: entryStatusLoading, mutate: mutateEntryStatus } = useEntryStatus();
  const { entryCount, mutate: mutateEntryCount } = useEntryCount();
  const { pilot, isLoading: pilotLoading, isNotFound: pilotNotFound, mutate: mutatePilot } = usePilot();
  const { battles, isLoading: battlesLoading } = useBattleHistory(1);
  const { unreadBattles, mutate: mutateUnreadBattles } = useUnreadBattleResults();
  const { forecasts } = useTheaterForecast();
  const { availableMissions, theater: missionTheater } = useAvailableMissions();

  // バトル結果モーダルの状態（シミュレーション・未読キュー共通）
  const [showResultModal, setShowResultModal] = useState(false);
  const [modalResult, setModalResult] = useState<ModalResult | null>(null);
  // 結果モーダルから開いたリプレイ。閉じるまで未読キューを進めない
  const [replayBattle, setReplayBattle] = useState<BattleResult | null>(null);

  const {
    showOnboarding,
    handleOnboardingComplete,
  } = useOnboarding({
    isLoaded,
    isSignedIn,
    pilot,
    pilotLoading,
    pilotNotFound: pilotNotFound ?? false,
    mobileSuits,
    mobileSuitsLoading,
    battles,
    battlesLoading,
    router,
    mutatePilot,
    mutateMobileSuits,
    mutateUnreadBattles,
  });

  const {
    logs,
    isLoading,
    winner,
    winLoss,
    currentTimestamp,
    setCurrentTimestamp,
    maxTimestamp,
    selectedMissionId,
    setSelectedMissionId,
    playerData,
    enemiesData,
    obstaclesData,
    mapBounds,
    rewards,
    currentEnvironment,
    startBattle,
  } = useBattleSimulation({
    getToken,
    missions,
    mutatePilot,
    setModalResult,
    setShowResultModal,
  });

  const { currentUnreadBattle, setCurrentUnreadBattle } = useUnreadBattleQueue({
    isLoaded,
    isSignedIn,
    unreadBattles,
    showResultModal,
    missions,
    setModalResult,
    setShowResultModal,
  });

  const {
    entryLoading,
    showEntryModal,
    selectedMissionId: entryMissionId,
    setSelectedMissionId: setEntryMissionId,
    setShowEntryModal,
    handleEntry,
    executeEntry,
    handleCancelEntry,
  } = useEntryAction({
    mobileSuits,
    mutateEntryStatus,
    mutateEntryCount,
    availableMissionIds: availableMissions?.map((m) => m.id),
  });

  /** 表示中の未読バトル結果を既読にする */
  const markCurrentUnreadAsRead = async (battle: BattleResult) => {
    try {
      await markBattleAsRead(battle.id);
      await mutateUnreadBattles();
    } catch (e) {
      console.error("Failed to mark battle as read:", e);
    }
  };

  const handleResultClose = async () => {
    setShowResultModal(false);
    // 未読バトル結果を既読にする（CONTINUE を押したタイミング）
    if (currentUnreadBattle) {
      await markCurrentUnreadAsRead(currentUnreadBattle);
      setCurrentUnreadBattle(null);
    }
  };

  const handleOpenReplay = async () => {
    if (!currentUnreadBattle) return;
    setShowResultModal(false);
    setReplayBattle(currentUnreadBattle);
    await markCurrentUnreadAsRead(currentUnreadBattle);
  };

  // currentUnreadBattle を空にすると、未読キューの次の結果が表示される
  const handleReplayClose = () => {
    setReplayBattle(null);
    setCurrentUnreadBattle(null);
  };

  const getNextBattleTime = (): Date | null => {
    if (!entryStatus?.next_room?.scheduled_at) return null;
    return new Date(entryStatus.next_room.scheduled_at);
  };

  const playbackLimit = useMemo(
    () => getPlaybackLimit(maxTimestamp, playerData ? findPlayerDestroyedAt(logs, playerData.id) : null),
    [logs, playerData, maxTimestamp]
  );

  // ブート画面はコンテナのコールドスタート待ちを隠すためのもの。
  // コールドスタート中はすべてのAPIが同時に待たされるので、どれか1つでも応答があれば
  // バックエンドは起動済みとみなしてダッシュボードを出す（残りは各セクションのローディング表示に任せる）。
  // SWRの isLoading はキャッシュがあれば false になるため、取得済みデータがある再訪時はここを通らない
  const isSystemBooting =
    !isLoaded ||
    (missionsLoading &&
      mobileSuitsLoading &&
      entryStatusLoading &&
      pilotLoading &&
      battlesLoading);

  if (isSystemBooting) {
    return <SystemBootScreen />;
  }

  return (
    <div className="min-h-full bg-[#050505] text-[#00ff41] p-4 sm:p-6 md:p-8 font-mono">
      <div className="max-w-4xl mx-auto">

        {/* Battle Result Announcer (WIN / LOSE / DRAW) */}
        <BattleResultAnnouncer winLoss={winLoss} />

        {/* Rewards Display */}
        <RewardPanel rewards={rewards} />

        {/* 3D Viewer Area: ログがある時だけ表示 */}
        {logs.length > 0 && playerData && enemiesData.length > 0 && (
          <div className="mb-4 sm:mb-8">
            <SciFiHeading level={2} className="mb-4 text-xl sm:text-2xl" variant="accent">
              Tactical Monitor - {currentEnvironment}
            </SciFiHeading>
            <BattleViewer
              logs={logs}
              player={playerData}
              enemies={enemiesData}
              obstacles={obstaclesData}
              mapBounds={mapBounds}
              currentTimestamp={currentTimestamp}
              environment={currentEnvironment}
              isLogsComplete
              rewards={rewards ? { exp: rewards.exp_gained, credits: rewards.credits_gained } : null}
            />
            <TurnController
              currentTimestamp={currentTimestamp}
              maxTimestamp={playbackLimit}
              onTimestampChange={setCurrentTimestamp}
            />
          </div>
        )}

        {/* Countdown Timer */}
        <div className="mb-4 sm:mb-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-[#00ff41]/40 font-mono text-xs tracking-widest">{"// NEXT BATTLE"}</span>
            <div className="flex-1 h-px bg-[#00ff41]/20"></div>
          </div>
          <CountdownTimer targetTime={getNextBattleTime()} />
        </div>

        {/* Entry Dashboard */}
        <div className="mb-4 sm:mb-8">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-[#00ff41]/40 font-mono text-xs tracking-widest">{"// CURRENT ENTRY"}</span>
            <div className="flex-1 h-px bg-[#00ff41]/20"></div>
          </div>
          {!isSignedIn ? (
            <div className="text-[#ffb000] p-4 border border-[#ffb000]/30 font-mono text-sm bg-[#0a0a0a]">
              エントリーするにはログインが必要です
            </div>
          ) : entryStatusLoading ? (
            <p className="text-[#00ff41]/50 font-mono text-sm">エントリー状況を確認中...</p>
          ) : (
            <EntryDashboard
              isEntered={entryStatus?.is_entered || false}
              entryCount={entryCount}
              mobileSuit={
                entryStatus?.is_entered && mobileSuits
                  ? mobileSuits.find((ms) => ms.id === entryStatus.entry?.mobile_suit_id)
                  : undefined
              }
              forecasts={forecasts}
              availableMissions={availableMissions}
              theater={missionTheater}
              // 無効になった作戦を選んだままにしないよう、一覧に無ければバトルロイヤルに戻す
              selectedMissionId={
                availableMissions?.some((m) => m.id === entryMissionId)
                  ? entryMissionId
                  : null
              }
              enteredMissionId={entryStatus?.entry?.mission_id ?? null}
              onSelectMission={setEntryMissionId}
              onEntry={handleEntry}
              onCancel={handleCancelEntry}
              isLoading={entryLoading}
              disabled={!mobileSuits || mobileSuits.length === 0}
            />
          )}
        </div>

        {/* Battle Result Modal */}
        {showResultModal && modalResult && (
          <BattleResultModal
            winLoss={modalResult.winLoss}
            rewards={modalResult.rewards}
            msSnapshot={modalResult.msSnapshot}
            kills={modalResult.kills}
            loot={modalResult.loot}
            theaterLabel={modalResult.theaterLabel}
            objective={modalResult.objective}
            missionName={modalResult.missionName}
            onClose={handleResultClose}
            // ソロミッションはホーム画面に BattleViewer を表示しているため、リプレイ導線は出さない
            onOpenReplay={currentUnreadBattle ? handleOpenReplay : undefined}
          />
        )}

        {/* 結果モーダルから開いたリプレイ */}
        {replayBattle && (
          <BattleDetailModal
            battle={replayBattle}
            missionName={getMissionName(missions, replayBattle.mission_id, replayBattle.created_at)}
            onClose={handleReplayClose}
          />
        )}

        {/* Entry Selection Modal */}
        {showEntryModal && mobileSuits && (
          <EntrySelectionModal
            mobileSuits={mobileSuits}
            onSelect={executeEntry}
            onCancel={() => setShowEntryModal(false)}
            isLoading={entryLoading}
            destinationLabel={
              availableMissions?.find((m) => m.id === entryMissionId)?.name
            }
          />
        )}

        {/* Onboarding Overlay */}
        <OnboardingOverlay
          show={showOnboarding}
          onComplete={handleOnboardingComplete}
        />

        {/* Mission Selection Panel & Text Log (開発環境のみ表示) */}
        <DevSimulationPanel
          missions={missions}
          missionsLoading={missionsLoading}
          selectedMissionId={selectedMissionId}
          setSelectedMissionId={setSelectedMissionId}
          playerData={playerData}
          enemiesData={enemiesData}
          isLoading={isLoading}
          startBattle={startBattle}
          logs={logs}
          currentTimestamp={currentTimestamp}
          winner={winner}
        />
      </div>
    </div>
  );
}