/* frontend/src/components/Dashboard/MissionSelector.tsx */
"use client";

import { AvailableMission } from "@/types/battle";

interface MissionSelectorProps {
  missions: AvailableMission[];
  /** 選択中の作戦ID。null はデイリーバトルロイヤル */
  selectedMissionId: number | null;
  onSelect: (missionId: number | null) => void;
  disabled?: boolean;
}

/** 出撃先の1件。目的は、選んだときにオペレーターが伝える */
function Option({
  selected,
  disabled,
  onClick,
  title,
  difficulty,
}: {
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
  title: string;
  difficulty?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={`no-min-size w-full min-h-[52px] flex items-center gap-2.5 px-3.5 py-2 border-2 text-left font-bold transition-colors ${
        selected
          ? "border-[#00ff41] bg-[#0b2413] text-[#00ff41]"
          : "border-[#00ff41]/20 bg-[#0a0a0a]/90 text-white hover:border-[#00ff41]/50"
      } ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
    >
      <span
        aria-hidden="true"
        className={`w-3 h-3 shrink-0 rounded-full border-2 border-current ${selected ? "bg-current" : ""}`}
      />
      <span className="min-w-0">{title}</span>
      {difficulty != null && (
        <span className="ml-auto shrink-0 text-[13px] text-[#ffb000]">
          <span className="sr-only">難易度 {difficulty}</span>
          <span aria-hidden="true">{"★".repeat(difficulty)}</span>
        </span>
      )}
    </button>
  );
}

/** 出撃先（デイリーバトルロイヤルか作戦）を選ぶ一覧 */
export default function MissionSelector({ missions, selectedMissionId, onSelect, disabled }: MissionSelectorProps) {
  // 作戦が無いときは選ぶ余地が無いので出さない
  if (missions.length === 0) return null;

  return (
    <div role="group" aria-label="出撃先" className="space-y-2">
      <Option
        selected={selectedMissionId === null}
        disabled={disabled}
        onClick={() => onSelect(null)}
        title="デイリーバトルロイヤル"
      />
      {missions.map((mission) => (
        <Option
          key={mission.id}
          selected={selectedMissionId === mission.id}
          disabled={disabled}
          onClick={() => onSelect(mission.id)}
          title={mission.name}
          difficulty={mission.difficulty}
        />
      ))}
    </div>
  );
}
