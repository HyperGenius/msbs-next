# 全体像

[バトルエンジン仕様書の目次](../battle-engine-feature.md)

## 概要

### 目的

現在の単純なターン制バトルエンジン（`BattleSimulator`）を、フィールド上の各MS/Pilotが自律的に判断・行動するニアリアルタイムシミュレーションへと高度化する。

### 現在の実装

| 項目 | 現状 |
|------|------|
| 進行方式 | ターン制（機動性順にソートしたユニットが順番に行動） |
| AI意思決定 | ルールベース（`tactics.priority` による固定戦術） |
| ターゲット選択 | `CLOSEST / WEAKEST / STRONGEST / THREAT / RANDOM / SUPPORT / PROTECT` の7択（`SUPPORT` / `PROTECT` は [支援ターゲット選択 SUPPORT / PROTECT](mission-and-squad.md#支援ターゲット選択-support--protect)） |
| 移動 | 単純な直線移動（ポテンシャルフィールド未実装） |
| 索敵 | `sensor_range` 内の敵を即時発見（確率要素なし） |
| 武器選択 | `active_weapon_index` の固定選択 |
| 戦略階層 | なし（すべてフラットなルール） |

### ゴール

| 項目 | 目標 |
|------|------|
| 進行方式 | ニアリアルタイム（時間ステップ制） |
| AI意思決定 | 3階層ファジィ推論（戦略 → 行動選択 → 詳細行動） |
| ターゲット選択 | ファジィ推論による動的な脅威度・優先度計算 |
| 移動 | ポテンシャルフィールドによる自律的な移動経路生成 |
| 索敵 | 確率的索敵（距離・ノイズ・ミノフスキー粒子の影響） |
| 武器選択 | ファジィ推論による状況適応型武器選択 |
| 戦略階層 | 3階層のAI意思決定（後述） |
| チーム編成 | 複数チーム（PvPvE）を標準。特定ミッションでは2チーム構成も使用 |

---

## 進行方式：時間ステップ制

ターン制を廃止し、**固定時間ステップ**（デフォルト `dt = 0.1s`）を導入する。  
1ステップごとに全ユニットが並列に判断・行動を更新する。

```
ループ（最大ステップ数 or 勝敗確定まで）:
  1. 索敵フェーズ（各ユニットが周囲を走査）
  2. AI意思決定フェーズ（3階層ファジィ推論で次の行動を決定）
  3. 行動実行フェーズ（移動・攻撃・スキル使用 等）
  4. リソース更新フェーズ（EN回復・弾薬・クールダウン・HP更新）
  5. 終了判定
```

---

## AI 意思決定の 3 階層

```
┌─────────────────────────────────────────────┐
│  高階層: 戦略・戦術 (Strategy & Tactics)      │
│  目標：大局的な方針を決定                     │
│  例：拠点制圧 / 防衛 / 撤退                   │
│  更新頻度：低（Nステップごと）                 │
├─────────────────────────────────────────────┤
│  中階層: 行動選択 (Behavior Selection)        │
│  目標：今何をすべきかを決定                   │
│  例：攻撃 / 移動 / スキル使用 / 撤退          │
│  入力：HP割合・敵数・味方数・距離など          │
│  更新頻度：中（毎ステップ）                    │
├─────────────────────────────────────────────┤
│  低階層: 詳細行動 (Detailed Action)           │
│  目標：選択された行動の具体的実行方法を決定    │
│  例：どの敵を狙う / どの武器を使う / 経路生成  │
│  更新頻度：高（毎ステップ）                    │
└─────────────────────────────────────────────┘
```

### 高階層：戦略・戦術

- ゲーム開始時やフェーズ切り替えタイミングで更新
- 戦略タイプ（後述の `StrategyMode`）を選択し、中・低階層のファジィルールセットを切り替える
- 現フェーズでは **チームレベル**での戦略制御（個別ユニットは中・低階層で自律）

**StrategyMode 一覧（初期実装）**

| StrategyMode | 説明 |
|---|---|
| `AGGRESSIVE` | 積極的に敵を殲滅。高火力武器優先、前進を重視 |
| `DEFENSIVE` | 防衛ラインを維持。味方攻撃中の敵を優先、継戦武器優先 |
| `SNIPER` | 長距離狙撃特化。遠距離・低速の敵を優先 |
| `ASSAULT` | 近距離突撃特化。格闘・近距離高火力武器優先 |
| `RETREAT` | 撤退モード。被ダメージ回避を最優先 |

### 中階層：行動選択（ファジィ推論）

現在HPと周囲の状況から「今すべき行動」を確率的に決定する。

**入力変数（Linguistic Variables）**

| 変数 | 範囲 | ファジィ集合 |
|------|------|------------|
| `hp_ratio` | 0.0〜1.0 | LOW / MEDIUM / HIGH |
| `enemy_count_near` | 0〜N | FEW / SEVERAL / MANY |
| `ally_count_near` | 0〜N | FEW / SEVERAL / MANY |
| `distance_to_nearest_enemy` | 0〜MAX | CLOSE / MID / FAR |

**出力変数**

| 変数 | 取りうる行動 |
|------|------------|
| `action` | ATTACK / MOVE / USE_SKILL / RETREAT |

**ルール例（AGGRESSIVE モード）**
```
IF hp_ratio IS HIGH AND enemy_count_near IS FEW THEN action IS ATTACK
IF hp_ratio IS LOW AND enemy_count_near IS MANY THEN action IS RETREAT
IF distance_to_nearest_enemy IS FAR THEN action IS MOVE
```

### 低階層：詳細行動（ファジィ推論）

行動が「ATTACK」と決まった場合、具体的なターゲットと武器を決定する。

#### ターゲット選択

**入力変数**

| 変数 | 説明 |
|------|------|
| `target_hp_ratio` | ターゲットのHP割合 |
| `target_distance` | ターゲットとの距離 |
| `target_attack_power` | ターゲットの攻撃力（武器平均威力） |
| `is_attacking_ally` | ターゲットが味方を攻撃中か（boolean） |

**出力変数**

| 変数 | 説明 |
|------|------|
| `target_priority` | 0.0〜1.0 のターゲット優先度スコア |

#### 武器選択

**入力変数**

| 変数 | 説明 |
|------|------|
| `distance_to_target` | ターゲットとの距離 |
| `current_en_ratio` | 現在EN / 最大EN |
| `ammo_ratio` | 現在弾数 / 最大弾数 |
| `target_resistance` | ターゲットのビーム / 実弾耐性 |

**出力変数**

| 変数 | 説明 |
|------|------|
| `weapon_score` | 武器ごとのスコア（最高スコアの武器を選択） |

---

## ファジィルールのデータ駆動化

ファジィルールは **JSONファイル** として外部化し、StrategyMode に応じてロードするルールセットを切り替える。これにより、コードを変更せずにゲームバランスをチューニングできる。

```
backend/data/fuzzy_rules/
  aggressive.json
  defensive.json
  sniper.json
  assault.json
  retreat.json
```

### JSONスキーマ（例: ターゲット選択ルール）

```json
{
  "strategy": "AGGRESSIVE",
  "rules": [
    {
      "id": "rule_001",
      "conditions": [
        { "variable": "target_hp_ratio", "set": "LOW" },
        { "variable": "distance_to_target", "set": "CLOSE" }
      ],
      "operator": "AND",
      "output": { "variable": "target_priority", "set": "HIGH" }
    }
  ],
  "membership_functions": {
    "target_hp_ratio": {
      "LOW":    { "type": "trapezoid", "params": [0.0, 0.0, 0.25, 0.40] },
      "MEDIUM": { "type": "triangle",  "params": [0.25, 0.50, 0.75] },
      "HIGH":   { "type": "trapezoid", "params": [0.60, 0.75, 1.0, 1.0] }
    }
  }
}
```

---

## データモデル

### `MobileSuit` への追加フィールド

| フィールド | 型 | 説明 |
|-----------|-----|------|
| `strategy_mode` | `str` | 現在の戦略モード（`AGGRESSIVE` 等） |
| `current_action` | `str` | 現在の行動（`ATTACK / MOVE / USE_SKILL / RETREAT`） |
| `target_id` | `UUID \| None` | 現在のターゲットID |
| `max_speed` | `float` | 最大速度 (m/s)。デフォルト: 80.0 ✅ Phase 3-1 実装済み |
| `acceleration` | `float` | 加速度 (m/s²)。デフォルト: 30.0 ✅ Phase 3-1 実装済み |
| `deceleration` | `float` | 減速度 (m/s²)。デフォルト: 50.0 ✅ Phase 3-1 実装済み |
| `max_turn_rate` | `float` | 最大旋回速度 (deg/s)。通常MS: 360、MA: 30 ✅ Phase 3-1 実装済み |

> **Note:** `current_action` / `target_id` は戦闘中の一時状態のため、`unit_resources` の `dict` に含めてDBには保存しない方針を基本とする（要検討）。

### `unit_resources` への速度状態追加

`BattleSimulator.unit_resources[unit_id]` に以下を追加した（DB 非保存・戦闘中一時状態）。

| キー | 型 | 初期値 | 説明 |
|------|-----|--------|------|
| `velocity_vec` | `np.ndarray` | `[0, 0, 0]` | 現在の速度ベクトル (3D, m/s) |
| `heading_deg` | `float` | `0.0` | 現在の向き (XZ平面, 度) |

### `BattleLog` への追加フィールド

> **ログスキーマの方針:** 旧ターン制ログとの後方互換性は持たない。本仕様に基づく新スキーマを採用し、既存の `BattleViewer` も新スキーマに合わせて更新する。

| フィールド | 型 | 説明 |
|-----------|-----|------|
| `timestamp` | `float` | バトル内の経過時間 (s)（旧: `turn` は廃止） |
| `fuzzy_scores` | `dict \| None` | ファジィ推論の中間スコア（デバッグ用） |
| `strategy_mode` | `str \| None` | 行動決定時の戦略モード |
| `velocity_snapshot` | `Vector3 \| None` | 行動時点の速度ベクトル |

---

## 開発・実行環境

### 実行基盤の方針

| フェーズ | 実行環境 | 条件 |
|---------|---------|------|
| MVP〜中期 | GitHub Actions | 月次計算コストが無料枠の範囲 |
| 計算負荷増大後 | Cloud Run（バッチ） | ユニット数・ステップ数の増加時 |

### ローカル開発・バランス調整環境

- **データソース:** 本番環境DB（ReadOnly接続）
- **結果出力:** JSONファイル（`/data/sim_results/` 等）、DBへの反映なし
- **目視確認:** フロントエンドの `BattleViewer` コンポーネントで再生
- **実行スクリプト:** `backend/scripts/run_simulation.py`（新規作成予定）

```bash
# ローカル実行例
python scripts/run_simulation.py \
  --mission-id <UUID> \
  --strategy aggressive \
  --output data/sim_results/result_$(date +%Y%m%d_%H%M%S).json
```

---

## 実装ロードマップ

### ：MVP（最小動作確認）

**目標:** 時間ステップ制への移行 + 中階層ファジィ推論の最小実装

- [x] `BattleSimulator` の進行方式をターン制→時間ステップ制へリファクタリング
  - `process_turn()` を廃止し `step(dt: float = 0.1)` に移行
  - `self.turn` → `self.elapsed_time: float` に置換
  - `calculate_initiative()` / イニシアチブソート廃止
  - 最大 5000 ステップで引き分け終了
  - ステップ処理順: 索敵 → 行動 → リソース更新
- [x] 新 `BattleLog` スキーマへの移行
  - `turn: int` → `timestamp: float`（バトル内経過時間 s）
  - `velocity_snapshot: Vector3 | None` 追加
  - `fuzzy_scores: dict | None` 追加
  - `strategy_mode: str | None` 追加
- [x] `BattleViewer` を新ログスキーマに対応（Phase 1-4 で対応）
- [x] `FuzzyEngine` クラスの新規作成（Phase 1-2）
- [x] 中階層ファジィ推論の実装（Phase 1-2）
- [x] `aggressive.json` ルールセットの初期定義（Phase 1-2）
- [x] ローカル実行スクリプト（`run_simulation.py`）の作成（Phase 1-3）

### ：低階層ファジィ推論

- [x] ターゲット選択ファジィルール実装
- [x] 武器選択ファジィルール実装
- [x] `defensive.json` / `sniper.json` ルールセット追加

### ：移動の高度化

- [x] 慣性モデルの実装（Phase 3-1）
  - `MobileSuit` に `max_speed` / `acceleration` / `deceleration` / `max_turn_rate` フィールドを追加
  - `unit_resources` に `velocity_vec` / `heading_deg` を追加
  - `_apply_inertia(unit, desired_direction, dt)` ヘルパーを実装（旋回制限・加速制限・位置更新）
  - `_process_movement()` / `_search_movement()` を `_apply_inertia()` 呼び出しに改修
  - `BattleLog.velocity_snapshot` に速度ベクトルを記録
  - DB マイグレーション追加（`n8o9p0q1r2s3`）
- [x] ポテンシャルフィールドによる移動実装（Phase 3-2：目標方向ベクトル算出）
- [x] `RETREAT` モード時の撤退ポイント引力計算（Phase 3-3）
- [x] バトルフィールドへの `RetreatPoint` 定義の追加（Phase 3-3）
- [x] 複数チーム（3チーム以上）対応の確認テスト（Phase 3-3）

### ：戦略・戦術階層

- [x] チームレベルの戦略モード切り替えロジック（Phase 4-2 実装済み）
- [x] 戦況に応じた動的 `StrategyMode` 変更（劣勢時に `RETREAT` へ移行等）（Phase 4-3 実装済み）
- [x] `assault.json` / `retreat.json` ルールセット追加（Phase 4-1）

### ：スケールアウト・最適化

- [ ] Cloud Run バッチ実行対応
- [ ] ファジィルールのホットリロード（JSON変更のみでリロード）
- [ ] バランス調整GUI or CLIツールの整備

---

## 未決定事項・検討中の課題

> 以下は仕様策定時点で未決定または議論が必要な事項です。実装フェーズで順次決定する。

### 時間ステップのデフォルト値

- `dt = 0.1s` を基準に検討しているが、GitHub Actions での最大実行時間（デフォルト6時間）を踏まえ、**バトル1件あたりの最大ステップ数** を決める必要がある
- 例：最大 `5000` ステップ × `dt=0.1s` = 500秒相当

### デファジフィケーション手法

- 重心法（Centroid）を基本方針とするが、計算コストとのトレードオフを検証する
- 最大メンバーシップ法（MOM）の方が軽量な場合は切り替えを検討

### ファジィライブラリの採用可否

- 既存の Python ファジィライブラリ（`scikit-fuzzy` 等）の採用 vs. 自前実装
- `requirements.txt` への依存追加コストと保守性を比較して決定

### `current_action` / `target_id` の永続化

- 戦闘中の一時状態のみ `unit_resources` に持たせるか、`MobileSuit` モデルに追加してDBに保存するかを決定する
- リプレイ・デバッグ用途では `BattleLog` の `fuzzy_scores` に保存する方針が有力

### パイロット個別のファジィパラメータ

- エースパイロット（`is_ace = True`）はファジィルールのパラメータ（集合の形状・閾値）を個別チューニングする設計を検討
- 例：エースは `hp_ratio.LOW` の閾値を引き下げ、低HPでも攻撃行動を選びやすくする

### GitHub Actions での実行コスト上限

- 1バトルシミュレーションの目標実行時間（GitHub Actions の課金単位を考慮）
- 複数バトルの並列実行可否

---

## 関連ドキュメント

- [battle-simulation.md](../../roadmap/battle-simulation.md) — これまでの実装履歴
- [batch-architecture.md](../../architecture/batch-architecture.md) — バッチ実行基盤
- [tactics.md](../../implementations/tactics.md) — 戦術設定の UI 実装ガイド
