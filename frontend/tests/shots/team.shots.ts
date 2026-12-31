import type { Friend, Team } from "@/types/battle";
import { defineShots } from "../../tools/ui-shots/kit";

/** チーム画面。リーダーの印と準備状況を出す。 */

const TEAM: Team = {
  id: "team-1",
  owner_user_id: "user_ui_shots",
  name: "テスト小隊",
  status: "FORMING",
  members: [
    { user_id: "user_ui_shots", is_ready: true, joined_at: "2026-12-28T00:00:00Z" },
    { user_id: "user_friend_1", is_ready: false, joined_at: "2026-12-28T00:00:00Z" },
  ],
  created_at: "2026-12-28T00:00:00Z",
};
const FRIENDS: Friend[] = [];

defineShots({
  screen: "team",
  title: "チーム",
  api: {
    "/api/teams/current": TEAM,
    "/api/friends/": FRIENDS,
    "/api/friends/requests": FRIENDS,
    "/api/mobile_suits": [],
  },
  states: [
    {
      id: "overview",
      title: "通常（編成中）",
      path: "/team",
      ready: (page) => page.getByText("user_friend_1").first(),
      fullPage: true,
    },
    {
      id: "no-team",
      title: "チーム未所属",
      path: "/team",
      api: { "/api/teams/current": null },
      ready: (page) => page.getByText("チームを作成").first(),
      fullPage: true,
    },
  ],
});
