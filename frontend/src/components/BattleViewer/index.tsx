/* frontend/src/components/BattleViewer/index.tsx */

"use client";

import { useMemo, useRef, useState } from "react";
import { BattleLog, MobileSuit, ObjectiveSummary, Obstacle, RetreatPointView } from "@/types/battle";
import { useOperator } from "@/hooks/useOperator";
import { speak } from "@/utils/operatorReport";
import { getBattleSnapshot, getDetectedUnits, SnapshotCache } from "./hooks/useBattleSnapshot";
import { hasDisengageLog, useBattleEvents } from "./hooks/useBattleEvents";
import { useBattleChatter } from "./hooks/useBattleChatter";
import { BattleScene } from "./scene/BattleScene";
import { BattleOverlay } from "./ui/BattleOverlay";
import { CommEffect, useCommEffect } from "./ui/CommEffect";
import { MinovskyHaze } from "./ui/MinovskyHaze";
import { BattleEndingWindow, BattleEndingRewards } from "./ui/BattleEndingWindow";
import { getEnvironmentColor, SIMULATION_STEP_S, toSupportedEnvironment } from "./utils";
import { hasLos } from "./utils/losUtils";
import { collectUnitActions } from "./utils/unitMotion";
import { getRecentRetreatNotices, getRetreatedUnitIds } from "./utils/retreat";
import { findPlayerDestroyedAt, getPlaybackLimit } from "./utils/playerDestruction";
import { getEndingLineKey, hasReachedLogEnd, resolveBattleOutcome } from "./utils/battleEnding";

interface BattleViewerProps {
    logs: BattleLog[];
    player: MobileSuit;
    enemies: MobileSuit[];
    obstacles?: Obstacle[];
    /** フィールド範囲 [min, max] (m)。BattleViewerの背景グリッド整列用 (Issue #436) */
    mapBounds?: [number, number] | null;
    currentTimestamp: number;
    environment?: string;
    /** 戦域名。オーバーレイに表示する。 */
    theaterName?: string | null;
    /** ミノフスキー濃度 (0〜1)。もやの濃さとオーバーレイの表示に使う。 */
    minovskyDensity?: number | null;
    /** チャプタージャンプ時のみ増分されるトークン。カメラターゲットの再センタリングをトリガーする（Issue #524） */
    recenterToken?: number;
    /** 終了演出に出す獲得量。無いときは表示しない。 */
    rewards?: BattleEndingRewards | null;
    /** 作戦の結果。バトルロイヤルは null・未指定。 */
    objectiveStatus?: ObjectiveSummary["status"] | null;
    /** logs が最後まで揃っているか。false の間は、末尾に達しても終了演出を出さない。 */
    isLogsComplete?: boolean;
    /** 撤退ポイント（作戦のみ）。 */
    retreatPoints?: RetreatPointView[] | null;
    /** ユニット ID → ロール。WITHDRAW の友軍に「撤退中」と出す。 */
    unitRoles?: Record<string, string> | null;
}

export default function BattleViewer({
    logs,
    player,
    enemies,
    obstacles,
    mapBounds,
    currentTimestamp: requestedTimestamp,
    environment = "SPACE",
    theaterName,
    minovskyDensity,
    recenterToken,
    rewards,
    objectiveStatus,
    isLogsComplete = false,
    retreatPoints,
    unitRoles,
}: BattleViewerProps) {
    // 呼び出し側が上限を超えた時刻を渡しても、撃破後の描画には進ませない
    const playerDestroyedAt = useMemo(() => findPlayerDestroyedAt(logs, player.id), [logs, player.id]);
    const currentTimestamp = Math.min(requestedTimestamp, getPlaybackLimit(Infinity, playerDestroyedAt));
    const isPlayerDestroyed = playerDestroyedAt !== null && currentTimestamp >= playerDestroyedAt;
    const isEnded = isPlayerDestroyed || hasReachedLogEnd(logs, currentTimestamp, isLogsComplete);
    const operator = useOperator();
    const outcome = resolveBattleOutcome(objectiveStatus, isPlayerDestroyed);

    // LOS 表示のトグルステート（デフォルト: OFF）
    const [showLos, setShowLos] = useState(false);

    // getBattleSnapshot の差分更新キャッシュ（Issue #465）。
    // 再生（100ms毎の再レンダー）中は前回スキャン位置から続きだけを走査するため、
    // コンポーネントインスタンスを跨いで同じ Map を使い回す必要がある。
    // "現在時刻" 用と "1ステップ前" 用でキーを分け、両者が独立して単調に進行できるようにする。
    const snapshotCacheRef = useRef<SnapshotCache>(new Map());
    // BattleDetailModal 等はコンポーネントを再マウントせずに別バトルの logs を渡す場合があるため、
    // logs 参照が変わったらキャッシュを丸ごと作り直し、旧バトル分のエントリがMapに残り続けて
    // メモリが増え続けるのを防ぐ
    const lastLogsRef = useRef<BattleLog[] | null>(null);
    if (lastLogsRef.current !== logs) {
        snapshotCacheRef.current = new Map();
        lastLogsRef.current = logs;
    }
    const snapshotCache = snapshotCacheRef.current;

    // 状態計算（純粋関数として抽出）。currentTimestamp は再生クロックにより100msごとに更新されるため、
    // 実際に必要な依存値が変化していない限り再計算しないよう useMemo でメモ化する（Issue #466）
    const playerState = useMemo(() => {
        const snapshot = getBattleSnapshot(player.id, player, logs, currentTimestamp, snapshotCache);
        const prevSnapshot = getBattleSnapshot(player.id, player, logs, currentTimestamp - SIMULATION_STEP_S, snapshotCache, `${player.id}:prev`);
        return { ...snapshot, prevHp: prevSnapshot.hp };
    }, [player, logs, currentTimestamp, snapshotCache]);

    const enemyStates = useMemo(() => enemies.map(enemy => {
        const snapshot = getBattleSnapshot(enemy.id, enemy, logs, currentTimestamp, snapshotCache);
        const prevSnapshot = getBattleSnapshot(enemy.id, enemy, logs, currentTimestamp - SIMULATION_STEP_S, snapshotCache, `${enemy.id}:prev`);
        return { enemy, state: { ...snapshot, prevHp: prevSnapshot.hp } };
    }), [enemies, logs, currentTimestamp, snapshotCache]);

    // 索敵済み敵MSのみ表示
    const detectedIds = useMemo(
        () => getDetectedUnits(player.id, logs, currentTimestamp),
        [player.id, logs, currentTimestamp]
    );
    // 自機と同じチームの機体（作戦の友軍）。索敵に関わらず常に見える
    const allyIds = useMemo(
        () => new Set(
            enemies
                .filter(enemy => player.team_id != null && enemy.team_id === player.team_id)
                .map(enemy => String(enemy.id))
        ),
        [enemies, player.team_id]
    );
    const retreatedIds = useMemo(() => getRetreatedUnitIds(logs, currentTimestamp), [logs, currentTimestamp]);
    const visibleEnemyStates = useMemo(
        () => enemyStates.filter(({ enemy }) => !allyIds.has(String(enemy.id)) && detectedIds.has(enemy.id)),
        [enemyStates, detectedIds, allyIds]
    );
    // 3D シーンには、見えている敵に加えて、離脱前の友軍も出す。HUD と LOS は敵だけを扱う
    const sceneUnitStates = useMemo(
        () => [
            ...visibleEnemyStates,
            ...enemyStates.filter(({ enemy }) => allyIds.has(String(enemy.id)) && !retreatedIds.has(String(enemy.id))),
        ],
        [visibleEnemyStates, enemyStates, allyIds, retreatedIds]
    );
    const allyLabels = useMemo(() => {
        const labels = new Map<string, string>();
        allyIds.forEach(id => labels.set(id, unitRoles?.[id] === "WITHDRAW" ? "友軍 撤退中" : "友軍"));
        return labels;
    }, [allyIds, unitRoles]);
    const retreatNotices = useMemo(
        () => getRecentRetreatNotices(logs, currentTimestamp),
        [logs, currentTimestamp]
    );
    
    // 現在タイムスタンプ分のログ。再生中は毎 tick 変わるため、ここで一度だけ計算する（Issue #467）
    const timestampLogs = useMemo(
        () => logs.filter(log => Math.abs(log.timestamp - currentTimestamp) < 1e-9),
        [logs, currentTimestamp]
    );

    // 武器名に「ビーム」を含まないビーム武器も射線をビームで描けるよう、武器 ID から属性を引く
    const beamWeaponIds = useMemo(() => {
        const ids = new Set<string>();
        for (const ms of [player, ...enemies]) {
            for (const weapon of ms.weapons ?? []) {
                if (weapon.type === "BEAM") ids.add(weapon.id);
            }
        }
        return ids;
    }, [player, enemies]);

    const { attacks, attackingUnitIds, criticalTargetIds } = useBattleEvents(timestampLogs, beamWeaponIds);

    const unitActions = useMemo(() => collectUnitActions(logs, [player, ...enemies]), [logs, player, enemies]);

    // 仕切り直しのアイコンは自機だけに出す
    const playerDisengagedAt = hasDisengageLog(timestampLogs, player.id) ? currentTimestamp : null;

    const visibleEnemiesById = useMemo(
        () => new Map(visibleEnemyStates.map(entry => [String(entry.enemy.id), entry])),
        [visibleEnemyStates]
    );
    const visibleEnemyIds = useMemo(() => new Set(visibleEnemiesById.keys()), [visibleEnemiesById]);
    const chatter = useBattleChatter(logs, player.id, currentTimestamp, visibleEnemyIds);
    const commLines = useMemo(
        () => chatter.flatMap(event => {
            const speaker = visibleEnemiesById.get(event.speakerId)?.enemy;
            return speaker ? [{ event, speaker }] : [];
        }),
        [chatter, visibleEnemiesById]
    );
    const latestChatter = chatter.at(-1);
    const latestCommRef = useRef<HTMLDivElement>(null);
    const { svgRef: commSvgRef, reportScreenPosition } = useCommEffect(latestCommRef);

    // LOS 計算（currentTimestamp 変更時のみ再計算、showLos が OFF のときはスキップ）
    const losResults = useMemo(() => {
        if (!showLos) return undefined;
        const obs = obstacles ?? [];
        return visibleEnemyStates
            .filter(({ state }) => state.hp > 0)
            .map(({ enemy, state }) => {
                const result = hasLos(playerState.pos, state.pos, obs);
                return {
                    enemyId: enemy.id,
                    clear: result.clear,
                    blockedBy: result.blockedBy,
                    playerPos: playerState.pos,
                    enemyPos: state.pos,
                };
            });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showLos, currentTimestamp, obstacles]);

    const sceneEnvironment = toSupportedEnvironment(environment);

    return (
        <div 
            className="w-full h-[300px] sm:h-[400px] md:h-[500px] rounded border border-green-800 mb-4 overflow-hidden relative touch-none" 
            style={{ backgroundColor: getEnvironmentColor(sceneEnvironment) }}
        >
            <BattleScene
                environment={sceneEnvironment}
                player={player}
                playerState={playerState}
                enemyStates={sceneUnitStates}
                attacks={attacks}
                criticalTargetIds={criticalTargetIds}
                obstacles={obstacles}
                mapBounds={mapBounds}
                losResults={losResults}
                attackingUnitIds={attackingUnitIds}
                unitActions={unitActions}
                currentTimestamp={currentTimestamp}
                playerDisengagedAt={playerDisengagedAt}
                recenterToken={recenterToken}
                isPlayerDestroyed={isPlayerDestroyed}
                retreatPoints={retreatPoints ?? undefined}
                allyLabels={allyLabels}
                retreatNotices={retreatNotices}
                commPosition={latestChatter ? visibleEnemiesById.get(latestChatter.speakerId)?.state.pos : null}
                onCommScreenPosition={reportScreenPosition}
            />

            <MinovskyHaze density={minovskyDensity} />

            {/* 終了後は画面を少し暗くして、バトルが終わったことを示す */}
            <div
                className={`absolute inset-0 bg-black/40 pointer-events-none transition-opacity duration-700 ${
                    isEnded ? "opacity-100" : "opacity-0"
                }`}
            />

            {latestChatter && (
                <CommEffect
                    key={latestChatter.key}
                    svgRef={commSvgRef}
                    age={currentTimestamp - latestChatter.timestamp}
                />
            )}

            <BattleOverlay
                player={player}
                playerState={playerState}
                enemyStates={visibleEnemyStates}
                environment={environment}
                theaterName={theaterName}
                minovskyDensity={minovskyDensity}
                currentTimestamp={currentTimestamp}
                logs={logs}
                showLos={showLos}
                onToggleLos={() => setShowLos(v => !v)}
                commLines={commLines}
                latestCommRef={latestCommRef}
            />

            {/* 狭い画面で HUD がウィンドウに被らないよう、最後に重ねる */}
            {isEnded && (
                <BattleEndingWindow
                    outcome={outcome}
                    isPlayerDestroyed={isPlayerDestroyed}
                    operator={operator}
                    message={speak(operator, getEndingLineKey(outcome, isPlayerDestroyed), {})}
                    rewards={rewards}
                />
            )}
        </div>
    );
}
