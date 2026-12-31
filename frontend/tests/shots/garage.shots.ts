import type { EntryStatusResponse, MobileSuit, PlayerWeapon, Weapon } from "@/types/battle";
import type { Page } from "playwright/test";
import { defineShots, PILOT, waitUntilVisible } from "../../tools/ui-shots/kit";

/** ガレージの一覧と、機体詳細モーダル。装備中の武器がそろった機体を使い、最後のスロットだけ空けておく。 */

const WEAPONS: Weapon[] = [
  { id: "beam_rifle", name: "Beam Rifle", power: 300, range: 600, accuracy: 80, type: "BEAM", en_cost: 30 },
  { id: "beam_saber", name: "Beam Saber", power: 200, range: 150, accuracy: 85, type: "BEAM", is_melee: true },
  { id: "hyper_bazooka", name: "Hyper Bazooka", power: 250, range: 500, accuracy: 50, type: "PHYSICAL", max_ammo: 8 },
];

const GUNDAM: MobileSuit = {
  id: "ms-1",
  user_id: "user_ui_shots",
  name: "Gundam",
  master_mobile_suit_id: "gundam",
  max_hp: 1200,
  current_hp: 1200,
  armor: 80,
  mobility: 1.5,
  sensor_range: 600,
  position: { x: 0, y: 0, z: 0 },
  weapons: WEAPONS,
  side: "PLAYER",
  tactics: { priority: "CLOSEST", range: "BALANCED" },
  melee_aptitude: 1.2,
  shooting_aptitude: 1.3,
  terrain_adaptability: { SPACE: "A", GROUND: "A", COLONY: "A", UNDERWATER: "C", FOREST: "A" },
  weapon_slot_count: 4,
  beam_generator_lv: 2,
  missing_parts: [],
};

/** 武器の空きがない機体 */
const GM: MobileSuit = {
  ...GUNDAM,
  id: "ms-2",
  name: "GM",
  master_mobile_suit_id: "gm",
  max_hp: 800,
  current_hp: 800,
  armor: 50,
  mobility: 1.1,
  weapons: [WEAPONS[1], WEAPONS[2]],
  weapon_slot_count: 2,
};

const ZAKU: MobileSuit = {
  ...GM,
  id: "ms-3",
  name: "Zaku II",
  master_mobile_suit_id: "zaku_ii",
  weapons: [WEAPONS[2]],
};

/** 名前が長い機体 */
const LONG_NAME: MobileSuit = { ...ZAKU, id: "ms-4", name: "MS-06T Zaku II Trainer", master_mobile_suit_id: "zaku_ii_trainer" };

/** GM で出撃を登録している */
const ENTERED: EntryStatusResponse = {
  is_entered: true,
  entry: {
    id: "e1",
    room_id: "room-1",
    mobile_suit_id: GM.id,
    scheduled_at: "2026-12-28T12:00:00Z",
    created_at: "2026-12-27T12:00:00Z",
    mission_id: null,
  },
  next_room: null,
};

/** 所持武器。最後の1つだけ未装備にする */
const PLAYER_WEAPONS = WEAPONS.map((weapon, slot): PlayerWeapon => {
  const equipped = slot < WEAPONS.length - 1;
  return {
    id: `pw-${slot + 1}`,
    master_weapon_id: weapon.id,
    base_snapshot: { ...weapon },
    custom_stats: {},
    equipped_ms_id: equipped ? GUNDAM.id : null,
    equipped_slot: equipped ? slot : null,
    acquired_at: "2026-12-20T12:00:00Z",
  };
});

type State = Parameters<typeof defineShots>[0]["states"][number];

/** Gundam の整備のモーダルを開く */
const openGundam = async (page: Page, name: "改造" | "武装" | "戦術" | "詳細") => {
  await page.getByRole("button", { name, exact: true }).click();
  await waitUntilVisible(page, page.getByRole("dialog"));
};

/** 機体の絵は遅れて読み込むので、描けるまで待つ */
const waitForSuit = (page: Page) => waitUntilVisible(page, page.getByAltText(/のシルエット$/).last());

const MODAL = {
  path: "/garage",
  ready: (page) => page.getByText("Gundam", { exact: true }).first(),
} satisfies Partial<State>;

defineShots({
  screen: "garage",
  title: "ガレージ",
  api: {
    "/api/mobile_suits": [GUNDAM, GM, ZAKU],
    "/api/entries/status": { is_entered: false, entry: null, next_room: null },
    "/api/shop/weapons": [],
    "/api/player-weapons": PLAYER_WEAPONS,
  },
  states: [
    { ...MODAL, id: "overview", title: "通常", viewports: ["pc", "tablet", "phone", "phoneShort"], prepare: waitForSuit },
    { ...MODAL, id: "entered", title: "出撃登録中の機体がある", api: { "/api/entries/status": ENTERED }, prepare: waitForSuit },
    {
      id: "empty",
      title: "機体がない",
      path: "/garage",
      api: { "/api/mobile_suits": [], "/api/player-weapons": [] },
      ready: (page) => page.getByRole("button", { name: "ガレージの使い方" }),
    },
    {
      id: "unavailable",
      title: "機体を取得できない",
      path: "/garage",
      api: { "/api/mobile_suits": null },
      ready: (page) => page.getByRole("button", { name: "もう一度読み込む" }),
    },
    {
      ...MODAL,
      id: "many",
      title: "機体と武器が多い（後ろの機体で出撃登録中）",
      viewports: ["pc", "phone", "phoneShort"],
      api: {
        "/api/mobile_suits": [...Array.from({ length: 9 }, (_, k) => ({ ...GUNDAM, id: `many-${k}` })), LONG_NAME],
        "/api/entries/status": { ...ENTERED, entry: { ...ENTERED.entry, mobile_suit_id: LONG_NAME.id } },
      },
      prepare: waitForSuit,
    },
    {
      ...MODAL,
      id: "many-weapons",
      title: "所持武器が多い",
      viewports: ["pc", "phone", "phoneShort"],
      api: {
        "/api/player-weapons": Array.from({ length: 20 }, (_, k) => ({ ...PLAYER_WEAPONS[k % 3], id: `many-${k}` })),
      },
      prepare: async (page) => {
        await page.getByRole("button", { name: "武器", exact: true }).click();
        await waitUntilVisible(page, page.getByText("Hyper Bazooka").first());
      },
    },
    {
      ...MODAL,
      id: "status",
      title: "改造",
      viewports: ["pc", "phone", "phoneShort"],
      prepare: async (page) => {
        await openGundam(page, "改造");
        // 機体の絵は PC の幅だけに出る
        if ((page.viewportSize()?.width ?? 0) >= 768) {
          await waitUntilVisible(page, page.getByRole("dialog").getByAltText("Gundamのシルエット"));
        }
      },
    },
    {
      ...MODAL,
      id: "loadout",
      title: "武装",
      prepare: async (page) => {
        await openGundam(page, "武装");
        await waitUntilVisible(page, page.getByAltText("Hyper Bazookaのシルエット"));
      },
    },
    {
      ...MODAL,
      id: "upgrade",
      title: "改造（強化を選んだ）",
      viewports: ["pc", "phone", "phoneShort"],
      prepare: async (page) => {
        await openGundam(page, "改造");
        // 1段階だけの項目と、ランクが上がる項目を作る
        await page.getByRole("button", { name: "最大耐久 ステップを1増やす" }).click();
        for (let k = 0; k < 4; k++) await page.getByRole("button", { name: "射撃適性 ステップを1増やす" }).click();
      },
    },
    {
      ...MODAL,
      id: "details",
      title: "詳細",
      prepare: (page) => openGundam(page, "詳細"),
    },
    {
      ...MODAL,
      id: "tactics",
      title: "戦術",
      prepare: async (page) => {
        await openGundam(page, "戦術");
        await waitUntilVisible(page, page.getByRole("button", { name: "戦術を保存" }));
      },
    },
    {
      ...MODAL,
      id: "weapon-change",
      title: "武器の変更",
      prepare: async (page) => {
        await openGundam(page, "武装");
        await page.getByRole("button", { name: "変更" }).first().click();
        await waitUntilVisible(page, page.getByText("武器変更"));
      },
    },
    {
      ...MODAL,
      id: "weapon-change-selected",
      title: "武器の変更（武器を選んだ）",
      viewports: ["pc", "phone", "phoneShort"],
      api: {
        "/api/shop/weapons": WEAPONS.map((weapon) => ({ id: weapon.id, name: weapon.name, price: 800, description: "", weapon })),
        "/api/pilots/me": { ...PILOT, inventory: { beam_rifle: 1, beam_saber: 1, hyper_bazooka: 4 } },
      },
      prepare: async (page) => {
        await openGundam(page, "武装");
        await page.getByRole("button", { name: "変更" }).first().click();
        await page.getByText("利用可能: 1 / 所持: 4").click();
      },
    },
    {
      ...MODAL,
      id: "weapons",
      title: "所持武器",
      prepare: async (page) => {
        await page.getByRole("button", { name: "武器", exact: true }).click();
        await waitUntilVisible(page, page.getByText("Hyper Bazooka").first());
      },
    },
    {
      ...MODAL,
      id: "weapon-upgrade",
      title: "武器の改造（強化を選んだ）",
      viewports: ["pc", "phone", "phoneShort"],
      prepare: async (page) => {
        await page.getByRole("button", { name: "武器", exact: true }).click();
        await waitUntilVisible(page, page.getByText("Hyper Bazooka").first());
        await page.getByText("Hyper Bazooka").first().click();
        // 1段階だけの項目と、ランクが上がる項目を作る
        await page.getByRole("button", { name: "威力 ステップを1増やす" }).click();
        for (let k = 0; k < 10; k++) await page.getByRole("button", { name: "命中率 ステップを1増やす" }).click();
      },
    },
    {
      ...MODAL,
      id: "aim",
      title: "武器の狙う部位配分",
      prepare: async (page) => {
        await page.getByRole("button", { name: "武器", exact: true }).click();
        await waitUntilVisible(page, page.getByText("Hyper Bazooka").first());
        await page.getByText("Hyper Bazooka").first().click();
        await page.getByRole("tab", { name: "狙う部位" }).click();
        await waitUntilVisible(page, page.getByText("頭部"));
      },
    },
    {
      ...MODAL,
      id: "help",
      title: "ヘルプを開いた",
      prepare: async (page) => {
        await page.getByRole("button", { name: "ガレージの使い方" }).click();
        await waitUntilVisible(page, page.getByRole("dialog"));
      },
    },
  ],
});
