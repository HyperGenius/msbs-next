import type { Page } from "playwright/test";
import { defineShots, waitUntilVisible } from "../../tools/ui-shots/kit";

/** 全ページに出るナビ。ページの中身が短い図鑑の 0 件表示で撮る。 */

const openMenu = async (page: Page) => {
  await page.getByRole("button", { name: "メニュー" }).click();
  await waitUntilVisible(page, page.locator('a[href="/pilot"]').last());
};

/** 応答を返さない API。起動画面を出したままにする。 */
const pending = () => new Promise<never>(() => {});

defineShots({
  screen: "nav",
  title: "ナビ",
  api: { "/api/blueprints/collection": [], "/api/technologies/me": [] },
  states: [
    {
      id: "overview",
      title: "ログイン中",
      path: "/collection",
      ready: (page) => page.locator("main h1, main h2").first(),
      viewports: ["pc", "tablet", "phone"],
    },
    {
      id: "menu",
      title: "メニューを開いた",
      path: "/collection",
      ready: (page) => page.locator("main h1, main h2").first(),
      prepare: openMenu,
      viewports: ["phone"],
    },
    {
      id: "signed-out",
      title: "未ログイン",
      path: "/sign-in",
      signedOut: true,
      ready: (page) => page.getByText("SYSTEM LOGIN"),
      viewports: ["pc", "tablet"],
    },
    {
      id: "signed-out-menu",
      title: "未ログインでメニューを開いた",
      path: "/sign-in",
      signedOut: true,
      ready: (page) => page.getByText("SYSTEM LOGIN"),
      prepare: openMenu,
      viewports: ["phone"],
    },
    {
      id: "boot",
      title: "起動画面",
      path: "/",
      api: {
        "/api/missions": pending,
        "/api/mobile_suits": pending,
        "/api/entries/status": pending,
        "/api/pilots/me": pending,
        "/api/battles": pending,
      },
      ready: (page) => page.getByText("SYSTEM BOOTING"),
    },
  ],
});
