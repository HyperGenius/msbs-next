import fs from "node:fs";
import path from "node:path";
import { test, type Locator, type Page } from "playwright/test";
import type { Pilot } from "@/types/pilot";

/** 撮影の共通部品。シナリオは `tests/shots/<画面>.shots.ts` で `defineShots()` を呼ぶ。 */

const VIEWPORTS = {
  pc: { label: "PC", width: 1440, height: 900 },
  tablet: { label: "タブレット", width: 820, height: 1180 },
  phone: { label: "スマートフォン", width: 390, height: 844 },
  // iPhone の Safari で、ツールバーが出ているときのおおよその大きさ
  phoneShort: { label: "スマートフォン（ツールバーあり）", width: 390, height: 664 },
} as const;
type ViewportId = keyof typeof VIEWPORTS;
const DEFAULT_VIEWPORTS: ViewportId[] = ["pc", "phone"];
const VISIBLE_TIMEOUT_MS = 40_000;

/** NDJSON で返す応答。 */
class Ndjson {
  constructor(readonly rows: unknown[]) {}
}
export const ndjson = (rows: unknown[]) => new Ndjson(rows);

/**
 * API のパス（クエリは除く）→ GET の応答。
 * 値には `src/types` の型を付ける（API の形が変わったときに型エラーで気づくため）。クエリで変えるときは関数にする。
 */
type ApiMocks = Record<string, unknown | ((url: URL) => unknown)>;

interface ShotState {
  /** ファイル名に使う英数字 */
  id: string;
  /** ビューアに出す名前（「通常」「0件」など） */
  title: string;
  path: string;
  /** この状態だけ変える応答 */
  api?: ApiMocks;
  /** true ならログアウトした状態で開く */
  signedOut?: boolean;
  /** 撮ってよい状態になったら見える要素。データが入った後に出るものを選ぶ */
  ready: (page: Page) => Locator;
  /** `ready` の後にする操作（ダイアログを開く、再生位置を動かすなど） */
  prepare?: (page: Page) => Promise<void>;
  viewports?: ViewportId[];
  /** true ならページの下端まで写す。ページの中の一覧だけがスクロールする部分は、見えている範囲だけ写る */
  fullPage?: boolean;
}

interface ShotScenario {
  /** ファイル名（`<screen>.shots.ts`）と同じにする */
  screen: string;
  title: string;
  api: ApiMocks;
  /** 画面を開く日時。残り時間などの表示を固定する */
  now?: string;
  states: ShotState[];
}

export const PILOT: Pilot = {
  id: "pilot-ui-shots",
  user_id: "user_ui_shots",
  name: "テストパイロット",
  faction: "FEDERATION",
  background: "ACADEMY_ELITE",
  level: 12,
  exp: 3400,
  credits: 25800,
  skill_points: 3,
  skills: {},
  status_points: 0,
  sht: 12,
  mel: 10,
  intel: 9,
  ref: 11,
  tou: 8,
  luk: 7,
  awq: 5,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

/** ヘッダーなど、どの画面でも呼ぶ API の応答。 */
const COMMON_API: ApiMocks = { "/api/pilots/me": PILOT };

/** `npm run shots -- all` で撮る、ページの通常表示の状態。cli.mjs がシナリオの文字列から探す。 */
const OVERVIEW_STATE = "overview";

export function defineShots(scenario: ShotScenario) {
  const onlyOverview = process.env.UI_SHOTS_ONLY_OVERVIEW === "1";
  const states = scenario.states.filter((state) => !onlyOverview || state.id === OVERVIEW_STATE);
  const targets = states.flatMap((state) =>
    (state.viewports ?? DEFAULT_VIEWPORTS).map((viewport) => ({ state, viewport })),
  );
  targets.forEach(({ state, viewport }, order) => {
    test(`${scenario.title} ${state.title} ${VIEWPORTS[viewport].label}`, async ({ page }) => {
      const { label, width, height } = VIEWPORTS[viewport];
      const unmocked = await mockNetwork(page, { ...COMMON_API, ...scenario.api, ...state.api });
      // 時計を止めて開き、waitUntilVisible が進める。経過時間で動く演出も、撮るたびに同じ絵になる
      const now = Date.parse(scenario.now ?? "2026-12-28T12:00:00+09:00");
      await page.clock.install({ time: now });
      await page.clock.pauseAt(now + 1000);
      await page.addInitScript(fixRandom);
      if (state.signedOut) await page.addInitScript(() => Object.assign(window, { __uiShotsSignedOut: true }));
      await page.setViewportSize({ width, height });

      // 応答の形が合わずに画面が落ちたら、ready の時間切れを待たずに失敗させる
      const crashed = new Promise<never>((_, reject) =>
        page.once("pageerror", (error) =>
          reject(new Error(`画面でエラー: ${error.message}\n応答を用意していない API: ${[...unmocked].join(", ")}`)),
        ),
      );
      crashed.catch(() => {});
      const open = async () => {
        await page.goto(state.path);
        await waitUntilVisible(page, state.ready(page));
        await page.evaluate(() => document.fonts.ready);
        await state.prepare?.(page);
        if (state.fullPage) await growToFullPage(page);
      };
      await Promise.race([open(), crashed]);
      const opened = new URL(page.url()).pathname;
      const expected = new URL(state.path, page.url()).pathname;
      if (opened !== expected) throw new Error(`別の画面へ転送されました: ${expected} → ${opened}`);
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });

      const layout = await page.evaluate(measureLayout);
      const dir = path.join(process.env.UI_SHOTS_WORK ?? "", "shots", scenario.screen);
      const name = `${state.id}--${viewport}`;
      await page.screenshot({ path: path.join(dir, `${name}.png`), animations: "disabled" });
      fs.writeFileSync(
        path.join(dir, `${name}.json`),
        JSON.stringify({
          screenTitle: scenario.title,
          expected: targets.length,
          order,
          state: state.id,
          title: state.title,
          unmocked: [...unmocked],
          shot: { viewport, label, width, height, file: `${name}.png`, ...layout },
        }),
      );
    });
  });
}

// カメラの移動が収まるまで進める。
const SETTLE = { frames: 20, ms: 50 };
// 射線や命中の演出は約0.5秒で消えるため、見えている途中で止める。
const EFFECT = { frames: 5, ms: 40 };

// 1回で近づく量はわずかなので、いちばん近い距離で止まるまで繰り返す。
const ZOOM_IN = { times: 40, deltaY: -500 };

/** バトルの再生位置を動かし、演出の途中で時計を止める。`zoomIn` なら、カメラをいちばん近くまで寄せる。 */
export async function seekReplay(page: Page, seconds: number, { zoomIn = false } = {}) {
  // data-engine は three.js が描画の準備を終えると付く
  const canvas = page.locator("canvas[data-engine]");
  await waitUntilVisible(page, canvas);
  await advanceFrames(page, SETTLE);
  if (zoomIn) {
    for (let i = 0; i < ZOOM_IN.times; i++) {
      await canvas.dispatchEvent("wheel", { deltaY: ZOOM_IN.deltaY });
      await advanceFrames(page, { frames: 1, ms: SETTLE.ms });
    }
  }
  const seekBar = page.locator('input[type="range"]');
  await seekBar.fill(String(seconds));
  await seekBar.blur();
  await page.getByText(`Time: ${seconds.toFixed(1)}s`).waitFor();
  await advanceFrames(page, EFFECT);
}

/** 止めた時計を進めながら、要素が見えるのを待つ。`prepare` の中で待つときも、これを使う。 */
export async function waitUntilVisible(page: Page, locator: Locator) {
  const deadline = Date.now() + VISIBLE_TIMEOUT_MS;
  while (!(await locator.isVisible())) {
    if (Date.now() > deadline) throw new Error(`要素が見えません: ${locator}`);
    await advanceFrames(page, { frames: 1, ms: 20 });
  }
}

/**
 * スクロールが無くなるまで、画面の高さを伸ばす。
 * スマートフォンの幅では main がスクロールするため、Playwright の `fullPage` では下端まで写らない。
 */
async function growToFullPage(page: Page) {
  // 高さに合わせて伸びる要素があると、1回では足りない
  for (let i = 0; i < 3; i++) {
    const { scrollY } = await page.evaluate(measureLayout);
    if (scrollY <= 0) break;
    const { width, height } = page.viewportSize()!;
    await page.setViewportSize({ width, height: height + scrollY });
    await advanceFrames(page, SETTLE);
  }
}

/** 止めた時計を1コマずつ進める。まとめて進めると、React の描画が間に合わず 3D が空のまま写る。 */
async function advanceFrames(page: Page, { frames, ms }: { frames: number; ms: number }) {
  for (let i = 0; i < frames; i++) {
    await page.clock.runFor(ms);
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const { port1, port2 } = new MessageChannel();
          port1.onmessage = resolve;
          port2.postMessage(null);
        }),
    );
  }
}

/** 星の配置など、乱数で決まる見た目を固定する（ブラウザの中で動く）。 */
function fixRandom() {
  let seed = 1;
  Math.random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/**
 * 画面の幅からはみ出した量と、縦にスクロールする量（ブラウザの中で動く）。
 * 中でスクロールする要素と、文字を省略する要素の中身は数えない。
 */
function measureLayout() {
  const root = document.documentElement;
  let overflowX = 0;
  const visit = (el: Element) => {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0) overflowX = Math.max(overflowX, Math.round(rect.right - root.clientWidth));
    const { overflowX: mode } = getComputedStyle(el);
    const isPageFrame = rect.width >= root.clientWidth;
    if (mode !== "visible" && !isPageFrame) return;
    // 図の外側は切り取られて見えないので、はみ出しに数えない
    if (el instanceof SVGSVGElement) return;
    for (const child of el.children) visit(child);
  };
  visit(document.body);
  // スマートフォンの幅では、ページではなく main がスクロールする
  const scrollers = [root, ...document.querySelectorAll("main")];
  return { overflowX, scrollY: Math.max(...scrollers.map((el) => el.scrollHeight - el.clientHeight)) };
}

/** API を固定応答にし、ほかの外部への通信を止める。用意の無い GET は []、書き込みは {} を返す。 */
async function mockNetwork(page: Page, mocks: ApiMocks): Promise<Set<string>> {
  const unmocked = new Set<string>();
  const appOrigin = new URL(process.env.UI_SHOTS_BASE_URL ?? "").origin;
  const apiOrigin = new URL(process.env.UI_SHOTS_API_URL ?? "").origin;
  await page.route(/^https?:/, async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === appOrigin) return route.continue();
    if (url.origin !== apiOrigin) return route.abort();
    if (route.request().method() !== "GET") return route.fulfill({ json: {} });
    if (!(url.pathname in mocks)) {
      unmocked.add(url.pathname);
      return route.fulfill({ json: [] });
    }
    const mock = mocks[url.pathname];
    const body = await (typeof mock === "function" ? mock(url) : mock);
    if (body instanceof Ndjson) {
      return route.fulfill({
        contentType: "application/x-ndjson",
        body: body.rows.map((row) => JSON.stringify(row)).join("\n"),
      });
    }
    return route.fulfill({ json: body });
  });
  return unmocked;
}
