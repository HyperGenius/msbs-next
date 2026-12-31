import type { MobileSuit, Weapon } from "@/types/battle";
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
    "/api/player-weapons": [],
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
  ],
});
