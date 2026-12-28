/* frontend/src/components/BattleViewer/hooks/useBattleChatter.ts */

import { useMemo } from "react";
import { BattleLog, MobileSuit } from "@/types/battle";
import { findDestroyer } from "./useBattleChapters";
import { attackLogEnd } from "./useHudAttackLog";

/** セリフを出しておく時間（ゲーム内秒）。再生位置を戻しても同じ見え方になるよう、ログの時刻から求める。 */
export const CHATTER_DISPLAY_SECONDS = 2.5;
/** 同時に出すセリフの最大数。 */
export const CHATTER_LIMIT = 2;

/** 自機に関わるセリフ 1 件。 */
export interface ChatterEvent {
    key: string;
    timestamp: number;
    speakerId: string;
    text: string;
    /** 自機が撃破した敵のセリフなら true。ほかのセリフより優先して出す */
    isKill: boolean;
}

/** 自機が関わる行なら話し手を返す。関わらない行は null。 */
function findSpeaker(log: BattleLog, index: number, logs: BattleLog[], playerId: string): string | null {
    if (log.action_type === "DESTROYED") {
        return findDestroyer(logs, index) === playerId ? log.actor_id : null;
    }
    // 自機はセリフを言わない。話し手の記録が無いログでも、自機の相手が話し手だと分かる
    if (log.actor_id === playerId) return log.target_id ?? null;
    if (log.target_id === playerId) return log.actor_id;
    return null;
}

/** 全ログから、自機に関わるセリフを時刻順に抜き出す。 */
export function extractPlayerChatter(logs: BattleLog[], playerId: string): ChatterEvent[] {
    const events: ChatterEvent[] = [];
    logs.forEach((log, index) => {
        // 格闘コンボの行は、直前の攻撃の行と同じセリフを持つ
        if (!log.chatter || log.action_type === "MELEE_COMBO") return;
        const speaker = findSpeaker(log, index, logs, playerId);
        if (!speaker) return;
        const speakerId = log.chatter_actor_id ?? speaker;
        if (speakerId === playerId) return;
        events.push({
            key: `chatter-${index}`,
            timestamp: log.timestamp,
            speakerId,
            text: log.chatter,
            isKill: log.action_type === "DESTROYED",
        });
    });
    return events;
}

/**
 * 今出すセリフを古い順に返す。最後の要素が最新になる。
 * 同じ機体のセリフは最新の 1 件だけ残す。多すぎるときは、撃破した敵、新しいもの の順に残す。
 */
export function selectChatter(
    events: ChatterEvent[],
    currentTimestamp: number,
    canShow: (speakerId: string) => boolean,
): ChatterEvent[] {
    const latestBySpeaker = new Map<string, ChatterEvent>();
    for (let i = attackLogEnd(events, currentTimestamp) - 1; i >= 0; i--) {
        const event = events[i];
        if (currentTimestamp - event.timestamp >= CHATTER_DISPLAY_SECONDS - 1e-9) break;
        if (!latestBySpeaker.has(event.speakerId) && canShow(event.speakerId)) {
            latestBySpeaker.set(event.speakerId, event);
        }
    }
    const newestFirst = [...latestBySpeaker.values()];
    const kept = [...newestFirst.filter((e) => e.isKill), ...newestFirst.filter((e) => !e.isKill)].slice(0, CHATTER_LIMIT);
    return newestFirst.filter((e) => kept.includes(e)).reverse();
}

/** 話し手の表示名。機体名とパイロット名を分けて返し、長いときに別々に省略できるようにする。 */
export function getSpeakerName(unit: Pick<MobileSuit, "name" | "pilot_name">): { suit: string; pilot: string | null } {
    const suit = unit.name.replace(/\s*\(NPC\)$/, "");
    const pilot = unit.pilot_name?.trim();
    // 古い NPC は、機体名がパイロット名に入っている
    return { suit, pilot: pilot && pilot !== unit.name && pilot !== suit ? pilot : null };
}

/** 通信欄に出すセリフを返す。`visibleEnemyIds` に無い機体（未索敵・友軍）のセリフは出さない。 */
export function useBattleChatter(
    logs: BattleLog[],
    playerId: string,
    currentTimestamp: number,
    visibleEnemyIds: ReadonlySet<string>,
): ChatterEvent[] {
    const events = useMemo(() => extractPlayerChatter(logs, playerId), [logs, playerId]);
    return useMemo(
        () => selectChatter(events, currentTimestamp, (id) => visibleEnemyIds.has(id)),
        [events, currentTimestamp, visibleEnemyIds],
    );
}
