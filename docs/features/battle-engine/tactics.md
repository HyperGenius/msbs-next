# 戦術設定と逃走

[バトルエンジン仕様書の目次](../battle-engine-feature.md)

## 戦術設定（tactics.range）とパイロット能力の反映

Issue #601（Epic #594 Sub-Issue 7）。ガレージの戦術設定 `tactics.range` と、パイロットの MEL / INT / REF を、間合い・膠着への粘り・離脱判断に反映する。
以前の `tactics.range` は保存時のチェック（`validate_tactics()`）でしか使われず、バトルエンジンは参照していなかった。

補正値の計算は、エンジンの状態に依存しない `backend/app/engine/engagement_style.py` にまとめた。
`tactics.range` が未設定・許容値外の機体は BALANCED として扱う（`tactics_range()`）。

### `tactics.range` ごとの挙動

| 設定 | 目標交戦距離（[交戦距離（間合い）の制御](movement.md#交戦距離間合いの制御)） | 間合いの基準武器 | 膠着への粘り | 格闘突入（ENGAGE_MELEE） | 仕切り直しの後の射撃優先 |
|---|---|---|---|---|---|
| MELEE | 変えない | 格闘武器 | ×1.5（粘る） | そのまま | ×0.4（すぐ再突入する） |
| RANGED | 変えない | 射撃武器 | ×0.6（粘らない） | ATTACK にする | ×1.6（射撃を続ける） |
| BALANCED | 変えない | 武器選択の結果（従来どおり） | ×1.0 | そのまま | ×1.0 |
| FLEE | 射撃武器は射程の上限 | 射撃武器 | ×0.6（粘らない） | ATTACK にする | ×2.0（距離を取り続ける） |

* **戦略モードとの優先関係**: 目標交戦距離は、戦略モードの倍率（`ENGAGEMENT_RANGE_STRATEGY_MULTIPLIERS`）を掛けた後に `tactics.range` で補正する。FLEE の射撃武器は、倍率によらず `range / (1 + 許容幅の割合)`（許容幅の外側の端が射程に一致する距離）を目標にする。格闘武器の目標距離は変えない
* **間合いの基準武器**（`MovementMixin._preferred_reference_weapon()`）: 武器選択（`_select_weapon_fuzzy()`）の結果が設定と合わないとき、合う種類の武器に選び直す。再使用待ちの武器も候補に含める（撃つたびに基準が入れ替わり、間合いが揺れるため）。候補が複数あれば射程の長いものを使う。仕切り直しの後の射撃優先中（[仕切り直しの実行](engagement-distance.md#仕切り直しの実行)）は、設定によらず射撃武器を基準にする
  * MELEE は遠くでも格闘の間合いへ詰め、途中は射撃武器で撃つ
  * RANGED は近づかれても射撃の間合いを保つため、ばねの力で離れる
* **膠着への粘り**: 膠着度（[膠着度・優勢度](engagement-distance.md#膠着度優勢度)）が最大になる攻撃回数と経過時間（`STALEMATE_FULL_ATTACKS` / `STALEMATE_FULL_ELAPSED_SEC`）に倍率を掛ける（`stalemate()` の `patience`）。粘らない設定は、劣勢でなくても早めに仕切り直す
* **格闘突入**: RANGED / FLEE は、ファジィ推論が ENGAGE_MELEE を選んでも ATTACK にする（`AiDecisionMixin._keeps_range()`）
* **武器選択**: 格闘武器のスコア（0〜1）に `TACTICS_MELEE_WEAPON_SCORE_BIAS`（MELEE +0.1、RANGED −0.1、FLEE −0.2）を足す。持ち替えポリシー BALANCED の判断にも、足した後のスコアを使う
* **仕切り直しの後**: 射撃武器を優先する時間（`DISENGAGE_RANGED_PREFERENCE_SEC`）に倍率を掛ける。射撃武器の無い機体が側面から再突入する期間（[仕切り直しの実行](engagement-distance.md#仕切り直しの実行)）も同じ長さになる

**装備と矛盾する設定**: 使える武器に合わせる。

| 設定 | 装備 | 挙動 |
|---|---|---|
| MELEE | 射撃武器だけ | 格闘武器の候補が無いため、射撃武器の間合いで戦う |
| RANGED / FLEE | 格闘武器だけ | 射撃武器の候補が無いため格闘武器を基準にし、ENGAGE_MELEE もそのまま選ぶ。膠着への粘りと射撃優先の倍率だけが効く |

**NPC**: `build_npc_tactics()`（`backend/app/core/npc_data.py`）が性格ごとに range を設定している（AGGRESSIVE → MELEE、CAUTIOUS → BALANCED、その他 → RANGED）。そのため NPC の挙動も変わる。

### パイロット能力

影響は小さめから始める。1 あたりの増分に上限を設ける。

| 能力 | 効果 | 1 あたり | 上限 |
|---|---|---|---|
| MEL（格闘技巧） | 膠着への粘りの倍率を上げる（`stalemate_patience()`） | +2% | +40% |
| INT | 劣勢（優勢度が負）を大きく見積もる。離脱判断の入力 `dominance` に掛ける（`perceived_dominance()`）。優勢と互角は変えない | +2% | +40%（−1 で止める） |
| REF | 仕切り直しの最長時間（`DISENGAGE_MAX_SEC`）を短くする（`disengage_max_sec()`） | −1% | −30% |
| REF | 仕切り直し中の旋回速度（`max_turn_rate`）を上げる（`disengage_turn_multiplier()`） | +2% | +30% |

* INT による見積もりは、行動判断の入力・`AI_DECISION` ログ・`DISENGAGE` ログの `dominance` に出る。交戦記録の値は変えない
* REF は行動とターゲットの[判断の間隔](decision-timing.md)にも効く。REF の効果の一覧もそちらにある
* REF による持ち替え時間の短縮は、既存の `calculate_weapon_switch_lock_sec()` のまま

### 定数（`backend/app/engine/constants.py`）

値はすべて暫定で、調整は総合バランス調整（#587）で行う。表に無い設定は補正しない（倍率 1.0、加算 0）。

| 定数 | 値 | 内容 |
|---|---|---|
| `TACTICS_STALEMATE_PATIENCE` | MELEE 1.5 / RANGED 0.6 / FLEE 0.6 | 膠着とみなすまでの攻撃回数と経過時間に掛ける倍率 |
| `TACTICS_RANGED_PREFERENCE_MULTIPLIERS` | MELEE 0.4 / RANGED 1.6 / FLEE 2.0 | 仕切り直しの後に射撃武器を優先する時間に掛ける倍率 |
| `TACTICS_MELEE_WEAPON_SCORE_BIAS` | MELEE +0.1 / RANGED −0.1 / FLEE −0.2 | 武器選択で格闘武器のスコアに足す値 |
| `PILOT_MEL_PATIENCE_PER_POINT` / `PILOT_MEL_PATIENCE_MAX` | 0.02 / 0.4 | MEL による粘りの増分と上限 |
| `PILOT_INT_CAUTION_PER_POINT` / `PILOT_INT_CAUTION_MAX` | 0.02 / 0.4 | INT による劣勢の見積もりの増分と上限 |
| `PILOT_REF_DISENGAGE_TURN_PER_POINT` / `PILOT_REF_DISENGAGE_TURN_MAX` | 0.02 / 0.3 | REF による仕切り直し中の旋回速度の増分と上限 |
| `PILOT_REF_DISENGAGE_SEC_REDUCTION_PER_POINT` / `PILOT_REF_DISENGAGE_SEC_REDUCTION_MAX` | 0.01 / 0.3 | REF による仕切り直しの最長時間の短縮率と上限 |

### ガレージの表示

* `frontend/src/app/garage/components/TacticsSelector.tsx`: 選択肢の名前を挙動に合わせ（RANGED「射撃距離維持」、FLEE「射程限界から射撃」）、選んだ設定の説明を補足文に出す
* `frontend/src/components/Social/PlayerProfileModal.tsx`: 戦術の表記を同じ名前にそろえた（近接突撃 / 射撃距離維持 / バランス / 射程限界）

### 計測結果

`engagement_bench.py`（シード 595〜）。`--ranges` で両機に同じ設定を与え、`--pilot` でパイロット能力を変えた。「仕切り直し/分」は 1 機あたりの DISENGAGE の回数（今回追加した指標）。

**`tactics.range` ごとの差**（各 10 試行、パイロット能力はすべて 1。値は「変更前（main）→ 変更後」。変更前は設定によらず同じ値）

| シナリオ | 戦略 | 設定 | 距離 p50 | 150m 未満 | 仕切り直し/分 | 戦闘時間 p50 |
|---|---|---|---|---|---|---|
| 格闘機同士（ガンダム[サーベル+ライフル] vs グフ[ヒートロッド+MG]） | AGGRESSIVE | BALANCED | 171m → 187m | 42% → 38% | 3.1 → 3.7 | 18s → 25s |
| | | MELEE | 171m → 105m | 42% → 72% | 3.1 → 3.1 | 18s → 17s |
| | | RANGED | 171m → 318m | 42% → 0% | 3.1 → 0.0 | 18s → 11s |
| | | FLEE | 171m → 380m | 42% → 0% | 3.1 → 0.0 | 18s → 13s |
| | DEFENSIVE | BALANCED | 213m → 212m | 31% → 30% | 4.7 → 4.3 | 23s → 22s |
| | | MELEE | 213m → 106m | 31% → 70% | 4.7 → 2.6 | 23s → 14s |
| | | RANGED | 213m → 313m | 31% → 0% | 4.7 → 0.0 | 23s → 10s |
| | | FLEE | 213m → 380m | 31% → 0% | 4.7 → 0.0 | 23s → 13s |
| 格闘専用機同士（ガンダム[サーベル] vs グフ[ヒートロッド]） | AGGRESSIVE | BALANCED | 109m → 109m | 74% → 75% | 4.6 → 3.9 | 27s → 21s |
| | | MELEE | 109m → 108m | 74% → 74% | 4.6 → 2.9 | 27s → 24s |
| | | RANGED | 109m → 108m | 74% → 76% | 4.6 → 5.7 | 27s → 23s |
| | ASSAULT | MELEE | 93m → 96m | 81% → 81% | 4.2 → 3.4 | 22s → 18s |
| | | RANGED | 93m → 95m | 81% → 83% | 4.2 → 6.8 | 22s → 24s |
| ゲルググ vs ガンダム（射撃機同士） | DEFENSIVE | FLEE | 397m → 481m | 0% → 0% | 0.0 → 0.0 | 50s → 62s（時間切れ 0% → 0%） |

* 射撃武器を持つ格闘機同士では、設定どおりに間合いが分かれた（MELEE 約 100m、BALANCED 約 200m、RANGED 約 300m、FLEE は射程の上限の約 380m）。MELEE は粘るため仕切り直しが減り、RANGED / FLEE は格闘の間合いに入らないため仕切り直しが 0 になった
* 格闘専用機同士は、使える武器が格闘だけなので間合いは変わらない（装備と矛盾する設定）。粘りの差だけが仕切り直しの頻度に出た（MELEE で減り、RANGED / FLEE で増える）
* FLEE を入れた最初の実装では、ゲルググ vs ガンダムの DEFENSIVE・FLEE×FLEE が 10 戦すべて 1 発も撃たずに時間切れになった。[撃たない膠着](engagement-distance.md#撃たない膠着撤退先の無い-retreat-と-move)の判定を MOVE にも使うようにして、時間切れは 0% になった
* グフ（MELEE）vs ガンダム[ライフル] は距離 p50 310m のまま変わらない。両機の速度が同じ（80）で、ガンダムが射撃の間合いを保とうと下がるため追いつけない（[交戦距離（間合い）の制御](movement.md#交戦距離間合いの制御)「遅い格闘機は速い射撃機に引き撃ちされる」）。格闘機の接近手段は総合バランス調整（#587）で扱う
* BALANCED の値も変わったのは、パイロット能力 1 による補正（MEL・INT・REF がそれぞれ 2% 前後）と撃たない膠着の判定の変更で、乱数の消費順が変わったため
* 射撃機同士（ガンダム vs ザクII）の BALANCED / MELEE / RANGED は全指標が変わらない。射撃武器しか持たず、間合いの基準武器が変わらないため

**パイロット能力ごとの差**（各 20 試行、`--ranges BALANCED,MELEE`。基準は全能力 0、比べる能力だけ 20）

| シナリオ | 戦略・設定 | 仕切り直し/分（全能力 0） | MEL 20 | INT 20 | REF 20 |
|---|---|---|---|---|---|
| 格闘機同士 | AGGRESSIVE・BALANCED | 3.2 | 3.1 | 4.0 | 2.9 |
| | AGGRESSIVE・MELEE | 3.4 | 1.9 | 4.0 | 2.9 |
| | DEFENSIVE・MELEE | 3.6 | 2.2 | 3.7 | 3.6 |
| | ASSAULT・MELEE | 2.8 | 1.5 | 3.4 | 2.5 |
| 格闘専用機同士 | AGGRESSIVE・BALANCED | 3.5 | 2.4 | 5.9 | 3.9 |
| | DEFENSIVE・BALANCED | 4.6 | 3.8 | 5.6 | 5.6 |
| | ASSAULT・BALANCED | 3.9 | 2.9 | 4.9 | 4.6 |

* 両シナリオ・4 戦略・2 設定の 16 条件すべてで、MEL 20 は仕切り直しが減り、INT 20 は増えた（または同じ）
* REF は仕切り直しを始める判断には使わない。仕切り直しの長さと旋回の速さに効くため、頻度の増減はそろわない
* MEL は格闘の攻撃力、INT はクリティカル率と回避率、REF はイニシアチブにも効く。戦闘時間の差にはこれらの効果も含まれる

### テスト

* `backend/tests/unit/test_tactics_range_engagement.py`: 補正値の計算（粘り・劣勢の見積もり・仕切り直しの時間と旋回・未設定の扱い）、膠着度・優勢度への反映（設定・MEL・INT）、目標交戦距離（FLEE）と間合いの基準武器（MELEE は遠くでも格闘、RANGED / FLEE は近くても射撃、RANGED は近づかれたら離れる）、格闘武器のスコア補正、格闘突入の制約、仕切り直しの後の射撃優先の長さ、REF による仕切り直しの短縮と旋回、装備と矛盾する設定、全設定と装備の組での戦闘、NPC（AGGRESSIVE）の戦術
* `backend/tests/unit/test_engagement_disengage.py`: 撃たない膠着で MOVE を攻撃にする

---

## 逃走度

導入: Epic #621 Sub-Issue 2

機体が「逃げるべき度合い」を[判断のたび](decision-timing.md)に計算し、`unit_resources` とログに残す。この段階では行動を変えない。逃走度を使った行動は #624 で行う。

### 計算式（`backend/app/engine/flee.py`）

逃走度は 0〜1 で、攻撃手段の有無と戦力差から決める。

1. 攻撃手段（`means`）: 再使用待ちを除いて使える武器が無いと 1。弾切れの武器と、`FLEE_EN_WAIT_SEC` 以内に EN が足りない武器は使えない。EN の回復を待てば撃てる武器があれば、`待ち時間 ÷ FLEE_EN_WAIT_SEC` にする。格闘武器は常に使える
2. 期待 DPS: `威力 × 見込み命中率 ÷ 再使用待ち時間`。見込み命中率は、武器の最適距離で撃つ前提で `_estimate_hit_chance()` が返す値
3. 脅威の敵: 索敵済みで、使える武器の射程 + `FLEE_THREAT_REACH_MARGIN` に自機が入る敵。索敵できていない敵は数えない
4. 戦力比: `自機が脅威の敵をすべて倒す時間 ÷ 脅威の敵が自機を倒す時間`
   * 自機が倒す時間は、敵ごとの `残り HP ÷ 自機の最良の期待 DPS` の合計
   * 自機が倒される時間は、`自機の残り HP ÷ 脅威の敵の最良の期待 DPS の合計`
5. 戦力差（`power`）: 比の対数を、`FLEE_POWER_RATIO_LOW` で 0、`FLEE_POWER_RATIO_HIGH` で 1 に直す。対数にするのは、2 倍不利と 1/2 倍有利を対称に扱うため
6. 逃走度: 攻撃手段が無ければ 1。あれば `max(means, min(1, power × 戦略モードの重み))`

`_calculate_attack_power()` の脅威度（武器威力の最大値 ÷ 自機の最大 HP）は、命中率・連射・残り HP を見ないため、逃走度では使わない。

### 戦略モードとヒステリシス

戦力差の重みは `FLEE_POWER_WEIGHTS` で戦略モードごとに決める（DEFENSIVE 1.3、RETREAT 1.5 は逃げやすく、ASSAULT 0.75、AGGRESSIVE 0.8 は逃げにくい）。パイロット能力の反映は #601 と合わせて検討する。

`FLEE_ENTER_THRESHOLD`（0.7）以上で逃走に入り、`FLEE_EXIT_THRESHOLD`（0.4）未満で抜ける。`next_flee_state()` が判定し、結果を `unit_resources[unit_id]["fleeing"]` に置く。#624 まで、この値は読まれない。

### 記録

* `unit_resources[unit_id]["flee"]`: `FleeAssessment`（逃走度、攻撃手段、戦力差、戦力比、脅威の敵の数、双方が倒すまでの見込み時間）
* `AI_DECISION` ログの `details`: `flee_score` / `flee_means` / `flee_power` / `flee_ratio` / `flee_threat_count`
* 計算は乱数を引かず、ログも出さない。命中率は `_estimate_hit_chance()` を使う。`engagement_bench.py` が `_calculate_hit_chance()` を攻撃の記録に使うため、逃走度の計算がそちらを呼ぶと記録がずれる

### 定数（`backend/app/engine/constants.py`）

すべて暫定値で、調整は総合バランス調整（#587）で行う。

| 定数 | 値 | 意味 |
|---|---|---|
| `FLEE_EN_WAIT_SEC` | 10.0 | EN の回復を待てる時間の上限 (s) |
| `FLEE_MIN_COOLDOWN_SEC` | 0.1 | 再使用待ちが 0 の武器の発射間隔の下限 (s) |
| `FLEE_THREAT_REACH_MARGIN` | 300.0 | 射程外の敵も脅威に数える余裕 (m) |
| `FLEE_POWER_RATIO_LOW` / `HIGH` | 1.0 / 4.0 | 戦力差が 0 / 1 になる戦力比 |
| `FLEE_POWER_WEIGHTS` | 上記 | 戦略モードごとの戦力差の重み |
| `FLEE_ENTER_THRESHOLD` / `EXIT_THRESHOLD` | 0.7 / 0.4 | 逃走に入る / 抜けるしきい値 |

### 計測結果

`engagement_bench.py run --rounds 6`（seed 595、全 8 シナリオ・条件 48 件）。実装前の結果と、勝敗・戦闘時間・攻撃数がすべて一致した（戦闘結果は変わらない）。表と JSON に「逃走度 p50/p90」と「逃走度 ≥入る %」（逃走に入るしきい値以上だったステップの割合）が加わった。

各シナリオの BALANCED×BALANCED の分布:

| シナリオ | 戦略 | p50 | p90 | 入る以上 |
|---|---|---|---|---|
| 格闘機同士 | AGGRESSIVE | 0.00 | 0.80 | 50% |
| | DEFENSIVE | 0.00 | 1.00 | 50% |
| | ASSAULT | 0.00 | 0.75 | 50% |
| 格闘専用機同士 | AGGRESSIVE | 0.00 | 0.80 | 38% |
| | DEFENSIVE | 0.00 | 1.00 | 50% |
| | ASSAULT | 0.00 | 0.75 | 23% |
| 射撃機同士（ガンダム vs ザクII） | AGGRESSIVE | 0.00 | 0.80 | 49% |
| | DEFENSIVE | 0.00 | 1.00 | 49% |
| 射撃機同士（ゲルググ vs ガンダム） | AGGRESSIVE | 0.00 | 0.48 | 6% |
| | DEFENSIVE | 0.00 | 1.00 | 16% |
| | ASSAULT | 0.00 | 0.45 | 5% |
| 格闘機 vs 射撃機 | AGGRESSIVE | 0.00 | 0.80 | 49% |
| 格闘専用機 vs 射撃機 | DEFENSIVE | 0.00 | 1.00 | 49% |

* p50 は全シナリオで 0。優勢側と互角の機体は逃走度が 0 になる
* 「入る以上」が約 50% のシナリオは、片方が戦力比 4 以上で劣るため、劣る側が戦闘中ずっとしきい値を超えている。性能差の大きい組（ガンダムとグフ・ザクII）で起きる
* 性能が近いゲルググ vs ガンダムは 5〜16% で、しきい値を超えるのは劣勢が深まった終盤に限られる
* 戦力比の上限 4.0 は、性能差の大きい組で飽和する。#624 で行動を変える前に、組み合わせごとの飽和の度合いを見て上限としきい値を決める

### テスト

* `backend/tests/unit/test_flee_score.py`: 純粋関数（期待 DPS、使えるまでの待ち時間、攻撃手段、戦力差、ヒステリシス）、武器が使えないと最大、戦力差が大きいほど高い、敵の数、索敵できていない敵と射程外の敵を数えない、戦略モードで重みが変わる、乱数・ログを触らない、`AI_DECISION` の `details`、行動が変わらないこと

---

## ターゲット優先度（tactics.priority）の反映

導入: Issue #725

ガレージで選ぶ `priority` のうち、戦闘に効いていたのは `SUPPORT` / `PROTECT` だけだった。残りの分岐は、戦闘から呼ばれない `_select_target_legacy()` にしか無かった。戦闘が使う `_select_target_fuzzy()` にも反映した。

### 仕様

`priority` に最も合う敵を `_priority_target_ids()` で決め、その敵のファジィのスコア（0〜1）に `PRIORITY_TARGET_SCORE_BONUS`（0.4）を足す。`SUPPORT` / `PROTECT`（[支援ターゲット選択 SUPPORT / PROTECT](mission-and-squad.md#支援ターゲット選択-support--protect)）と同じ仕組みで、値も共通。

| priority | 加点する敵 |
|---|---|
| `CLOSEST`（既定） | 最も近い敵 |
| `WEAKEST` | 残り HP が最も少ない敵 |
| `STRONGEST` | 戦略価値（最大 HP + 平均武器威力）が最も高い敵 |
| `THREAT` | 脅威度（平均武器威力 ÷ 自機の HP × 1000 ÷ 距離）が最も高い敵 |
| `RANDOM` | 無作為に選んだ 1 機。候補から外れるまで変えない |
| `SUPPORT` / `PROTECT` | [支援ターゲット選択 SUPPORT / PROTECT](mission-and-squad.md#支援ターゲット選択-support--protect)のとおり。射程では絞らない |

* `SUPPORT` / `PROTECT` 以外は、最も長い武器の射程内に敵がいれば、その中から選ぶ。いなければ索敵済みの敵全体から選ぶ
* 同じ値の敵が並んだら全員に加点する。その中の選択はファジィ推論で決まる
* 加点した敵を選んだときは、バトルログの理由が `FUZZY` ではなく `priority` の文になる。`fuzzy_scores` は今までどおり付く

### 計測

6 対 6 の合成機体（HP・威力・射程の違う 4 種）。片方のチームだけ `priority` を変え、相手は `CLOSEST`。

**選んだ敵が `priority` に合っていた割合（各 24 戦、射程で絞る前）**

| priority | 加点なし | 加点 0.4 |
|---|---|---|
| `CLOSEST` | 23% | 100% |
| `WEAKEST` | 32% | 99% |
| `STRONGEST` | 26% | 99% |
| `THREAT` | 21% | 99% 以上 |
| `RANDOM` | 24% | 99% |

加点を 1.0 まで上げても割合はほぼ変わらないので、0.4 のままにした。狙いを変える頻度は、判断 100 回あたり約 7 回から 0.5〜1.6 回に減った。

**射程で絞る効果（`CLOSEST` のチームに対する勝ち数、各 16 戦）**

| priority | 絞らない | 絞る |
|---|---|---|
| `WEAKEST` | 0 | 7 |
| `STRONGEST` | 0 | 9 |

絞らないと、近くの敵に撃たれながら遠くの敵を追い、一方的に負ける。

**撤退支援（`retreat_support_bench.py`、フィクスチャの機体、各 12 戦）。** 味方が参加するビルドのクリア率は、変更前後とも 100%。プレイヤー不在（`absent`）は 75% → 67% で、12 戦の誤差の範囲。クリア率が上限に張り付いているので、小さな変化はこの計測では分からない。

### 注意

* 既定の `CLOSEST` にも効くため、デイリーバトルロイヤルと作戦の勝敗分布が変わる。値の調整は #587 で行う

### テスト

* `tests/unit/test_tactics_priority_targeting.py`: priority ごとに狙う敵が変わる、射程内を優先する、同じ値の敵、`RANDOM` が狙いを保つ
