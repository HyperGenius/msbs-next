import { defineShots, waitUntilVisible } from "../../tools/ui-shots/kit";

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
        await page.getByText("士官学校卒").click();
        await page.getByRole("button", { name: "BACK" }).scrollIntoViewIfNeeded();
      },
    },
    {
      id: "bonus",
      title: "ボーナスポイント",
      path: "/onboarding",
      ready: (page) => page.getByText("地球連邦軍"),
      prepare: async (page) => {
        await page.getByPlaceholder("例: Amuro Ray").fill("テストパイロット");
        await page.getByText("地球連邦軍").click();
        await page.getByRole("button", { name: /NEXT$/ }).click();
        await page.getByText("士官学校卒").click();
        await page.getByRole("button", { name: /NEXT$/ }).click();
        await page.getByRole("button", { name: /増やす$/ }).first().click();
      },
      fullPage: true,
    },
    {
      id: "confirm",
      title: "確認",
      path: "/onboarding",
      ready: (page) => page.getByText("地球連邦軍"),
      prepare: async (page) => {
        await page.getByPlaceholder("例: Amuro Ray").fill("テストパイロット");
        await page.getByText("地球連邦軍").click();
        await page.getByRole("button", { name: /NEXT$/ }).click();
        await page.getByText("士官学校卒").click();
        await page.getByRole("button", { name: /NEXT$/ }).click();
        for (let i = 0; i < 5; i++) await page.getByRole("button", { name: /増やす$/ }).first().click();
        await page.getByRole("button", { name: /NEXT$/ }).click();
      },
      fullPage: true,
    },
    {
      id: "help",
      title: "ヘルプを開いた",
      path: "/onboarding",
      ready: (page) => page.getByText("地球連邦軍"),
      prepare: async (page) => {
        await page.getByRole("button", { name: "登録のしかた" }).click();
        await waitUntilVisible(page, page.getByRole("dialog"));
      },
    },
  ],
});
