import type { MobileSuit, PlayerWeapon, Weapon } from "@/types/battle";
import { defineShots, waitUntilVisible } from "../../tools/ui-shots/kit";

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

const MODAL = {
  path: "/garage",
  ready: (page) => page.getByText("Gundam", { exact: true }).first(),
} satisfies Partial<State>;

defineShots({
  screen: "garage",
  title: "ガレージ",
  api: {
    "/api/mobile_suits": [GUNDAM],
    "/api/shop/weapons": [],
    "/api/player-weapons": PLAYER_WEAPONS,
  },
  states: [
    { ...MODAL, id: "overview", title: "通常", fullPage: true },
    {
      ...MODAL,
      id: "status",
      title: "STATUS タブ",
      prepare: async (page) => {
        await page.getByText("Gundam", { exact: true }).first().click();
        await waitUntilVisible(page, page.getByAltText("Gundamのシルエット"));
      },
    },
    {
      ...MODAL,
      id: "loadout",
      title: "LOADOUT タブ",
      prepare: async (page) => {
        await page.getByText("Gundam", { exact: true }).first().click();
        await page.getByRole("button", { name: "LOADOUT" }).click();
        await waitUntilVisible(page, page.getByAltText("Hyper Bazookaのシルエット"));
      },
    },
    {
      ...MODAL,
      id: "upgrade",
      title: "STATUS タブ（強化を選んだ）",
      prepare: async (page) => {
        await page.getByText("Gundam", { exact: true }).first().click();
        await waitUntilVisible(page, page.getByAltText("Gundamのシルエット"));
        await page.getByRole("button", { name: /ステップを1増やす/ }).first().click();
      },
    },
    {
      ...MODAL,
      id: "terrain",
      title: "TERRAIN タブ",
      prepare: async (page) => {
        await page.getByText("Gundam", { exact: true }).first().click();
        await page.getByRole("button", { name: "TERRAIN" }).click();
        await waitUntilVisible(page, page.getByText("地形適正", { exact: true }));
      },
    },
    {
      ...MODAL,
      id: "tactics",
      title: "TACTICS タブ",
      prepare: async (page) => {
        await page.getByText("Gundam", { exact: true }).first().click();
        await page.getByRole("button", { name: "TACTICS" }).click();
        await waitUntilVisible(page, page.getByRole("button", { name: "戦術を保存" }));
      },
    },
    {
      ...MODAL,
      id: "weapon-change",
      title: "武器の変更",
      prepare: async (page) => {
        await page.getByText("Gundam", { exact: true }).first().click();
        await page.getByRole("button", { name: "LOADOUT" }).click();
        await page.getByRole("button", { name: "変更" }).first().click();
        await waitUntilVisible(page, page.getByText("武器変更"));
      },
    },
    {
      ...MODAL,
      id: "weapons",
      title: "所持武器",
      prepare: async (page) => {
        await page.getByRole("button", { name: /武器/ }).first().click();
        await waitUntilVisible(page, page.getByText("Hyper Bazooka").first());
      },
    },
    {
      ...MODAL,
      id: "aim",
      title: "武器の狙う部位配分",
      prepare: async (page) => {
        await page.getByRole("button", { name: /武器/ }).first().click();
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
