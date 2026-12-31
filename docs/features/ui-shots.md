# 画面の変更前後の撮影

画面を変えるときに、変更前後をダミーデータで撮り、Before/After で見比べる開発用のツール。
着手前は、変更前の画像に案を重ねた Artifact で画面構成を決める。実装後は、変更後を撮って見比べる。

対象はゲーム画面（`frontend/`）だけ。管理画面（`admin-tool/`）は撮らない。

API の応答はすべてダミーなので、撮影できたことは、API・DB・実データで動くことを意味しない。

## 使い方

`frontend/` で実行する。バックエンド・`.env.local`・Clerk へのログインは要らない。
初回だけ `npm ci` と `npx playwright install chromium-headless-shell` が要る。

```bash
npm run shots -- before 759 battle-viewer   # 変更前（現状）
npm run shots -- after 759 battle-viewer    # 変更後
npm run shots -- all                        # 主要ページの今の画面をまとめて撮る
npm run shots -- open                       # ビューアを開く
```

| オプション | 動作 |
|---|---|
| `--force` | 撮影済みの「変更前」を撮り直す（付けなければ残す） |
| `--no-open` | 撮影の後にビューアを開かない |

Claude Code からはスキル `/ui-shots`（`.claude/skills/ui-shots/SKILL.md`）で使う。案の作り方と Artifact への公開の手順もそこに書く。

### 主要ページをまとめて撮る

`all` は、全画面の通常表示（状態 `overview`）だけを撮る。UI の改善点を、全ページを見渡して探すときに使う。

- 保存先は `overview/`。撮るたびに置き換える。Before/After の比較には使わない
- `overview` の無い画面（バトルビューア）は撮らず、名前を出す
- `next dev` で撮るため、開発環境だけに出る部品（ホームの「即時シミュレーション」など）も写る

## 動き

1. 空いているポートで `next dev` を、環境変数 `UI_SHOTS=1` を付けて起動する
2. シナリオの状態 × 画面の幅（PC 1440・スマートフォン 390）を撮る。タブレット（820）と、ツールバーが出たスマートフォン（390×664）は、状態の `viewports` に指定したときだけ撮る
3. 全部撮れた画面だけ、保存先の画像と入れ替える。1枚でも失敗したら前の画像を残す
4. 起動した `next dev` を止め、古い画像を片付け、ビューアを作り直して開く

同じフォルダで `npm run dev` が動いていると、Next.js が2つ目の起動を断る。そのときは止めてから撮る。

### 認証

`next.config.ts` が `@clerk/nextjs` を `tools/ui-shots/clerk/` のモックに差し替え、ログイン済みの画面を出す。
モックは認証を素通りさせるので、`next dev` かつ `UI_SHOTS=1` のときだけ使う。`next build`・`next start` では差し替えない
（`tests/unit/uiShotsConfig.test.ts` で確かめている）。

### 通信

API（`http://127.0.0.1:8000`）へは届かず、シナリオの応答を返す。用意の無い GET は `[]`、書き込みは `{}` を返し、
`[]` を返したパスを最後に出す。それ以外の外部への通信は止める。

### 3D と演出

撮るたびに同じ場面になるよう、時計を止めてページを開き、1コマずつ進める。乱数も固定する。
Mac では GPU で描くため、線の縁や星にごくわずかな差は残る。
バトルビューアの多数の機体や着弾の場面では、同じコードでも数千画素の差が出ることがある。画素の一致ではなく、目で見て判断する。

## 保存先と片付け

`~/Pictures/msbs-next-shots/`（環境変数 `UI_SHOTS_DIR` で変えられる）。どの worktree から撮っても同じ場所に入る。

| パス | 内容 |
|---|---|
| `index.html` | 全 Issue のビューア |
| `overview/` | `all` で撮った主要ページ。中の構成は Issue と同じで、画像は `before/` に入る |
| `<Issue番号>/index.html` | その Issue だけのビューア。画像と一緒に Artifact として公開できる |
| `<Issue番号>/<before または after>/<画面>/` | 画像 |

Claude Code から Artifact に公開するときは、先に `/add-dir ~/Pictures/msbs-next-shots` で読めるようにする。

- 「変更前」は最初の1回を残し、「変更後」は撮るたびに置き換える
- 最後の撮影から14日たった Issue の画像とビューアを、次に撮ったときに消す。人が置いたファイルは残す

## ビューア

| 操作 | 動作 |
|---|---|
| ← / → | 画面の幅 → 状態 → 画面の順に進む |
| 画像をクリック | 等倍で開く |
| 拡大中の ↑ / ↓ | 変更前と変更後を同じ位置で切り替える |

## シナリオを足す

`frontend/tests/shots/<画面>.shots.ts` で `defineShots()` を呼ぶ（手本は `battle-viewer.shots.ts`）。

- `api` のダミーデータは変数に `src/types` の型を付ける。API の形が変わったときに `tsc` で気づける
- `[]` ではなくオブジェクトを返す API は `api` に足す。応答の形が合わずに画面が落ちると、理由を出して失敗する
- `ready` には、データが入った後に出て、変更前・変更後の両方にある要素を選ぶ
- 時計が止まっているので、`prepare` の中で時間のかかる表示を待つときは `waitUntilVisible()` を使う
- バトルの再生位置は `seekReplay(page, 秒)` で動かす。`{ zoomIn: true }` を渡すと、カメラをいちばん近くまで寄せる
- 画面には、通常表示の状態 `id: "overview"` を1つ用意する。`all` が `id: "overview"` という文字列で探すので、この形で書く
- `fullPage: true` を付けると、画面の高さを伸ばしてページの下端まで写す。中の一覧だけがスクロールする部分（戦績一覧など）は、見えている範囲だけ写る。画面の高さに合わせて伸びるページ（トップなど、`Scene` を使うページ）には付けない
- 開いたページから別のページへ転送されると、撮影は失敗する
- ログアウトした画面は `signedOut: true` を付ける

## 関連ファイル

| ファイル | 役割 |
|---|---|
| `frontend/tools/ui-shots/cli.mjs` | コマンド。起動・撮影・停止 |
| `frontend/tools/ui-shots/kit.ts` | シナリオの共通部品 |
| `frontend/tools/ui-shots/clerk/` | Clerk のモック |
| `frontend/tools/ui-shots/store.mjs` / `viewer.html` | 保存・片付け・ビューアの生成 |
| `frontend/tests/shots/` | 画面ごとのシナリオ |
