/* frontend/src/utils/sortieBriefing.ts */

import type { AvailableMission, MobileSuit, TheaterForecast } from "@/types/battle";
import type { Operator } from "@/types/operator";
import { speak } from "@/utils/operatorReport";
import { getTerrainGradeFor } from "@/utils/theater";

/** トップページの状態。セリフと、次に押すボタンを決める */
export type SortieState =
  | { kind: "SIGNED_OUT" }
  /** エントリーの状況か機体を取得している */
  | { kind: "CHECKING" }
  /** 機体の取得に失敗した */
  | { kind: "SUITS_UNAVAILABLE" }
  | { kind: "NO_SUIT" }
  /** エントリー済み。登録した機体が見つからなければ mobileSuit は無い */
  | { kind: "ENTERED"; mobileSuit?: MobileSuit; missionName: string | null }
  /** 出撃先を選んでいる。null はデイリーバトルロイヤル */
  | { kind: "SELECTING"; mission: AvailableMission | null };

interface SortieInput {
  isSignedIn: boolean;
  isEntryLoading: boolean;
  isSuitsLoading: boolean;
  /** 機体の一覧。取得できていなければ undefined */
  mobileSuits?: MobileSuit[];
  /** エントリーの内容。エントリーしていなければ null */
  entry: { mobile_suit_id: string; mission_id?: number | null } | null;
  availableMissions: AvailableMission[];
  selectedMissionId: number | null;
}

/** トップページの状態を決める */
export function getSortieState({
  isSignedIn,
  isEntryLoading,
  isSuitsLoading,
  mobileSuits,
  entry,
  availableMissions,
  selectedMissionId,
}: SortieInput): SortieState {
  if (!isSignedIn) return { kind: "SIGNED_OUT" };
  if (isEntryLoading || (isSuitsLoading && !mobileSuits)) return { kind: "CHECKING" };
  const findMission = (id: number) => availableMissions.find((mission) => mission.id === id);
  if (entry) {
    return {
      kind: "ENTERED",
      mobileSuit: mobileSuits?.find((suit) => suit.id === entry.mobile_suit_id),
      missionName: entry.mission_id == null ? null : (findMission(entry.mission_id)?.name ?? `Mission ${entry.mission_id}`),
    };
  }
  if (!mobileSuits) return { kind: "SUITS_UNAVAILABLE" };
  if (mobileSuits.length === 0) return { kind: "NO_SUIT" };
  return { kind: "SELECTING", mission: selectedMissionId === null ? null : (findMission(selectedMissionId) ?? null) };
}

/** オペレーターが触れる、低い地形適正 */
const LOW_TERRAIN_GRADES = ["C", "D"];

function objectiveLine(operator: Operator, mission: AvailableMission | null): string {
  if (!mission) return speak(operator, "SORTIE_BATTLE_ROYALE", {});
  if (mission.objective_type === "RETREAT_SUPPORT") {
    return speak(operator, "SORTIE_RETREAT_SUPPORT", {
      ally_count: mission.ally_count,
      required: Number(mission.objective_params.required ?? 0),
    });
  }
  return speak(operator, "SORTIE_ANNIHILATION", {});
}

/** 状態に合うセリフを作る。戦域が無ければ、戦域には触れない */
export function createSortieMessage(
  operator: Operator,
  state: SortieState,
  { theater, isProcessing }: { theater?: TheaterForecast; isProcessing: boolean },
): string {
  switch (state.kind) {
    case "SIGNED_OUT":
      return speak(operator, "SORTIE_SIGNED_OUT", {});
    case "CHECKING":
      return speak(operator, "SORTIE_CHECKING", {});
    case "SUITS_UNAVAILABLE":
      return speak(operator, "SORTIE_SUITS_UNAVAILABLE", {});
    case "NO_SUIT":
      return speak(operator, "SORTIE_NO_SUIT", {});
    case "ENTERED": {
      if (isProcessing) return speak(operator, "SORTIE_PROCESSING", {});
      const { mobileSuit, missionName } = state;
      const suit = mobileSuit?.name ?? "登録した機体";
      const ready = missionName
        ? speak(operator, "SORTIE_READY_MISSION", { suit, mission: missionName })
        : speak(operator, "SORTIE_READY", { suit });
      if (!mobileSuit || !theater) return ready;
      const terrain_grade = getTerrainGradeFor(mobileSuit, theater);
      if (!LOW_TERRAIN_GRADES.includes(terrain_grade)) return ready;
      return ready + speak(operator, "SORTIE_LOW_TERRAIN", { environment: theater.environment_name, terrain_grade });
    }
    case "SELECTING": {
      if (isProcessing) return speak(operator, "SORTIE_PROCESSING", {});
      const objective = objectiveLine(operator, state.mission);
      // ヒントは「〜が有利」のように途中で終わる。句点で終わる文が登録されても、つなげて読めるようにする
      const hint = theater?.hint.trim().replace(/。$/, "");
      return hint ? speak(operator, "SORTIE_THEATER_HINT", { hint }) + objective : objective;
    }
  }
}
