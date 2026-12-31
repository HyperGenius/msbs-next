// 画面の変更前後をダミーデータで撮影し、ビューアを開く
// 使い方は USAGE と docs/features/ui-shots.md を参照

import { spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { parseArgs } from "node:util"
import { hasShots, isValidIssue, PHASES, prune, saveScreen, shotsRoot, writeViewer } from "./store.mjs"

const FRONTEND = path.resolve(import.meta.dirname, "../..")
const SCENARIOS = path.join(FRONTEND, "tests", "shots")
/** 一括撮影の保存先。Issue番号の代わりに使う */
const OVERVIEW = "overview"
const API_URL = "http://127.0.0.1:8000"

const USAGE = `使い方:
  npm run shots -- before <Issue番号> <画面...>   変更前（現状）を撮る。撮影済みなら残す（撮り直すのは --force）
  npm run shots -- after  <Issue番号> <画面...>   変更後を撮る。前の「変更後」は置き換える
  npm run shots -- all                            全画面の通常表示を撮る。前の画像は置き換える
  npm run shots -- open                           ビューアを開く

オプション:
  --no-open   撮影の後にビューアを開かない
  --force     撮影済みの「変更前」を撮り直す

画面: ${listScreens().join(", ")}`

class UserError extends Error {}

function listScreens() {
  return fs
    .readdirSync(SCENARIOS)
    .filter((name) => name.endsWith(".shots.ts"))
    .map((name) => name.replace(/\.shots\.ts$/, ""))
}

/** 通常表示（状態 overview）のある画面 */
function listOverviewScreens() {
  return listScreens().filter((screen) =>
    /\bid: "overview"/.test(fs.readFileSync(path.join(SCENARIOS, `${screen}.shots.ts`), "utf8")),
  )
}

function capture(command, args) {
  const result = spawnSync(command, args, { cwd: FRONTEND, encoding: "utf8", timeout: 10_000 })
  return result.status === 0 ? result.stdout.trim() : null
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.on("error", reject)
    server.listen(0, () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

async function startServer(env, logFile) {
  const port = await freePort()
  const log = fs.openSync(logFile, "w")
  // 別のプロセスグループにし、止めるときに自分が起動した分（next の子プロセスまで）だけを止める
  const child = spawn("npx", ["next", "dev", "-p", String(port)], {
    cwd: FRONTEND,
    env,
    detached: true,
    stdio: ["ignore", log, log],
  })
  const stop = () => {
    try {
      process.kill(-child.pid, "SIGTERM")
    } catch {
      // すでに終わっている
    }
  }
  const baseURL = `http://localhost:${port}`
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline && child.exitCode === null) {
    try {
      const res = await fetch(`${baseURL}/sign-in`, { signal: AbortSignal.timeout(60_000) })
      if (res.ok) return { baseURL, stop }
    } catch {
      // まだ起動していない
    }
    await new Promise((r) => setTimeout(r, 300))
  }
  stop()
  const tail = fs.readFileSync(logFile, "utf8").trim().split("\n").slice(-15).join("\n")
  throw new UserError(`next dev を起動できませんでした（同じフォルダで起動中なら止めてください）\n${tail}`)
}

function runPlaywright(env, screens) {
  return new Promise((resolve) => {
    const child = spawn(
      "npx",
      ["playwright", "test", "-c", "tools/ui-shots/playwright.config.ts", ...screens.map((s) => `/${s}.shots.ts`)],
      { cwd: FRONTEND, env, stdio: "inherit" },
    )
    child.on("close", resolve)
  })
}

/** 1枚ごとの記録（kit.ts が書く *.json）を、画面ごとの meta にまとめる */
function readStaged(dir) {
  if (!fs.existsSync(dir)) return null
  const names = fs.readdirSync(dir).filter((name) => name.endsWith(".json"))
  const shots = names.map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")))
  names.forEach((name) => fs.rmSync(path.join(dir, name)))
  if (shots.length === 0) return null
  const states = new Map()
  for (const { state, title, shot } of shots.sort((a, b) => a.order - b.order)) {
    if (!states.has(state)) states.set(state, { id: state, title, shots: [] })
    states.get(state).shots.push(shot)
  }
  return {
    title: shots[0].screenTitle,
    expected: shots[0].expected,
    count: shots.length,
    states: [...states.values()],
    unmocked: [...new Set(shots.flatMap((s) => s.unmocked))].sort(),
  }
}

function openViewer(file, shouldOpen) {
  console.log(`\nビューア: ${file}`)
  if (!shouldOpen) return
  const command = process.platform === "darwin" ? "open" : "xdg-open"
  spawn(command, [file], { detached: true, stdio: "ignore" }).on("error", () => {}).unref()
}

async function shoot(phase, issue, requested, options) {
  if (!isValidIssue(issue)) throw new UserError(`Issue番号を指定してください\n\n${USAGE}`)
  const available = listScreens()
  const unknown = requested.filter((s) => !available.includes(s))
  if (requested.length === 0 || unknown.length > 0) {
    throw new UserError(`画面を指定してください${unknown.length ? `（無い画面: ${unknown.join(", ")}）` : ""}\n\n${USAGE}`)
  }

  const root = shotsRoot()
  const screens = [...new Set(requested)].filter((screen) => {
    const keep = phase === "before" && !options.force && hasShots(root, issue, phase, screen)
    if (keep) console.log(`${screen}: 「変更前」は撮影済みなので残します（撮り直すときは --force）`)
    return !keep
  })
  const failed = screens.length > 0 ? await capturePages(root, phase, issue, screens) : []
  finish(root, failed, options)
}

async function shootAll(options) {
  const root = shotsRoot()
  const screens = listOverviewScreens()
  const skipped = listScreens().filter((screen) => !screens.includes(screen))
  if (skipped.length > 0) console.log(`通常表示（overview）が無いので撮らない画面: ${skipped.join(", ")}`)
  const failed = await capturePages(root, "before", OVERVIEW, screens, { UI_SHOTS_ONLY_OVERVIEW: "1" })
  finish(root, failed, options)
}

function finish(root, failed, options) {
  const removed = prune(root)
  if (removed.length > 0) console.log(`古い画像を片付けました: ${removed.map((i) => `#${i}`).join(", ")}`)
  openViewer(writeViewer(root), !options["no-open"])
  if (failed.length > 0) {
    throw new UserError(`撮れなかった画面: ${failed.join(", ")}（前の画像があれば、そのまま残しています）`)
  }
}

async function capturePages(root, phase, issue, screens, extraEnv = {}) {
  if (!fs.existsSync(path.join(FRONTEND, "node_modules"))) throw new UserError("先に npm ci を実行してください")
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "ui-shots-"))
  // UI_SHOTS=1 で Clerk をモックに差し替える（next.config.ts）。API の応答は kit.ts がすべて固定する
  const env = { ...process.env, UI_SHOTS: "1", NEXT_PUBLIC_API_URL: API_URL, NEXT_TELEMETRY_DISABLED: "1" }
  let server = null
  const cleanup = () => {
    server?.stop()
    fs.rmSync(work, { recursive: true, force: true })
  }
  const onSignal = () => {
    cleanup()
    process.exit(130)
  }
  process.once("SIGINT", onSignal)
  process.once("SIGTERM", onSignal)
  try {
    server = await startServer(env, path.join(work, "next.log"))
    await runPlaywright(
      { ...env, ...extraEnv, UI_SHOTS_WORK: work, UI_SHOTS_API_URL: API_URL, UI_SHOTS_BASE_URL: server.baseURL },
      screens,
    )
    const title = issue === OVERVIEW ? "主要ページ" : /^\d+$/.test(issue)
      ? capture("gh", ["issue", "view", issue, "--json", "title", "-q", ".title"])
      : null
    const commit = capture("git", ["rev-parse", "--short", "HEAD"])
    const branch = capture("git", ["branch", "--show-current"])
    const failed = []
    for (const screen of screens) {
      const stagedDir = path.join(work, "shots", screen)
      const staged = readStaged(stagedDir)
      if (!staged || staged.count !== staged.expected) {
        failed.push(screen)
        continue
      }
      const { unmocked, title: screenTitle, states } = staged
      const meta = { title: screenTitle, takenAt: new Date().toISOString(), branch, commit, states }
      const dest = saveScreen(root, { issue, title, phase, screen, stagedDir, meta })
      const label = issue === OVERVIEW ? "今の画面" : phase === "before" ? "変更前" : "変更後"
      console.log(`\n${screenTitle}（${label}）`)
      for (const state of states) {
        for (const shot of state.shots) {
          const overflow = shot.overflowX > 0 ? `  ※横に${shot.overflowX}pxはみ出し` : ""
          console.log(`  ${path.join(dest, shot.file)}${overflow}`)
        }
      }
      if (unmocked.length > 0) console.log(`  応答を用意していない API（[] を返した）: ${unmocked.join(", ")}`)
    }
    return failed
  } finally {
    process.off("SIGINT", onSignal)
    process.off("SIGTERM", onSignal)
    cleanup()
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { "no-open": { type: "boolean" }, force: { type: "boolean" }, help: { type: "boolean", short: "h" } },
  })
  const [command, issue, ...screens] = positionals
  if (values.help || !command) return console.log(USAGE)
  if (command === "open") return openViewer(writeViewer(shotsRoot()), !values["no-open"])
  if (command === "all") {
    if (issue) throw new UserError(`all に画面や Issue番号は指定できません\n\n${USAGE}`)
    return shootAll(values)
  }
  if (!PHASES.includes(command)) throw new UserError(USAGE)
  await shoot(command, issue, screens, values)
}

main().catch((error) => {
  console.error(error instanceof UserError || error.code?.startsWith("ERR_PARSE_ARGS") ? error.message : error)
  process.exitCode = 1
})
