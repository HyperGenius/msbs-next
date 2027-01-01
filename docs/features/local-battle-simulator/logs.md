# ログの計測と取得

[ローカルバトルシミュレータの目次](../local-battle-simulator.md)

## log-bench / log-compare: ログのサイズと端末負荷の計測

Epic #631（配信用ログと解析用ログの分離）の計測基準。Issue #632 で作った。
ロスターの機体で1戦を回し、同じログを保存形式ごとに変換して、サイズとパースの負荷を測る。
配信用の形式（Issue #634）の前後を、同じ条件の数字で比べるために使う。

```bash
cd backend
python -m scripts.simulation.local_sim log-bench --roster bench50 --label before
python -m scripts.simulation.local_sim log-bench --roster small5 --units 50 --formats stored,draft
python -m scripts.simulation.local_sim log-compare before after
```

| オプション | 説明 |
|---|---|
| `--roster <名前>` | ロスター名、またはロスターの JSON ファイルのパス（必須） |
| `--units N` | 戦闘に出す機体数。既定は本番の定員（`MatchingService` の `room_size` = 50） |
| `--seed N` | 戦闘のシード。既定は固定値（`log_bench.DEFAULT_SEED` = 632） |
| `--steps N` | 最大ステップ数。既定は本番バッチと同じ `DEFAULT_MAX_STEPS` |
| `--label <名前>` | 計測結果の名前。省略するとロスター名 |
| `--formats a,b` | 測る形式（下記）。省略すると全部 |
| `--runs N` | パースを測る回数（既定 5）。中央値を使う |
| `--no-parse` | Node でのパースの計測を省く |
| `--keep-ndjson <DIR>` | 形式ごとの NDJSON を残す。ブラウザ（DevTools のスロットリング）で確かめるときに使う |
| `--format json` | 計測結果を JSON で標準出力に出す（経過の表示と保存先は標準エラー） |

* DB には接続しない（`run` と同じく `forbid_database()` を呼ぶ）
* 結果は `battle_logs/local_sim/log_bench/<日時>_<ラベル>.json` に保存する（gitignore 済み）。世代管理の対象外で、自動では消さない
* `log-compare` の引数は、ファイルのパス・ID（ファイル名から `.json` を除いたもの）・その前方一致・ラベル

### 戦闘の組み立て

本番の基準（50機・全機が個人戦）に合わせる。

* ロスターの全機の `team_id` を `null` にする（実行時に `team_id` = 機体ID の個人戦になる）
* ロスターの機体が `--units` に足りなければ、先頭から順に複製する。複製した機体の ID は、元の ID と複製の番号から
  `uuid5` で決める。名前とスナップショットは元の機体と同じ
* ロスターの機体が `--units` より多いとエラーにする
* 判定する機体の選び方・乱数の固定は `run` と同じ（`seed_battle_rngs()` / `run_battle()`）

50機のロスターは `fetch --npc 49` などで作る。手元に50機のロスターが無ければ、少ない機体のロスターを `--units 50` で複製する。

### 形式

実装は `backend/scripts/simulation/local_sim/log_bench.py` の `LOG_FORMATS`。同じ戦闘のログ（`simulator.logs`）を変換する。

| 形式 | 内容 |
|---|---|
| `stored` | 本番が保存・配信している形式。`strip_debug_fields()` の出力 |
| `draft` | 目標値を決めるための試算。`AI_DECISION` を除く。`TARGET_SELECTION` は機体ごとに相手が変わった行だけ残す。null の項目を省き、小数を1桁に丸める |
| `draft_no_message` | `draft` から、MOVE・WAIT・TARGET_SELECTION の `message` も省く |
| `replay` | 配信用ログ（Issue #634）。`app/engine/replay_log.py` の `to_replay_logs()` の出力。先頭のヘッダー行も1行として数え、`action_type` ごとの行数では `(ヘッダー)` と表示する。スキーマは `docs/features/battle-log-feature.md` の「配信用ログ（replay）」 |

`draft` はビューアで再生できることを確かめていない。サイズの見積もりだけに使う。

### 計測する項目

| 項目 | 測り方 |
|---|---|
| 行数・`action_type` ごとの行数と展開後のサイズ | NDJSON の行ごと |
| 展開後のサイズ | 本番と同じ `logs_to_ndjson_text()`（`ensure_ascii=False`）で書いた NDJSON のバイト数 |
| gzip 後のサイズ | `GZipMiddleware` と同じ圧縮。圧縮レベルは既定値（9）。GCS から読む単位（256KB）ごとに `Z_SYNC_FLUSH` する。テストで、実際の `GZipMiddleware` の転送量と一致することを確かめている |
| 項目ごとのサイズ | `"key": value, ` の分を項目ごとに足す。値が null の分も出す。残り（括弧・改行）は1行1バイト |
| パース時間 | `parse_bench.mjs` を `node --expose-gc` で実行する。`fetchBattleLogsNdjson()` と同じ手順（64KB ごとに `TextDecoder` で読み、改行で区切って `JSON.parse`、500件ごとに配列をコピー）。`--runs` 回の中央値 |
| ヒープ（保持分） | GC の後、パースした配列を持ったまま GC して、`heapUsed` の増えた分。パース時間より先に測る（Node 24 以降は直前のパース結果が回収されずに残ることがあり、後で測ると増分がほぼ 0 になる） |

表示では、gzip 後のサイズから Lighthouse の Slow 4G（1.6Mbps）での転送時間と、パース時間を4倍した値（Chrome DevTools の CPU 4倍スロットリングの目安）も出す。

### 再現性

* 同じロスター・同じシード・同じコードなら、行数・サイズ・項目の内訳・ヒープは同じ値になる。`PYTHONHASHSEED` を変えても NDJSON はバイト単位で一致する
* パース時間はマシンと、そのときの負荷で変わる。同じマシンで続けて測った値だけを比べる。負荷の高いときは、同じ NDJSON でも1.5〜1.8倍になった
* ヒープとパース時間は Node のバージョンで変わる。同じバージョンで測った値だけを比べる。下の計測結果は Node 20 のもので、`.nvmrc` の Node 24 で測った値とは比べられない
* 計測結果には、コミット・ファジィルールのハッシュ・OS・CPU・Node のバージョンを記録する。`log-compare` は条件や環境が違うと警告を出す

### 計測結果（Issue #632 時点）

M1 Mac・Node 20.19.6。ロスターは本番DBを使わず、テスト用の SQLite でマスターから作った（生成 NPC とエースだけ）。
パース時間は、マシンの負荷が低いときの値。

| ロスター | 戦闘 | 形式 | 行数 | 展開後 | gzip | Slow 4G | パース | ×4 | ヒープ |
|---|---|---|---|---|---|---|---|---|---|
| 50機（生成 NPC 47・エース 3） | 191.6秒 | `stored` | 112,679 | 83.5MB | 6.09MB | 29.0秒 | 322ms | 1.29秒 | 66.9MB |
| | | `draft` | 47,231 | 15.7MB | 1.12MB | 5.4秒 | 80ms | 0.32秒 | 20.5MB |
| | | `draft_no_message` | 47,231 | 11.9MB | 0.95MB | 4.5秒 | 69ms | 0.27秒 | 15.9MB |
| 5機を50機に複製 | 213.1秒 | `stored` | 110,446 | 81.5MB | 5.53MB | 26.3秒 | 335ms | 1.34秒 | 65.3MB |
| | | `draft` | 52,658 | 17.4MB | 1.16MB | 5.5秒 | 87ms | 0.35秒 | 23.0MB |
| | | `draft_no_message` | 52,658 | 13.2MB | 0.96MB | 4.6秒 | 79ms | 0.32秒 | 17.8MB |

* `stored` の行数の53〜59%は `AI_DECISION` と `TARGET_SELECTION`。`TARGET_SELECTION` を相手が変わった行だけにすると、約3万行が約470行になる
* `stored` の展開後のサイズの約44%は値が null の項目。最も大きい項目は `message`（約18%）
* 本番の50機ルームの試算（PR #630 のコメント、約211秒・10.8万行・展開後 73〜78MB・gzip 4.7〜4.8MB）と同じ規模になった

### 目標値

計測結果と次の想定から、50機・約200秒の個人戦（`log-bench` の既定の条件）で、配信用ログが満たす値を決めた。Epic #631 の決定事項に書いている。

| 項目 | 目標 | 想定と根拠 |
|---|---|---|
| gzip 後のサイズ | 1.2MB 以下 | Slow 4G（1.6Mbps）で全量の転送が約6秒以内。NDJSON のストリーミングで、最初の500件（gzip で十数KB）が届けば再生は始まる。全量が届くまでの時間は、終盤へのシークとチャプターが使えるまでの時間になる。現状は約26〜29秒 |
| 展開後のサイズ | 20MB 以下 | パース時間とヒープは展開後のサイズにほぼ比例する（`stored` で 82MB・パース約330ms・ヒープ約66MB） |
| パース時間 | M1 Mac の Node で 100ms 以下（CPU 4倍で 400ms 以下） | ミドルレンジの Android を CPU 4倍スロットリングで見込む。パースはストリーミング中にチャンクごとに分かれて動くため、1回の長いタスクにはならない |
| ヒープ（保持分） | 25MB 以下 | ビューア（three.js）と同じタブで持つ。現状の約66MBを3分の1程度にする |

* `draft` はどちらのロスターでも全項目を満たす。ただし gzip 後のサイズの余裕は小さい（1.12〜1.16MB）。本番のロスターで戦闘が長いと超えうる
* `draft_no_message`（gzip 0.95MB）なら余裕がある。`message` を省くかは Issue #634 で決める

### 計測結果（Issue #634 時点）

配信用ログ（`replay`）の計測。M1 Mac・Node 20.19.6。ロスターは Issue #632 と同じ作り方（テスト用の SQLite でマスターから作った生成 NPC 47・エース 3）。
ロスターを作り直し、Issue #632 の後にエンジンの変更も入ったため、Issue #632 の時点とは別の戦闘になった。`stored` も同じ戦闘で測り直した。

| 戦闘 | 形式 | 行数 | 展開後 | gzip | Slow 4G | パース | ×4 | ヒープ |
|---|---|---|---|---|---|---|---|---|
| 177.4秒 | `stored` | 122,501 | 91.1MB | 6.54MB | 31.2秒 | 345ms | 1.38秒 | 73.5MB |
| | `draft` | 49,365 | 16.6MB | 1.19MB | 5.7秒 | 77ms | 0.31秒 | 21.7MB |
| | `draft_no_message` | 49,365 | 12.5MB | 1.00MB | 4.8秒 | 74ms | 0.30秒 | 16.7MB |
| | `replay` | 49,366 | 11.6MB | 0.96MB | 4.6秒 | 71ms | 0.28秒 | 16.3MB |

* `replay` は目標値（gzip 1.2MB・展開後 20MB・パース 100ms・ヒープ 25MB）をすべて満たす
* この戦闘では `draft`（message を残す試算）の gzip が 1.19MB で、目標値ぎりぎりになった。配信用ログでは MOVE・WAIT・TARGET_SELECTION の `message` を省いた
* `replay` が `draft_no_message` より小さいのは、`is_crit: false` と、描画に使わない項目（`strategy_mode` など）を省いたため

### ブラウザでの計測

導入: Issue #635

ビューアが配信用ログを読めるようにした後、同じ戦闘の旧形式と配信用ログを `/dev/sim` で再生して比べた。
戦闘は上の計測と同じ条件（`bench50`・seed 632・177.4秒）で `run` し、`battle_NNN.json` の `logs` を `to_replay_logs()` の出力に書き換えた世代を別に作った。

条件:

* M1 Mac。Playwright の Chromium（ヘッドレス、GPU は Metal）。Chrome DevTools と同じ Slow 4G（562.5ms・180KB/s）と CPU 4倍スロットリングを CDP で掛けた
* `npm run dev` の前に、`/logs` の応答だけを gzip で返すプロキシを置いた。本番の `GZipMiddleware` と同じ転送量にするため（Route Handler は圧縮しない）
* 開発ビルドのページの JS は本番より大きい。ページはスロットリングを掛けずに開き、バトルを選ぶ直前に掛けた。時間はバトルを選んでからの値
* 再生ボタンを押し、全件を読み終えてから10秒後まで再生した

| 形式 | 転送量 | 再生開始 | 全件を読み終える | 長いタスク（合計・最長） | JS ヒープ（ページ全体） |
|---|---|---|---|---|---|
| 旧形式 | 6.85MB | 3.4秒 | 64.9秒 | 58.1秒・2.07秒 | 302MB |
| 配信用ログ | 0.97MB | 3.1秒 | 7.7秒 | 3.2秒・0.25秒 | 68MB |

* 配信用ログは再生開始から止まらずに進んだ。全件を読み終える前から再生でき、バトルを選んでから18秒で 9.7秒の位置まで進んだ
* 旧形式は読み込み中に長いタスクが続き、再生が実時間の4分の1程度に落ちた（75秒で 18.2秒の位置）
* JS ヒープは three.js の描画と開発ビルドの React を含む。上の Node の計測（ログだけ）とは比べられない
* 計測の途中で、`useNdjsonBattleLogs()` の不具合を2つ直した（`docs/features/battle-log-feature.md` の「逐次パース結果をUIへ段階的に反映する」）。直す前は、ビューアが全件の取得を待ってからマウントされていた（再生開始が旧形式で約44秒、配信用ログで約7.6秒）
* 時間帯ごとに分けて読み込む方式は採らなかった。配信用ログでは全件を読み終えるまで約8秒で、その間も再生できるため

---

## replay-fixture: 旧形式と配信用ログの一致テストのログ

Issue #634 で作った。同じ戦闘の旧形式（`strip_debug_fields()` の出力）と配信用ログ（`to_replay_logs()` の出力）を、
機体の情報（`player_info` / `enemies_info`、`run` の `battle_NNN.json` と同じ組み立て）と一緒に、gzip した JSON に書く。

```bash
cd backend
python -m scripts.simulation.local_sim replay-fixture --roster replay6
```

| オプション | 説明 |
|---|---|
| `--roster <名前>` | ロスター名、またはロスターの JSON ファイルのパス（必須） |
| `--seed N` | 戦闘のシード。既定は `replay_fixture.DEFAULT_FIXTURE_SEED`（639） |
| `--steps N` | 最大ステップ数。既定は `replay_fixture.DEFAULT_FIXTURE_STEPS`（600 = 60秒）。リポジトリに置くファイルを数百KBに収めるため |
| `--out <パス>` | 保存先。既定は `backend/tests/fixtures/replay_log_parity.json.gz` |

* 次の2つのテストがこのファイルを読む
  * `frontend/tests/unit/replayLogParity.test.ts`: 旧形式と配信用ログから、ビューアの表示状態が一致することを確かめる
  * `backend/tests/unit/test_replay_log.py`: ファイルの配信用ログが、今の `to_replay_logs()` の出力と一致することを確かめる。変換を変えたらこのテストが落ちるので、フィクスチャを作り直す
* 同じロスター・同じシードなら、同じバイト列になる（gzip のヘッダーの時刻を 0 にしている）
* DB には接続しない（`run` と同じく `forbid_database()` を呼ぶ）
* 今のフィクスチャは、テスト用の SQLite でマスターから作った6機のロスター（生成 NPC 4・エース 2、戦域 `solomon`）で作った。撃破・クリティカル・EN の記録・相手の切り替えを含む。格闘（`MELEE_COMBO`・`MELEE_CLASH`）・ブースト・仕切り直しは含まない。これらの行は丸めと null の省略だけを受けるため、変換のルールは `test_replay_log.py` で確かめている

---

## fetch-log: 本番の解析用ログの取得

Issue #637 で作った。プレイヤーから報告された本番の戦闘を、手元の `/dev/sim` でファジィスコア付きで追うためのコマンド。
解析用ログ（エンジンの出力をデバッグ項目ごと gzip したもの。[battle-log-feature.md](../battle-log-feature.md) の「解析用ログ」）を GCS から取り、
`run` と同じ形式（`manifest.json` / `battle_001.json`）の世代として保存する。

```bash
cd backend
python -m scripts.simulation.local_sim fetch-log --result <バトル結果ID>
python -m scripts.simulation.local_sim fetch-log --room <ルームID> --user-id user_xxxx --label report-1021 --pin
```

| オプション | 説明 |
|---|---|
| `--result <ID>` | バトル結果（`battle_results.id`）のID。`--room` とどちらか1つが必須 |
| `--room <ID>` | ルームID。ルームは参加者ごとに結果を持つので、`--user-id` に合う結果、無ければエントリーが早い結果を選ぶ。複数あるときは件数を表示する |
| `--user-id <ID>` | `--room` で、この Clerk User ID の視点の結果を選ぶ |
| `--label <名前>` | 世代のラベル。既定は `prod-<バトル結果IDの先頭8桁>` |
| `--pin` | ピン留めする |

* 必要な設定
  * `backend/.env` の `NEON_READONLY_DATABASE_URL`（[準備: Read Only の接続](../local-battle-simulator.md#準備-read-only-の接続)）。`fetch` と同じ Read Only 接続で `battle_results` を読むだけ。DB には書き込まず、最後にロールバックする
  * `BATTLE_LOG_GCS_BUCKET`（本番は `msbs-next-battle-logs-prod`）と、`gcloud auth application-default login` の認証情報
* ログの取得元は `analysis-logs/{battle_log_id}.ndjson.gz`。`battle_log_id` は `battle_results` から引く
* 解析用ログは30日で削除される。無い場合は「解析用ログがありません。保存期間（30日）を過ぎて削除されたか、解析用ログの保存を始める前の戦闘です。」と表示して終了する（世代は作らない）
* `battle_001.json` の表示用項目（`player_info` / `enemies_info` / `obstacles_info` / `map_bounds` / `part_hit_summary` など）は `BattleResult` の値をそのまま入れる。
  戦域名・環境名・表示プリセットはマスターから引く（`TheaterService.labels_for()`）。`logs` は解析用ログをそのまま入れる（`fuzzy_scores` / `strategy_mode` を含む）
* `report.json` も作るので、`report` / `compare` も使える

### 本番の世代とローカルの世代の違い

`manifest.json` の `source` が `production` の世代は、本番で動いた戦闘を再現したものではなく、記録を取り込んだもの。次の項目が `run` の世代と違う。

| 項目 | 本番の世代 |
|---|---|
| `source` / `source_battle_result_id` / `source_room_id` | `production` / 取得元のバトル結果ID / ルームID。`run` の世代の `source` は `local`（古い世代は項目なしで、`local` として扱う） |
| `roster_name` / `roster_file` / `player_entry_index` | null。`roster.json` は作らない |
| `seed`（`battles[].seed` も） / `max_steps` | null。本番はシードも最大ステップ数も保存していない |
| `git` / `fuzzy_rules_hash` | 空 / null。取得時点のコードは、本番で戦闘したときのコードとは限らない |
| `rounds` / `battles` | 1。1つの世代に1戦だけ入る |
| `elapsed_time` / `steps_used` | ログの最大の時刻 / ログの時刻の種類数（目安）。本番はどちらも保存していない |
| `timed_out` | 常に false（本番は打ち切りを保存していない） |

* 勝敗が `WIN` / `LOSE` 以外の結果と、機体・障害物・フィールド範囲の表示用項目が無い古い結果は取り込めない（エラーにする）
* シードが無いので、本番の戦闘をローカルで再実行して再現することはできない。再生して調べる用途

### 世代管理

本番から取得した世代も、`run` の世代と同じ扱いにする。ピン留めしていない世代が5つを超えたら古い順に削除する。
取得した世代を残したいときは `--pin` を付けるか、`pin` を使う。
解析用ログは30日で消えるため、後で見直す戦闘はピン留めしておく。

### /dev/sim での見分け方

* 世代一覧に「本番」のバッジを出し、ロスター名の代わりに取得元のバトル結果IDを表示する
* 戦闘の一覧ではシードを出さない。再生画面の見出しは `seed N` の代わりに「本番の戦闘」と出す
* 再生と AI の判断（ファジィスコア）の表示は、`run` の世代と同じ（[AI の判断（デバッグ）](dev-sim.md#devsim-世代の比較とaiの判断の表示)）
* 条件の比較では、null の項目を `-` と表示する

### 検証（fetch-log）

* `tests/unit/test_local_sim_fetch_log.py`: 結果とログからの記録の組み立て、バトル結果IDとルームIDでの選択、`manifest.json` / `battle_001.json` / `report.json` の保存、世代管理とピン留め、不正なラベルで世代を残さないこと、解析用ログ（gzip した NDJSON）の取得と、無いときのエラー
* 実際の本番DBと GCS への接続は、このリポジトリのテストでは行っていない。本番の戦闘での動作確認は、オーナーの認証情報が必要なため、マージ後に `fetch-log` で行う
