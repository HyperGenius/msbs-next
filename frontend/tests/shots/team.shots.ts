import type { Friend, MobileSuit, Team } from "@/types/battle";
import { defineShots, waitUntilVisible } from "../../tools/ui-shots/kit";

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
const READY_TEAM: Team = {
  ...TEAM,
  status: "READY",
  members: TEAM.members.map((member) => ({ ...member, is_ready: true })),
};
const FRIENDS: Friend[] = [];
const ZAKU: MobileSuit = {
  id: "ms-1",
  user_id: "user_ui_shots",
  name: "Zaku II",
  max_hp: 800,
  current_hp: 800,
  armor: 50,
  mobility: 1,
  position: { x: 0, y: 0, z: 0 },
  weapons: [],
  side: "PLAYER",
  tactics: { priority: "CLOSEST", range: "BALANCED" },
};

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
      ready: (page) => page.getByText("新規チーム作成"),
      fullPage: true,
    },
    {
      id: "all-ready",
      title: "全員 READY（機体は未選択）",
      path: "/team",
      api: { "/api/teams/current": READY_TEAM, "/api/mobile_suits": [ZAKU] },
      ready: (page) => page.getByText("ALL READY").first(),
      fullPage: true,
    },
    {
      id: "help",
      title: "ヘルプを開いた",
      path: "/team",
      ready: (page) => page.getByText("user_friend_1").first(),
      prepare: async (page) => {
        await page.getByRole("button", { name: "チームの使い方" }).click();
        await waitUntilVisible(page, page.getByRole("dialog"));
      },
    },
  ],
});
