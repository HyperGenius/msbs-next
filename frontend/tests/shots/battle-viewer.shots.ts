import type { Page } from "playwright/test";
import type { BattleResult, BuildFinding } from "@/types/battle";
import {
  buildCrowdScenario,
  buildMotionScenario,
  buildNpcLineupScenario,
  buildPlayerDestroyedScenario,
  buildSkirmishObstacles,
  buildSkirmishScenario,
  buildStepScenario,
} from "@/components/BattleViewer/__stories__/battleScenarioFixtures";
import { defineShots, ndjson, seekReplay, waitUntilVisible } from "../../tools/ui-shots/kit";

/** バトル履歴の詳細（BattleViewer の再生画面）。Storybook と同じ、自機1機と敵2機のバトルを使う。 */

const { logs, player, enemies } = buildSkirmishScenario();
const [zaku, rickDom] = enemies;

const LONG_TEXT = "ここまで追い詰められるとは思わなかったが、まだ終わったわけではない。次の一撃で必ず決着をつけてやる！";

const BATTLE: BattleResult = {
  id: "battle-1",
  user_id: "user_ui_shots",
  mission_id: null,
  win_loss: "WIN",
  environment: "SPACE",
  viewer_preset: "SPACE",
  theater_name: "ソロモン宙域",
  environment_name: "宇宙",
  minovsky_density: 0.3,
  player_info: player,
  enemies_info: enemies,
  ms_snapshot: player,
  kills: 2,
  exp_gained: 320,
  credits_gained: 1500,
  is_read: true,
  created_at: "2026-12-28T03:00:00Z",
};

/** 名前とセリフがとても長いバトル。通信欄の省略と折り返しを確かめる。 */
const LONG_BATTLE: BattleResult = {
  ...BATTLE,
  enemies_info: [
    { ...zaku, name: "高機動型ザクII後期生産型 (NPC)", pilot_name: "Ingrid Mizushima" },
    { ...rickDom, name: "Prototype Rick Dom Zwei Custom (NPC)", pilot_name: "Maximilian von Hohenstein-Albrecht" },
  ],
};
const LONG_LOGS = logs.map((log) => (log.chatter ? { ...log, chatter: LONG_TEXT } : log));

/** 50機のバトル。機体の見分けやすさと、混み具合を確かめる。 */
const crowd = buildCrowdScenario();
const CROWD_BATTLE: BattleResult = { ...BATTLE, player_info: crowd.player, enemies_info: crowd.enemies, ms_snapshot: crowd.player };

/** 自動生成の NPC だけに出る機種を並べたバトル。 */
const lineup = buildNpcLineupScenario();
const LINEUP_BATTLE: BattleResult = { ...BATTLE, player_info: lineup.player, enemies_info: lineup.enemies, ms_snapshot: lineup.player };

/** 歩行・後退・ブースト・射撃・格闘などを並べたバトル。機体の姿勢を確かめる。 */
const motion = buildMotionScenario();
const MOTION_BATTLE: BattleResult = {
  ...BATTLE,
  environment: "GROUND",
  viewer_preset: "GROUND",
  theater_name: "オデッサ",
  environment_name: "地上",
  player_info: motion.player,
  enemies_info: motion.enemies,
  ms_snapshot: motion.player,
};
const MOTION_LOGS = ndjson(motion.logs);

/** 回避ステップ・踏み込み・バックステップを並べたバトル。 */
const step = buildStepScenario();
const STEP_BATTLE: BattleResult = { ...MOTION_BATTLE, player_info: step.player, enemies_info: step.enemies, ms_snapshot: step.player };
const STEP_API = { "/api/battles": [STEP_BATTLE], [`/api/battles/${BATTLE.id}/logs`]: ndjson(step.logs) };

/** 自機が 5.0 秒で撃破されるバトル。 */
const destroyed = buildPlayerDestroyedScenario();
const DESTROYED_BATTLE: BattleResult = {
  ...BATTLE,
  win_loss: "LOSE",
  kills: 0,
  player_info: destroyed.player,
  enemies_info: destroyed.enemies,
  ms_snapshot: destroyed.player,
};
const DESTROYED_LOGS = ndjson(destroyed.logs);

/** 撤退支援の結果。友軍 3 機のうち 2 機の離脱で成功する。 */
const MISSION_SUCCESS = {
  mission_id: 1,
  win_loss: "WIN",
  objective_status: "SUCCESS",
  objective_progress: 2,
  objective_required: 2,
  objective_detail: { total: 3, lost: 1 },
} satisfies Partial<BattleResult>;
const MISSION_FAILURE = {
  ...MISSION_SUCCESS,
  win_loss: "LOSE",
  objective_status: "FAILURE",
  objective_progress: 1,
  objective_detail: { total: 3, lost: 2 },
} satisfies Partial<BattleResult>;

/** ログの末尾まで進める。 */
const seekToEnd = (page: Page) => seekReplay(page, logs[logs.length - 1].timestamp);

/** 撃破の時刻まで進め、終了のウィンドウに切り替わるのを待つ。 */
async function seekToDestroyed(page: Page) {
  await seekReplay(page, 5);
  await waitUntilVisible(page, page.getByText("獲得EXP"));
}

/** 森林のバトル。地面と木立があるときの見え方を確かめる。 */
const FOREST_BATTLE: BattleResult = {
  ...BATTLE,
  environment: "FOREST",
  viewer_preset: "FOREST",
  theater_name: "東南アジア密林",
  environment_name: "森林",
  obstacles_info: buildSkirmishObstacles(),
};

/** 伸びしろ2件と持ち味1件。 */
const FINDINGS: BuildFinding[] = [
  {
    kind: "BLOCKED_ATTACK",
    direction: "IMPROVEMENT",
    evidence: { reason: "EN_SHORTAGE", count: 9, steps: 84, attempts: 31 },
    suggestions: ["WEAPON", "MOBILE_SUIT"],
  },
  {
    kind: "ENGAGEMENT_RANGE",
    direction: "IMPROVEMENT",
    evidence: {
      weapon_id: "beam_rifle",
      weapon_name: "ビーム・ライフル",
      attempts: 16,
      optimal_range: 400,
      avg_distance_gap: 120.4,
      avg_hit_chance: 21.3,
      avg_optimal_hit_chance: 30.2,
    },
    suggestions: ["TACTICS_RANGE", "WEAPON"],
  },
  {
    kind: "DAMAGE_TYPE",
    direction: "STRENGTH",
    evidence: { damage_type: "PHYSICAL", hits: 5, damage: 280, total_damage: 351, max_hp: 1000, resistance: 0.35, prevented_damage: 151 },
    suggestions: [],
  },
];

/** 戦果の全項目が入ったバトル。 */
const SUMMARY_BATTLE: BattleResult = {
  ...BATTLE,
  attacks_received_count: 14,
  build_findings: FINDINGS,
  detection_summary: { captured: 2, total: 2 },
  weapon_accuracy_summary: [
    { weapon_name: "ビーム・ライフル", hits: 9, attempts: 16 },
    { weapon_name: "頭部バルカン", hits: 5, attempts: 12 },
    { weapon_name: "ビーム・サーベル", hits: 2, attempts: 3 },
  ],
  part_hit_summary: {
    taken: { TORSO: { hits: 3, damage: 210 }, LEFT_ARM: { hits: 2, damage: 96 }, RIGHT_LEG: { hits: 1, damage: 45 } },
    dealt: { RIGHT_ARM: { hits: 11, damage: 1320 }, RACK: { hits: 5, damage: 140 } },
  },
  loot: [
    {
      kind: "BLUEPRINT",
      blueprint_id: "bp-1",
      target_type: "MOBILE_SUIT",
      target_id: "rick_dom",
      is_new: true,
      credits_awarded: 0,
      target_name: "リック・ドム",
    },
  ],
};

/** 集計を始める前のバトル。デブリーフィングと総評が出ない。 */
const LEGACY_BATTLE: BattleResult = { ...SUMMARY_BATTLE, build_findings: null };

/** デブリーフィングを開く。タブが無い変更前の画面では、戦果を開く。 */
async function openDebriefing(page: Page) {
  await seekReplay(page, 2.5);
  const tab = page.getByRole("tab", { name: "デブリーフィング" });
  await ((await tab.count()) ? tab : page.getByRole("tab", { name: "戦果" })).click();
}

const DETAIL = {
  path: `/history?battle=${BATTLE.id}`,
  ready: (page) => page.getByRole("button", { name: "再生", exact: true }),
} satisfies Partial<Parameters<typeof defineShots>[0]["states"][number]>;

defineShots({
  screen: "battle-viewer",
  title: "バトルの再生",
  api: {
    "/api/missions": [],
    "/api/battles": [BATTLE],
    [`/api/battles/${BATTLE.id}/logs`]: ndjson(logs),
  },
  states: [
    { ...DETAIL, id: "start", title: "開始", prepare: (page) => seekReplay(page, 0) },
    {
      ...DETAIL,
      id: "summary",
      title: "戦果",
      api: { "/api/battles": [SUMMARY_BATTLE] },
      viewports: ["pc", "phone", "phoneShort"],
      prepare: async (page) => {
        await seekReplay(page, 2.5);
        // 戦果をタブに分ける前の画面には、タブが無い
        const tab = page.getByRole("tab", { name: "戦果" });
        if (await tab.count()) await tab.click();
      },
    },
    {
      ...DETAIL,
      id: "summary-legacy",
      title: "戦果（所見の集計が無いバトル）",
      api: { "/api/battles": [LEGACY_BATTLE] },
      prepare: async (page) => {
        await seekReplay(page, 2.5);
        await page.getByRole("tab", { name: "戦果" }).click();
      },
    },
    {
      ...DETAIL,
      id: "debriefing",
      title: "デブリーフィング（所見3件）",
      api: { "/api/battles": [SUMMARY_BATTLE] },
      viewports: ["pc", "phone", "phoneShort"],
      prepare: openDebriefing,
    },
    {
      ...DETAIL,
      id: "debriefing-none",
      title: "デブリーフィング（所見なし・敗北）",
      api: { "/api/battles": [{ ...SUMMARY_BATTLE, win_loss: "LOSE", kills: 0, build_findings: [] }] },
      prepare: openDebriefing,
    },
    {
      ...DETAIL,
      id: "summary-return",
      title: "再生中に他のタブを開いて戻る",
      api: { "/api/battles": [SUMMARY_BATTLE] },
      prepare: async (page) => {
        await seekReplay(page, 2.5);
        await page.getByRole("button", { name: "再生", exact: true }).click();
        await page.getByRole("tab", { name: "戦果" }).click();
        await page.getByRole("tab", { name: "リプレイ" }).click();
        // デブリーフィングを足す前の画面には、タブが無い
        const debriefing = page.getByRole("tab", { name: "デブリーフィング" });
        if (await debriefing.count()) {
          await page.getByRole("button", { name: "再生", exact: true }).click();
          await debriefing.click();
          await page.getByRole("tab", { name: "リプレイ" }).click();
        }
        // 一時停止していれば「再生」に戻り、再生位置も変わらない
        await page.getByRole("button", { name: "再生", exact: true }).waitFor();
        await page.getByText("Time: 2.5s").waitFor();
      },
    },
    { ...DETAIL, id: "enemy-hit", title: "自機の攻撃が命中", viewports: ["pc", "phone", "phoneShort"], prepare: (page) => seekReplay(page, 2.5) },
    {
      ...DETAIL,
      id: "enemy-hit-near",
      title: "自機の攻撃が命中（寄り）",
      prepare: (page) => seekReplay(page, 2.5, { zoomIn: true }),
    },
    {
      ...DETAIL,
      id: "npc-lineup",
      title: "NPC だけに出る機種（寄り）",
      api: { "/api/battles": [LINEUP_BATTLE], [`/api/battles/${BATTLE.id}/logs`]: ndjson(lineup.logs) },
      prepare: (page) => seekReplay(page, 2.5, { zoomIn: true }),
    },
    { ...DETAIL, id: "enemy-attack", title: "敵の攻撃で被弾", prepare: (page) => seekReplay(page, 3) },
    { ...DETAIL, id: "enemy-destroyed", title: "敵を撃破", prepare: (page) => seekReplay(page, 4.5) },
    {
      ...DETAIL,
      id: "ending-survived",
      title: "終了（バトルロイヤル・生存）",
      viewports: ["pc", "phone", "phoneShort"],
      prepare: seekToEnd,
    },
    {
      ...DETAIL,
      id: "ending-replayed",
      title: "終了から巻き戻し、もう一度末尾へ",
      viewports: ["pc"],
      prepare: async (page) => {
        const ending = page.getByText("獲得EXP");
        await seekToEnd(page);
        await waitUntilVisible(page, ending);
        await seekReplay(page, 2.5);
        await ending.waitFor({ state: "detached" });
        await seekToEnd(page);
        await waitUntilVisible(page, ending);
      },
    },
    {
      ...DETAIL,
      id: "ending-withdrawn",
      title: "終了（バトルロイヤル・被撃墜）",
      api: { "/api/battles": [DESTROYED_BATTLE], [`/api/battles/${BATTLE.id}/logs`]: DESTROYED_LOGS },
      prepare: seekToDestroyed,
    },
    {
      ...DETAIL,
      id: "ending-destroyed-message",
      title: "撃破の直後（撃破されました）",
      api: { "/api/battles": [DESTROYED_BATTLE], [`/api/battles/${BATTLE.id}/logs`]: DESTROYED_LOGS },
      prepare: (page) => seekReplay(page, 5),
    },
    {
      ...DETAIL,
      id: "ending-success",
      title: "終了（撤退支援・成功）",
      api: { "/api/battles": [{ ...BATTLE, ...MISSION_SUCCESS }] },
      prepare: seekToEnd,
    },
    {
      ...DETAIL,
      id: "ending-success-destroyed",
      title: "終了（撤退支援・自機が撃破されて成功）",
      api: {
        "/api/battles": [{ ...DESTROYED_BATTLE, ...MISSION_SUCCESS }],
        [`/api/battles/${BATTLE.id}/logs`]: DESTROYED_LOGS,
      },
      prepare: seekToDestroyed,
    },
    {
      ...DETAIL,
      id: "ending-failure",
      title: "終了（撤退支援・失敗）",
      api: { "/api/battles": [{ ...BATTLE, ...MISSION_FAILURE }] },
      prepare: seekToEnd,
    },
    {
      ...DETAIL,
      id: "motion",
      title: "機体の姿勢（地上）",
      api: { "/api/battles": [MOTION_BATTLE], [`/api/battles/${BATTLE.id}/logs`]: MOTION_LOGS },
      prepare: (page) => seekReplay(page, 2.5),
    },
    {
      ...DETAIL,
      id: "motion-near",
      title: "機体の姿勢（地上・寄り）",
      api: { "/api/battles": [MOTION_BATTLE], [`/api/battles/${BATTLE.id}/logs`]: MOTION_LOGS },
      prepare: (page) => seekReplay(page, 2.5, { zoomIn: true }),
    },
    {
      ...DETAIL,
      id: "motion-space",
      title: "機体の姿勢（宇宙）",
      api: {
        "/api/battles": [{ ...MOTION_BATTLE, environment: "SPACE", viewer_preset: "SPACE" }],
        [`/api/battles/${BATTLE.id}/logs`]: MOTION_LOGS,
      },
      prepare: (page) => seekReplay(page, 2.5),
    },
    { ...DETAIL, id: "step", title: "ステップ", api: STEP_API, prepare: (page) => seekReplay(page, 2.5) },
    {
      ...DETAIL,
      id: "step-near",
      title: "ステップ（寄り）",
      api: STEP_API,
      prepare: (page) => seekReplay(page, 2.5, { zoomIn: true }),
    },
    {
      ...DETAIL,
      id: "crowd",
      title: "50機",
      api: { "/api/battles": [CROWD_BATTLE], [`/api/battles/${BATTLE.id}/logs`]: ndjson(crowd.logs) },
      prepare: (page) => seekReplay(page, 2),
    },
    {
      ...DETAIL,
      id: "forest",
      title: "森林",
      api: { "/api/battles": [FOREST_BATTLE] },
      prepare: (page) => seekReplay(page, 1.5),
    },
    {
      ...DETAIL,
      id: "long-text",
      title: "名前とセリフが長い",
      api: { "/api/battles": [LONG_BATTLE], [`/api/battles/${BATTLE.id}/logs`]: ndjson(LONG_LOGS) },
      prepare: (page) => seekReplay(page, 3.5),
    },
  ],
});
