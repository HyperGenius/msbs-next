import type { LeaderboardEntry } from "@/types/battle";
import { defineShots } from "../../tools/ui-shots/kit";

/** ランキング。自分の行の強調も写す。 */

const RANKINGS: LeaderboardEntry[] = [
  { rank: 1, user_id: "user_1", pilot_name: "Pilot A", wins: 42, losses: 8, kills: 130, credits_earned: 98000 },
  { rank: 2, user_id: "user_ui_shots", pilot_name: "テストパイロット", wins: 30, losses: 12, kills: 88, credits_earned: 64000 },
];

defineShots({
  screen: "rankings",
  title: "ランキング",
  api: { "/api/rankings/current": RANKINGS },
  states: [
    { id: "overview", title: "通常", path: "/rankings", ready: (page) => page.getByText("Pilot A"), fullPage: true },
  ],
});
