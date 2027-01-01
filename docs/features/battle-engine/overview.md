# 全体像

[バトルエンジン仕様書の目次](../battle-engine-feature.md)

## 概要

フィールド上の機体が、それぞれ索敵・判断・移動・攻撃をする、時間ステップ制のシミュレーション。実装は `backend/app/engine/`、本体は `BattleSimulator`（`simulation.py`）。

| 項目 | 内容 |
|---|---|
| 進行方式 | 固定の時間ステップ（`dt = 0.1` 秒）。ユニットは 1 ステップの中で順に行動する |
| 終了 | 作戦目標が決める（[作戦目標](mission-and-squad.md#作戦目標)）。上限は `_MAX_STEPS`（5000 ステップ）。定期バトルは 3000 ステップ（`battle_execution.DEFAULT_MAX_STEPS`） |
| AI の判断 | 3 階層。戦略はチームの状況で遷移し、行動・ターゲット・武器はファジィ推論で選ぶ |
| 移動 | ポテンシャルフィールドで向きを決め、慣性モデルで動かす（[移動と間合い](movement.md)） |
| 索敵 | 距離・ミノフスキー濃度・環境に応じた確率で発見する（[索敵と射程](detection.md)） |
| チーム | `team_id` で分ける。2 チームでも、3 チーム以上の乱戦でも同じ仕組みで動く |

## 1 ステップの流れ

`BattleSimulator.step(dt)` は、次の順に処理する。

| 順 | 処理 | 内容 |
|---|---|---|
| 1 | `_area_shrink_phase()` | [エリア収縮](field-and-spawn.md#エリア収縮)。索敵と移動が新しい境界を使うよう、最初に行う |
| 2 | `_detection_phase()` | 索敵 |
| 3 | `_strategy_phase()` | チームの戦略の評価（10 ステップごと） |
| 4 | `_ai_decision_phase()` | 生存ユニットごとの行動の選択 |
| 5 | `_update_body_heading()` → `_action_phase()` | ユニットごとに、胴体を向けてから行動する（移動・攻撃） |
| 6 | `_retreat_check_phase()` | 撤退の判定。撤退ポイントがあるときだけ行う |
| 7 | `_refresh_phase()`・`_suppression_decay_phase()` | EN の回復、クールダウンと制圧値の減少 |

5 はユニットを順に処理するので、先に行動した機体の移動と攻撃が、同じステップで後から行動する機体に影響する。

## AI 意思決定の 3 階層

| 階層 | 決めること | 更新 | 仕組み |
|---|---|---|---|
| 戦略 | `StrategyMode`（攻勢・防衛・狙撃・突撃・撤退） | 10 ステップごと、チーム単位 | 条件の表（[戦略モードの自動遷移](strategy-mode.md#戦略モードの自動遷移)） |
| 行動選択 | 攻撃・移動・突入・仕切り直し・撤退など | [REF で決まる間隔](decision-timing.md) | ファジィ推論（`behavior_selection`） |
| 詳細行動 | 狙う敵と使う武器 | 敵は行動と同じ間隔、武器は毎ステップ | ファジィ推論（`target_selection`・`weapon_selection`） |

戦略モードを変えると、下の 2 階層が使うルールセットも切り替わる。
入力変数とルールは [fuzzy-engine.md](../fuzzy-engine.md)、プレイヤーの戦術設定の効き方は [戦術設定と逃走](tactics.md) を参照。

## ファジィルールのデータ駆動化

ルールとメンバーシップ関数は `backend/data/fuzzy_rules/` の JSON に置く。コードを変えずに AI を調整できる。

ファイル名は `<モード><階層>.json`。モードは `aggressive`・`defensive`・`sniper`・`assault`・`retreat`、階層は無し（行動選択）・`_target_selection`・`_weapon_selection`。
JSON の形は [fuzzy-engine.md](../fuzzy-engine.md) の「JSON スキーマ」、編集しながら試す方法は [ファジィルールのホットリロード](strategy-mode.md#ファジィルールのホットリロード) を参照。

* 重心法（200 点の数値積分）で値に戻す。計算が重い問題は、手法を変えずに numpy と前計算で解決した（[処理時間の対策](performance-inference.md)）
* 外部のファジィライブラリは使わず、自前で実装している（`fuzzy_engine.py`）

## データモデル

定義の正本は `backend/app/models/models.py`。

* **機体（`MobileSuit`）:** 速度・加速度・旋回速度など、機体の性能と `strategy_mode` を持つ
* **戦闘中の状態:** 行動・速度・向き・残弾などは DB に保存せず、`BattleSimulator.unit_resources[unit_id]` に持つ

| キー | 内容 |
|---|---|
| `status` | `ACTIVE` / `RETREATED` / `DESTROYED` |
| `current_action` | 選んだ行動 |
| `decision` | 直近の判断のターゲットと、次に判断する時刻 |
| `velocity_vec` | 速度ベクトル (m/s) |
| `movement_heading_deg` | 移動の向き (XZ 平面、度) |
| `body_heading_deg` | 胴体の向き (XZ 平面、度) |
| `weapon_states` | 武器ごとの残弾とクールダウン |

* **ログ（`BattleLog`）:** 経過時間（`timestamp`、秒）・行動した機体・位置・速度などを 1 行に持つ。`fuzzy_scores` などのデバッグ用の値は、配信するログから除く。形式は [battle-log-feature.md](../battle-log-feature.md) を参照

## 実行環境

| 用途 | 手段 |
|---|---|
| ソロミッション | API（`POST /api/battle/simulate`）の中で実行する |
| 定期バトル | `scripts/run_batch.py` を手元のマシンで定期実行する（[local-batch.md](../../infrastructure/local-batch.md)） |
| バランス調整 | `local_sim`（[local-battle-simulator.md](../local-battle-simulator.md)）と計測ツール（[balance-cli-tools.md](../balance-cli-tools.md)） |

## 関連ドキュメント

- [fuzzy-engine.md](../fuzzy-engine.md) — ファジィ推論の入力とルール
- [batch-architecture.md](../../architecture/batch-architecture.md) — バッチ実行基盤
- [tactics.md](../../implementations/tactics.md) — 戦術設定の UI 実装ガイド
