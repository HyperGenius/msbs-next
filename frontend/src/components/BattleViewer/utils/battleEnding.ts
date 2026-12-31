import { BattleLog, ObjectiveSummary } from "@/types/battle";

/** 終了演出に出す結果。前の 2 つはバトルロイヤル、後の 2 つは作戦で使う。 */
export type BattleOutcome = "SURVIVED" | "WITHDRAWN" | "SUCCESS" | "FAILURE";

export const BATTLE_OUTCOME_LABELS: Record<BattleOutcome, string> = {
    SURVIVED: "生還",
    WITHDRAWN: "撤退",
    SUCCESS: "成功",
    FAILURE: "失敗",
};

/** 再生位置は 0.1 秒刻みなので、ログ末尾の時刻との端数の差を許す。 */
const END_TOLERANCE_S = 0.05;

/**
 * 結果を決める。
 * 作戦は、自機が撃破されても成功することがあるため、作戦の結果だけで決める。
 * 作戦の結果が無いバトル（null）は、自機が撃破されたかどうかで決める。
 */
export function resolveBattleOutcome(
    objectiveStatus: ObjectiveSummary["status"] | null | undefined,
    isPlayerDestroyed: boolean
): BattleOutcome {
    if (objectiveStatus) return objectiveStatus === "SUCCESS" ? "SUCCESS" : "FAILURE";
    return isPlayerDestroyed ? "WITHDRAWN" : "SURVIVED";
}

/** 終了演出で話すセリフを選ぶ。 */
export function getEndingLineKey(outcome: BattleOutcome, isPlayerDestroyed: boolean) {
    switch (outcome) {
        case "SURVIVED":
            return "ENDING_SURVIVED";
        case "WITHDRAWN":
            return "ENDING_WITHDRAWN";
        case "SUCCESS":
            return isPlayerDestroyed ? "ENDING_SUCCESS_DESTROYED" : "ENDING_SUCCESS";
        case "FAILURE":
            return isPlayerDestroyed ? "ENDING_FAILURE_DESTROYED" : "ENDING_FAILURE";
    }
}

/** 再生位置がログの末尾に達したかを返す。ログが揃うまでは、続きが届くので false を返す。 */
export function hasReachedLogEnd(logs: BattleLog[], currentTimestamp: number, isLogsComplete: boolean): boolean {
    if (!isLogsComplete || logs.length === 0) return false;
    return currentTimestamp >= logs[logs.length - 1].timestamp - END_TOLERANCE_S;
}
