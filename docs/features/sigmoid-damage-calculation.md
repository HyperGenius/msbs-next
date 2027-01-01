# ダメージ計算

攻撃が命中したときのダメージの計算。実装は `backend/app/engine/combat.py`（`_calculate_hit_base_damage()`・`_apply_hit_damage_modifiers()`）。

攻撃と防御の補正を、上限のあるシグモイド関数で決める。以前の「威力 − 装甲」の式では、装甲が威力に近い機体へのダメージが 1 になり、装甲以外の性能が勝敗に影響しなかった。

## 計算の順序

| 順 | 計算 | クリティカルのとき |
|---|---|---|
| 1 | `武器の威力 × (1 + 攻撃補正率) × (1 − 防御軽減率)` | `武器の威力 × 1.2` |
| 2 | [攻撃の角度](battle-engine/accuracy-and-angle.md#攻撃の角度)の補正 | 掛けない |
| 3 | プレイヤーのスキル `damage_up`（1 レベルで +3%） | 同じ |
| 4 | 機体の適性（射撃は `shooting_aptitude`、格闘は `melee_aptitude`） | 同じ |
| 5 | 耐性（`BEAM` は `beam_resistance`、`PHYSICAL` は `physical_resistance`）。格闘武器は受けない | 同じ |

このあと、パイロットの能力による乱数の幅と完全回避を `calculate_damage_variance()` で決める。

1 の補正だけを見ると、ダメージは威力の 0.5〜1.5 倍に収まる。どれだけ装甲が高くても、半分は通る。

---

## 攻撃補正率と防御軽減率

```
攻撃補正率 = MAX_ATTACK_BONUS / (1 + exp(-ATTACK_SIGMOID_K × (攻撃力 − ATTACK_SIGMOID_MIDPOINT)))
防御軽減率 = MAX_DEFENSE_REDUCTION / (1 + exp(-DEFENSE_SIGMOID_K × (防御力 − DEFENSE_SIGMOID_MIDPOINT)))
```

| 項目 | 値 |
|---|---|
| 攻撃力 | 射撃武器はパイロットの射撃（SHT）、格闘武器は格闘（MEL） |
| 防御力 | 機体の装甲 + 耐久（TOU） |

機体の適性は攻撃力に足さない。計算の順序の 4 で掛けるので、足すと二重に効く（`_shooting_aptitude_score()`・`_melee_aptitude_score()` は 0 を返す）。

| 定数 | 値 | 意味 |
|---|---|---|
| `MAX_ATTACK_BONUS` / `MAX_DEFENSE_REDUCTION` | 0.50 | 補正の上限 |
| `ATTACK_SIGMOID_K` / `DEFENSE_SIGMOID_K` | 0.05 | 傾き |
| `ATTACK_SIGMOID_MIDPOINT` | 50 | 補正が上限の半分になる攻撃力 |
| `DEFENSE_SIGMOID_MIDPOINT` | 100 | 軽減が上限の半分になる防御力 |

傾きと中央の値は初期値のまま。調整は #587 で行う。

戦闘中に能力は変わらないので、開始時に `_build_combat_multiplier_cache()` が全機の補正率を計算し、`unit_resources` の `cached_ranged_attack_bonus`・`cached_melee_attack_bonus`・`cached_defense_reduction` に持つ。

### 数値例

威力 150、角度・適性・耐性の補正なし。

| SHT | 防御力 | 攻撃補正率 | 防御軽減率 | ダメージ |
|---|---|---|---|---|
| 0 | 0 | 3.8% | 0.3% | 155 |
| 0 | 50 | 3.8% | 3.8% | 149 |
| 0 | 100 | 3.8% | 25.0% | 116 |
| 0 | 150 | 3.8% | 46.2% | 83 |
| 0 | 200 | 3.8% | 49.7% | 78 |
| 50 | 100 | 25.0% | 25.0% | 140 |
| 80 | 100 | 40.9% | 25.0% | 158 |

---

## パイロットの能力

`PilotStats`（`calculator.py`）に持つ。

| 項目 | 表示名 | 主な役割 |
|---|---|---|
| `sht` | 射撃 | 射撃のダメージと命中 |
| `mel` | 格闘 | 格闘のダメージと命中 |
| `intel` | 直感 | クリティカルと回避 |
| `ref` | 反応 | 行動順と機動性 |
| `tou` | 耐久 | 防御軽減率、クリティカルの受けにくさ |
| `luk` | 幸運 | ダメージの乱数の偏り、完全回避 |

能力が渡されない NPC は、`personality` ごとの値を使う（`_personality_pilot_stats()`、`simulation.py`）。

| `personality` | SHT | MEL | INT | REF | TOU | LUK |
|---|---|---|---|---|---|---|
| `AGGRESSIVE` | 3 | 4 | 2 | 4 | 3 | 1 |
| `CAUTIOUS` | 3 | 1 | 4 | 2 | 2 | 3 |
| `SNIPER` | 6 | 1 | 3 | 1 | 1 | 2 |
| なし | 1 | 1 | 1 | 1 | 1 | 1 |

エースの能力は `ace_pilots` の `stats` に持ち、Admin Tool の `/ace-pilots` で編集する（[admin-ace-pilots.md](admin-ace-pilots.md)）。
