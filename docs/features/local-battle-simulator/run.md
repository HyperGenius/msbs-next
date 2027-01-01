# 戦闘の実行と世代管理

[ローカルバトルシミュレータの目次](../local-battle-simulator.md)

## 戦闘実行の共通モジュール

`backend/app/services/battle_execution.py` に、ルーム戦の機体組み立てと戦闘実行をまとめた。
どの関数も DB セッションを使わない。本番バッチ（`backend/scripts/run_batch.py`）はこのモジュールを呼び、
DB の読み書きとフェーズ制御だけを持つ。本番バッチの挙動（勝敗・報酬・保存内容）は変えていない。

| 関数 | 役割 |
|---|---|
| `snapshot_to_mobile_suit(snapshot)` | `BattleEntry.mobile_suit_snapshot` から `MobileSuit` を組み立てる |
| `prepare_battle_units(player_snapshot, enemy_snapshots)` | 先頭をプレイヤー機、残りを敵機にする。`team_id` が無いユニットにはユニット ID を入れる |
| `run_battle(player_unit, enemy_units, conditions, max_steps)` | `BattleSimulator` を決着まで（最大 `max_steps`）回し、`BattleOutcome` を返す |
| `build_unit_view_fields(entry_unit, units)` | `BattleResult` の `player_info`・`enemies_info` を組み立てる。プレイヤーごとに値が変わる |
| `build_battlefield_view_fields(simulator)` | `BattleResult` の `obstacles_info`・`map_bounds` を組み立てる。ルーム内で共通のため、本番バッチはプレイヤーのループの外で1回だけ呼ぶ |
| `resolve_team_id(unit)` / `alive_team_ids(units)` | チームの解決と、生き残ったチームの集合 |
| `seed_battle_rngs(seed)` | 戦闘で使う乱数をすべて固定する（[再現性](#再現性)）。本番バッチは呼ばない |

`BattleOutcome` は `simulator`・`player_win`・`kills`（プレイヤー機自身の撃墜数）・`steps_used` を持つ。

### 本番バッチとの役割分担

| 処理 | 置き場所 |
|---|---|
| 環境変数 `MAX_SIMULATION_STEPS` の読み込み | `run_batch.py`（既定値は `battle_execution.DEFAULT_MAX_STEPS`） |
| 戦域の条件（`TheaterService.battle_conditions()`） | `run_batch.py`（DB を読むため） |
| バトルログ・`BattleResult` の保存、報酬・戦利品・NPC 成長 | `run_batch.py` の `_save_battle_results()` |
| 作戦の友軍・敵機・配置・目標の組み立て（`build_mission_battle()`）と、作戦の結果のカラム（`objective_result_fields()`・`WIN_LOSS_BY_OBJECTIVE_STATUS`） | `app/services/mission_battle.py`。本番バッチとローカルシミュレータの両方が呼ぶ（Issue #699 で `run_batch._objective_fields()` を移した） |

### 注意点

* `snapshot_to_mobile_suit()` は渡した dict の位置・速度・武器・ID をモデルの型に書き換える。
  本番バッチはこの書き換え後の dict を `BattleResult.ms_snapshot` に保存するため、挙動を変えずに残している。
  元の dict を残したい呼び出し元はコピーを渡す
* `run_battle()` は渡したユニットの HP 等を戦闘後の状態に書き換える。`BattleResult` では
  `player_info` にエントリー時点の機体、`enemies_info` に戦闘後のユニットを入れる
* CI のエンジンスモークテスト（`scripts/simulation/engine_ci_smoke.py`）は合成ユニットで `BattleSimulator` を
  直接回しており、このモジュールを通らない。`dt` を変えて回すため、本 Issue では置き換えていない

---

## run: ロスターからの実行

```bash
cd backend
python -m scripts.simulation.local_sim run --roster solomon_test --rounds 20
python -m scripts.simulation.local_sim run --roster solomon_test --rounds 20 --seed 611 --label before
python -m scripts.simulation.local_sim run --roster ../battle_logs/local_sim/rosters/edited.json --pin
```

| オプション | 説明 |
|---|---|
| `--roster <名前>` | ロスター名、またはロスターの JSON ファイルのパス（必須） |
| `--rounds N` | 戦闘数（既定 1） |
| `--steps N` | 1戦の最大ステップ数。既定は本番バッチと同じ `battle_execution.DEFAULT_MAX_STEPS`（3000 = 300秒） |
| `--seed N` | 1戦目のシード。N 戦目は `seed + N - 1`。省略するとランダムに決め、`manifest.json` に記録する |
| `--workers N` | 同時に戦闘するプロセス数。既定は `コア数 - 2`（上限 6）。`1` なら従来どおり順に実行する。結果はシードだけで決まるため、数によらず同じ（[並列実行](#並列実行)） |
| `--label <名前>` | 世代の名前。ディレクトリ名と一覧に使う。省略するとロスター名 |
| `--pin` | 保存する世代を最初からピン留めする |

### 並列実行

導入: Issue #735

`--rounds` の戦闘は互いに独立なので、`--workers N` で N プロセスに分けて実行する。

* 戦闘（`run_one_battle`）だけをワーカープロセスで実行し、世代への書き出し（`GenerationWriter`）と集計（`GenerationAnalyzer`）はメインプロセスで戦闘番号順に行う。進捗の表示も番号順になる
* ワーカーは起動時に1回だけロスターを受け取り（`run_worker.init_worker`）、`app.db` の遮断（`forbid_database()`）とエースの設定も行う。ワーカー関数は `run.py` を遅れて import するため、`app.db` を差し替える前に `app` を読み込むことはない
* 中止（SIGTERM）や戦闘の例外では、未着手の戦闘を取り消し、実行中のワーカーも止める（`_shutdown_pool`）。書きかけの世代は従来どおり `GenerationWriter.discard()` が消す
* ワーカーはどの OS でも `spawn` で起動する（`_new_pool`）。Linux の既定の `fork` は親の状態を引き継ぐため、読み込み済みの `app.db` があると初期化に失敗し、CLI の SIGTERM ハンドラがあるとワーカーが中止しても止まらない
* `--workers` が 1 なら、ワーカーを起動せずこのプロセスで順に実行する

**既定値の根拠（8コアの Mac での実測）**: 6 体のロスター（プレイヤー1・NPC 6・エース1、`--steps 600`）で `--rounds 16 --seed 1` を実行した所要時間。

| `--workers` | 所要時間 | 逐次実行との比 |
|---|---|---|
| 1 | 166 秒 | 1.0 倍 |
| 2 | 55 秒 | 3.0 倍 |
| 4 | 34 秒 | 4.9 倍 |
| 6 | 29 秒 | 5.8 倍 |
| 8 | 30 秒 | 5.5 倍 |

6 で頭打ちになり、コア数いっぱいの 8 はわずかに遅い（NumPy を使う CPU バウンドな処理で、コア間の競合が増えるため）。そのため既定を `コア数 - 2`（上限 6）にした。
`--workers 1` の値が 2 の 3 倍に見えるのは測定のばらつきを含む可能性がある（各条件1回の測定）。

### 戦闘の組み立て

戦闘は本番バッチと同じ `battle_execution` の関数で行う。

* 勝敗と撃墜数を判定する機体（以下「判定する機体」）は、`is_npc` が `false` の先頭の機体。全機が NPC なら先頭の機体。本番の `player_entries[0]` と同じ選び方
* 判定する機体を `prepare_battle_units()` のプレイヤー機にし、残りを敵機にする。チームは `team_id` で決まる
* 勝敗は判定する機体のチームが生き残ったか。最大ステップ数で打ち切ったときも、生き残っていれば `WIN`（本番と同じ）
* スナップショットは戦闘ごとにコピーしてから渡す（`snapshot_to_mobile_suit()` が dict を書き換えるため）
* ロスターに作戦があれば、作戦ルームと同じ手順で戦い、勝敗を作戦の結果で決める（[作戦の戦闘](#作戦の戦闘)）

### DB に接続しない仕組み

* CLI は `app` 配下を import する前に `run.forbid_database()` を呼び、`app.db` を「参照するとエラーになるモジュール」に差し替える。
  `backend/.env` に `NEON_DATABASE_URL` があっても接続しない
* エンジンは戦闘中に `get_ace_pilot_by_id()` でエースのスキルを読む。`run` はロスターの `ace_pilots` を
  `gamedata.use_static_ace_pilots()` で渡し、DB を読まずに返す。実行後は DB 参照に戻す
* 戦域名・環境名はロスターの `conditions` から読む。ロスターに無ければ、戦域名は戦域IDにする

### 再現性

`seed_battle_rngs(seed)` を各戦闘の前に呼び、エンジンが使う次の3つの乱数を固定する。

| 乱数 | 使う処理 |
|---|---|
| `random`（グローバル） | 命中・クリティカル・ダメージ乱数・格闘コンボなど |
| `combat._part_hit_rng` | 被弾部位の選択 |
| `app/engine/rng.py` の `new_numpy_rng()` | スポーン位置・障害物の配置・初速 |

`np.random.default_rng()` は `np.random.seed()` で固定できない。そのため、エンジンは numpy の生成器を `new_numpy_rng()` で作る。
`seed_numpy_rngs()` でシードを固定すると、作るたびに固定したシードから派生した系列を返す。
固定しなければ毎回シードなしで作るため、本番の挙動は変わらない。

* `--workers` を変えても結果は変わらない。`battle_NNN.json` と `manifest.json` の戦績は、`--workers 1` と一致する
* N 戦目の結果は `seed + N - 1` だけで決まり、前の戦闘に左右されない（`--seed 612` の1戦目と `--seed 611 --rounds 2` の2戦目は一致する）
* 別プロセス・別の `PYTHONHASHSEED` で実行しても、`battle_NNN.json` はバイト単位で一致することを確認した
* チームの戦略コントローラ（`BattleSimulator._strategy_controllers`）はユニットの順に並ぶ。
  以前は `set` から作っていたため、同じステップで複数のチームの戦略が変わると、`STRATEGY_CHANGED` の行の順序が
  `PYTHONHASHSEED` で変わった（チームが多い50機の個人戦で起きる。行の中身と戦闘の結果は変わらない）
* コード・ファジィルールが変われば結果も変わる。`manifest.json` の `git` と `fuzzy_rules_hash` で実行時の状態を確かめる

### 保存形式

```text
battle_logs/local_sim/
  rosters/                         # fetch のロスター（世代管理の対象外）
  generations/
    20261005-213000_<label>/       # 1世代 = 1回の run
      manifest.json                # 実行条件・再現情報・勝敗サマリー・ピン留め状態
      report.json                  # 集計値（report / compare・/dev/sim の比較画面が読む）
      roster.json                  # 実行時のロスターのコピー（ファイルをそのままコピー）
      battle_001.json              # 1戦分
      battle_002.json
```

* スキーマは `backend/scripts/simulation/local_sim/generations.py` の Pydantic モデル（`Manifest` / `BattleRecord`）。Sub-Issue 4 のビューアはこれで読む
* 世代は一時ディレクトリ（`.tmp-<世代ID>`）に書き、全部書けてから世代ディレクトリへ移す。途中で失敗した世代は残らない
* 同じ秒・同じラベルの世代があれば、ディレクトリ名に `-2` などを付ける

#### manifest.json

```json
{
  "schema_version": 1,
  "generation_id": "20261005-213000_before",
  "label": "before",
  "created_at": "2026-10-05T21:30:00+09:00",
  "pinned": false,
  "roster_name": "solomon_test",
  "roster_file": "roster.json",
  "player_entry_index": 0,
  "player_name": "Zaku II",
  "seed": 611,
  "rounds": 20,
  "max_steps": 3000,
  "git": { "commit": "0be8a5d…", "dirty": true },
  "fuzzy_rules_hash": "ae1c1073…",
  "theater_id": "solomon",
  "environment": "SPACE",
  "minovsky_density": 0.35,
  "mission_id": null,
  "mission_name": null,
  "summary": { "battles": 20, "wins": 8, "losses": 12, "draws": 0, "timeouts": 1, "total_kills": 15 },
  "battles": [
    { "index": 1, "file": "battle_001.json", "seed": 611, "win_loss": "LOSE", "kills": 2,
      "elapsed_time": 128.9, "steps_used": 1289, "timed_out": false }
  ]
}
```

| 項目 | 内容 |
|---|---|
| `player_entry_index` / `player_name` | 判定する機体の、ロスターの `entries` での位置と機体名 |
| `seed` | 1戦目のシード。N 戦目は `seed + N - 1`（`battles[].seed`） |
| `git.commit` / `git.dirty` | 実行時の HEAD と、未コミットの変更（未追跡のファイルを含む）の有無。git が無ければ `null` |
| `fuzzy_rules_hash` | `backend/data/fuzzy_rules/` の全ファイルの相対パスと中身から作った SHA-256 |
| `summary` | 戦闘数・勝ち・負け・引き分け（作戦だけ）・打ち切り（`timed_out`）の数・判定する機体の撃墜数の合計 |
| `mission_id` / `mission_name` | 作戦の ID と名前。作戦の無い世代は `null` |
| `battles[].timed_out` | 最大ステップ数で打ち切ったか |

#### battle_NNN.json

本番の `BattleResult` の表示用の項目と、ログを持つ。

| 項目 | 内容 |
|---|---|
| `index` / `seed` | 戦闘番号（1 始まり）とシード |
| `win_loss` / `kills` | 判定する機体の勝敗（`WIN` / `LOSE`。作戦では `DRAW` もある）と撃墜数 |
| `elapsed_time` / `steps_used` / `timed_out` | 戦闘の経過時間（秒）・使ったステップ数・打ち切ったか |
| `environment` / `theater_id` / `theater_name` / `environment_name` / `viewer_preset` / `minovsky_density` | 戦域条件と表示名 |
| `player_info` | エントリー時点の判定する機体（本番と同じく戦闘前の状態） |
| `enemies_info` | 判定する機体以外の全ユニット（戦闘後の状態） |
| `obstacles_info` / `map_bounds` | 障害物と、戦闘終了時のフィールド範囲 |
| `part_hit_summary` / `weapon_accuracy_summary` / `detection_summary` / `build_diagnosis_stats` | 結果画面の戦果サマリー。本番の `BattleResult` と同じ `compute_result_summary_fields()` で集計する。項目を足す前（Issue #633 より前）の世代では null |
| `build_findings` | [出撃ビルドの所見](../battle-history-digest.md#出撃ビルドの所見issue-798)。実行した時点のしきい値で選ぶ |
| `mission_id` / `mission_name` / `objective_status` / `objective_progress` / `objective_required` / `objective_detail` | 作戦の結果。本番の `BattleResult` と同じ項目・同じ関数（`objective_result_fields()`）で作る。作戦の無い戦闘と、項目を足す前（Issue #699 より前）の世代では null |
| `logs` | `BattleLog` の一覧。`strip_debug_fields()` を通さず、`fuzzy_scores` などのデバッグ項目を残す |

1戦のサイズはログの行数に比例する。5機・約1300ステップの戦闘で約1.5万行・約14MB だった
（Issue の見積もりの 650KB は 601行の `battle_logs/sample.json` の値）。
20戦×5世代では 1GB を超えうるため、不要な世代は消すかピン留めを外す。
ログはインデントを付けずに保存し、`manifest.json` だけ整形する。

---

## 作戦の戦闘

作戦（`missions`）の戦闘を、本番バッチの作戦ルームと同じ手順でローカル実行し、`/dev/sim` で再生する（Issue #699）。
小隊の陣形（#688）や支援ターゲット選択（#689）など、ロールと小隊で動きが変わる機能を本番と同じ画面で確かめ、
作戦マスター（敵の編成・配置・小隊）の調整を本番に反映する前に試すために使う。

```bash
cd backend
# 本番の作戦マスター（撤退支援は作戦ID 4）
python -m scripts.simulation.local_sim fetch --pilot user_xxx --mission 4 --name retreat
# 本番に反映する前の作戦（リポジトリの build_retreat_support_mission()）
python -m scripts.simulation.local_sim fetch --pilot user_xxx --mission-builder retreat_support --name retreat_dev
python -m scripts.simulation.local_sim run --roster retreat --rounds 20 --seed 1
python -m scripts.simulation.local_sim report retreat
```

### fetch

* `--mission <作戦ID>` は本番の作戦マスターを Read Only の接続で読む。`--mission-builder <名前>` は DB の `missions` を読まず、
  `fetch.MISSION_BUILDERS` に登録したリポジトリの定義で作る（プレイヤー機の取得には DB を使う）
* 本番の作戦ルームと同じく、参加機体は `--ms` / `--pilot` のプレイヤー機だけ。`--npc` / `--ace` / `--ace-id`、チームの指定（`:<チーム>`）はエラーにする。
  プレイヤー機は全員、先頭のプレイヤー機のチームに入る
* 戦域を指定しないときは、作戦の環境（`missions.environment`）で戦う。戦域を指定したときは戦域の環境（本番と同じ）
* 作戦はロスターの `mission` に保存する。友軍・敵機の機体は `run` で作戦マスターから組み立てる
* 作戦の機体が参照する機体マスターとエース（[retreat-support-mission.md](../retreat-support-mission.md#機体マスターエースの参照issue-719)）は、
  `load_mission_masters()` で読んでロスターの `master_mobile_suits` / `ace_pilots` に保存する。参照先が無い作戦はエラーにする

```json
"mission": {
  "source": "builder",
  "builder": "retreat_support",
  "master": {
    "id": 4, "name": "撤退支援", "environment": "SPACE",
    "enemy_config": { "enemies": [ { "master_mobile_suit_id": "zaku_ii", "name": "追撃前衛機 #1", "role": "VANGUARD", "squad_id": "pursuit-1" } ] },
    "allies_config": [ { "master_mobile_suit_id": "gm", "name": "撤退機 #1", "current_hp_ratio": 0.4, "role": "WITHDRAW", "...": "..." } ],
    "objective": { "type": "RETREAT_SUPPORT", "params": { "required": 2 } },
    "layout": { "spawn_zones": [ "..." ], "retreat_points": [ "..." ] }
  }
}
```

| 項目 | 内容 |
|---|---|
| `source` | `production`（本番の作戦マスター）か `builder`（リポジトリの定義） |
| `builder` | `source` が `builder` のときの定義の名前 |
| `master` | `Mission` の `model_dump()`。手で編集すると、友軍・敵機・ロール・小隊・配置・作戦目標を変えて試せる |

### run

本番バッチの作戦ルーム（`run_batch._process_room()` の `room.mission_id` の分岐）と同じ手順で戦う。

1. `prepare_battle_units()` で判定する機体と他のプレイヤー機を組み立て、他のプレイヤー機の `side` を `PLAYER` にする
2. `build_mission_battle()` で友軍・敵機・スポーン領域・撤退ポイント・ロールと小隊・作戦目標を組み立てる。参照先の機体マスターとエースは、ロスターの `master_mobile_suits` / `ace_pilots` から渡す（`roster_mission_masters()`）
3. `run_battle(objective=..., retreat_points=..., unit_assignments=..., suppression=...)` で戦う。射撃の制圧（`battle-engine-feature.md` 40 章）は本番と同じく作戦の係数（`MissionBattleSetup.suppression`）で有効になる
4. 勝敗は判定する機体のチームから見た作戦の結果（`SUCCESS` / `FAILURE` / `DRAW` → `WIN` / `LOSE` / `DRAW`）。作戦の結果のカラムは本番と同じ `objective_result_fields()` で作る

* 友軍機は `enemies_info` に入るが、`side` が `PLAYER` のため BattleViewer では味方として描かれる
* 友軍・敵機の ID は `build_mission_battle(unit_id_namespace=...)` で、作戦マスターでの位置から決める（本番は省略してランダム）。
  戦闘ごとに ID が変わると、`report` の機体ごとの集計が戦闘の数だけ分かれるため
* 作戦の無いロスターは今までどおり戦う。main と同じロスター・同じシードで `battle_NNN.json` のログが一致することを確認した（違いは `schema_version` だけ）
* 1戦ごとの表示に離脱数を足した（例: `[1/10] seed=1 WIN 撃墜 2 / 11.0s / 離脱 2/3`）

### report / compare

作戦の世代では、`report` に作戦の成功率と離脱した友軍の数を出す。

```text
作戦（撤退支援）:
  成功      9 回  90.0%
  失敗      1 回  10.0%
  引き分け  0 回   0.0%
離脱した友軍: 平均 2.50 / 3 機（成功に必要 2 機） / 撃破された友軍: 平均 0.50 機
  離脱 1/3  1 回  10.0%
  離脱 2/3  3 回  30.0%
  離脱 3/3  6 回  60.0%
```

`compare` と `/dev/sim` の世代の比較は、作戦成功率・離脱した友軍/戦・撃破された友軍/戦の差を出す。

### /dev/sim

* `localSimBattleToResult()` が `mission_id` と作戦の結果（`objective_*`）を `BattleResult` に移す。
  `BattleReplayPanel` が `objective_detail` の `retreat_points` / `unit_roles` を BattleViewer に渡し、撤退ポイントと友軍（撤退中）を描く
* `SimReplay` のヘッダーに作戦名（`撤退支援 · <ラベル> #<戦闘番号>`）と、作戦の結果（作戦成功・離脱 2/3（必要 2）・撃破された友軍）を出す。
  表示は本番の戦歴一覧と同じ `getObjectiveSummary()` / `OBJECTIVE_STATUS_LABELS` を使う
* 世代の一覧に作戦名、バトルの一覧に `DRAW`（黄）を出す
* `fetch-log` で本番の作戦ルームの戦闘を取り込んだときも、作戦の結果と作戦名を引き継ぐ（`DRAW` も取り込める）

### 検証（作戦の戦闘）

* `tests/unit/test_local_sim_fetch.py`: 作戦の保存（リポジトリの定義・本番の作戦マスター）、作戦の環境、NPC・エース・チームの指定の拒否、`schema_version` 1 のロスターの読み込み、参照先の機体マスター・エースの保存、参照先が無い作戦の拒否
* `tests/unit/test_local_sim_run.py`: 作戦の戦闘（友軍・敵機・撤退ポイント・ロール・勝敗の対応）、同じシードでの再現、ロスターの作戦マスターの手での編集、ロスターに保存した機体マスター・エースから DB なしで作ること、作戦の無いロスター
* `tests/unit/test_local_sim_analysis.py`: 作戦の成功率・離脱数の集計とテキスト表示、比較の差
* `tests/unit/test_mission_battle.py`: `unit_id_namespace` による ID の固定
* `frontend/tests/unit/localSimAnalysis.test.ts`: 比較表の作戦の行、`localSimBattleToResult()` の作戦の結果
* 本番の機体1機（Hambrabi）と `retreat_support` の作戦で `run --rounds 10` を実行し（9 勝 1 敗）、`/dev/sim` で撤退ポイント・友軍のリング・作戦の結果が表示されることを確認した。
  追撃部隊の狙撃機は、射撃時に標的から最も近い格闘機より 100〜200m 遠い位置にいた（#688 の陣形）

---

## 世代管理: list / pin / unpin

```bash
cd backend
python -m scripts.simulation.local_sim list
python -m scripts.simulation.local_sim pin before
python -m scripts.simulation.local_sim unpin 20261005-2130
```

* `run` の保存後、ピン留めしていない世代が5つを超えたら古い順に削除する（`generations.KEEP_UNPINNED_GENERATIONS`）
* ピン留めした世代は5世代の数に含めず、削除しない。`run --pin` で最初からピン留めできる
* `pin` / `unpin` の引数は世代ID、その前方一致、またはラベル。複数の世代に該当するとエラーにする
* ピン留めを外した世代は、次の `run` で新しい5世代に入らなければ削除される
* `list` は世代を古い順に、世代ID・出どころ（`local` / `本番`）・日時・ラベル・戦闘数・勝敗・ピン留め（行頭の `*`）で表示する
* `manifest.json` が無いディレクトリと一時ディレクトリは、一覧にも削除の対象にもならない

### 検証（run）

* `tests/unit/test_local_sim_run.py`: 保存する内容、同じシードでのログの一致、戦闘ごとの独立性、DB を参照しないこと、失敗時に世代を残さないこと、6回目の実行での削除とピン留め、`pin` / `unpin`
* SQLite のテストDBで作ったロスターを、`NEON_READONLY_DATABASE_URL` を外した状態で `run --seed 611 --rounds 2` を2回（`PYTHONHASHSEED` を変えて）実行し、`battle_001.json`・`battle_002.json` が一致することを確認した
