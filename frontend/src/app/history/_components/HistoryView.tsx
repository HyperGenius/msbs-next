/* frontend/src/app/history/_components/HistoryView.tsx */
"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { useBattleHistory, useMissions } from "@/services/api";
import { BattleResult } from "@/types/battle";
import BattleList from "@/components/history/BattleList";
import BattleDetailModal from "@/components/history/BattleDetailModal";
import { getMissionName as getMissionNameOf } from "@/utils/missionName";

/** バトル履歴の一覧と詳細モーダル。`?battle=<ID>` があれば、そのバトルの詳細を開く。 */
export default function HistoryView() {
  const { isLoaded } = useAuth();
  const { battles, isLoading, isError } = useBattleHistory(50);
  const { missions } = useMissions();
  const [selectedBattle, setSelectedBattle] = useState<BattleResult | null>(null);
  const linkedBattleId = useSearchParams().get("battle");
  const openBattle = selectedBattle ?? battles?.find((b) => b.id === linkedBattleId) ?? null;
  const [clerkTimedOut, setClerkTimedOut] = useState(false);

  // Clerk の初期化が長時間（2秒）完了しない場合はタイムアウトとして扱う
  // スマートフォンエミュレーション時などでCDNスクリプトの読み込みが遅い場合の対策
  // isLoaded になった後は描画側の条件で警告を消すため、フラグは戻さない。
  useEffect(() => {
    if (isLoaded) return;
    const timer = setTimeout(() => setClerkTimedOut(true), 2000);
    return () => clearTimeout(timer);
  }, [isLoaded]);

  const getMissionName = (missionId: number | null, createdAt?: string): string =>
    getMissionNameOf(missions, missionId, createdAt);

  const closeBattle = () => {
    setSelectedBattle(null);
    // クエリが残ると、閉じたモーダルがまた開く。
    if (linkedBattleId) window.history.replaceState(null, "", "/history");
  };

  return (
    // Records一覧内だけをスクロール領域にするため、モバイル幅（main が h-[100dvh] で
    // 高さ固定される範囲）ではこのページ自身を overflow-hidden で高さ固定し、
    // main側とRecords側の二重スクロールを防ぐ。md以上はmain側がoverflow-visibleに
    // なる（layout.tsxのウィンドウスクロール方式）ため、このページも通常通り
    // 高さ自動・overflow-visibleに戻す。
    <div className="h-full overflow-hidden md:h-auto md:overflow-visible bg-gray-900 text-green-400 p-8 font-mono flex flex-col">
      <div className="max-w-6xl mx-auto w-full flex flex-col flex-1 min-h-0">

        <div className="mb-6 flex justify-between items-center shrink-0">
          <h1 className="text-3xl font-bold border-l-4 border-green-500 pl-2">Battle History</h1>
        </div>

        {clerkTimedOut && !isLoaded ? (
          <div className="bg-yellow-900/30 border border-yellow-500 p-6 rounded text-center shrink-0">
            <p className="text-yellow-400 mb-4">認証の初期化に時間がかかっています。</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-yellow-700 hover:bg-yellow-600 text-yellow-100 border border-yellow-500 transition-colors font-mono"
            >
              ページを再読み込み
            </button>
          </div>
        ) : (
          <BattleList
            battles={battles ?? []}
            isLoading={isLoading}
            isError={isError}
            onSelectBattle={setSelectedBattle}
            getMissionName={getMissionName}
          />
        )}

        {openBattle && (
          <BattleDetailModal
            battle={openBattle}
            missionName={getMissionName(openBattle.mission_id, openBattle.created_at)}
            onClose={closeBattle}
          />
        )}
      </div>
    </div>
  );
}
