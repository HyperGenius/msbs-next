import { defineShots } from "../../tools/ui-shots/kit";

/** パイロット登録。サインアップの各フェーズも同じボタンの形を使う。 */

defineShots({
  screen: "onboarding",
  title: "パイロット登録",
  api: {},
  states: [
    { id: "overview", title: "通常", path: "/onboarding", ready: (page) => page.getByText("地球連邦軍"), fullPage: true },
    {
      id: "faction",
      title: "勢力選択",
      path: "/onboarding",
      ready: (page) => page.getByText("地球連邦軍"),
      prepare: async (page) => {
        await page.getByPlaceholder("例: Amuro Ray").fill("テストパイロット");
        await page.getByText("地球連邦軍").click();
        await page.getByRole("button", { name: /NEXT$/ }).scrollIntoViewIfNeeded();
      },
    },
    {
      id: "background",
      title: "経歴選択",
      path: "/onboarding",
      ready: (page) => page.getByText("地球連邦軍"),
      prepare: async (page) => {
        await page.getByPlaceholder("例: Amuro Ray").fill("テストパイロット");
        await page.getByText("地球連邦軍").click();
        await page.getByRole("button", { name: /NEXT$/ }).click();
        await page.getByText("士官学校卒 (Academy Elite)").click();
        await page.getByRole("button", { name: "BACK" }).scrollIntoViewIfNeeded();
      },
    },
  ],
});
