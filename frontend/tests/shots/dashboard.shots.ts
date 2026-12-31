import type { AvailableMissionsResponse, EntryStatusResponse, MobileSuit, TheaterForecast } from "@/types/battle";
import type { Locator, Page } from "playwright/test";
import { defineShots, waitUntilVisible } from "../../tools/ui-shots/kit";

/** ホーム画面の戦域予報とエントリー。 */

const SPACE: TheaterForecast = {
  scheduled_at: "2026-12-28T12:00:00Z",
  is_current: true,
  theater_id: "solomon",
  theater_name: "ソロモン宙域",
  environment_id: "SPACE",
  environment_name: "宇宙",
  default_terrain_grade: "A",
  minovsky_density: 0.24,
  minovsky_level: "LOW",
  hint: "遮蔽物が少なく、射程の長い武器が有利",
  description: "",
};
const FOREST: TheaterForecast = {
  ...SPACE,
  scheduled_at: "2026-12-29T12:00:00Z",
  is_current: false,
  theater_id: "jungle",
  theater_name: "東南アジア密林",
  environment_id: "FOREST",
  environment_name: "森林",
  minovsky_density: 0.7,
  minovsky_level: "HIGH",
};
const GROUND: TheaterForecast = {
  ...SPACE,
  scheduled_at: "2026-12-30T12:00:00Z",
  is_current: false,
  theater_id: "odessa",
  theater_name: "オデッサ",
  environment_id: "GROUND",
  environment_name: "地上",
  minovsky_density: 0.45,
  minovsky_level: "MEDIUM",
};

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
  terrain_adaptability: { SPACE: "D", GROUND: "A" },
};

const MISSIONS: AvailableMissionsResponse = {
  theater: SPACE,
  missions: [
    {
      id: 1,
      name: "撤退支援",
      description: "友軍が離脱するまで、追撃部隊を食い止める",
      difficulty: 3,
      objective_type: "RETREAT_SUPPORT",
      objective_params: { required: 2 },
      environment: "SPACE",
      ally_count: 3,
      enemy_count: 6,
    },
  ],
};

/** 初回のチュートリアルを閉じて、見せたい要素まで動かす。 */
async function showDashboard(page: Page, target: Locator, block: ScrollLogicalPosition) {
  await page.getByRole("button", { name: "はじめる" }).click();
  await target.evaluate((el, position) => el.scrollIntoView({ block: position }), block);
}

defineShots({
  screen: "dashboard",
  title: "ホーム画面",
  api: {
    "/api/missions": [],
    "/api/battles": [],
    "/api/battles/unread": [],
    "/api/mobile_suits": [ZAKU],
    "/api/theaters/forecast": [SPACE, FOREST, GROUND],
    "/api/missions/available": MISSIONS,
    "/api/entries/status": { is_entered: false, entry: null, next_room: null },
  },
  states: [
    {
      id: "overview",
      title: "通常",
      path: "/",
      ready: (page) => page.getByRole("button", { name: "出撃確定" }),
      api: {
        "/api/entries/status": {
          is_entered: false,
          entry: null,
          next_room: { id: "room-1", status: "OPEN", scheduled_at: SPACE.scheduled_at },
        } satisfies EntryStatusResponse,
      },
      prepare: (page) => showDashboard(page, page.getByText("ソロモン宙域").first(), "start"),
      fullPage: true,
    },
    {
      id: "entry",
      title: "未エントリー",
      path: "/",
      ready: (page) => page.getByRole("button", { name: "出撃確定" }),
      prepare: (page) => showDashboard(page, page.getByText("ソロモン宙域").first(), "start"),
    },
    {
      id: "entry-button",
      title: "未エントリー（出撃確定ボタン）",
      path: "/",
      ready: (page) => page.getByRole("button", { name: "出撃確定" }),
      prepare: (page) => showDashboard(page, page.getByRole("button", { name: "出撃確定" }), "center"),
    },
    {
      id: "unsuitable",
      title: "エントリー済み（戦域に不向き）",
      path: "/",
      api: {
        "/api/entries/status": {
          is_entered: true,
          entry: { id: "e1", mobile_suit_id: "ms-1", mission_id: null },
          next_room: null,
        },
      },
      ready: (page) => page.getByRole("button", { name: "エントリーをキャンセル" }),
      prepare: (page) => showDashboard(page, page.getByText("ソロモン宙域").first(), "start"),
      fullPage: true,
    },
    {
      id: "suit-ranks",
      title: "エントリー済みの機体のランク",
      path: "/",
      api: {
        "/api/entries/status": {
          is_entered: true,
          entry: { id: "e1", mobile_suit_id: "ms-1", mission_id: null },
          next_room: null,
        },
      },
      ready: (page) => page.getByRole("button", { name: "エントリーをキャンセル" }),
      prepare: async (page) => {
        await page.getByRole("button", { name: "はじめる" }).click();
        await page.getByRole("button", { name: "Zaku II" }).click();
        await waitUntilVisible(page, page.getByRole("dialog"));
      },
    },
    {
      id: "help",
      title: "ヘルプを開いた",
      path: "/",
      ready: (page) => page.getByRole("button", { name: "出撃確定" }),
      prepare: async (page) => {
        await page.getByRole("button", { name: "はじめる" }).click();
        await page.getByRole("button", { name: "出撃のしかた" }).click();
        await waitUntilVisible(page, page.getByRole("dialog"));
      },
    },
    {
      id: "tutorial",
      title: "初回のチュートリアル",
      path: "/",
      ready: (page) => page.getByRole("button", { name: "はじめる" }),
    },
  ],
});
