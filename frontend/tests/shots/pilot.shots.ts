import { defineShots, waitUntilVisible } from "../../tools/ui-shots/kit";

const SKILLS = [
  { id: "accuracy_up", name: "命中率向上", description: "命中率が上昇する", effect_per_level: 2, max_level: 10 },
  { id: "long_range_aim", name: "長距離照準", description: "適正距離より遠い敵に、射撃が当たりやすくなる", effect_per_level: 10, max_level: 5 },
];

/** パイロット画面と、そこから開くモーダル。 */

defineShots({
  screen: "pilot",
  title: "パイロット",
  api: { "/api/pilots/skills": SKILLS },
  states: [
    { id: "overview", title: "通常", path: "/pilot", ready: (page) => page.getByText("TUNE PARAMETERS"), fullPage: true },
    {
      id: "skills-modal",
      title: "スキルのモーダル",
      path: "/pilot",
      ready: (page) => page.getByText("TUNE PARAMETERS"),
      prepare: async (page) => {
        await page.getByText("DEVELOP SKILLS").click();
        await waitUntilVisible(page, page.getByRole("button", { name: "閉じる" }));
      },
    },
  ],
});
