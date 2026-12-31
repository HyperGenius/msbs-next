/* frontend/src/app/rankings/page.tsx */
"use client";

import { useState } from "react";
import { useRankings } from "@/services/api";
import { useUser } from "@clerk/nextjs";
import { SciFiHeading } from "@/components/ui";
import { LeaderboardEntry } from "@/types/battle";
import PlayerProfileModal from "@/components/Social/PlayerProfileModal";

export default function RankingsPage() {
  const { rankings, isLoading, isError } = useRankings(100);
  const { user } = useUser();
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  return (
    <div className="min-h-full bg-[#050505] text-[#00ff41] p-4 sm:p-8 font-mono">
      <div className="max-w-6xl mx-auto">
        <SciFiHeading level={1} className="mb-6">
          Pilot Rankings
        </SciFiHeading>

        {isLoading && <p className="text-center py-12 text-xl animate-pulse">LOADING RANKINGS...</p>}

        {isError && (
          <p className="border border-red-500 bg-red-900/30 p-4 text-red-400">ランキングを取得できませんでした</p>
        )}

        {rankings && rankings.length === 0 && !isLoading && (
          <p className="border border-[#00ff41]/30 p-8 text-center text-[#00ff41]/60">まだ記録がありません</p>
        )}

        {rankings && rankings.length > 0 && (
          <div className="border border-[#00ff41]/30 bg-[#0a0a0a] divide-y divide-[#00ff41]/20">
            {rankings.map((entry) => (
              <RankingRow
                key={entry.user_id}
                entry={entry}
                isCurrentUser={user?.id === entry.user_id}
                onSelect={() => setSelectedUserId(entry.user_id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Player Profile Modal */}
      {selectedUserId && (
        <PlayerProfileModal
          userId={selectedUserId}
          onClose={() => setSelectedUserId(null)}
        />
      )}
    </div>
  );
}

/** 順位の色。4位以下は控えめにする。 */
const RANK_TONES: Record<number, string> = {
  1: "text-[#ffb000]",
  2: "text-gray-300",
  3: "text-orange-500",
};

/** ランキングの1行。押すとプロフィールを開く。 */
function RankingRow({
  entry,
  isCurrentUser,
  onSelect,
}: {
  entry: LeaderboardEntry;
  isCurrentUser: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full px-3 sm:px-6 py-3 sm:py-4 flex items-center gap-3 sm:gap-6 text-left transition-colors ${
        isCurrentUser ? "bg-[#00ff41]/10 hover:bg-[#00ff41]/20" : "hover:bg-[#00ff41]/5"
      }`}
    >
      <span className={`w-12 shrink-0 text-lg font-bold ${RANK_TONES[entry.rank] ?? "text-[#00ff41]/50"}`}>
        #{entry.rank}
      </span>
      <div className="min-w-0 flex-1 md:flex md:items-center md:justify-between md:gap-6">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-bold">{entry.pilot_name}</span>
          {isCurrentUser && <span className="shrink-0 border border-[#00ff41] px-1.5 text-xs">YOU</span>}
        </div>
        <div className="mt-1 md:mt-0 flex flex-wrap gap-x-4 text-xs sm:text-sm text-[#00ff41]/70 md:shrink-0 md:text-right">
          <span className="md:w-32">
            <span className="font-bold text-[#00ff41]">{entry.wins}</span>勝 {entry.losses}敗
          </span>
          <span className="md:w-24">
            <span className="font-bold text-[#00ff41]">{entry.kills}</span>撃破
          </span>
          <span className="text-[#ffb000] md:w-32">{entry.credits_earned.toLocaleString()} C</span>
        </div>
      </div>
      <span aria-hidden="true" className="shrink-0 text-[#00ff41]/60">
        ›
      </span>
    </button>
  );
}
