import type { BattleResult } from "@/types/battle";
import { defineShots } from "../../tools/ui-shots/kit";

/** 戦績一覧。バトルの詳細は `battle-viewer.shots.ts` で撮る。 */

const WIN: BattleResult = {
  id: "battle-1",
  user_id: "user_ui_shots",
  mission_id: null,
  win_loss: "WIN",
  environment: "SPACE",
  theater_name: "ソロモン宙域",
  environment_name: "宇宙",
  kills: 2,
  exp_gained: 320,
  credits_gained: 1500,
  is_read: true,
  player_survived: true,
  pilot_ms_name: "Gundam",
  digest_text: "2機を撃破して生還",
  created_at: "2026-12-28T03:00:00Z",
};
const LOSE: BattleResult = {
  ...WIN,
  id: "battle-2",
  win_loss: "LOSE",
  kills: 0,
  player_survived: false,
  digest_text: "敵の集中攻撃を受けて撃墜",
  created_at: "2026-12-27T03:00:00Z",
};

defineShots({
  screen: "history",
  title: "戦績一覧",
  api: { "/api/missions": [], "/api/battles": [WIN, LOSE] },
  states: [
    { id: "overview", title: "通常", path: "/history", ready: (page) => page.getByText("2機を撃破して生還"), fullPage: true },
  ],
});
