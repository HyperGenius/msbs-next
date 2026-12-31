/* frontend/src/components/history/BattleReplayPanel.tsx */
"use client";

import { ReactNode, useId, useMemo, useState } from "react";
import { BattleLog, BattleResult, MobileSuit } from "@/types/battle";
import BattleViewer from "@/components/BattleViewer";
import ChapterTrack from "@/components/BattleViewer/ui/ChapterTrack";
import { useBattleChapters } from "@/components/BattleViewer/hooks/useBattleChapters";
import { findPlayerDestroyedAt, getPlaybackLimit } from "@/components/BattleViewer/utils/playerDestruction";
import TurnController from "./TurnController";
import BattleSummaryPanel from "./BattleSummaryPanel";
import DebriefingPanel from "./DebriefingPanel";
import { useOperator } from "@/hooks/useOperator";
import { createDebriefing } from "@/utils/operatorReport";
import { getObjectiveSummary } from "@/utils/missionName";
import { getViewerEnvironment } from "@/utils/theater";
import { UnsupportedReplayVersionError } from "@/utils/replayLog";
import { INLINE_ICON, IconAlertTriangle } from "@/components/icons/TablerIcons";

interface BattleReplayPanelProps {
  battle: BattleResult;
  logs: BattleLog[];
  /** 最初のログが届くまで true */
  logsLoading: boolean;
  /** 全件のパースが終わるまで true */
  logsStreaming: boolean;
  /** ログの取得・読み込みに失敗したときのエラー */
  logsError?: Error;
  /** 再生位置に合わせて表示する追加のパネル。ターンコントローラーの下に置く */
  renderTimelinePanel?: (currentTimestamp: number) => ReactNode;
}

const TABS = [
  { key: "REPLAY", label: "リプレイ" },
  { key: "SUMMARY", label: "戦果" },
  { key: "DEBRIEFING", label: "デブリーフィング" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

/**
 * バトルの再生画面・戦果サマリー・デブリーフィングを、タブで切り替えて表示する。
 * ログの取得元を持たないため、履歴詳細と開発用ビューア（/dev/sim）で共用する。
 */
export default function BattleReplayPanel({
  battle,
  logs,
  logsLoading,
  logsStreaming,
  logsError,
  renderTimelinePanel,
}: BattleReplayPanelProps) {
  const idPrefix = useId();
  const operator = useOperator();
  const debriefing = useMemo(
    () => createDebriefing(operator, battle.build_findings),
    [operator, battle.build_findings]
  );
  const [selectedTab, setSelectedTab] = useState<TabKey>("REPLAY");
  const tabs = TABS.filter((tab) => tab.key !== "DEBRIEFING" || debriefing);
  // デブリーフィングを開いたまま、所見の無いバトルに切り替わることがある
  const activeTab = tabs.some((tab) => tab.key === selectedTab) ? selectedTab : "REPLAY";
  const hidesReplay = activeTab !== "REPLAY";
  const [currentTimestamp, setCurrentTimestamp] = useState(0);
  // チャプタークリック由来のシークを明示するトークン。増分の度に BattleScene 側でカメラの
  // 再センタリングをトリガーする（自動再生・シークバードラッグでは増分しない、Issue #524）
  const [recenterToken, setRecenterToken] = useState(0);

  const handleChapterSeek = (timestamp: number) => {
    setCurrentTimestamp(timestamp);
    setRecenterToken((t) => t + 1);
  };

  const playerId = battle.player_info?.id ?? null;
  // battle.enemies_info のキャストをレンダーのたびに新しい配列参照として作ると、
  // useBattleChapters/BattleSummaryPanel 側の useMemo が毎回再計算されてしまうためメモ化する
  const enemies = useMemo(() => (battle.enemies_info ?? []) as MobileSuit[], [battle.enemies_info]);

  const chapters = useBattleChapters(
    logs,
    playerId && battle.player_info
      ? { id: playerId, name: battle.player_info.name, team_id: battle.player_info.team_id }
      : null,
    enemies
  );

  const playerDestroyedAt = useMemo(
    () => (playerId ? findPlayerDestroyedAt(logs, playerId) : null),
    [logs, playerId]
  );
  const logEndTimestamp = logs.length ? logs[logs.length - 1].timestamp : 0;
  const maxTimestamp = getPlaybackLimit(logEndTimestamp, playerDestroyedAt);
  const visibleChapters = useMemo(
    () => chapters.filter((c) => c.timestamp <= maxTimestamp),
    [chapters, maxTimestamp]
  );

  // 集計が全て保存済みなら、サマリーはログの到着を待たずに出せる。
  const hasSavedSummaries = !!(
    battle.part_hit_summary &&
    battle.weapon_accuracy_summary &&
    battle.detection_summary
  );

  const hasReplayData = !!(
    battle.player_info &&
    battle.enemies_info &&
    battle.enemies_info.length > 0
  );

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div role="tablist" className="flex flex-none px-4 border-b border-gray-700">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${tab.key}`}
            aria-selected={activeTab === tab.key}
            aria-controls={`${idPrefix}-panel-${tab.key}`}
            onClick={() => setSelectedTab(tab.key)}
            className={`h-11 px-3 sm:px-4 whitespace-nowrap text-sm font-bold border-b-2 transition-colors ${
              activeTab === tab.key
                ? "border-green-400 text-green-400"
                : "border-transparent text-gray-400 hover:text-gray-200"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className={`relative flex flex-col flex-1 ${hidesReplay ? "min-h-80" : "min-h-0"}`}>
        {/* 透明にして隠し、カメラとモーダルの高さを保つ。display: none では 3D の描画領域が 0 になる。
            visibility では、自分で visibility を指定する CommEffect が残る */}
        <div
          role="tabpanel"
          id={`${idPrefix}-panel-REPLAY`}
          aria-labelledby={`${idPrefix}-tab-REPLAY`}
          className={`min-h-0 overflow-y-auto p-4 ${hidesReplay ? "opacity-0" : ""}`}
          inert={hidesReplay}
        >
          {hasReplayData ? (
            logsError && logs.length === 0 ? (
              <div className="p-3 bg-yellow-900/20 border border-yellow-700 rounded" role="alert">
                <p className="text-yellow-400 text-sm">
                  <IconAlertTriangle className={INLINE_ICON} />{" "}
                  {logsError instanceof UnsupportedReplayVersionError
                    ? "このリプレイは新しい形式のため再生できません。ページを再読み込みしてください"
                    : "リプレイのログを読み込めませんでした"}
                </p>
              </div>
            ) : logsLoading ? (
              // ログ読み込み完了前にBattleViewerをマウントすると、
              // 実ログ未確定の仮位置でカメラが初期配置されてしまい、
              // ログ読み込み完了後の再描画で自機が視界外に外れる不具合があった（Issue #425）。
              // ログ確定後にマウントすることで、確定した初期位置を基準にカメラを配置させる。
              <div className="w-full h-[300px] sm:h-[400px] md:h-[500px] rounded border border-green-800 mb-4 flex items-center justify-center bg-gray-900/50">
                <p className="text-gray-400 text-sm">ビューアを準備中...</p>
              </div>
            ) : (
              <>
                <BattleViewer
                  logs={logs}
                  player={battle.player_info as MobileSuit}
                  enemies={battle.enemies_info as MobileSuit[]}
                  obstacles={battle.obstacles_info}
                  mapBounds={battle.map_bounds}
                  currentTimestamp={currentTimestamp}
                  environment={getViewerEnvironment(battle)}
                  theaterName={battle.theater_name}
                  minovskyDensity={battle.minovsky_density}
                  recenterToken={recenterToken}
                  retreatPoints={battle.objective_detail?.retreat_points}
                  unitRoles={battle.objective_detail?.unit_roles}
                  objectiveStatus={getObjectiveSummary(battle)?.status}
                  isLogsComplete={!logsStreaming && !logsError}
                  rewards={
                    battle.exp_gained != null && battle.credits_gained != null
                      ? { exp: battle.exp_gained, credits: battle.credits_gained }
                      : null
                  }
                />
                {/* ログを裏で読み込み中でも再生をブロックしない。読み込み継続中であることだけ
                    控えめに示す（全件到着まで待たされないUX、Issue #494） */}
                {logsStreaming && (
                  <div className="mb-2 flex items-center gap-2 text-xs text-green-600/70" role="status">
                    <span className="inline-block w-3 h-3 border-2 border-green-600/40 border-t-green-400 rounded-full animate-spin" />
                    <span>続きのログを読み込み中... （{logs.length.toLocaleString()}件到着済み）</span>
                  </div>
                )}
                {/* チャプタートラック: 3Dビューア直下に常駐し、有意なイベントのみクリックでジャンプする（Issue #521） */}
                <ChapterTrack chapters={visibleChapters} currentTimestamp={currentTimestamp} onSeek={handleChapterSeek} />
                <TurnController
                  currentTimestamp={currentTimestamp}
                  maxTimestamp={maxTimestamp}
                  // 撃破で打ち切る場合は、続きのログを待たない
                  isStreaming={logsStreaming && playerDestroyedAt === null}
                  isHidden={hidesReplay}
                  onTimestampChange={setCurrentTimestamp}
                />
                {renderTimelinePanel?.(currentTimestamp)}
              </>
            )
          ) : (
            <div className="p-3 bg-yellow-900/20 border border-yellow-700 rounded" role="alert">
              <p className="text-yellow-400 text-sm">
                <IconAlertTriangle className={INLINE_ICON} /> このバトルログにはリプレイに必要な機体データが含まれていません
              </p>
            </div>
          )}
        </div>

        {/* 初回データ到着後は、残りが裏で読み込み中でも到着済みの分から表示する */}
        <div
          role="tabpanel"
          id={`${idPrefix}-panel-SUMMARY`}
          aria-labelledby={`${idPrefix}-tab-SUMMARY`}
          className="absolute inset-0 overflow-y-auto p-4"
          hidden={activeTab !== "SUMMARY"}
        >
          {logsLoading && !hasSavedSummaries ? (
            <div className="flex items-center justify-center p-4">
              <p className="text-gray-400 text-sm">ログを読み込み中...</p>
            </div>
          ) : (
            <BattleSummaryPanel battle={battle} logs={logs} playerId={playerId} enemies={enemies} operator={operator} />
          )}
        </div>

        {debriefing && (
          <div
            role="tabpanel"
            id={`${idPrefix}-panel-DEBRIEFING`}
            aria-labelledby={`${idPrefix}-tab-DEBRIEFING`}
            className="absolute inset-0 overflow-y-auto p-4"
            hidden={activeTab !== "DEBRIEFING"}
          >
            <DebriefingPanel operator={operator} debriefing={debriefing} />
          </div>
        )}
      </div>
    </div>
  );
}
