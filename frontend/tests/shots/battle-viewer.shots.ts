import type { BattleLog, BattleResult } from "@/types/battle";
import { buildSkirmishScenario } from "@/components/BattleViewer/__stories__/battleScenarioFixtures";
import { defineShots, ndjson, seekReplay } from "../../tools/ui-shots/kit";

/** バトル履歴の詳細（BattleViewer の再生画面）。Storybook と同じ、自機1機と敵2機のバトルを使う。 */

const { logs, player, enemies } = buildSkirmishScenario();

/** 時刻・種別ごとの NPC のセリフ。文言は backend の BATTLE_CHATTER に合わせる。 */
const CHATTER: { timestamp: number; action: BattleLog["action_type"]; text: string }[] = [
  { timestamp: 1.5, action: "MISS", text: "ちっ、外したか！" },
  { timestamp: 2.5, action: "ATTACK", text: "くっ…！" },
  { timestamp: 3.0, action: "ATTACK", text: "当たれ！" },
  { timestamp: 3.5, action: "ATTACK", text: "落ちろォォ！" },
  { timestamp: 4.5, action: "DESTROYED", text: "こんなところで…" },
];

const LOGS: BattleLog[] = logs.map((log) => {
  const line = CHATTER.find((c) => c.timestamp === log.timestamp && c.action === log.action_type);
  return line ? { ...log, chatter: line.text } : log;
});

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
    [`/api/battles/${BATTLE.id}/logs`]: ndjson(LOGS),
  },
  states: [
    { ...DETAIL, id: "start", title: "開始", prepare: (page) => seekReplay(page, 0) },
    { ...DETAIL, id: "enemy-hit", title: "自機の攻撃が命中", prepare: (page) => seekReplay(page, 2.5) },
    { ...DETAIL, id: "enemy-attack", title: "敵の攻撃で被弾", prepare: (page) => seekReplay(page, 3) },
    { ...DETAIL, id: "enemy-destroyed", title: "敵を撃破", prepare: (page) => seekReplay(page, 4.5) },
  ],
});
