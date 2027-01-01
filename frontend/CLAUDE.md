# CLAUDE.md 

このファイルは、Claude Code がこのリポジトリの`frontend`ディレクトリで作業する際の規約・構造・判断基準を記述します。

## サービス層の構造

`frontend/src/services/` は **ドメインごとに分割されたファイル群** と、後方互換バレルファイルで構成されます。

```
services/
├── api.ts          ← バレル（全ドメインを re-export）後方互換のため維持
├── auth.ts         ← 認証ユーティリティ（全サービスが import）
├── battle.ts       ← バトル結果の取得・既読マーク
├── blueprints.ts   ← 設計図コレクション（図鑑）
├── technologies.ts ← 技術Lv・技術断片の進捗
├── entry.ts        ← バトルエントリー
├── friends.ts      ← フレンド申請・承認・拒否・解除
├── leaderboard.ts  ← リーダーボード・プレイヤー検索
├── localSim.ts     ← ローカルシミュレーション結果（/dev/sim、開発環境専用）
├── mobileSuit.ts   ← 機体の取得・更新
├── pilot.ts        ← パイロット CRUD・ステータス配分
├── shop.ts         ← ショップ商品一覧・購入
├── skills.ts       ← スキル習得・レベルアップ
├── teams.ts        ← チーム作成・招待・Ready・離脱・エントリー
├── theaters.ts     ← 戦域予報
├── missions.ts     ← エントリーできる作戦の一覧
└── upgrades.ts     ← 機体強化プレビュー・実行
```

### auth.ts が提供するもの

| エクスポート | 説明 |
|---|---|
| `API_BASE_URL` | バックエンド URL（環境変数 or `http://127.0.0.1:8000`） |
| `getAuthToken()` | Clerk セッショントークンを取得（SSR では null） |
| `fetcher` | SWR 用の認証付き fetch 関数 |
| `useAuthFetcher()` | React Hook（Clerk の `useAuth` を使用） |
| `authKey(url, isLoaded, isSignedIn)` | SWR キーを認証状態に応じて返す |

### 新しいドメインサービスを追加するとき

1. `services/<domain>.ts` を作成してロジックを記述
2. `services/api.ts` に `export * from "./<domain>"` を追加
3. 既存の `@/services/api` インポートは引き続き動作する（バレル経由）

---

## 型定義層の構造

`frontend/src/types/` も同様にドメイン分割＋バレルパターンです。

```
types/
├── battle.ts       ← バレル（全型を re-export）後方互換のため維持
├── admin.ts        ← 管理者用型
├── battleCore.ts   ← バトルログ・バトル結果・BattleRoom・BattleEntry など
├── blueprint.ts    ← 設計図コレクション（図鑑）・技術Lvの進捗
├── geometry.ts     ← Position 型など空間座標
├── leaderboard.ts  ← ランキング・EnrichedPlayerProfile
├── localSim.ts     ← ローカルシミュレーションの世代・1戦分（/dev/sim）
├── mobileSuit.ts   ← MobileSuit・戦術設定など
├── pilot.ts        ← Pilot・Faction・ステータス
├── shop.ts         ← ショップ商品・強化プレビュー・武器管理
├── skill.ts        ← スキル定義・SkillId
├── social.ts       ← Friend・Team・チームメンバー
├── theater.ts      ← 戦域予報
├── mission.ts      ← 作戦（選べる作戦・作戦の結果・撤退ポイント）
├── character.ts    ← 場面で話す人物の共通の型
├── mechanic.ts     ← 整備長の定義とセリフの差し込み欄
├── operator.ts     ← オペレーターの定義とセリフの差し込み欄
└── weapon.ts       ← Weapon・WeaponType
```

> **注意**: `battle.ts` はバレルとして残す。実装ファイルは `battleCore.ts` と命名する（名前衝突回避）。

### 型ファイルの依存関係（循環参照なし）

```
geometry → (なし)
weapon   → (なし)
mobileSuit → geometry, weapon
battleCore → geometry, mobileSuit, mission
pilot      → (なし)
skill      → pilot
shop       → weapon, mobileSuit
leaderboard → mobileSuit
social     → (なし)
blueprint  → shop
admin      → weapon
theater    → (なし)
mission    → geometry, theater
character  → (なし)
operator   → character
mechanic   → character
localSim   → geometry, mobileSuit, battleCore, mission
```

---

## サインアップウィザードの構造

`frontend/src/app/sign-up/[[...sign-up]]/` は **6フェーズのウィザード**です（勢力 → 連絡先 → 認証 → パイロット → 確認 → 入隊許可）。

```
sign-up/[[...sign-up]]/
├── page.tsx              ← JSX オーケストレーター（ロジックなし）
├── _constants.ts         ← 定数・ユーティリティ関数（WizardPhase, PHASE_LABELS など）
└── _hooks/
    └── useSignUpFlow.ts  ← ウィザード全ステート＆ハンドラー
```

勢力・経歴・ボーナス・確認の部品と、経歴やステータスの定数は `src/app/onboarding/` の `_components/` と `_constants.ts` にあり、パイロット登録（`/onboarding`）と共用する。

### useSignUpFlow の重要な設計判断

- `completedAuthRef`: Phase 3 完了後のリダイレクトを防ぐフラグ
- `resumedAtPhase3`: セッション再開時に「戻る」ボタンを無効にする
- `handlePhase5Submit`: `useCallback` でラップ（Phase 6 のリトライボタンが参照するため）
- Phase 4 に「BACK」は置かない。認証は済んでいて、認証コードの入力に戻る意味がない

---

## コーディング規約

### 日本語コメント

**すべての新規ファイルと関数には日本語でコメントを書く。**

```typescript
/** パイロット情報を取得する（404 は isNotFound フラグとして扱い、エラーにしない） */
export function usePilot() { ... }

// スキルポイントが不足している場合はここで例外を投げる
if (!response.ok) { ... }
```

- 関数レベル: `/** ... */` JSDoc スタイル
- インライン: `// ...` 一行コメント
- 非自明な理由がある箇所のみ書く（自明な処理には不要）

### ファクション別テーマカラー

| ファクション | テーマ | カラー |
|---|---|---|
| FEDERATION | `accent` | `#00f0ff`（シアン） |
| ZEON | `secondary` | `#ffb000`（オレンジ） |

ユーティリティ関数は `_constants.ts` の `themeTextClass(v)` 等を使用する。

---

## テスト規約

### テストファイルの配置

```
frontend/tests/unit/
├── authUtils.test.ts             ← auth.ts の純粋関数
├── signUpConstants.test.ts       ← _constants.ts の関数・定数
├── pilotService.test.ts          ← pilot.ts の async 関数
├── mobileSuitService.test.ts     ← mobileSuit.ts の async 関数
├── battleService.test.ts         ← battle.ts の async 関数
├── entryService.test.ts          ← entry.ts の async 関数
├── shopService.test.ts           ← shop.ts の async 関数
├── skillsService.test.ts         ← skills.ts の async 関数
├── upgradeService.test.ts        ← upgrades.ts の async 関数
├── teamsService.test.ts          ← teams.ts の async 関数
└── friendsService.test.ts        ← friends.ts の async 関数
```

### テストに含めない対象

- **SWR フック**（`usePilot`, `useCurrentTeam` など）: `environment: 'node'` のため jsdom が使えず React レンダリング不可
- React コンポーネント: React Testing Library が未設定

### 標準的なサービステストのパターン

```typescript
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { someFn } from "@/services/domain";

// getAuthToken だけモック、他は実装をそのまま使う
vi.mock("@/services/auth", async () => {
  const actual = await vi.importActual<typeof import("@/services/auth")>("@/services/auth");
  return { ...actual, getAuthToken: vi.fn().mockResolvedValue("test-token") };
});

/** 成功レスポンスを生成するヘルパー */
const mockOk = (data: unknown = {}) =>
  ({ ok: true, json: () => Promise.resolve(data) } as unknown as Response);

/** APIエラーレスポンスを生成するヘルパー */
const mockErr = (detail: string, status = 400) =>
  ({
    ok: false,
    status,
    statusText: "Bad Request",
    json: () => Promise.resolve({ detail }),
  } as unknown as Response);

beforeEach(() => { vi.stubGlobal("fetch", vi.fn()); });
afterEach(() => { vi.unstubAllGlobals(); });
```

### 各サービス関数でカバーすべきテストケース

1. 成功時に期待する値を返す
2. 正しい HTTP メソッドとエンドポイント URL で fetch を呼ぶ
3. 正しい JSON ボディを送信する
4. `Authorization: Bearer <token>` ヘッダーを付与する
5. エラーレスポンスの `detail` フィールドでエラーを投げる
6. `detail` がない場合はステータスコードを含むフォールバックメッセージを投げる

### テストの実行

```bash
# npm run test は存在しない。必ず vitest を直接実行する
cd frontend && npx vitest run tests/unit/

# ストーリーの描画テスト。CI では動かないので、ストーリーのある部品を変えたら手元で実行する
cd frontend && npx vitest run --project storybook src/components/BattleViewer
```

---

## バレルファイルパターン（後方互換性の維持）

既存の import パスを壊さずにファイルを分割するには、元のファイルをバレルに書き換える。

```typescript
// services/api.ts（バレル化後）
export * from "./pilot";
export * from "./mobileSuit";
// ... 他のドメイン
```

これにより `import { usePilot } from "@/services/api"` は引き続き動作する。

---

## パイロットステータス体系

### StatKey と BonusAllocation（Phase E-1 以降）

```typescript
// frontend/src/app/onboarding/_types.ts
export type StatKey = "SHT" | "MEL" | "INT" | "REF" | "TOU" | "LUK";

// BonusAllocation = Record<StatKey, number>
// BONUS_POINTS_TOTAL = 5（サインアップウィザードのボーナス総量）
```

**`DEX` は廃止済み**。`StatKey` に `"DEX"` を追加してはいけない。

### Pilot 型のステータスフィールド（`frontend/src/types/pilot.ts`）

```typescript
sht: number;   // 射撃精度
mel: number;   // 格闘技巧
intel: number;
ref: number;
tou: number;
luk: number;
```

---

## backgrounds.json の二重管理

**同名ファイルが2箇所に存在する。両方を必ず同期して更新すること。**

| パス | 用途 |
|---|---|
| `frontend/src/data/backgrounds.json` | 入隊手続きとパイロット登録（`onboarding/_constants.ts`）が読み込む |
| `backend/data/master/backgrounds.json` | FastAPI ルーターが読み込む |

現在のベースステータスキー: `SHT`, `MEL`, `INT`, `REF`, `TOU`, `LUK`（`DEX` は存在しない）

---

## SciFi UIコンポーネント（`src/components/ui/`）の注意点

- `SciFiSelect` は `<option>` を子要素に渡す方式ではなく、**`options: { value, label }[]` prop必須**（`SciFiSelect.tsx`）。`<SciFiSelect><option>...</option></SciFiSelect>` のような書き方はできない
- `SciFiSelect` は既定で `w-full`（幅いっぱい）。フィルタバーなどで幅を詰めたい場合、`className` に通常の `w-auto` を渡しても効かないことがある（`w-full` が base クラス文字列に先に埋め込まれており、Tailwindの生成順序次第でどちらが勝つか不定なため）。確実に上書きするには `!w-auto`（important修飾子）を使う。同様に `!px-2 !py-2 !text-xs` のようにpadding/font-sizeも上書き可能
- `SciFiButton` は `primary`/`secondary`/`accent`/`danger` の**塗りつぶしvariantのみ**で、アウトライン（枠線のみ）variantは存在しない。ボーダーのみ→hover/active時に反転する強調ボタンが欲しい場合は `SciFiButton` を使わず素の `<button>` に自前でクラスを書く（例: `border border-[#00ff41] text-[#00ff41] bg-transparent hover:bg-[#00ff41] hover:text-black`）
- `SciFiCard` の `onClick` は `() => void`（イベント引数を受け取らない）。`(e) => e.stopPropagation()` のような使い方はできない。カード内のボタンでカードのクリックを止めたい場合は、そのボタン自身の `onClick` で `e.stopPropagation()` を呼ぶ
- `SciFiCard` は既定で `p-6` を持つ。`className="p-3"` を渡しても `p-6` が勝って余白が変わらない（`SciFiSelect` の `w-full` と同じ理由）。余白を詰めるときは `!p-3` のように important 修飾子を付ける

## 場面の型（背景・人物・操作）

ページは `components/scene/Scene.tsx` の型で作る（Epic #826）。仕様は `docs/features/scene.md` を参照。

- `Scene` は `main` の直下に置く。別の要素で包むと、スマートフォンで画面の高さに広がらない
- 戦域や環境ごとの分岐を画面の部品に書かない。背景は `components/scene/backdrops.ts` に登録する
- 画面を覆うモーダルは `Scene` の外に置くか、`createPortal` で `body` の直下に描く。中に描くと下部ナビに隠れる
- 話す人物は、ガレージが整備長（`types/mechanic.ts`・`data/mechanics.ts`）、ほかはオペレーター。
  セリフは `types/operator.ts` の `LINE_PLACEHOLDERS` と `data/operators.ts`（整備長は上の2つ）に足し、選び方は `utils/` の関数にしてテストする

## 画面の説明文はヘルプに置く

仕組みや手順の説明を、画面に常に出さない。見出しの横に `HelpButton`（`components/ui/HelpButton.tsx`）を1つ置き、その中に書く。
画面に残すのは、エラー・入力の条件・操作できない理由など、その場で必要な情報だけ。分け方は `docs/features/ui-help-modal.md` を参照。

## 強化・改造系モーダルのUI規約（Issue #413）

機体の改造（`SuitUpgradePanel.tsx`）と武器の改造（`WeaponUpgradeModal.tsx` の「改造」タブ = `WeaponUpgradePanel.tsx`）は、同じ部品で組んでいる。新しく強化・改造系のUI（ステータスを段階的に上げる操作）を追加する場合は、`SuitUpgradePanel.tsx` に揃えること。

### 共通レイアウト（`SuitUpgradePanel.tsx` が原型）

1ステータスにつき1行、以下の要素をこの順で並べる:

```
[ラベル / 次の1段階の値段] [ランクバッジ] [SciFiBlockIndicator] [-] [ステップ数] [+]
-------------------------------- 下に固定 --------------------------------
[所持クレジット → 確定後の残高]                              [長押しで確定]
```

- ステップ数はコンポーネント内 state（`pendingSteps: Record<string, number>`）で保持し、実際のAPI呼び出しは行わずクライアント側でシミュレーションしてプレビューする
- 複数ステータスがある場合も、下に固定した **1つの `HoldSciFiButton`（長押し確定）でまとめて一括確定**する。ステータスごとに個別の確定ボタンを設けない
- **クレジットを出すのは、行の「次の1段階の値段」と、下の「所持 → 確定後」の2か所だけ**（Issue #846）。行ごとの小計や、ボタンの中の合計は出さない
- ランクが上がるときは、上がったあとのランクを出して枠を光らせる
- 行は `UpgradeStatRow.tsx`、下の残高と確定ボタンは `UpgradeFooter.tsx`（どちらも `app/garage/components/`）を使う。画面ごとに書き直さない

### 生の数値（raw value）を表示しない

**ステータスの実数値（例: 威力「200」「→ 205」、命中率「85.0%」など）はUIに出力しない。** ランクバッジ（S〜E）と `SciFiBlockIndicator` の埋まり具合のみで、現在の強さ・改造後の変化を表現する。理由: 武器改造UIで一度、実数値を表示する行を追加したが、バックエンドAPIの `current_value`/`new_value` の意味（実効値かボーナス値か）を取り違えて誤表示するバグを生んだ経緯があり、そもそも生数値を出さない方針に倒すことで作り込みとバグの両方を避けている（`WeaponUpgradePanel.tsx` 参照。武器改造プレビューAPI自体は実効値を返すよう既に修正済みだが、UIでは使っていない）。

### コスト計算式はクライアント側にバックエンドと同じ式を複製する

`SuitUpgradePanel.tsx`（`EngineeringService` の式）・`app/garage/weaponUpgrade.ts`（`WeaponEngineeringService` の式。`WeaponUpgradePanel.tsx` と一覧の「改+N」表示が共有する）はいずれも、コスト計算・上限キャップの式をクライアント側に複製し、プレビュー用APIを都度呼ばずに `+`/`-` ボタン操作を即座に反映させている。**バックエンド側の定数（`BASE_*_COST`、除数、増分、上限）を変更した場合は、対応するフロントエンドの定数も必ず同期して更新すること。** 式がずれると、クライアント側の見積もりと実際にAPIで確定した結果が食い違う（コストや上限判定がずれる）。

### タブ切り替えのあるモーダルは固定高さにする（`max-h` にしない）

`WeaponUpgradeModal.tsx`（改造/狙う部位/装備 のタブ切り替え）のように**タブでコンテンツが差し替わるモーダル**は、外側コンテナに `h-[85dvh]` のような**固定高さ**を指定し、タブ内コンテンツ側を `overflow-y-auto flex-1` でスクロールさせること。`max-h-[85dvh]`（上限のみ）にすると、タブごとにコンテンツの実高さが異なるためモーダル自体の高さが伸縮し、ヘッダー・タブバーの表示位置がタブ切り替えのたびにずれてユーザーが混乱する（一度この実装で回帰させた経緯があるため要注意。Issue #413）。一方、タブが無く単一ビューのモーダル（`WeaponChangeModal.tsx`、`SciFiModal` ベースのモーダル全般）はコンテンツ量に応じて高さが変わって構わないため `max-h-[85dvh]` のままでよい。

確定のしかたが違う操作は、1つのモーダルのタブにまとめず、別々のモーダルに分ける（`garage/page.tsx` の改造・武装・戦術。Issue #846）。

`SciFiModal` でタブ付きモーダルを作る場合は `fixedHeightClass`（例: `h-[min(85dvh,40rem)]`）を渡す。外側のスクロールが無くなり、パネルが高さ固定の flex 列になるので、各タブ側で「`flex-1 min-h-0 overflow-y-auto` の中身 + `shrink-0` のフッター」を組む（`WeaponUpgradeModal.tsx` が実装例）。確定ボタンをフッターに置けば、中身をスクロールしなくても押せる。

タブを切り替えても確定前の入力（ペンディングの強化ステップなど）を残したい場合は、非表示のタブをアンマウントせず `hidden` クラスで隠す（`WeaponUpgradeModal.tsx` の `panelClass`）。条件付きレンダリングで切り替えると、タブを戻したときに state が初期化される。

## アイコンの扱い

プロジェクトにアイコンライブラリ（lucide-react, react-icons, heroicons等）は**導入されていない**。UIにアイコンが必要な場合は依存追加を避け、`stroke="currentColor"` ベースの最小限のインラインSVGをコンポーネント内にローカル関数として定義する。

**絵文字は使わない。** 環境ごとに形と色が変わるため、`src/` の文字列と JSX に書くと ESLint がエラーにする（Issue #782）。

| 区分 | 例 | 扱い |
|---|---|---|
| Unicode で絵文字とされる文字 | 📡 🎉 ▶ ◀ ⏸ ⚠ ⚔ ↩ ℹ | 禁止。アイコンにするか、装飾だけなら外す |
| 絵文字ではない記号 | ★ ● ◈ ✓ ✕ → ▲ ▼ | 文章中は可。モーダルの閉じるボタンは、`✕ CLOSE` などと書かず `components/ui/CloseButton.tsx` を使う |

文章の行に置くアイコンには `INLINE_ICON`、`SciFiButton` の文字の左に置くアイコンには `icon` を使う。環境（宇宙・地上など）のアイコンは `utils/environmentIcons.ts` にまとめている。

- 単一コンポーネント内でしか使わない一時的なアイコン: そのファイル内にローカル関数として定義する（例: `WeaponInventoryList.tsx` の `FilterIcon` / `TypeIcon` / `SortIcon` / `EmptyBoxIcon`）
- 複数コンポーネントで共有するアイコン: `frontend/src/components/icons/TablerIcons.tsx` に集約する。[Tabler Icons](https://tabler.io/icons)（outline, MIT License）のSVGパスをここに複製して使う。**新しいグローバルアイコンが必要になった場合も、このファイルに追記し、他のアイコンセットと混在させないこと**（`navItems.ts`, `Avatar.tsx` が利用例）
- 自作のアイコン: 世界観に合うものが Tabler に無いときだけ作り、`frontend/src/components/icons/OriginalIcons.tsx` に置く。並べたときにそろうよう、`outlineIconProps`（24x24・線の太さ 2・端と角は `round`）を使う
- ナビの行き先（URL・名前・アイコン）は `components/navItems.ts` にまとめ、`Header.tsx` と `BottomNav.tsx` で共用する。仕様は `docs/features/nav-avatar-ui-unification.md`

## BattleViewer（3Dビューア）の配色パレット

`frontend/src/components/BattleViewer/scene/` 配下の各コンポーネントは、以下の固定配色を使用している。

| 色 | 用途 | 定義箇所 |
|---|---|---|
| `#ff4444`（赤） | 敵ターゲットハイライトリング（`isTargeted`） | `MobileSuitMesh.tsx` |
| `#00ff00`（緑） | センサー範囲リング（`showSensorRange`） | `AnimatedSensorRing.tsx` |
| `#4488ff`（青） | 向き矢印（`heading`）、自機識別リング（`isSelf`、Issue #426）、友軍の細いリング（`allyLabel`、Issue #687。自機は幅広＋点滅、友軍は細い実線で区別） | `MobileSuitMesh.tsx` |
| `#ff9800`/`#2196f3` | 警告アイコン（弾切れ/クールダウン）。EN不足アイコン（`#ffeb3b`）は Issue #534 で廃止し、`BattleOverlay` のENゲージで示す | `MobileSuitMesh.tsx` |
| `#5a4a3a`/`#4a5a4a`（塗り）、`#b89b78`/`#8fb88f`（輪郭線） | 障害物本体（SPACE/GROUND）。輪郭線は塗りと同じ色相を明るくしたトーン | `ObstacleMesh.tsx` |
| `#8a3a3a`（塗り）＋既存の `#ff4444`（輪郭線） | LOS遮断中の障害物（`isBlocking`） | `ObstacleMesh.tsx` |
| `#4a3626`（幹）、`#2f5a2c`/`#3d6b34`/`#284d2a`（樹冠） | 森林（FOREST）の障害物＝木立。LOS遮断中は `ObstacleMesh` と同じ `#8a3a3a`（塗り）＋`#ff4444`（木立の半径のリング）（Issue #581） | `ForestGroves.tsx` |
| `#ffd84a`/`#ff5a4e`/`#9aa0a6` | ダメージ数字（与ダメージ/被ダメージ/MISS）。`#ffd84a` は着弾フラッシュのリングにも使う（Issue #531）。鍔迫り合いの文字・輪・火花の光も `#ffd84a` と着弾フラッシュの白（`#ffffff`）で描く（Issue #600） | `utils/index.ts` の `HIT_EFFECT_COLORS` |
| `#6fe6ff`/`#ffb36b` | 射線と武器名ラベルの帯（ビーム/実弾）（Issue #531）。`#6fe6ff` は自機の仕切り直しのアイコン（Issue #646、`DisengageIcon.tsx`）、撤退ポイントの破線の円（`RetreatPointMarker.tsx`）、友軍のラベルと離脱の文字（`RetreatCompleteNotice.tsx`、Issue #687）にも使う | `utils/index.ts` の `HIT_EFFECT_COLORS` |
| `#4caf50`/`yellow`/`red` | 機体の色（残り HP）。`#4caf50` は軽減表示と同じ緑（Issue #761） | `utils/index.ts` の `getHpColor` |
| `#ff8cf0`（ピンク） | NPC の通信。話した機体のリング、通信欄への破線、最新のセリフの印（Issue #759） | `utils/index.ts` の `COMM_COLOR` |

**新しい視覚要素（マーカー・リング・ラベル等）を追加する際、このパレットから外れる新規の色を独断で導入してはいけない。** 密集戦闘時の自機識別マーカー（Issue #426）で当初マゼンタ（`#ff00ff`）を新規に使ったが、既存パレットからの逸脱だとしてユーザーから差し戻された経緯がある。同種の要素と区別したい場合は、既存色を使い回した上で太さ・点滅（パルスアニメーション）・破線などの**表現方法の違い**で区別すること。既存パレットでは要件を満たせないと判断した場合は、実装前に新しい色の採用についてユーザーと協議すること。

---

## 人物・機体・背景の絵

絵柄の基準は `docs/ui-design/art-direction.md`、差し替えの手順は `docs/ui-design/art-assets.md` を参照。画像のパスを画面の部品に書かず、登録（`backdrops.ts`・`suitArt.ts`・人物の `portrait`）を変える。

---

## BattleViewer の 3D モデル（`BattleViewer/models/`）

仕様と手順は `docs/features/battle-viewer/mobile-suit-models.md` を参照。

| ファイル | 役割 |
|---|---|
| `<機体マスターの ID>.ts` | 素体のパーツ、付け根、取り付け位置、標準の盾 |
| `gear.ts` | 武器と盾の形、武器名からの選び方 |
| `loadout.ts` | 装備の取り付け、銃口の位置 |
| `buildGeometry.ts` | 機体と装備の結合、骨格 |
| `pose.ts` | 部位の角度。どの動きにするかは `utils/unitMotion.ts` が決める |

- **座標:** 足元が原点、正面が +X、右手側が +Z、全高 1。武器は握る位置が原点で、銃口が +X
- **1 機を 1 回で描く。** 部位や武器を別の mesh にしない。50 機で描画回数が増えて遅くなる。動かす部分は骨に割り当てる
- **武器と盾を機体のファイルに書かない。** `gear.ts` に置く。例外は、機体の装甲（ザクII の肩の盾）と飾り（背中の剣の柄）
- **武器の形は武器名で選ぶ。** 武器 ID では選べない（自動生成の NPC はランダム、装備品は接尾辞付き）
- **姿勢は時刻だけから計算する。** 経過を ref や state に持つと、シークや巻き戻しで崩れる
- **`heading` は胴体の向き。** 移動方向ではない。移動方向が要るときは `velocity_snapshot` を使う
- **機体の高さはカメラの距離で変わる。** 機体に合わせて置く演出は、`getModelHeightAt()` か `ModelHeightOffset` で毎フレーム位置を決める
- **見た目は Storybook で確かめる。** 28px と 44px で、武器を外しても見分けられること（`MobileSuitModel/ComparisonUnarmed`）
- **機体を足したら `components/silhouette/suitArt.ts` に配色を足す。** ガレージなどの絵に使う
- **ビューアの外で形を見せるときは `components/silhouette/` を使う。** 場所ごとに `Canvas` を置くと、WebGL コンテキストの上限を超える
- **速さは本番ビルドの Storybook で、変更前と後を測る。** 開発サーバーの値は使わない（`docs/setup/storybook-setup.md` の「3D の描画の速さを測る」）

---

## SWRフックはコンポーネント側で直接呼んでよい（プロップドリリング不要）

親コンポーネントが既に同じデータソースを別条件で fetch している場合でも、子コンポーネントが異なるクエリパラメータで取得したい時は、子側で直接 SWR フック（`usePlayerWeapons(unequippedOnly)` など）を呼び出してよい。SWR は同一URLをグローバルキャッシュキーとして重複排除するため、条件が親と同じ（例: フィルタOFF時）であれば追加のネットワークリクエストは発生せず、条件が異なる（例: `?unequipped=true` を付けたい時）場合だけ新しいキーとして取得される。`playerWeapons` を毎回 prop で渡す設計より、こちらの方が「必要な時だけ絞り込みクエリを叩く」実装をシンプルに保てる（`WeaponInventoryList.tsx` 参照）。

## 武器の装備状態の正（Garage関連UI）

`MobileSuit.weapons`（JSON列、バトルエンジン用スナップショット）と `PlayerWeapon.equipped_ms_id`/`equipped_slot`（正規化された装備状態）の**2つの情報源が並存**している。Garage画面などで「どの武器がどのMSに装備されているか」を表示する場合は、必ず `PlayerWeapon` 側のフィールドを正として使うこと。`MobileSuit.weapons` は装備操作のたびに追随更新されるが、あくまでバトルエンジンが直接参照するためのスナップショットであり、UI表示のソースにしない。

## ルートレイアウトとページルート要素の規約（Issue #409）

`frontend/src/app/layout.tsx` の `RootLayout` は次の構造になっている。

```tsx
<body className="... flex flex-col h-[100dvh] overflow-hidden md:h-auto md:min-h-screen md:overflow-visible">
  <Header />
  <main className="flex-1 overflow-y-auto md:overflow-visible">
    {children}
  </main>
  {/* BottomNavはfixed配置のためflowから外れる。mainの高さをその分だけ事前に縮めておくためのスペーサー */}
  <div className="h-[58px] shrink-0 md:hidden" aria-hidden="true" />
  <BottomNav />
</body>
```

- モバイル幅では `body` が `h-[100dvh] overflow-hidden` で画面高さに固定され、`main` が `flex-1 overflow-y-auto` でスクロール領域になる。`BottomNav`（`fixed bottom-0 h-[58px] md:hidden`）はflowから外れるため、`main` と `BottomNav` の間に同じ高さ `h-[58px]` のスペーサーを兄弟として置くことで `main` の実高さ（`flex-1` の配分結果）をあらかじめBottomNav分だけ縮めてある。
- **`main` 自体（`overflow-y-auto` が設定されたスクロールコンテナ）に `padding-bottom` を足してBottomNav分の余白を作ってはいけない。** `overflow-y-auto` 要素の `padding-bottom` は `box-sizing` に関わらず常に `scrollHeight` に加算されるため、`children` の実コンテンツが短くてもスクロールが発生してしまう回帰を招く（一度この実装で規約違反をやってしまった経緯があるため要注意）。BottomNav分のスペース確保は必ず上記のflexスペーサー方式で行う。
- 各ページ（`src/app/**/page.tsx`）のルート要素は、この `<main>` に**ネストされる**ことを前提に書くこと。
  - `min-h-screen`（`min-height: 100vh`）を指定しない。親の `<main>` の実高さ（＝ビューポート − BottomNavスペーサー。`Header` はモバイル幅では出ない）を最小値にしたい場合は `min-h-full` を使う。`min-h-screen` を使うと、コンテンツが無い/短いページでも常にビューポート全体以上の高さが強制され、外側 `main` の `scrollHeight` が `clientHeight` を上回って不要な縦スクロールが発生する。
  - ルート要素に `<main>` タグを使わない。`layout.tsx` 側で既に `<main>` があるため、ページ側でも使うと `<main>` が二重にネストされる（landmarkの重複）。`<div>` を使う。

詳細な経緯は `docs/features/layout-bottomnav-spacing.md` を参照。

## よくあるハマりポイント

| 状況 | 対処 |
|---|---|
| `npx tsc` が失敗する | `cd frontend && ./node_modules/.bin/tsc --noEmit` を使う |
| `npm run lint` で `react-hooks/set-state-in-effect` が出る | `useEffect` の本体で同期的に `setState` しない。props から決まる値は描画中に計算する（例: `CountdownTimer.tsx`）。props の変化で state を戻すときは、前回値を state に持って描画中に比較する（例: `HoldSciFiButton.tsx`）。`localStorage` は `useSyncExternalStore` で読む（例: `useOnboarding.ts`）。lint は CI（`frontend-ci.yaml`）と pre-commit で警告も失敗にしている（`--max-warnings=0`。Issue #568, #571） |
| Vitest で `vi is not defined` | `import { vi } from "vitest"` を明示的に書く（globals 無効） |
| `vi.mock` が hoisting されない | `vi.mock(...)` はファイル先頭の `import` より前に動作する（Vitest が自動 hoist） |
| SSR で `getAuthToken` が null を返す | 正常動作。`window.Clerk` はクライアントサイドのみ存在する |
| `types/battle.ts` の名前衝突 | バトル実装型は `battleCore.ts` に置く。`battle.ts` はバレル専用 |
| モーダルが BottomNav の裏に隠れる | `BottomNav` は `z-50 h-[58px] fixed bottom-0 md:hidden`。モーダルは `z-[60]` 以上にすること。また `items-center p-4` で上下均等マージンを確保すること。可能なら独自に `fixed inset-0` を書かず共通コンポーネント `components/ui/SciFiModal.tsx`（`z-[60]` 固定、`max-h-[85dvh]` + `overflow-y-auto`、Esc/オーバーレイクリックで閉じる実装済み）を使う。過去に `CustomizationModal.tsx`（`z-40`。Issue #846 で廃止）と、その上に重ねて開く `WeaponChangeModal.tsx`（`z-50`）が `SciFiModal` 導入前の実装のまま取り残され、この規約を満たしておらずBottomNavの裏に隠れる不具合になったことがある（Issue #413で `z-[60]`/`z-[70]` に修正）。`BattleDetailModal.tsx`（`history/`配下、独自に `fixed inset-0` を書いている）でも同じ理由で `z-50` のまま取り残されていたため `z-[60]` に修正した（Issue #423）。モーダルの上にさらにモーダルを重ねる場合は、外側より高い `z-index`（例: `z-[70]`）にすること |
| Battle History一覧（`/history`）でページ全体とRecordsカード内部の2箇所が同時にスクロールする | `frontend/src/app/history/page.tsx` のページルート要素を `min-h-full` のまま `BattleList.tsx` 側に固定 `max-h-[800px] overflow-y-auto` を持たせていたため、モバイル幅（`main` が `h-[100dvh]` で高さ固定される範囲）では `main` 自体のスクロールとRecordsカード内部のスクロールが二重に発生していた。修正では、ページルート要素を `h-full overflow-hidden md:h-auto md:overflow-visible flex flex-col` にして `main`（モバイル時は高さ固定）にぴったり合わせ、`BattleList.tsx` 側は固定 `max-h` をやめて `flex-1 min-h-0 overflow-y-auto` に変更した。これによりモバイルではRecordsカードのみがスクロールし（ページ自体はスクロール不要になる）、デスクトップ幅（`md:overflow-visible` でmainの高さ固定が外れる）では逆にRecordsカードは伸びるだけでスクロールせず、ウィンドウ側のスクロールのみが機能する（＝どちらの幅でもスクロール領域は常に1箇所）。新しく「一覧+詳細」系のページを作る際、内側に `max-h-[...]px` の固定値でスクロール領域を作ると、ページ側の高さが伸縮する限り同じ二重スクロールを再発する可能性があるため注意（Issue #423, PR #424） |
| モバイルでコンテンツ末尾が BottomNav の裏に隠れる／逆にコンテンツが無いのに縦スクロールできる | `frontend/CLAUDE.md`「ルートレイアウトとページルート要素の規約」参照。`main`（`overflow-y-auto`）自体に `padding-bottom` を足すと `scrollHeight` が常に加算されズレる。BottomNav分のスペースは `layout.tsx` 側のflexスペーサーで確保済みなので、ページ側は `min-h-screen` を使わない |
| `SciFiSelect` の幅・paddingが `className` で変わらない | base クラスに `w-full`/`px-4 py-2` が先に入っているため、`!w-auto` のように important修飾子を付けて上書きする |
| `getRankColor`（`utils/rankUtils.ts`）でランクEが灰色になる | 元々 `S`〜`D` のみ定義され `E` は `default` にフォールバックしていた。`E` 用のケースを追加済みだが、ランク関連の新規UIを書く際は S〜E 全ケースが期待通り色分けされるか確認する |
| 未ログイン状態で `/garage` 等の保護ルートにアクセスすると 404 になる | Clerkのルート保護（`protect-rewrite`）による意図した挙動。このリポジトリにはClerkテストトークンを使ったE2E（Playwright等）の仕組みが無い。どうしても実データに近い見た目をスクリーンショットで確認したい場合は、①モックpropsを渡すだけの一時ページ（例: `src/app/digest-preview/page.tsx`）を作る、②`middleware.ts` の `isPublicRoute` に一時的にそのパスを追加する、③ローカルdevサーバー + Playwright（`node -e` でも可、`chromium-cli` があればそちら）でスクリーンショットを撮る、④確認後に一時ページと `middleware.ts` の変更を必ず削除・`git checkout --` で元に戻す、という手順で対応できる（Issue #415 で実施）。恒常的な確認手段が必要になった場合のみ、Clerkテスト用の仕組みを別途検討する |
| sticky要素の直下・周囲がスクロール時に透けて重なって見える | 疑うべき箇所は2つ。①sticky要素自身の `mb-*`（margin）は背景色でカバーされないため、その隙間から下のコンテンツが透けて見える → `mb-*` ではなく `pb-*`（padding）にする。②**それでも直らない場合は親コンテナ側のpaddingを疑う**: 親に `p-*` を付けると、sticky要素（`top-0`）はそのpadding分だけ「コンテナ上端より下にずれた位置」で止まるため、コンテナ上端〜sticky要素の間に隙間ができ、そこをスクロール中のコンテンツが突き抜けて見える。この場合はpaddingを親から外し、sticky要素自身に持たせてコンテナの最上端に完全密着させ、他の子要素側に個別にpaddingを付け替える（`BattleList.tsx` の「Records」見出しで実際に①→②の順で2段階の修正が必要だった。Issue #415, PR #416 → #417）。念のため `z-10` 等の明示的な `z-index` も付けておくと安全。修正後は `elementFromPoint()` で重なり疑わしい座標のヒットテストを取るか、実データに近い件数・複数スクロール位置でPlaywrightスクリーンショットを撮って確認するのが確実 |
| BattleViewerの照準線（`TargetLine`）・射線（`TracerMesh`。Issue #531 以前は `AttackLine`）が実際のユニット位置と無関係な方向を指す | `useBattleSnapshot.ts` の `getBattleSnapshot()` が `pos = 直近position_snapshot + velocity_snapshot × dt` でログ間の位置を外挿している（`BattleScene.tsx` の各ラインはこの `pos` をそのまま使う）。`velocity_snapshot` はほぼ毎ティック付与されるが、撃破時の `DESTROYED` ログ（`backend/app/engine/combat.py`）には含まれないため、撃破後や長時間移動が無い区間では古い速度ベクトルのまま `dt` が伸び続け、実位置から大きくズレて外挿されてしまう。`getBattleSnapshot()` 内の `MAX_VELOCITY_EXTRAPOLATION_SECONDS`（Issue #421）で `dt` に上限を設け、超過時は外挿せず直近の実位置に留める形で修正済み。ライン描画系のロジックを追加・変更する際はこの `dt` 上限の前提を崩さないこと。詳細は `docs/features/battle-viewer/snapshot.md` を参照 |
