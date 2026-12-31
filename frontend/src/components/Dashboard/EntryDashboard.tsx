/* frontend/src/components/Dashboard/EntryDashboard.tsx */
"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { AvailableMission, MobileSuit, TheaterForecast } from "@/types/battle";
import Scene from "@/components/scene/Scene";
import { HelpButton, TitledModal } from "@/components/ui";
import { useCountdown } from "@/hooks/useCountdown";
import { useOperator } from "@/hooks/useOperator";
import { getMobileSuitRanks, getRankColor } from "@/utils/rankUtils";
import { STATUS_LABELS } from "@/utils/displayUtils";
import { createSortieMessage, type SortieState } from "@/utils/sortieBriefing";
import CountdownTimer from "./CountdownTimer";
import MissionSelector from "./MissionSelector";
import SortieHelp from "./SortieHelp";
import TheaterStatus from "./TheaterStatus";

interface EntryDashboardProps {
  state: SortieState;
  /** 次のバトルの開始時刻。決まっていなければ null */
  nextBattleTime: Date | null;
  /** 今回の戦域。取得前・無いときは undefined */
  theater?: TheaterForecast;
  availableMissions: AvailableMission[];
  onSelectMission: (missionId: number | null) => void;
  onEntry: () => void;
  onCancel: () => void;
  /** 機体を取得し直す */
  onRetry: () => void;
  /** エントリーの登録・取り消しの処理中か */
  isLoading: boolean;
}

const PRIMARY_CLASS =
  "flex items-center justify-center w-full h-[60px] text-lg font-bold transition-colors bg-[#00ff41] text-black hover:bg-[#00cc33] sf-glow-green disabled:bg-gray-700 disabled:text-gray-400 disabled:cursor-not-allowed disabled:shadow-none";

/** 出撃前のブリーフィング。戦域を背景に、オペレーターが状況を伝え、出撃の登録と取り消しを行う */
export default function EntryDashboard({
  state,
  nextBattleTime,
  theater,
  availableMissions,
  onSelectMission,
  onEntry,
  onCancel,
  onRetry,
  isLoading,
}: EntryDashboardProps) {
  const operator = useOperator();
  const { remaining, isProcessing } = useCountdown(nextBattleTime);
  const message = createSortieMessage(operator, state, { theater, isProcessing });

  return (
    <Scene
      placeIds={[theater?.theater_id, theater?.environment_id]}
      operator={operator}
      message={
        state.kind === "ENTERED" && state.mobileSuit ? (
          <MessageWithSuit message={message} mobileSuit={state.mobileSuit} />
        ) : (
          message
        )
      }
      placeInfo={
        <>
          <h1 className="sr-only">Next Battle</h1>
          {theater && <TheaterStatus theater={theater} />}
        </>
      }
      corner={
        <HelpButton title="出撃のしかた">
          <SortieHelp />
        </HelpButton>
      }
      aside={
        <CountdownTimer
          targetTime={nextBattleTime}
          remaining={remaining}
          isProcessing={isProcessing}
          isEntered={state.kind === "ENTERED"}
        />
      }
    >
      {state.kind === "SIGNED_OUT" && (
        <Link href="/sign-in" className={PRIMARY_CLASS}>
          ログイン
        </Link>
      )}
      {state.kind === "NO_SUIT" && (
        <Link href="/shop" className={PRIMARY_CLASS}>
          ショップへ
        </Link>
      )}
      {state.kind === "SUITS_UNAVAILABLE" && (
        <button type="button" onClick={onRetry} className={PRIMARY_CLASS}>
          もう一度読み込む
        </button>
      )}
      {state.kind === "SELECTING" && (
        <div className="space-y-3.5">
          <MissionSelector
            missions={availableMissions}
            selectedMissionId={state.mission?.id ?? null}
            onSelect={onSelectMission}
            disabled={isLoading}
          />
          <button type="button" onClick={onEntry} disabled={isLoading} className={PRIMARY_CLASS}>
            {isLoading ? "処理中..." : "出撃"}
          </button>
        </div>
      )}
      {state.kind === "ENTERED" && (
        <button
          type="button"
          onClick={onCancel}
          disabled={isLoading}
          className="w-full h-[46px] text-sm font-bold border-2 border-red-500/50 bg-[#050505]/80 text-red-400 transition-colors hover:border-red-500 hover:bg-red-900/20 disabled:border-gray-600 disabled:text-gray-400 disabled:cursor-not-allowed"
        >
          {isLoading ? "処理中..." : "出撃を取りやめる"}
        </button>
      )}
    </Scene>
  );
}

/** セリフの中の機体名をボタンにする。押すと、機体のランクをモーダルで見せる */
function MessageWithSuit({ message, mobileSuit }: { message: string; mobileSuit: MobileSuit }) {
  const [isRankOpen, setIsRankOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeRank = useCallback(() => {
    setIsRankOpen(false);
    buttonRef.current?.focus();
  }, []);

  // 集計中のセリフには機体名が無い
  const position = message.indexOf(mobileSuit.name);
  if (position < 0) return message;
  const ranks = getMobileSuitRanks(mobileSuit);

  return (
    <>
      {message.slice(0, position)}
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setIsRankOpen(true)}
        className="no-min-size py-1 -my-1 font-bold text-white underline decoration-[#00ff41]/60 underline-offset-4 hover:text-[#00ff41]"
      >
        {mobileSuit.name}
      </button>
      {message.slice(position + mobileSuit.name.length)}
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
    </>
  );
}
