# 戦略モード

[バトルエンジン仕様書の目次](../battle-engine-feature.md)

## 戦略モード（DEFENSIVE / SNIPER）

### 概要

Phase 2-3 では、AGGRESSIVE のみだった戦略モードを拡張し、**DEFENSIVE** と **SNIPER** の2戦略向けファジィルールセットを追加した。ユニットの `strategy_mode` フィールドにより、行動選択・ターゲット選択・武器選択の全3レイヤーで動的にルールセットを切り替えられる。

### 実装ファイル一覧

| ファイル | 戦略 | レイヤー | ルール数 |
|---------|------|---------|---------|
| `backend/data/fuzzy_rules/defensive.json` | DEFENSIVE | behavior_selection | 12 |
| `backend/data/fuzzy_rules/defensive_target_selection.json` | DEFENSIVE | target_selection | 12 |
| `backend/data/fuzzy_rules/defensive_weapon_selection.json` | DEFENSIVE | weapon_selection | 12 |
| `backend/data/fuzzy_rules/sniper.json` | SNIPER | behavior_selection | 12 |
| `backend/data/fuzzy_rules/sniper_target_selection.json` | SNIPER | target_selection | 12 |
| `backend/data/fuzzy_rules/sniper_weapon_selection.json` | SNIPER | weapon_selection | 12 |

### MobileSuit.strategy_mode フィールド

`MobileSuit` モデルに `strategy_mode: str | None` フィールドを追加した（DBマイグレーション: `m7n8o9p0q1r2`）。

| 値 | 説明 |
|----|------|
| `None` (未設定) | AGGRESSIVE にフォールバック |
| `AGGRESSIVE` | 積極的な攻撃重視 |
| `DEFENSIVE` | 防衛ライン維持、継戦能力優先 |
| `SNIPER` | 遠距離維持、確実撃破重視 |
| `ASSAULT` | 近距離突撃特化。格闘・近距離高火力武器優先（Phase 4-1 実装済み） |
| `RETREAT` | 撤退重視。遠距離牽制優先（Phase 4-1 実装済み） |

無効な値が設定された場合は `AGGRESSIVE` にフォールバックし、警告ログを出力する。

### BattleSimulator の変更点

- `_strategy_engines: dict[str, dict[str, FuzzyEngine]]` を追加
  - キー構造: `{"AGGRESSIVE": {"behavior": ..., "target": ..., "weapon": ...}, "DEFENSIVE": {...}, "SNIPER": {...}}`
  - `_load_strategy_engines()` がディレクトリを走査し自動ロード
- `_resolve_strategy_mode(unit)` ヘルパーメソッドを追加
  - 無効モードは AGGRESSIVE にフォールバック + 警告ログ
- `_ai_decision_phase()`: unit の strategy_mode に応じた behavior エンジンを選択
- `_select_target_fuzzy()`: unit の strategy_mode に応じた target エンジンを選択
- `_select_weapon_fuzzy()`: unit の strategy_mode に応じた weapon エンジンを選択
- `BattleLog.strategy_mode` に実際に使用した戦略モード名を記録

### VALID_STRATEGY_MODES 定数

`backend/app/engine/constants.py` に追加:

```python
VALID_STRATEGY_MODES: frozenset[str] = frozenset(
    {"AGGRESSIVE", "DEFENSIVE", "SNIPER", "ASSAULT", "RETREAT"}
)
```

### run_simulation.py の変更

`--strategy` オプションを追加。例:
```bash
python scripts/run_simulation.py --mission-id 1 --strategy SNIPER
```

---

## 戦略モード（ASSAULT / RETREAT）

### 概要

Phase 4-1 では、**ASSAULT** と **RETREAT** の2戦略向けファジィルールセット（各3レイヤー）を追加した。
Phase 2-3 で確立した「JSONファイルを追加するだけで新戦略を組み込めるアーキテクチャ」を活用し、コード変更なしに2戦略を追加している。

### 実装ファイル一覧

| ファイル | 戦略 | レイヤー | ルール数 |
|---------|------|---------|---------|
| `backend/data/fuzzy_rules/assault.json` | ASSAULT | behavior_selection | 12 |
| `backend/data/fuzzy_rules/assault_target_selection.json` | ASSAULT | target_selection | 12 |
| `backend/data/fuzzy_rules/assault_weapon_selection.json` | ASSAULT | weapon_selection | 12 |
| `backend/data/fuzzy_rules/retreat.json` | RETREAT | behavior_selection | 12 |
| `backend/data/fuzzy_rules/retreat_target_selection.json` | RETREAT | target_selection | 12 |
| `backend/data/fuzzy_rules/retreat_weapon_selection.json` | RETREAT | weapon_selection | 12 |

### ASSAULT 戦略の特性

- **行動選択**: 近距離の敵に対して積極的に ATTACK を選択。HP LOW でも CLOSE 距離では ATTACK を継続（AGGRESSIVEよりも低HP閾値まで攻撃）
- **ターゲット選択**: CLOSE 距離の敵を HIGH 優先度で選択。FAR 距離の敵は LOW 優先度
- **武器選択**: CLOSE 距離での武器スコアを HIGH に設定。FAR 距離での武器スコアは LOW に設定

### RETREAT 戦略の特性

- **行動選択**: HP LOW 時や敵数 MANY 時に RETREAT を最優先。撤退ポイント未設定時は MOVE にフォールバック
- **ターゲット選択**: 基本的に脅威度低く設定。近距離高火力敵のみ HIGH 優先度
- **武器選択**: FAR/MID 距離での武器スコアを HIGH に設定。遠距離から牽制しながら撤退

### 自動ロードの仕組み

`_STRATEGY_FILE_PREFIXES` に `"ASSAULT": "assault"` / `"RETREAT": "retreat"` が登録済みであり、
`_load_strategy_engines()` が `assault.json` / `assault_target_selection.json` / `assault_weapon_selection.json`
（および `retreat*` 系）を自動検出してロードする。追加のコード変更は不要。

---

## チームの戦略の管理（TeamStrategyController）

### 概要

Phase 4-2 では、チームレベルの戦略モードを管理する **`TeamStrategyController`** と **`TeamMetrics`** データクラスを実装した。`BattleSimulator._strategy_phase()` が定期的に各チームのメトリクスを収集し、コントローラが戦略変更を判断する基盤を整備した。

### 主要コンポーネント

- **`TeamMetrics`** (`backend/app/engine/strategy_controller.py`): チームの現在の戦況データ（生存率・HP率・現在戦略等）
- **`TeamStrategyController`** (`backend/app/engine/strategy_controller.py`): チームの戦略モードを管理するコントローラ。`should_evaluate()` / `evaluate()` / `apply()` の3メソッドを持つ
- **`BattleSimulator._collect_team_metrics()`**: 指定チームの TeamMetrics を算出するヘルパー
- **`BattleSimulator._strategy_phase()`**: 全チームの戦略評価・更新フェーズ

---

## 戦略モードの自動遷移

### 概要

Phase 4-3 では、`TeamStrategyController.evaluate()` に **遷移ルール評価ロジック** を実装した。チームの戦況データ（HP率・生存率）に基づき、事前定義されたルールセット `STRATEGY_TRANSITION_RULES` を上から評価して StrategyMode を自動切換えする。

### `StrategyTransitionRule` データ構造

```python
@dataclass
class StrategyTransitionRule:
    """戦略遷移ルール定義."""
    rule_id: str
    from_strategy: str | None   # None は any にマッチ
    to_strategy: str
    condition: Callable[[TeamMetrics], bool]
    description: str
```

### 戦略遷移ルール一覧 (T01〜T10)

ルール評価は上から順に実施し、最初にマッチしたルールを採用する（最優先ルール優先）。

| ルールID | 現在モード | 条件 | 遷移先モード | 説明 |
|---------|----------|------|------------|------|
| `T01` | `AGGRESSIVE` | `avg_hp_ratio < 0.30` AND `alive_ratio < 0.50` | `RETREAT` | 大損害を受けたら撤退 |
| `T02` | `AGGRESSIVE` | `avg_hp_ratio < 0.50` AND `alive_ratio < 0.60` | `DEFENSIVE` | 劣勢になったら防衛重視に切替 |
| `T03` | `DEFENSIVE` | `avg_hp_ratio < 0.25` AND `alive_ratio < 0.40` | `RETREAT` | 防衛中も限界なら撤退 |
| `T04` | `DEFENSIVE` | `avg_hp_ratio >= 0.65` AND `alive_ratio >= 0.70` | `AGGRESSIVE` | 体勢を立て直したら攻勢へ |
| `T05` | `SNIPER` | `avg_hp_ratio < 0.30` AND `alive_ratio < 0.50` | `RETREAT` | スナイパーも大損害なら撤退 |
| `T06` | `SNIPER` | `avg_hp_ratio < 0.50` | `DEFENSIVE` | スナイパーが劣勢なら防衛へ |
| `T07` | `ASSAULT` | `avg_hp_ratio < 0.35` AND `alive_ratio < 0.50` | `RETREAT` | 突撃部隊も壊滅寸前なら撤退 |
| `T08` | `ASSAULT` | `avg_hp_ratio < 0.55` | `AGGRESSIVE` | 突撃継続が難しければ通常攻撃に切替 |
| `T09` | `RETREAT` | `alive_ratio < 0.20` | `RETREAT` | 撤退中は変更しない（維持） |
| `T10` | `RETREAT` | `retreat_points_empty == True` | `DEFENSIVE` | 撤退ポイントなし → 防衛に切替（殲滅戦） |

> **Note:** T09 の `RETREAT → RETREAT` は「一度 RETREAT に入ったら撤退ポイントへ到達するまで維持」の意図。ループ内で `to_strategy == current_strategy` の場合はスキップするため次のルールへ進む。

### 撤退ポイント未設定時の T10 フォールバック

`_strategy_phase()` 内で `evaluate()` が "RETREAT" を返した場合に `len(self.retreat_points) == 0` を確認し、空なら "DEFENSIVE" に置き換えて `rule_id = "T10"` とする。

```python
if new_strategy == "RETREAT" and len(self.retreat_points) == 0:
    new_strategy = "DEFENSIVE"
    matched_rule_id = "T10"
```

### `STRATEGY_CHANGED` ログの詳細フィールド

```python
details = {
    "previous_strategy": "AGGRESSIVE",
    "new_strategy": "DEFENSIVE",
    "rule_id": "T02",           # マッチしたルールID
    "trigger_metrics": {
        "avg_hp_ratio": 0.45,
        "alive_ratio": 0.55,
        "min_hp_ratio": 0.10,
        "alive_count": 3,
        "total_count": 5,
    }
}
```

### 閾値定数（`backend/app/engine/constants.py`）

遷移ルールの閾値はすべて `constants.py` に定数として分離されており、コード変更なしにチューニング可能。

| 定数名 | デフォルト値 | 対応ルール |
|--------|------------|---------|
| `AGGRESSIVE_RETREAT_HP_THRESHOLD` | `0.30` | T01 |
| `AGGRESSIVE_RETREAT_ALIVE_THRESHOLD` | `0.50` | T01 |
| `AGGRESSIVE_DEFENSIVE_HP_THRESHOLD` | `0.50` | T02 |
| `AGGRESSIVE_DEFENSIVE_ALIVE_THRESHOLD` | `0.60` | T02 |
| `DEFENSIVE_RETREAT_HP_THRESHOLD` | `0.25` | T03 |
| `DEFENSIVE_RETREAT_ALIVE_THRESHOLD` | `0.40` | T03 |
| `DEFENSIVE_AGGRESSIVE_HP_THRESHOLD` | `0.65` | T04 |
| `DEFENSIVE_AGGRESSIVE_ALIVE_THRESHOLD` | `0.70` | T04 |
| `SNIPER_RETREAT_HP_THRESHOLD` | `0.30` | T05 |
| `SNIPER_RETREAT_ALIVE_THRESHOLD` | `0.50` | T05 |
| `SNIPER_DEFENSIVE_HP_THRESHOLD` | `0.50` | T06 |
| `ASSAULT_RETREAT_HP_THRESHOLD` | `0.35` | T07 |
| `ASSAULT_RETREAT_ALIVE_THRESHOLD` | `0.50` | T07 |
| `ASSAULT_AGGRESSIVE_HP_THRESHOLD` | `0.55` | T08 |
| `RETREAT_WIPE_ALIVE_THRESHOLD` | `0.20` | T09 |

---

## ファジィルールのホットリロード

導入: Phase 5-2

### 概要

`backend/data/fuzzy_rules/` 以下の JSON ファイルを変更するだけで **`BattleSimulator` の再起動なしにルールセットを再ロード**できる仕組み。バランス調整作業（JSON チューニング → シミュレーション実行のサイクル）を短縮するための **ローカル開発専用** 機能。

### ファイルハッシュベースの変更検出

`FuzzyEngine` に `_file_hash(path)` ユーティリティ関数を追加。SHA-256 ハッシュでファイル内容の変更を検出する。

```python
# backend/app/engine/fuzzy_engine.py
def _file_hash(path: Path) -> str:
    """ファイルの SHA-256 ハッシュを返す."""
    return hashlib.sha256(path.read_bytes()).hexdigest()
```

### `FuzzyRuleCache` クラス

`backend/app/engine/fuzzy_rule_cache.py` に実装。

| メソッド | 説明 |
|---------|------|
| `__init__(rules_dir)` | 全ルールを初期ロードし、ハッシュを記録 |
| `get_engines()` | ハッシュ変更を検出して差分のみ再ロードし、エンジン辞書を返す |
| `force_reload_all()` | 全エンジンを強制再ロード |

### `BattleSimulator` の変更

`enable_hot_reload: bool = False` パラメータを追加。`_strategy_engines` をプロパティ化。

| `enable_hot_reload` | 動作 |
|---------------------|------|
| `False`（デフォルト） | 起動時のスナップショットを返す（本番・テスト用） |
| `True` | `FuzzyRuleCache.get_engines()` を呼び差分ロードを行う（ローカル開発用） |

### `run_simulation.py --hot-reload` オプション

```bash
# ルールを編集しながら繰り返しシミュレーションを実行
python scripts/run_simulation.py --mission-id 1 --hot-reload
```

変更が検出されると標準出力にログが表示される:

```
[HotReload] aggressive.json が変更されました → AGGRESSIVE:behavior を再ロードしました
```

### `schema.json` の除外

`FuzzyRuleCache` は `{prefix}{suffix}.json` の命名規則に一致するファイルのみをロードする。`schema.json` はどの戦略モード・レイヤーのパターンにも一致しないため、自動的に除外される。
