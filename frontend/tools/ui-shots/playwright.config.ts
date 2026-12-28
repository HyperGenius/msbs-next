import path from "node:path";
import { defineConfig } from "playwright/test";

/** 撮影専用の設定。`npm run shots`（cli.mjs）から使う。 */
const work = process.env.UI_SHOTS_WORK;
if (!work) throw new Error("npm run shots から実行してください");

export default defineConfig({
  testDir: "../../tests/shots",
  testMatch: "*.shots.ts",
  outputDir: path.join(work, "playwright"),
  fullyParallel: true,
  workers: 3,
  timeout: 60_000,
  reporter: [["line"]],
  use: {
    baseURL: process.env.UI_SHOTS_BASE_URL,
    timezoneId: "Asia/Tokyo",
    locale: "ja-JP",
    // ソフトウェア描画では 3D が数倍遅い。Mac では GPU を使う。
    launchOptions: {
      args: process.platform === "darwin" ? ["--use-angle=metal"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    },
  },
});
