import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { collect, hasShots, isValidIssue, prune, saveScreen, writeViewer } from "../../tools/ui-shots/store.mjs";

let root: string;
let staged: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "ui-shots-test-"));
  staged = fs.mkdtempSync(path.join(os.tmpdir(), "ui-shots-staged-"));
  fs.writeFileSync(path.join(staged, "start--pc.png"), "png");
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(staged, { recursive: true, force: true });
});

const NOW = new Date("2026-12-28T00:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

function save(issue: string, overrides: { phase?: string; title?: string | null; now?: Date } = {}): string {
  return saveScreen(root, {
    issue,
    title: `題名${issue}`,
    phase: "before",
    screen: "battle-viewer",
    stagedDir: staged,
    meta: { title: "バトルの再生", states: [] },
    now: NOW,
    ...overrides,
  });
}

describe("saveScreen", () => {
  it("撮り直すと前の画像を残さず入れ替える", () => {
    const dir = save("1", { phase: "after" });
    fs.writeFileSync(path.join(dir, "old--pc.png"), "png");

    save("1", { phase: "after", title: null });

    expect(fs.readdirSync(dir).sort()).toEqual(["meta.json", "start--pc.png"]);
    expect(hasShots(root, "1", "before", "battle-viewer")).toBe(false);
    // 題名を取れなかったときは前の題名を残す
    expect(collect(root)[0].title).toBe("題名1");
  });
});

describe("prune", () => {
  it("14日を過ぎた Issue だけを、ビューアごと消す", () => {
    save("1", { now: daysAgo(15) });
    save("2", { now: daysAgo(14) });
    writeViewer(root);

    expect(prune(root, NOW)).toEqual(["1"]);

    expect(fs.existsSync(path.join(root, "1"))).toBe(false);
    expect(hasShots(root, "2", "before", "battle-viewer")).toBe(true);
  });

  it("このツールが作っていないファイル・フォルダは残す", () => {
    save("1", { now: daysAgo(30) });
    fs.writeFileSync(path.join(root, "1", "proposal.html"), "案");
    fs.mkdirSync(path.join(root, "photos", "before"), { recursive: true });
    fs.writeFileSync(path.join(root, "photos", "before", "a.png"), "png");

    prune(root, NOW);

    expect(fs.readdirSync(path.join(root, "1"))).toEqual(["proposal.html"]);
    expect(fs.existsSync(path.join(root, "photos", "before", "a.png"))).toBe(true);
  });
});

describe("writeViewer", () => {
  it("新しい Issue から並べ、題名のタグでページが壊れない", () => {
    save("1", { now: daysAgo(3) });
    save("2", { title: "</script><b>$&", now: daysAgo(1) });

    const html = fs.readFileSync(writeViewer(root), "utf8");

    expect(collect(root).map(({ issue }) => issue)).toEqual(["2", "1"]);
    expect(html).not.toContain("__DATA__");
    expect(html).toContain("\\u003c/script>\\u003cb>$&");
  });

  it("Issue ごとのビューアは、その Issue の画像だけを相対パスで参照する", () => {
    save("1");
    save("2");
    writeViewer(root);

    const html = fs.readFileSync(path.join(root, "1", "index.html"), "utf8");

    expect(html).toContain('"base":"before/battle-viewer"');
    expect(html).toContain("題名1");
    expect(html).not.toContain("題名2");
  });
});

it.each([
  ["759", true],
  ["shop-list", true],
  ["../etc", false],
  ["", false],
  ["-x", false],
])("Issue の指定 %s", (value, expected) => {
  expect(isValidIssue(value)).toBe(expected);
});
