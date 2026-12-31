import type { BlueprintCollectionItem, PlayerTechnologyProgress } from "@/types/battle";
import { defineShots, waitUntilVisible } from "../../tools/ui-shots/kit";

/** 図鑑。設計図のタブと技術のタブ。 */

const OWNED: BlueprintCollectionItem = {
  blueprint_id: "bp-1",
  target_type: "MOBILE_SUIT",
  target_id: "rick_dom",
  target_name: "リック・ドム",
  faction: "",
  is_standard_issue: false,
  is_owned: true,
  acquired_at: "2026-12-20T03:00:00Z",
  source: "DROP",
  is_available_to_faction: true,
  obtainable_theaters: [],
  tech_requirements: [],
};
const UNOWNED: BlueprintCollectionItem = {
  ...OWNED,
  blueprint_id: "bp-2",
  target_id: "gundam",
  target_name: "ガンダム",
  is_owned: false,
  acquired_at: null,
  source: null,
  obtainable_theaters: [{ label: "宇宙", requires_win: true }],
  tech_requirements: [{ tech_id: "beam", tech_name: "ビーム兵器技術", required_lv: 3, current_lv: 1 }],
};

const BEAM_TECH: PlayerTechnologyProgress = {
  tech_id: "beam",
  name: "ビーム兵器技術",
  description: "ビーム兵器の開発に必要な技術。",
  level: 1,
  max_level: 5,
  fragment_count: 4,
  next_level_threshold: 10,
  fragments_to_next_level: 6,
  overflow_credit_value: 100,
  obtainable_theaters: [{ label: "宇宙", requires_win: false }],
};

defineShots({
  screen: "collection",
  title: "図鑑",
  api: {
    "/api/blueprints/collection": [OWNED, UNOWNED],
    "/api/technologies/me": [BEAM_TECH],
  },
  states: [
    { id: "overview", title: "通常", path: "/collection", ready: (page) => page.getByText("リック・ドム"), fullPage: true },
    {
      id: "tech",
      title: "技術のタブ",
      path: "/collection",
      ready: (page) => page.getByText("リック・ドム"),
      prepare: async (page) => {
        await page.getByRole("button", { name: "Tech", exact: true }).click();
        await waitUntilVisible(page, page.getByText("ビーム兵器技術").first());
      },
      fullPage: true,
    },
    {
      id: "help",
      title: "ヘルプを開いた",
      path: "/collection",
      ready: (page) => page.getByText("リック・ドム"),
      prepare: async (page) => {
        await page.getByRole("button", { name: "図鑑の見かた" }).click();
        await waitUntilVisible(page, page.getByRole("dialog"));
      },
    },
  ],
});
