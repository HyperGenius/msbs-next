// 格納庫の背景を描き、public/backdrops/ に書き出す。使い方は docs/ui-design/art-assets.md を参照
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const outDir = path.join(root, "public/backdrops");

const VIEWS = {
  "hangar-pc": { width: 1440, height: 840, scale: 1.25, fovDeg: 33.8, offset: [0, 52] },
  "hangar-phone": { width: 390, height: 786, scale: 2, fovDeg: 62.3, offset: [-50, 59] },
};

const bundle = await build({
  entryPoints: [path.join(root, "tools/art/hangar.ts")],
  tsconfig: path.join(root, "tsconfig.json"),
  bundle: true,
  write: false,
  format: "iife",
});
const browser = await chromium.launch({
  args: process.platform === "darwin" ? ["--use-angle=metal"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await mkdir(outDir, { recursive: true });
  for (const [name, view] of Object.entries(VIEWS)) {
    const dataUrl = await page.evaluate((options) => window.renderHangar(options), view);
    await writeFile(path.join(outDir, `${name}.webp`), Buffer.from(dataUrl.split(",")[1], "base64"));
    console.log(`public/backdrops/${name}.webp`);
  }
} finally {
  await browser.close();
}
