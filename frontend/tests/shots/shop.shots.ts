import type { Page } from "playwright/test";
import type { ShopListing, Weapon, WeaponListing } from "@/types/battle";
import { defineShots, waitUntilVisible } from "../../tools/ui-shots/kit";

/** ショップの詳細（機体・武器）。スクロールせずに購入ボタンまで見えるかを確かめる。 */

const RIFLE: Weapon = {
  id: "beam_rifle",
  name: "Beam Rifle",
  power: 300,
  range: 600,
  accuracy: 80,
  type: "BEAM",
  weapon_type: "RANGED",
  optimal_range: 400,
  decay_rate: 0.05,
  required_beam_generator_lv: 2,
};

const UNLOCKED = {
  is_standard_issue: true,
  is_unlocked: true,
  unlock_hint: null,
  missing_tech_requirements: [],
};

const LOCKED = {
  is_standard_issue: false,
  is_unlocked: false,
  unlock_hint: "宇宙の戦域で設計図を入手できます",
  missing_tech_requirements: [
    { tech_id: "beam", tech_name: "ビーム兵器技術", required_lv: 3, current_lv: 1 },
    { tech_id: "frame", tech_name: "駆動系技術", required_lv: 2, current_lv: 1 },
  ],
};

const GUNDAM: ShopListing = {
  id: "gundam",
  name: "Gundam",
  name_ja: "ガンダム",
  model_number: "RX-78-2",
  price: 5000,
  description: "連邦軍の試作モビルスーツ。",
  weapon_slot_count: 3,
  beam_generator_lv: 2,
  flavor_text: "試作機でありながら量産機の常識を覆した一機。使いこなせるかは、乗り手の腕次第だ。",
  specs: {
    max_hp: 1200,
    armor: 80,
    mobility: 1.5,
    sensor_range: 600,
    weapons: [RIFLE],
    melee_aptitude: 1.2,
    shooting_aptitude: 1.3,
  },
  ...UNLOCKED,
};

const BEAM_RIFLE: WeaponListing = {
  id: "beam_rifle",
  name: "Beam Rifle",
  price: 800,
  description: "高威力・高精度のビーム兵器。",
  flavor_text: "連邦軍が制式採用した汎用ビーム火器。宇宙世紀を通じ最も生産数の多いMS用武装の一つ。",
  weapon: RIFLE,
  ...UNLOCKED,
};

const SNIPER_RIFLE: WeaponListing = {
  ...BEAM_RIFLE,
  id: "sniper_rifle",
  name: "スナイパーライフル",
  price: 1600,
  flavor_text: "「見つけたときには、もう狙われている」——一発に全てを懸ける、長砲身の狙撃銃。",
  weapon: {
    ...RIFLE,
    id: "sniper_rifle",
    name: "スナイパーライフル",
    power: 480,
    range: 1100,
    accuracy: 90,
    optimal_range: 850,
    required_beam_generator_lv: 3,
    is_two_handed: true,
  },
};

type State = Parameters<typeof defineShots>[0]["states"][number];

const MODAL_VIEWPORTS: State["viewports"] = ["phone", "phoneShort"];

/** シルエットが出て、レーダーチャートが描き終わるまで、止めた時計を進める */
async function settle(page: Page) {
  // PC の幅のパネルも、スマートフォンの幅では隠れたまま残っている
  await waitUntilVisible(page, page.getByAltText(/のシルエット$/).last());
  await page.clock.runFor(2000);
}

/** 一覧のカードを押して、詳細のモーダルを開く（スマートフォンの幅だけ） */
const MS_MODAL = {
  path: "/shop",
  ready: (page) => page.getByText("RX-78-2 ガンダム").first(),
  prepare: async (page) => {
    await page.getByText("RX-78-2 ガンダム").first().click();
    await page.getByRole("button", { name: "閉じる" }).waitFor();
    await settle(page);
  },
  viewports: MODAL_VIEWPORTS,
} satisfies Partial<State>;

defineShots({
  screen: "shop",
  title: "ショップ",
  api: {
    "/api/shop/listings": [GUNDAM],
    "/api/shop/weapons": [BEAM_RIFLE],
  },
  states: [
    {
      id: "overview",
      title: "通常",
      path: "/shop",
      ready: MS_MODAL.ready,
      // 詳細のパネルは PC の幅だけに出る
      prepare: async (page) => {
        if ((page.viewportSize()?.width ?? 0) >= 1024) await settle(page);
      },
      fullPage: true,
    },
    {
      id: "ms-panel",
      title: "機体（PC のパネル）",
      path: "/shop",
      ready: MS_MODAL.ready,
      prepare: settle,
      viewports: ["pc"],
    },
    { ...MS_MODAL, id: "ms-modal", title: "機体の詳細" },
    {
      ...MS_MODAL,
      id: "ms-modal-locked",
      title: "機体の詳細（未解放）",
      api: { "/api/shop/listings": [{ ...GUNDAM, ...LOCKED }] },
    },
    {
      id: "weapon-panel",
      title: "武器（PC のパネル）",
      path: "/shop",
      ready: MS_MODAL.ready,
      prepare: async (page) => {
        await page.getByRole("button", { name: "Weapons" }).click();
        await settle(page);
      },
      viewports: ["pc"],
    },
    {
      id: "weapon-modal",
      title: "武器の詳細",
      path: "/shop",
      ready: MS_MODAL.ready,
      prepare: async (page) => {
        await page.getByRole("button", { name: "Weapons" }).click();
        await page.getByText("Beam Rifle").first().click();
        await page.getByRole("button", { name: "閉じる" }).waitFor();
        await settle(page);
      },
      viewports: MODAL_VIEWPORTS,
    },
    {
      id: "weapon-modal-two-handed",
      title: "武器の詳細（両手持ち）",
      path: "/shop",
      ready: MS_MODAL.ready,
      api: { "/api/shop/weapons": [SNIPER_RIFLE] },
      prepare: async (page) => {
        await page.getByRole("button", { name: "Weapons" }).click();
        await page.getByText("スナイパーライフル").first().click();
        await page.getByRole("button", { name: "閉じる" }).waitFor();
        await settle(page);
      },
      viewports: MODAL_VIEWPORTS,
    },
  ],
});
