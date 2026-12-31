import type { AvailableMissionsResponse, BattleResult, EntryStatusResponse, MobileSuit, TheaterForecast } from "@/types/battle";
import type { Page } from "playwright/test";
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

const UNREAD: BattleResult = {
  id: "battle-1",
  user_id: "user_ui_shots",
  mission_id: null,
  win_loss: "WIN",
  created_at: "2026-12-27T12:00:00Z",
  kills: 2,
  exp_gained: 320,
  credits_gained: 1500,
  theater_name: "ソロモン宙域",
  environment_name: "宇宙",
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

// 文言を変える前と後の両方を撮れるようにする
const sortieButton = (page: Page) => page.getByRole("button", { name: /^出撃(確定)?$/ });
const cancelButton = (page: Page) => page.getByRole("button", { name: /^(エントリーをキャンセル|出撃を取りやめる)$/ });
/** 初回のチュートリアルを閉じる */
const start = (page: Page) => page.getByRole("button", { name: "はじめる" }).click();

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
      viewports: ["pc", "tablet", "phone"],
      ready: (page) => sortieButton(page),
      api: {
        "/api/entries/status": {
          is_entered: false,
          entry: null,
          next_room: { id: "room-1", status: "OPEN", scheduled_at: SPACE.scheduled_at },
        } satisfies EntryStatusResponse,
      },
      prepare: start,
    },
    {
      id: "entry",
      title: "未エントリー",
      path: "/",
      ready: (page) => sortieButton(page),
      prepare: start,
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
      ready: (page) => cancelButton(page),
      prepare: start,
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
      ready: (page) => cancelButton(page),
      prepare: async (page) => {
        await start(page);
        await page.getByRole("button", { name: "Zaku II" }).click();
        await waitUntilVisible(page, page.getByRole("dialog"));
      },
    },
    {
      id: "help",
      title: "ヘルプを開いた",
      path: "/",
      ready: (page) => sortieButton(page),
      prepare: async (page) => {
        await start(page);
        await page.getByRole("button", { name: "出撃のしかた" }).click();
        await waitUntilVisible(page, page.getByRole("dialog"));
      },
    },
    {
      id: "small-phone",
      title: "ツールバーが出たスマートフォン",
      path: "/",
      ready: sortieButton,
      prepare: start,
      viewports: ["phoneShort"],
    },
    {
      id: "mission",
      title: "作戦を選んだ",
      path: "/",
      ready: sortieButton,
      prepare: async (page) => {
        await start(page);
        await page.getByRole("button", { name: /撤退支援/ }).click();
      },
      viewports: ["pc", "phone", "phoneShort"],
    },
    {
      id: "unknown-theater",
      title: "背景の登録がない戦域",
      path: "/",
      api: { "/api/theaters/forecast": [{ ...FOREST, is_current: true }] },
      ready: sortieButton,
      prepare: start,
    },
    {
      id: "no-theater",
      title: "戦域の情報がない",
      path: "/",
      api: { "/api/theaters/forecast": [] },
      ready: sortieButton,
      prepare: start,
    },
    {
      id: "processing",
      title: "集計中",
      path: "/",
      api: {
        "/api/entries/status": {
          is_entered: true,
          entry: { id: "e1", mobile_suit_id: "ms-1", mission_id: null },
          next_room: { id: "room-1", status: "WAITING", scheduled_at: "2026-12-28T02:59:00Z" },
        },
      },
      ready: (page) => page.getByText("集計中").first(),
      prepare: start,
    },
    {
      id: "no-suit",
      title: "機体がない",
      path: "/",
      api: { "/api/mobile_suits": [] },
      ready: (page) => page.getByText("出撃できる機体がありません"),
      prepare: start,
    },
    {
      id: "signed-out",
      title: "未ログイン",
      path: "/",
      signedOut: true,
      ready: (page) => page.getByText("ログインが必要です"),
    },
    {
      id: "result",
      title: "未読の結果",
      path: "/",
      api: { "/api/battles/unread": [UNREAD], "/api/battles": [UNREAD] },
      ready: (page) => page.getByText("獲得報酬").first(),
      // 開く演出と、数字が増える演出が終わるまで進める
      prepare: async (page) => {
        for (let i = 0; i < 40; i++) {
          await page.clock.runFor(100);
          await page.evaluate(() => new Promise((resolve) => queueMicrotask(() => resolve(null))));
        }
      },
      viewports: ["phone"],
    },
    {
      id: "tutorial",
      title: "初回のチュートリアル",
      path: "/",
      ready: (page) => page.getByRole("button", { name: "はじめる" }),
    },
  ],
});
