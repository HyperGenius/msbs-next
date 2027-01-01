# /dev/sim: 開発用バトルビューア

[ローカルバトルシミュレータの目次](../local-battle-simulator.md)

## /dev/sim: 開発用バトルビューア

`run` で保存した世代を、本番の履歴詳細と同じ部品でブラウザ再生する。開発環境（`npm run dev`）専用。

```bash
cd frontend
npm run dev
# http://localhost:3000/dev/sim を開く
```

1. 左の「世代」に世代が新しい順に並ぶ（ラベル・日時・戦闘数・勝敗・撃墜数・ロスター名・コミット。ピン留めは 📌）
2. 世代を選ぶと「バトル」に戦闘の一覧が出る（戦闘番号・勝敗・経過時間・撃墜数・打ち切り・シード）
3. バトルを選ぶと右側で再生する

* 選んだ世代とバトルは URL（`/dev/sim?gen=<世代ID>&battle=<戦闘番号>`）に入る。再読み込みしても同じバトルを開く
* 世代が無いときは、`fetch` と `run` の実行方法を表示する
* 読み込み元は環境変数 `LOCAL_SIM_DIR`。省略するとリポジトリ直下の `battle_logs/local_sim`（`npm run dev` を動かす `frontend/` の親）。
  変えたときは `npm run dev` を起動し直す
* 世代の一覧は開いたときに1回だけ読む。新しく `run` した世代を出すにはページを再読み込みする

### 本番の履歴詳細との共通化

`BattleDetailModal` の再生部分を `frontend/src/components/history/BattleReplayPanel.tsx` に切り出した。
`BattleReplayPanel` はログと機体情報を props で受け取り、`BattleViewer`・`ChapterTrack`・`useBattleChapters`・`TurnController`・`BattleSummaryPanel` で描画する。
再生画面と戦果サマリーは「リプレイ」「戦果」のタブで切り替える。
ヘッダーも履歴詳細と同じ `ModalHeader` を使う（✕ でバトルの選択を外す）。

| | 履歴詳細（`BattleDetailModal`） | `/dev/sim`（`SimReplay`） |
|---|---|---|
| バトルの情報 | API の `BattleResult` | `battle_NNN.json` を `localSimBattleToResult()` で `BattleResult` に変換 |
| ログ | `useBattleLogs()`（バックエンドの NDJSON） | `useLocalSimBattleLogs()`（Route Handler の NDJSON） |

どちらも `useNdjsonBattleLogs()` でログを段階的に読む。全件が届く前から再生でき、続きの読み込み中は表示が出る。
`battle_NNN.json` に無い項目（被攻撃回数・戦利品・ダイジェストなど本番のバッチで作る項目）は「—」か非表示になる。
戦果サマリーの集計（被弾部位・命中率・索敵）は `battle_NNN.json` の保存値を使い、本番と同じくログの到着前に表示する。
保存値が無い古い世代では、ログから計算する。

### Route Handler

`frontend/src/app/api/dev/sim/`。ファイルの読み込みは `_lib/localSimStore.ts` にまとめた。

| パス | 返す内容 |
|---|---|
| `GET /api/dev/sim/generations` | 読み込み元の絶対パスと、全世代の `manifest.json`（新しい順） |
| `GET /api/dev/sim/generations/{世代ID}/battles/{戦闘番号}` | `battle_NNN.json` のログ以外の項目と、ログの件数（`log_count`） |
| `GET /api/dev/sim/generations/{世代ID}/battles/{戦闘番号}/logs` | ログの NDJSON（本番の `/api/battles/{id}/logs` と同じ形式） |
| `GET /api/dev/sim/generations/{世代ID}/battles/{戦闘番号}/decisions?unit={機体ID}` | 1機の AI の判断ログ（`fuzzy_scores` か `strategy_mode` を持つログ）。項目は `timestamp`・`action_type`・`target_id`・`message`・`strategy_mode`・`fuzzy_scores` |
| `GET /api/dev/sim/generations/{世代ID}/report` | 世代の `report.json`。無ければ 404 |

* 一覧は `manifest.json` だけで作る。`battle_NNN.json`（1戦で数MB〜十数MB）はバトルを選んだときにだけ読む
* `logs` は表示に使わない `fuzzy_scores` を除いて返す。転送量が約1/4減る（7.5MB のファイルで 5.75MB）。ファイルはそのまま
* `fuzzy_scores` は `decisions` で、選んだ1機の分だけ返す（4機・約860ステップの戦闘で、1機あたり約600件・約0.5MB）
* 世代ID は CLI のラベルと同じく、英数字で始まり英数字と `_.-` だけのものに限る（`..` と書き込み中の `.tmp-` を弾く）
* 戦闘のファイル名は `manifest.json` の `battles[].file` から引き、`battle_<数字>.json` の形に限る
* シンボリックリンクを辿った先が読み込み元の外なら読まない

### 開発環境だけで使えるようにする仕組み

| 層 | `NODE_ENV !== "development"` のとき |
|---|---|
| ページ（`app/dev/sim/page.tsx`） | `notFound()` で 404 |
| Route Handler | `{"detail": "Not Found"}` を 404 で返す |
| Clerk（`middleware.ts`） | `/dev(.*)`・`/api/dev(.*)` を公開ルートに入れない（未ログインなら Clerk が 404 にする） |

### 保存形式についての判断

1戦が十数MBになる問題（Issue #612 のコメント）は、保存形式を変えずにビューア側で対応した（案 A）。

* 一覧は `manifest.json` だけで作り、バトルは選んだときに1戦ずつ読む
* `fuzzy_scores` は `logs` から除き、デバッグ表示では1機分だけ `decisions` で返す
* 値が null の項目を省く案（B）と gzip の案（C）は採らなかった。ディスクの使用量は、世代管理（直近5世代）と不要な世代のピン留めを外す運用で抑える

### 検証（/dev/sim）

* `frontend/tests/unit/localSimStore.test.ts`: 世代の並び順・一時ディレクトリの除外・パスの検証・シンボリックリンク・`fuzzy_scores` の除去・NDJSON・開発環境の判定
* `run --rounds 3` で作った世代（1戦 7〜10MB）を `npm run dev` で開き、世代一覧・バトル一覧・再生・チャプター・戦果サマリーが表示されることを確認した
* `npm run build && npm run start` で `/dev/sim` と `/api/dev/sim/...` が 404 になることを確認した。`middleware.ts` を外した状態でも、ページと Route Handler 自身が 404 を返すことを確認した

---

## /dev/sim: 世代の比較とAIの判断の表示

### 世代の比較

上部の「世代の比較」タブで、2つの世代の集計値を並べる。

* A（比べる元）と B（比べる先）を選ぶ。既定は1つ前の世代（A）と最新の世代（B）
* 選んだ世代は URL（`/dev/sim?view=compare&a=<世代ID>&b=<世代ID>`）に入る
* 表は CLI の `compare` と同じ項目（実行条件・集計値・機体ごとの撃墜数 / 被撃墜率・警告）。違う実行条件は黄色で示す
* 集計値は各世代の `report.json` を読む。無いか古い形式の世代には、`local_sim report <世代ID>` の実行を案内する
* 表の値と差は `frontend/src/utils/localSimAnalysis.ts` で作る。書式は CLI の `compare`（`analysis.py`）に揃える

### AI の判断（デバッグ）

再生画面のターンコントローラーの下に、選んだ機体の AI の判断を表示する。再生位置に合わせて更新する。

| 表示 | 元のログ | 内容 |
|---|---|---|
| 行動の判断 | 再生位置以前で最後の `AI_DECISION` | `strategy_mode`、選んだ行動（メッセージの `[行動] を選択`）、`fuzzy_scores`（出力変数ごとの集合の活性化度。例: `action` の `ATTACK`・`MOVE` …）を横棒で表示する。メッセージ（ファジィ推論の入力値）も出す |
| ターゲット選択 | 再生位置以前で最後の、`fuzzy_scores` を持つ `TARGET_SELECTION` | 候補ごとの優先度スコア（`all_scores`）と、選んだ候補の入力値（`inputs`） |

* 機体は判定する機体（★）が既定。セレクトで切り替える
* `fuzzy_scores` の中身は `docs/features/fuzzy-engine.md` を参照
* 再生位置の判断は二分探索で引く（`lastAtOrBefore()`）
* `BattleReplayPanel` に、再生位置を受け取って描画する `renderTimelinePanel` を追加した。履歴詳細（`BattleDetailModal`）は渡さないため、表示は変わらない

### 検証（比較・AI の判断）

* `frontend/tests/unit/localSimAnalysis.test.ts`: 比較表の値と差、機体の対応付け、実行条件の違い、再生位置の判断の引き方、選んだ行動の取り出し
* `frontend/tests/unit/localSimStore.test.ts`: `report.json` の読み込み、判断ログの抽出
* `run --rounds 3` で作った2世代を `npm run dev` で開き、比較画面、`report.json` が無い世代への案内、再生位置と機体の切り替えで AI の判断が変わることを確認した
