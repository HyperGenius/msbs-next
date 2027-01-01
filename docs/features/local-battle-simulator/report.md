# 世代の集計と比較

[ローカルバトルシミュレータの目次](../local-battle-simulator.md)

## report / compare: 世代の集計と比較

```bash
cd backend
python -m scripts.simulation.local_sim report before
python -m scripts.simulation.local_sim compare before after
python -m scripts.simulation.local_sim compare 20261005-2130 after --format json
```

| サブコマンド | 内容 |
|---|---|
| `report <世代>` | 世代の全戦闘を集計して表示し、世代ディレクトリの `report.json` に保存する（作り直す） |
| `compare <世代A> <世代B>` | 2つの世代の集計値を並べ、差（B − A）を表示する。`report.json` が無いか古い形式の世代は、集計して保存してから比べる |

* 世代の指定は `pin` と同じ（世代ID・その前方一致・ラベル）
* `--format json` で集計値を JSON で出す（`compare` は `{"a": …, "b": …}`）
* DB には接続しない（`run` と同じく `forbid_database()` を呼ぶ）
* `run` は保存時に `report.json` も書く。`report` が要るのは、この機能より前に作った世代か、集計の形式（`REPORT_SCHEMA_VERSION`）が変わったときだけ

### 集計する項目

実装は `backend/scripts/simulation/local_sim/analysis.py`（`GenerationAnalyzer`）。1戦ずつ積算し、戦闘を全部メモリに持たない。

| 項目 | 内容 |
|---|---|
| 勝敗 | 判定する機体の勝ち・負け・引き分け（作戦だけ）の数と勝率 |
| 作戦 | 作戦の成功・失敗・引き分けの数と成功率、離脱した友軍・撃破された友軍の数（平均）と離脱数ごとの戦闘の数（作戦の世代だけ） |
| 打ち切り | 最大ステップ数で打ち切った戦闘の数と割合 |
| 戦闘時間 | 経過時間（秒）の平均・最短・最長 |
| 判定する機体の撃墜数 | 合計と1戦あたり |
| 行動分布 | 全ユニットの `ATTACK`・`MOVE`・`USE_SKILL`・`RETREAT`・`MISS`・`DAMAGE`・`DESTROYED` の回数と割合 |
| 戦略遷移 | `STRATEGY_CHANGED` の `前 → 後` ごとの回数 |
| 武器の使用回数 | `ATTACK` の武器名ごとの回数（`report.json` だけに入れる） |
| 機体ごとの撃墜数 / 被撃墜数 | 機体 ID ごとの合計。撃墜した機体は `battle_digest.compute_unit_kills()` と同じく、`DESTROYED` の直前にある同じ対象への `ATTACK` / `MELEE_COMBO` の機体とする |
| 警告 | 下記の異常検出 |

`compare` は戦闘数が違っても比べられるよう、回数を1戦あたりか割合で並べる。
機体は ID で対応させる。片方の世代にしかいない機体（ロスターが違うとき）は `-` になる。
実行条件（ロスター・判定する機体・シード・最大ステップ数・コミット・ファジィルールのハッシュ・戦域・作戦）も並べ、違う項目に `≠` を付ける。
どちらかの世代に作戦があれば、作戦成功率・離脱した友軍/戦・撃破された友軍/戦も並べる。

### 異常検出

`run_simulation.py bench` と同じ `sim_bench.balance_warnings()` で、同じ閾値（`backend/app/engine/constants.py` の `BALANCE_WARN_*`）を使う。

| 条件 | 閾値 | ローカルシミュレータでの読み替え |
|---|---|---|
| 引き分け率が高い | `BALANCE_WARN_DRAW_RATE` | 打ち切り率。bench の引き分けは最大ステップ到達のため、打ち切りを同じ扱いにする |
| 一方の勝率が高い | `BALANCE_WARN_WIN_RATE` | 判定する機体の勝率と、負けた割合（「相手側」の勝率）の両方を見る |
| 平均戦闘時間が長い | `BALANCE_WARN_AVG_DURATION` | そのまま |

### 出力例（compare）

```text
=== 世代比較 ===
  A: 20261005-222241_before (3 戦)
  B: 20261005-222250_after (3 戦)

条件（≠ は A と B で違う項目）:
                  A                                    B
  ロスター        run_test                             run_test
  seed            611                                  900                                  ≠
  ...

集計値:
                                      A        B  差 (B-A)
  勝率                             0.0%    33.3%   +33.3pt
  打ち切り率                       0.0%    33.3%   +33.3pt
  平均戦闘時間                    78.1s   171.4s    +93.3s
  撃墜数/戦                        0.33     0.67     +0.33
  行動: ATTACK                     1.2%     0.7%    -0.6pt
  ...

機体ごとの撃墜数 / 被撃墜率（* は判定する機体。片方にしかいない機体は -）:
  機体                          撃墜/戦 A     B     差  被撃墜率 A       B       差
  *Zaku II                           0.33  0.67  +0.33      100.0%   66.7%  -33.3pt
   Qubeley (Haman Karn)              2.67  1.00  -1.67        0.0%   33.3%  +33.3pt

⚠️  [A] 相手側 の勝率が高すぎます (100.0% > 80%): バランスが偏っている可能性があります
⚠️  [B] 打ち切り率が高すぎます (33.3% > 20%): 戦闘が長期化しすぎている可能性があります
```

### report.json

スキーマは `analysis.py` の Pydantic モデル（`GenerationReport`）。`/dev/sim` の比較画面はこのファイルを読む。

| 項目 | 内容 |
|---|---|
| `schema_version` | `REPORT_SCHEMA_VERSION`。集計の項目や計算を変えたら上げる。`compare` と `/dev/sim` は違う値のファイルを使わない |
| `battles` / `wins` / `losses` / `draws` / `timeouts` | 戦闘数・勝ち・負け・引き分け・打ち切り |
| `elapsed_time` | `{avg, min, max}`（秒） |
| `player_kills` | 判定する機体の撃墜数の合計 |
| `action_counts` / `strategy_transitions` / `weapon_usage` | 行動・戦略遷移・武器ごとの回数 |
| `units[]` | `unit_id`・`name`・`pilot_name`・`is_player`（判定する機体か）・`battles`・`kills`・`deaths`。ロスターの順で、判定する機体が先頭 |
| `objective` | 作戦の結果（`mission_name`・`battles`・`success`・`failure`・`draw`・`required`・`total`・`progress`・`lost`・`progress_counts`）。作戦の無い世代は `null` |
| `warnings` | 警告文 |

### 集計を CLI で行う理由

`/dev/sim` の比較画面は、Route Handler で `battle_NNN.json` を集計せず、CLI が書いた `report.json` を読む。

* 集計の実装を Python の1か所に保つ。TypeScript に同じ集計を書くと、CLI と画面の値がずれうる
* 1世代は数十〜数百MB になる。比較のたびに全戦闘を読み直さずに済む

### 検証（report / compare）

* `tests/unit/test_local_sim_analysis.py`: 撃墜した機体の判定、集計値、bench と同じ警告、`run` が保存する `report.json` と読み直した集計の一致、古い `report.json` の作り直し、テキスト表示
* SQLite のテストDBで作ったロスターで `run --rounds 3` を2回（シード違い）実行し、`report`・`compare` の出力を確認した
