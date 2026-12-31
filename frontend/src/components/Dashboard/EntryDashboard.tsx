/* frontend/src/components/Dashboard/EntryDashboard.tsx */
"use client";

import { ReactNode, useCallback, useRef, useState } from "react";
import { AvailableMission, MobileSuit, TheaterForecast } from "@/types/battle";
import { TitledModal } from "@/components/ui";
import { getMobileSuitRanks, getRankColor } from "@/utils/rankUtils";
import { STATUS_LABELS } from "@/utils/displayUtils";
import { getTerrainGradeFor } from "@/utils/theater";
import TheaterForecastCard from "./TheaterForecastCard";
import MissionSelector from "./MissionSelector";
import { IconPlayerPlayFilled } from "@/components/icons/TablerIcons";

interface EntryDashboardProps {
  isEntered: boolean;
  mobileSuit?: MobileSuit;
  /** 戦域予報。取得前は undefined */
  forecasts?: TheaterForecast[];
  /** エントリーできる作戦。取得前・無いときは空 */
  availableMissions?: AvailableMission[];
  /** 選択中の作戦ID。null はデイリーバトルロイヤル */
  selectedMissionId?: number | null;
  /** エントリー済みの出撃先の作戦ID。null はバトルロイヤル */
  enteredMissionId?: number | null;
  onSelectMission?: (missionId: number | null) => void;
  onEntry: () => void;
  onCancel: () => void;
  isLoading: boolean;
  disabled?: boolean;
}

/** 今回の戦域と、エントリーの操作（エントリー済みなら登録内容と取り消し）を表示する。 */
export default function EntryDashboard({
  isEntered,
  mobileSuit,
  forecasts,
  availableMissions = [],
  selectedMissionId = null,
  enteredMissionId = null,
  onSelectMission,
  onEntry,
  onCancel,
  isLoading,
  disabled = false,
}: EntryDashboardProps) {
  const theater = forecasts?.find((f) => f.is_current);

  if (isEntered && mobileSuit) {
    const missionName =
      enteredMissionId == null
        ? null
        : (availableMissions.find((m) => m.id === enteredMissionId)?.name ?? `Mission ${enteredMissionId}`);
    return (
      <div className="space-y-3">
        <TheaterForecastCard forecasts={forecasts} />
        <EnteredCard mobileSuit={mobileSuit} theater={theater} missionName={missionName} />
        <button
          onClick={onCancel}
          disabled={isLoading}
          className={`w-full px-6 py-3 font-bold font-mono text-sm transition-colors border-2 ${
            isLoading
              ? "bg-gray-700 cursor-not-allowed text-gray-500 border-gray-600"
              : "bg-transparent text-red-400 border-red-500/50 hover:border-red-500 hover:bg-red-900/20"
          }`}
        >
          {isLoading ? "処理中..." : "エントリーをキャンセル"}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <TheaterForecastCard forecasts={forecasts} />

      <div className="bg-[#0a0a0a] border-2 border-[#00ff41]/20 p-4 sm:p-6 space-y-4">
        {onSelectMission && (
          <MissionSelector
            missions={availableMissions}
            selectedMissionId={selectedMissionId}
            onSelect={onSelectMission}
            disabled={isLoading}
          />
        )}

        <button
          onClick={onEntry}
          disabled={isLoading || disabled}
          className={`w-full px-8 py-4 font-bold font-mono text-lg border-2 transition-all ${
            isLoading || disabled
              ? "bg-gray-700 cursor-not-allowed text-gray-500 border-gray-600"
              : "bg-[#00ff41] text-black border-[#00ff41] hover:bg-[#00cc33] hover:border-[#00cc33] sf-glow-green"
          }`}
        >
          {isLoading ? (
            "処理中..."
          ) : (
            <span className="flex items-center justify-center gap-2">
              <IconPlayerPlayFilled className="w-[1em] h-[1em]" />
              出撃確定
            </span>
          )}
        </button>

        {disabled && <p className="text-sm text-[#ffb000] font-mono">出撃できる機体がありません</p>}
      </div>
    </div>
  );
}

/** 登録内容の1行。 */
function EnteredRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <dt className="w-16 shrink-0 text-xs text-[#00ff41]/50">{label}</dt>
      <dd className="min-w-0 font-bold">{children}</dd>
    </div>
  );
}

/** エントリー済みの登録内容。機体名を押すと、機体のランクをモーダルで見せる。 */
function EnteredCard({
  mobileSuit,
  theater,
  missionName,
}: {
  mobileSuit: MobileSuit;
  /** 今回の戦域。予報が無ければ undefined */
  theater?: TheaterForecast;
  /** 作戦名。バトルロイヤルなら null */
  missionName: string | null;
}) {
  const [isRankOpen, setIsRankOpen] = useState(false);
  const suitButtonRef = useRef<HTMLButtonElement>(null);
  const closeRank = useCallback(() => {
    setIsRankOpen(false);
    suitButtonRef.current?.focus();
  }, []);

  const terrainGrade = theater ? getTerrainGradeFor(mobileSuit, theater) : null;
  const destination = theater
    ? `${theater.theater_name}${missionName ? `（作戦: ${missionName}）` : ""}`
    : (missionName ?? "デイリーバトルロイヤル");
  const ranks = getMobileSuitRanks(mobileSuit);

  return (
    <div className="bg-[#0a0a0a] border-2 border-[#00ff41]/50 p-4 font-mono">
      <div className="flex items-center gap-2 mb-2">
        <div className="w-2 h-2 bg-[#00ff41] rounded-full animate-pulse" />
        <span className="font-bold text-[#00ff41]">エントリー済み</span>
      </div>
      <dl className="space-y-1">
        <EnteredRow label="出撃先">
          <span className="text-[#ffb000]">{destination}</span>
        </EnteredRow>
        <EnteredRow label="機体">
          <button
            ref={suitButtonRef}
            type="button"
            aria-haspopup="dialog"
            onClick={() => setIsRankOpen(true)}
            className="text-left text-white underline decoration-[#00ff41]/60 underline-offset-4 hover:text-[#00ff41]"
          >
            {mobileSuit.name}
          </button>
        </EnteredRow>
        {theater && terrainGrade && (
          <EnteredRow label={`${theater.environment_name}適正`}>
            <span className={getRankColor(terrainGrade)}>{terrainGrade}</span>
          </EnteredRow>
        )}
      </dl>

      <TitledModal isOpen={isRankOpen} onClose={closeRank} title={mobileSuit.name}>
        <dl>
          {(["hp", "armor", "mobility"] as const).map((key) => (
            <div key={key} className="flex items-center justify-between py-3 border-t border-[#00f0ff]/20">
              <dt>{STATUS_LABELS[key]}</dt>
              <dd className={`text-lg font-bold ${getRankColor(ranks[key])}`}>{ranks[key]}</dd>
            </div>
          ))}
        </dl>
      </TitledModal>
    </div>
  );
}
