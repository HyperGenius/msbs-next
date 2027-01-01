import type { AvailableMissionsResponse, MobileSuit, TheaterForecast, Weapon } from "@/types/battle";
import { expect, type Page } from "playwright/test";
import { defineShots, waitUntilVisible } from "../../tools/ui-shots/kit";

/** 出撃する機体を選ぶモーダル。機体が増えたときの選びやすさを見る。 */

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

const MISSIONS: AvailableMissionsResponse = { theater: SPACE, missions: [] };

const BASE = {
  user_id: "user_ui_shots",
  position: { x: 0, y: 0, z: 0 },
  side: "PLAYER",
  tactics: { priority: "CLOSEST", range: "BALANCED" },
} satisfies Partial<MobileSuit>;

const RIFLE: Weapon = { id: "zaku_mg", name: "ザク・マシンガン", power: 120, range: 400, accuracy: 70, type: "PHYSICAL", max_ammo: 60 };
const BAZOOKA: Weapon = { id: "hyper_bazooka", name: "ハイパー・バズーカ", power: 250, range: 500, accuracy: 50, type: "PHYSICAL", max_ammo: 8 };
const BEAM_RIFLE: Weapon = { id: "beam_rifle", name: "ビーム・ライフル", power: 300, range: 600, accuracy: 80, type: "BEAM", en_cost: 30 };
const SABER: Weapon = { id: "beam_saber", name: "ビーム・サーベル", power: 200, range: 150, accuracy: 85, type: "BEAM", is_melee: true };

const suit = (
  index: number,
  master: string,
  name: string,
  [max_hp, armor, mobility]: [number, number, number],
  [SPACE, GROUND, FOREST]: [string, string, string],
  weapons: Weapon[],
): MobileSuit => ({
  ...BASE,
  id: `ms-${index}`,
  name,
  master_mobile_suit_id: master,
  max_hp,
  current_hp: max_hp,
  armor,
  mobility,
  weapons,
  melee_aptitude: 1.2,
  shooting_aptitude: 1.1,
  terrain_adaptability: { SPACE, GROUND, FOREST, COLONY: "B", UNDERWATER: "C" },
  missing_parts: [],
});

/** 機体が増えたときの選びやすさを見る10機 */
const TEN_SUITS: MobileSuit[] = [
  suit(1, "zaku_ii", "Zaku II", [800, 50, 1], ["B", "A", "A"], [RIFLE]),
  suit(2, "gundam", "Gundam", [1500, 90, 1.6], ["S", "A", "B"], [BEAM_RIFLE, SABER, BAZOOKA]),
  suit(3, "gm", "GM", [800, 55, 1.2], ["A", "A", "B"], [BEAM_RIFLE, SABER]),
  suit(4, "gouf", "Gouf", [1000, 65, 1.3], ["D", "S", "A"], [RIFLE]),
  suit(5, "acguy", "Acguy", [900, 50, 0.9], ["D", "B", "A"], [RIFLE]),
  suit(6, "gelgoog", "Gelgoog", [1400, 80, 1.5], ["A", "A", "B"], [BEAM_RIFLE, SABER]),
  suit(7, "z_gok", "Z'Gok", [1300, 85, 1.1], ["C", "B", "B"], [BEAM_RIFLE]),
  suit(8, "gyan", "Gyan", [1200, 75, 1.4], ["B", "A", "C"], [SABER]),
  suit(9, "gm_sniper_custom", "GM Sniper Custom", [1000, 60, 1.3], ["A", "A", "A"], [BEAM_RIFLE, SABER]),
  suit(10, "zaku_ii", "MS-06T Zaku II Trainer", [600, 35, 0.8], ["C", "B", "B"], [BAZOOKA]),
];

const sortieButton = (page: Page) => page.getByRole("button", { name: "出撃", exact: true });
/** 絵は遅れて読み込むので、描けるまで待つ */
const waitForSuit = async (page: Page) => {
  await waitUntilVisible(page, page.getByAltText(/のシルエット$/).last());
  // 登録した画像は先に出るので、描いている途中の機体も待つ
  await expect(page.locator("[data-silhouette]:empty")).toHaveCount(0);
};

/** 前回の機体の記録が無いので、一覧から始まる */
const openList = async (page: Page) => {
  await sortieButton(page).click();
  await waitForSuit(page);
};
const openDetail = async (page: Page, name: string) => {
  await openList(page);
  await page.getByRole("button", { name }).click();
  await waitUntilVisible(page, page.getByRole("button", { name: "この機体で出撃" }));
  await waitForSuit(page);
};
const openTab = async (page: Page, tab: string) => {
  await openDetail(page, "Gundam");
  await page.getByRole("button", { name: tab, exact: true }).click();
};

const MODAL = { path: "/", ready: sortieButton };

defineShots({
  screen: "sortie-suit",
  title: "出撃する機体の選択",
  api: {
    "/api/missions": [],
    "/api/battles": [],
    "/api/battles/unread": [],
    "/api/mobile_suits": TEN_SUITS,
    "/api/theaters/forecast": [SPACE],
    "/api/missions/available": MISSIONS,
    "/api/entries/status": { is_entered: false, entry: null, next_room: null },
  },
  states: [
    { ...MODAL, id: "list", title: "一覧（10機）", prepare: openList, viewports: ["pc", "phone", "phoneShort"] },
    {
      ...MODAL,
      id: "detail",
      title: "詳細",
      prepare: (page) => openDetail(page, "Gundam"),
      viewports: ["pc", "phone", "phoneShort"],
    },
    { ...MODAL, id: "detail-unsuitable", title: "詳細（戦場に不向き）", prepare: (page) => openDetail(page, "Gouf"), viewports: ["phone"] },
    { ...MODAL, id: "detail-weapons", title: "詳細の武装", prepare: (page) => openTab(page, "武装"), viewports: ["pc", "phoneShort"] },
    { ...MODAL, id: "detail-abilities", title: "詳細の能力", prepare: (page) => openTab(page, "能力"), viewports: ["pc", "phoneShort"] },
    {
      ...MODAL,
      id: "last-suit",
      title: "前回の機体から始まる",
      prepare: async (page) => {
        await openDetail(page, "GM Sniper Custom");
        await page.getByRole("button", { name: "この機体で出撃" }).click();
        await page.getByRole("dialog").waitFor({ state: "detached" });
        await sortieButton(page).click();
        await waitUntilVisible(page, page.getByRole("button", { name: "この機体で出撃" }));
        await waitUntilVisible(page, page.getByText("GM Sniper Custom"));
        await waitForSuit(page);
      },
      viewports: ["phone"],
    },
    {
      ...MODAL,
      id: "back-to-list",
      title: "下の機体の詳細から一覧に戻った",
      api: { "/api/mobile_suits": [...TEN_SUITS, ...TEN_SUITS.map((ms) => ({ ...ms, id: `${ms.id}-2`, name: `${ms.name} 2` }))] },
      prepare: async (page) => {
        await openDetail(page, "Acguy 2");
        await page.getByRole("button", { name: "この機体で出撃" }).click();
        await page.getByRole("dialog").waitFor({ state: "detached" });
        await sortieButton(page).click();
        await page.getByRole("button", { name: "前の機体" }).click();
        await page.getByRole("button", { name: "一覧" }).click();
        await waitForSuit(page);
      },
      viewports: ["phoneShort"],
    },
    {
      ...MODAL,
      id: "single",
      title: "機体が1機だけ",
      api: { "/api/mobile_suits": TEN_SUITS.slice(0, 1) },
      prepare: async (page) => {
        await page.getByRole("button", { name: "はじめる" }).click();
        await openList(page);
      },
      viewports: ["phone"],
    },
    { ...MODAL, id: "no-theater", title: "戦域の情報がない", api: { "/api/theaters/forecast": [] }, prepare: openList, viewports: ["phone"] },
  ],
});
