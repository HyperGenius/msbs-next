import { defineShots, waitUntilVisible } from "../../tools/ui-shots/kit";

/** パイロット画面と、そこから開くモーダル。 */

defineShots({
  screen: "pilot",
  title: "パイロット",
  api: { "/api/pilots/skills": [] },
  states: [
    { id: "top", title: "通常", path: "/pilot", ready: (page) => page.getByText("TUNE PARAMETERS") },
    {
      id: "skills-modal",
      title: "スキルのモーダル",
      path: "/pilot",
      ready: (page) => page.getByText("TUNE PARAMETERS"),
      prepare: async (page) => {
        await page.getByText("DEVELOP SKILLS").click();
        await waitUntilVisible(page, page.getByText("CLOSE"));
      },
    },
  ],
});
