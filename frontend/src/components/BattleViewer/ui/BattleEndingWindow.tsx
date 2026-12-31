/* frontend/src/components/BattleViewer/ui/BattleEndingWindow.tsx */
"use client";

import { useEffect, useState } from "react";
import OperatorMessage from "@/components/operator/OperatorMessage";
import { Operator } from "@/types/operator";
import { EXPLOSION_DURATION_MS } from "../scene/DestroyedExplosion";
import { BATTLE_OUTCOME_LABELS, BattleOutcome } from "../utils/battleEnding";

/** 「撃破されました」を見せてから結果へ切り替えるまでの時間（ミリ秒）。 */
const DESTROYED_MESSAGE_MS = 2000;

const GOOD_THEME = { frame: "border-green-500 shadow-[0_0_24px_rgba(34,197,94,0.35)]", title: "text-green-400" };
const BAD_THEME = { frame: "border-red-600 shadow-[0_0_24px_rgba(220,38,38,0.4)]", title: "text-amber-400" };

const OUTCOME_THEMES: Record<BattleOutcome, typeof GOOD_THEME> = {
    SURVIVED: GOOD_THEME,
    SUCCESS: GOOD_THEME,
    WITHDRAWN: BAD_THEME,
    FAILURE: BAD_THEME,
};

export interface BattleEndingRewards {
    exp: number;
    credits: number;
}

interface BattleEndingWindowProps {
    outcome: BattleOutcome;
    isPlayerDestroyed: boolean;
    operator: Operator;
    /** オペレーターのセリフ */
    message: string;
    rewards?: BattleEndingRewards | null;
}

/**
 * バトルの終わりに、結果・オペレーターのセリフ・獲得量を出すウィンドウ。ビューアの中央に重ねて表示する。
 * 自機が撃破されたときは、爆発が終わる頃に「撃破されました」を出し、一定時間で結果に切り替える。
 * 巻き戻しなどで表示が外れると、次に出すときは最初から始まる。
 */
export function BattleEndingWindow({ outcome, isPlayerDestroyed, operator, message, rewards }: BattleEndingWindowProps) {
    const [isDestroyedMessageDone, setIsDestroyedMessageDone] = useState(false);

    useEffect(() => {
        if (!isPlayerDestroyed) return;
        const timer = setTimeout(() => setIsDestroyedMessageDone(true), EXPLOSION_DURATION_MS + DESTROYED_MESSAGE_MS);
        return () => clearTimeout(timer);
    }, [isPlayerDestroyed]);

    const showsResult = !isPlayerDestroyed || isDestroyedMessageDone;
    const theme = showsResult ? OUTCOME_THEMES[outcome] : BAD_THEME;

    return (
        <div role="alert" className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div
                className={`bg-black/80 border rounded text-center font-mono ${theme.frame} ${
                    showsResult ? "w-96 max-w-[92%] px-3.5 py-3 sm:px-5 sm:py-4" : "min-w-[220px] px-8 py-4"
                }`}
                style={{ animation: `bv-window-open 0.35s ease-out ${isPlayerDestroyed ? EXPLOSION_DURATION_MS : 0}ms both` }}
            >
                {/* key を変えて、切り替わるたびにフェードインさせる */}
                <div key={showsResult ? "result" : "destroyed"} className="animate-fade-in">
                    {showsResult ? (
                        <>
                            <div className={`mb-2 sm:mb-3 text-lg sm:text-2xl font-bold tracking-widest ${theme.title}`}>
                                {BATTLE_OUTCOME_LABELS[outcome]}
                            </div>
                            <OperatorMessage operator={operator} message={message} compact />
                            {rewards && (
                                <dl className="mt-2 sm:mt-3 pt-2 sm:pt-2.5 border-t border-gray-700 flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs sm:text-sm text-gray-200">
                                    <div className="flex gap-2">
                                        <dt className="text-gray-400">獲得EXP</dt>
                                        <dd className="tabular-nums">{rewards.exp.toLocaleString()}</dd>
                                    </div>
                                    <div className="flex gap-2">
                                        <dt className="text-gray-400">獲得クレジット</dt>
                                        <dd className="tabular-nums">{rewards.credits.toLocaleString()} C</dd>
                                    </div>
                                </dl>
                            )}
                        </>
                    ) : (
                        <div className="text-red-500 text-lg sm:text-2xl font-bold tracking-widest">撃破されました</div>
                    )}
                </div>
            </div>
        </div>
    );
}
