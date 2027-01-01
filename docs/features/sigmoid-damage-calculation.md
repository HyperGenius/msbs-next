# ダメージ計算

攻撃が命中したときのダメージの計算。実装は `backend/app/engine/combat.py`（`_calculate_hit_base_damage()`・`_apply_hit_damage_modifiers()`）。

攻撃と防御の補正を、上限のあるシグモイド関数で決める。以前の「威力 − 装甲」の式では、装甲が威力に近い機体へのダメージが 1 になり、装甲以外の性能が勝敗に影響しなかった。

## 計算の順序

| 順 | 計算 | クリティカルのとき |
|---|---|---|
| 1 | `武器の威力 × (1 + 攻撃補正率) × (1 − 防御軽減率)` | `武器の威力 × 1.2` |
| 2 | [攻撃の角度](battle-engine/accuracy-and-angle.md#攻撃の角度)の補正 | 掛けない |
| 3 | パイロットのスキル `damage_up`（1 レベルで +3%） | 同じ |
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

### パイロットの能力とスキルの渡し方

定期バトルと作戦では、機体のスナップショット（`BattleEntry.mobile_suit_snapshot`）の `pilot` に能力とスキルを入れて渡す。列は増やしていない。

```json
{"pilot": {"stats": {"sht": 5, "mel": 7, "intel": 10, "ref": 5, "tou": 9, "luk": 5}, "skills": {"accuracy_up": 1}}}
```

| 機体 | `pilot` を入れる場所 | 戦闘で使う能力とスキル |
|---|---|---|
| プレイヤー | `MobileSuitService.build_entry_snapshot()` | エントリーした時点の値。あとで能力やスキルを伸ばしたら、機体を選び直すと入れ直す |
| エース | `build_npc_entry_snapshot()`。作戦は `build_mission_battle()` が `unit_pilots` で返す | `ace_pilots` の `stats` と `skills` |
| NPC | 入れない | `personality` ごとの能力。永続化 NPC の `Pilot` の能力はすべて 0 なので、入れると今より弱くなる |
| `pilot` が無い過去のエントリー | — | 反映前と同じ（先頭のプレイヤーは全て 0、ほかは `personality` ごとの値） |

`run_batch.py` は `collect_unit_pilots()` で機体 ID ごとの対応表（`unit_pilots`）にして `run_battle()` へ渡す。`BattleSimulator` は機体ごとに能力とスキルを引くので、同じチームでもほかのパイロットのスキルは効かない。
即時シミュレーション（`main.py`）は、今までどおり `player_skills`・`player_pilot_stats` で自機の値を渡す。

#### 勝率への影響

同じ機体どうしの 1 対 1（ジムとザクII、宇宙とソロモンの条件、1 行 160 戦、95% の誤差 ±8 ポイント）。

| プレイヤーのパイロット | 相手が NPC（`AGGRESSIVE`） | 相手の能力がエース相当 |
|---|---|---|
| すべて 0（反映前の先頭のプレイヤーと同じ） | 51% | 46% |
| 平均的なプレイヤー（SHT 5・MEL 7・INT 10・REF 5・TOU 9・LUK 5、`accuracy_up` 1） | 63% | 55% |
| すべて 25 | 71% | 65% |
| 射撃寄り（SHT 60・MEL 5・INT 20・REF 40・TOU 15・LUK 10） | 74% | 70% |
| 平均的なプレイヤー + 全スキル最大 | 68% | 60% |

- エース相当は SHT 10・MEL 10・INT 9・REF 15・TOU 7・LUK 8、`flanking` 3。反映前の定期バトルでは、エースも性格ごとの能力で戦っていた
- 差の大半は能力による。全スキルを最大にしても平均との差は 5 ポイントで、誤差の範囲に入る。このため、今の 6 スキルはそのまま反映した
- 8 機のバトルロイヤルで 300 秒後に生き残った割合は、すべて 0 で 28%、平均で 45%、すべて 25 で 38%（各 40 戦、誤差 ±15 ポイント）。差は誤差と区別できない
- 撤退支援の成功率は、すべて 0 で 98%、平均で 100%（各 90 戦。テスト用マスター、計測用の 3 ビルド）。もともと上限に近く、難易度の変化はこの条件では測れない

エースの能力は `ace_pilots` の `stats` に持ち、Admin Tool の `/ace-pilots` で編集する（[admin-ace-pilots.md](admin-ace-pilots.md)）。
