import { statSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MODELS_BY_MASTER_ID } from "@/components/BattleViewer/models";
import { BACKDROPS } from "@/components/scene/backdrops";
import { DEFAULT_SUIT_ART, getSuitArt, SUIT_ART } from "@/components/silhouette/suitArt";
import { GASTON_BECK } from "@/data/mechanics";
import { MINA_CRAWFORD } from "@/data/operators";
import type { ImageAsset } from "@/types/imageAsset";

const KB = 1024;
const PUBLIC_DIR = path.resolve(__dirname, "../../public");

const images = Object.entries(BACKDROPS).flatMap(([id, backdrop]) => ("pc" in backdrop ? [{ id, ...backdrop }] : []));
const pcBackdrops = images.map(({ id, pc }) => [`${id} pc`, pc] as const);
const phoneBackdrops = images.map(({ id, phone }) => [`${id} phone`, phone] as const);
const characters = [GASTON_BECK, MINA_CRAWFORD].map(({ id, portrait }) => [id, portrait] as const);
const suits = Object.entries(SUIT_ART).map(([id, { image }]) => [id, image] as const);

/** 登録された画像だけを、容量の上限と、背景の透過が要るかを付けて返す。 */
const registered = (
    entries: readonly (readonly [string, ImageAsset | undefined])[],
    maxBytes: number,
    needsAlpha: boolean,
) => entries.flatMap(([label, asset]) => (asset ? [{ label, asset, maxBytes, needsAlpha }] : []));

// スマートフォンの 1 画面で読む画像を、合計 200 KB 前後に抑える。遅めの 4G で約 1 秒にあたる
const ASSETS = [
    ...registered(pcBackdrops, 250 * KB, false),
    ...registered(phoneBackdrops, 100 * KB, false),
    ...registered(characters, 60 * KB, true),
    ...registered(suits, 80 * KB, true),
];

describe("差し替えられる画像", () => {
    it.each(ASSETS)("$label: ファイルがあり、寸法・容量・透過が決まりに合う", async ({ asset, maxBytes, needsAlpha }) => {
        const file = path.join(PUBLIC_DIR, asset.src);
        const { width, height, hasAlpha } = await sharp(file).metadata();
        expect({ width, height }).toEqual({ width: asset.width, height: asset.height });
        expect(statSync(file).size).toBeLessThanOrEqual(maxBytes);
        if (needsAlpha) expect(hasAlpha).toBe(true);
    });
});

describe("機体の見た目", () => {
    it("形のある機体には、すべて配色がある", () => {
        expect(Object.keys(SUIT_ART).sort()).toEqual(Object.keys(MODELS_BY_MASTER_ID).sort());
    });

    it("登録のない機体は、既定の配色にする", () => {
        expect(getSuitArt("new_suit")).toBe(DEFAULT_SUIT_ART);
        expect(getSuitArt("constructor")).toBe(DEFAULT_SUIT_ART);
        expect(getSuitArt(undefined)).toBe(DEFAULT_SUIT_ART);
    });
});
