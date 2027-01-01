# 戦略モード

[バトルエンジン仕様書の目次](../battle-engine-feature.md)

## 戦略モードの種類

導入: Phase 2-3（DEFENSIVE / SNIPER）・Phase 4-1（ASSAULT / RETREAT）

| モード | 行動選択 | ターゲット選択 | 武器選択 |
|---|---|---|---|
| `AGGRESSIVE` | 積極的に攻撃する | - | - |
| `DEFENSIVE` | 防衛ラインを保つ | 味方を攻撃している敵を優先 | 継戦能力を優先 |
| `SNIPER` | 遠距離を保つ | 確実に撃破できる敵を優先 | 遠距離の武器を優先 |
| `ASSAULT` | 近距離の敵に突撃する。HP が低くても近距離なら攻撃を続ける | 近い敵を優先し、遠い敵の優先度を下げる | 近距離の武器を優先 |
| `RETREAT` | HP が低いときや敵が多いときに撤退を優先する。撤退ポイントが無いときは [撃たない膠着](engagement-distance.md#撃たない膠着撤退先の無い-retreat-と-move) のとおり | 近距離で火力の高い敵だけを優先 | 遠距離から牽制する |

* ユニットのモードは `MobileSuit.strategy_mode` に持つ。未設定（`None`）は `AGGRESSIVE` として扱う
* 使えるモードは `VALID_STRATEGY_MODES`（`constants.py`）。無効な値は警告を出して `AGGRESSIVE` として扱う（`_resolve_strategy_mode()`）
* 実際に使ったモードは `BattleLog.strategy_mode` に残す
* `_strategy_engines[モード][behavior / target / weapon]` に、モードと階層ごとの `FuzzyEngine` を持つ。JSON は `fuzzy_rule_cache.py` の `_STRATEGY_FILE_PREFIXES` に登録したモードの分を読む

計測では、モードを指定して戦わせられる。

```bash
python scripts/simulation/run_simulation.py --mission-id 1 --strategy SNIPER
```

---

## チームの戦略の管理（TeamStrategyController）

導入: Phase 4-2

`BattleSimulator._strategy_phase()` が、`STRATEGY_UPDATE_INTERVAL`（10）ステップごとにチームの状況を集め、戦略を変えるかを決める。

- **`TeamMetrics`**（`strategy_controller.py`）: チームの状況（生存率・HP 率・今の戦略など）。`_collect_team_metrics()` が作る
- **`TeamStrategyController`**（同上）: `should_evaluate()`・`evaluate()`・`apply()` を持つ。変えるときは、チームのユニットの `strategy_mode` をまとめて書き換える。撤退ロールのユニットは `RETREAT` のままにする

---

## 戦略モードの自動遷移

`TeamStrategyController.evaluate()` が `STRATEGY_TRANSITION_RULES` を上から順に調べ、最初に当てはまったルールの戦略へ変える。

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

> T09 の `RETREAT → RETREAT` は「一度 RETREAT に入ったら撤退ポイントへ到達するまで維持」の意図。ループ内で `to_strategy == current_strategy` の場合はスキップするため次のルールへ進む。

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

閾値は `<今のモード>_<遷移先>_HP_THRESHOLD`（HP 率）と `<今のモード>_<遷移先>_ALIVE_THRESHOLD`（生存率）に置く（例: `AGGRESSIVE_RETREAT_HP_THRESHOLD`）。T09 だけは `RETREAT_WIPE_ALIVE_THRESHOLD`。

---

## ファジィルールのホットリロード

導入: Phase 5-2

シミュレーションを止めずに、`backend/data/fuzzy_rules/` の JSON の変更を読み直す。手元のバランス調整だけで使う。

```bash
# ルールを編集しながら、シミュレーションを実行する
python scripts/simulation/run_simulation.py --mission-id 1 --hot-reload
```

| `enable_hot_reload`（`BattleSimulator`） | 動作 |
|---|---|
| `False`（既定） | 起動時に読んだルールを使い続ける（本番・テスト用） |
| `True` | 変わった JSON だけを読み直す |

`FuzzyRuleCache`（`fuzzy_rule_cache.py`）がファイルの SHA-256 で変更を見つけ、`FuzzyEngine` を作り直す。読み直すと、次のようなログを出す。

```
[HotReload] aggressive.json が変更されました → AGGRESSIVE:behavior を再ロードしました
```

読むのは `<モード><階層>.json` の名前のファイルだけなので、`schema.json` は対象にならない。
