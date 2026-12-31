import { useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import BattleViewer from ".";
import ChapterTrack from "./ui/ChapterTrack";
import { useBattleChapters } from "./hooks/useBattleChapters";
import TurnController from "@/components/history/TurnController";
import { ObjectiveSummary, Obstacle } from "@/types/battle";
import { findPlayerDestroyedAt, getPlaybackLimit } from "./utils/playerDestruction";
import {
    BattleScenario,
    buildCrowdScenario,
    buildEnShortageScenario,
    buildMeleeClashScenario,
    buildMotionScenario,
    buildPlayerDestroyedScenario,
    buildSkirmishObstacles,
    buildSkirmishScenario,
    buildStepScenario,
} from "./__stories__/battleScenarioFixtures";

interface ScenarioStoryArgs {
    environment: string;
    theaterName?: string | null;
    minovskyDensity?: number | null;
    rewards?: { exp: number; credits: number } | null;
    objectiveStatus?: ObjectiveSummary["status"] | null;
    buildScenario: () => BattleScenario;
    buildObstacles?: () => Obstacle[];
}

/** BattleDetailModal と同じ部品構成で、複数の演出を含むバトルを通し再生する。 */
function ScenarioStory({ environment, theaterName, minovskyDensity, rewards, objectiveStatus, buildScenario, buildObstacles }: ScenarioStoryArgs) {
    const { logs, player, enemies } = useMemo(() => buildScenario(), [buildScenario]);
    const obstacles = useMemo(() => buildObstacles?.(), [buildObstacles]);
    const [currentTimestamp, setCurrentTimestamp] = useState(0);
    const [recenterToken, setRecenterToken] = useState(0);
    const chapters = useBattleChapters(logs, player, enemies);
    const maxTimestamp = getPlaybackLimit(logs[logs.length - 1].timestamp, findPlayerDestroyedAt(logs, player.id));
    const visibleChapters = useMemo(() => chapters.filter((c) => c.timestamp <= maxTimestamp), [chapters, maxTimestamp]);

    const handleChapterSeek = (timestamp: number) => {
        setCurrentTimestamp(timestamp);
        setRecenterToken((t) => t + 1);
    };

    return (
        <div className="p-4 max-w-3xl mx-auto">
            <BattleViewer
                logs={logs}
                player={player}
                enemies={enemies}
                obstacles={obstacles}
                currentTimestamp={currentTimestamp}
                environment={environment}
                theaterName={theaterName}
                minovskyDensity={minovskyDensity}
                recenterToken={recenterToken}
                rewards={rewards}
                objectiveStatus={objectiveStatus}
                isLogsComplete
            />
            <ChapterTrack chapters={visibleChapters} currentTimestamp={currentTimestamp} onSeek={handleChapterSeek} />
            <TurnController
                currentTimestamp={currentTimestamp}
                maxTimestamp={maxTimestamp}
                onTimestampChange={setCurrentTimestamp}
            />
        </div>
    );
}

const meta: Meta<ScenarioStoryArgs> = {
    title: "BattleViewer/Scenario",
    component: ScenarioStory,
    // Canvas を並べると WebGL コンテキスト数の上限を超えるため、Docs ページを作らない
    tags: ["!autodocs"],
    parameters: {
        layout: "fullscreen",
        backgrounds: { default: "dark" },
    },
    args: { environment: "SPACE", buildScenario: buildSkirmishScenario },
    argTypes: {
        environment: { control: "select", options: ["SPACE", "GROUND", "COLONY", "UNDERWATER", "FOREST"] },
        minovskyDensity: { control: { type: "range", min: 0, max: 1, step: 0.05 } },
        buildScenario: { table: { disable: true } },
        buildObstacles: { table: { disable: true } },
    },
};

export default meta;
type Story = StoryObj<ScenarioStoryArgs>;

export const Skirmish: Story = {};

/** 50 機が動き続ける。機体の見分けやすさと、描画の速さを確かめる。 */
export const Crowd: Story = {
    args: { buildScenario: buildCrowdScenario },
};

/** 射撃・歩行・後退・ブースト・ホバー・格闘・被弾を並べる。environment を SPACE にすると、歩行が浮遊に変わる。 */
export const Motions: Story = {
    args: { environment: "GROUND", buildScenario: buildMotionScenario },
};

/** 回避ステップ・踏み込み・バックステップを並べる。動く向きと反対側に噴射が出る。 */
export const Steps: Story = {
    args: { environment: "GROUND", buildScenario: buildStepScenario },
};

/** ENゲージの追従・20%未満での赤色表示・EN不足イベントでの2回点滅（Issue #534） */
export const EnShortage: Story = {
    args: { buildScenario: buildEnShortageScenario },
};

/** 正面からの斬り合いで鍔迫り合いになり、押し離された後に射撃へ切り替える。チャプターにも出る。 */
export const MeleeClash: Story = {
    args: { buildScenario: buildMeleeClashScenario },
};

/**
 * 自機が 5.0 秒で撃破される。撃破の時刻に爆発して機体が消え、画面が暗くなる。
 * 爆発の後にウィンドウが開いて「撃破されました」を出し、2 秒後に「撤退」・オペレーターのセリフ・獲得量へ切り替える。
 * 猶予秒数（3 秒）を過ぎた 8.0 秒より先は再生もシークもできない。
 */
export const PlayerDestroyed: Story = {
    args: { buildScenario: buildPlayerDestroyedScenario, rewards: { exp: 320, credits: 1500 } },
};

/** 自機が生存したまま、8.0 秒でログの末尾に達する。最初から「生還」のウィンドウが開く。 */
export const EndingSurvived: Story = {
    args: { rewards: { exp: 320, credits: 1500 } },
};

/** 撤退支援の成功。 */
export const EndingSuccess: Story = {
    args: { objectiveStatus: "SUCCESS", rewards: { exp: 320, credits: 1500 } },
};

/** 撤退支援の失敗。 */
export const EndingFailure: Story = {
    args: { objectiveStatus: "FAILURE", rewards: { exp: 120, credits: 500 } },
};

/** 自機が撃破されても、友軍が逃げ切った撤退支援は成功になる。 */
export const EndingSuccessDestroyed: Story = {
    args: { buildScenario: buildPlayerDestroyedScenario, objectiveStatus: "SUCCESS", rewards: { exp: 200, credits: 900 } },
};

/** 森林の戦域。障害物は木立として描く。LOS を ON にすると遮断中の木立が赤くなる。 */
export const Forest: Story = {
    args: {
        environment: "FOREST",
        theaterName: "東南アジア密林",
        minovskyDensity: 0.3,
        buildObstacles: buildSkirmishObstacles,
    },
};

/** ミノフスキー濃度が高い戦域。画面全体に粒子のもやがかかる。 */
export const HighMinovskyDensity: Story = {
    args: {
        environment: "FOREST",
        theaterName: "東南アジア密林",
        minovskyDensity: 0.9,
        buildObstacles: buildSkirmishObstacles,
    },
};

/** 濃度 0 ではもやを出さない。宇宙の障害物は従来どおり円柱で描く。 */
export const SpaceWithoutMinovsky: Story = {
    args: {
        environment: "SPACE",
        theaterName: "ソロモン宙域",
        minovskyDensity: 0,
        buildObstacles: buildSkirmishObstacles,
    },
};

/** 未知の描画プリセットは SPACE の描画にフォールバックする。 */
export const UnknownViewerPreset: Story = {
    args: {
        environment: "VOLCANO",
        theaterName: "未知の戦域",
        minovskyDensity: 0.5,
        buildObstacles: buildSkirmishObstacles,
    },
};
