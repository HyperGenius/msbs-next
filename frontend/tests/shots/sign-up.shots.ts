import type { Page } from "playwright/test";
import { defineShots, waitUntilVisible } from "../../tools/ui-shots/kit";

/** 入隊手続き（サインアップ）。認証は撮影用の Clerk が必ず成功させる。 */

const START = {
  path: "/sign-up",
  signedOut: true,
  ready: (page: Page) => page.getByText("地球連邦軍"),
  fullPage: true,
};

/** 勢力を選び、連絡先の入力へ進む。 */
async function goToAccount(page: Page) {
  await page.getByText("地球連邦軍").click();
  await page.getByRole("button", { name: /NEXT$/ }).click();
  await waitUntilVisible(page, page.getByPlaceholder("pilot@example.com"));
}

/** 連絡先を送り、認証コードの入力へ進む。 */
async function goToVerification(page: Page) {
  await goToAccount(page);
  await page.getByPlaceholder("pilot@example.com").fill("pilot@example.com");
  await page.getByPlaceholder("amuro_ray").fill("test_pilot");
  await page.getByPlaceholder("••••••••").fill("password");
  await page.getByRole("button", { name: /認証コードを送る$/ }).click();
  await waitUntilVisible(page, page.getByPlaceholder("123456"));
}

/** 認証を終え、パイロットの申告へ進む。 */
async function goToPilot(page: Page) {
  await goToVerification(page);
  await page.getByPlaceholder("123456").fill("123456");
  await page.getByRole("button", { name: /認証する$/ }).click();
  await waitUntilVisible(page, page.getByPlaceholder("例: Amuro Ray"));
}

/** パイロットを申告し、確認へ進む。 */
async function goToConfirm(page: Page) {
  await goToPilot(page);
  await page.getByPlaceholder("例: Amuro Ray").fill("テストパイロット");
  await page.getByText("元メカニック").click();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: /増やす$/ }).first().click();
  await page.getByRole("button", { name: /NEXT$/ }).click();
  await waitUntilVisible(page, page.getByRole("button", { name: "入隊する" }));
}

defineShots({
  screen: "sign-up",
  title: "入隊手続き",
  api: { "/api/pilots/register": {} },
  states: [
    { ...START, id: "overview", title: "通常" },
    { ...START, id: "account", title: "連絡先の入力", prepare: goToAccount },
    { ...START, id: "verification", title: "認証コードの入力", prepare: goToVerification },
    { ...START, id: "pilot", title: "パイロットの申告", prepare: goToPilot },
    { ...START, id: "confirm", title: "確認", prepare: goToConfirm },
    {
      ...START,
      id: "approved",
      title: "入隊許可",
      prepare: async (page) => {
        await goToConfirm(page);
        await page.getByRole("button", { name: "入隊する" }).click();
        await waitUntilVisible(page, page.getByRole("heading", { name: "入隊許可" }));
      },
    },
  ],
});
