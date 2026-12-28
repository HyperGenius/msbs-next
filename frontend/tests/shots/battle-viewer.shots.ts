import type { BattleResult } from "@/types/battle";
import { buildSkirmishScenario } from "@/components/BattleViewer/__stories__/battleScenarioFixtures";
import { defineShots, ndjson, seekReplay } from "../../tools/ui-shots/kit";

/** バトル履歴の詳細（BattleViewer の再生画面）。Storybook と同じ、自機1機と敵2機のバトルを使う。 */

const { logs, player, enemies } = buildSkirmishScenario();
const [zaku, rickDom] = enemies;

const LONG_TEXT = "ここまで追い詰められるとは思わなかったが、まだ終わったわけではない。次の一撃で必ず決着をつけてやる！";

const BATTLE: BattleResult = {
  id: "battle-1",
  user_id: "user_ui_shots",
  mission_id: null,
  win_loss: "WIN",
  environment: "SPACE",
  viewer_preset: "SPACE",
  theater_name: "ソロモン宙域",
  environment_name: "宇宙",
  minovsky_density: 0.3,
  player_info: player,
  enemies_info: enemies,
  ms_snapshot: player,
  kills: 2,
  exp_gained: 320,
  credits_gained: 1500,
  is_read: true,
  created_at: "2026-12-28T03:00:00Z",
};

/** 名前とセリフがとても長いバトル。通信欄の省略と折り返しを確かめる。 */
const LONG_BATTLE: BattleResult = {
  ...BATTLE,
  enemies_info: [
    { ...zaku, name: "高機動型ザクII後期生産型 (NPC)", pilot_name: "Ingrid Mizushima" },
    { ...rickDom, name: "Prototype Rick Dom Zwei Custom (NPC)", pilot_name: "Maximilian von Hohenstein-Albrecht" },
  ],
};
const LONG_LOGS = logs.map((log) => (log.chatter ? { ...log, chatter: LONG_TEXT } : log));

const DETAIL = {
  path: `/history?battle=${BATTLE.id}`,
  ready: (page) => page.getByRole("button", { name: "再生", exact: true }),
} satisfies Partial<Parameters<typeof defineShots>[0]["states"][number]>;

defineShots({
  screen: "battle-viewer",
  title: "バトルの再生",
  api: {
    "/api/missions": [],
    "/api/battles": [BATTLE],
    [`/api/battles/${BATTLE.id}/logs`]: ndjson(logs),
  },
  states: [
    { ...DETAIL, id: "start", title: "開始", prepare: (page) => seekReplay(page, 0) },
    { ...DETAIL, id: "enemy-hit", title: "自機の攻撃が命中", prepare: (page) => seekReplay(page, 2.5) },
    { ...DETAIL, id: "enemy-attack", title: "敵の攻撃で被弾", prepare: (page) => seekReplay(page, 3) },
    { ...DETAIL, id: "enemy-destroyed", title: "敵を撃破", prepare: (page) => seekReplay(page, 4.5) },
    {
      ...DETAIL,
      id: "long-text",
      title: "名前とセリフが長い",
      api: { "/api/battles": [LONG_BATTLE], [`/api/battles/${BATTLE.id}/logs`]: ndjson(LONG_LOGS) },
      prepare: (page) => seekReplay(page, 3.5),
    },
  ],
});
