# ダイナミック近接戦闘システム 機能仕様書

**バージョン:** 0.5.0 (Phase A + Phase B + Phase C + Phase D 実装済み)
**作成日:** 2026-05-04
**ステータス:** Phase A・Phase B・Phase C・Phase D 実装済み

---

## 1. 概要

### 1.1 課題

現行バトルエンジン（`battle-engine-feature.md`）では、遠距離優先 AI の MS 同士が遠距離から一方的に撃ち合うだけの単調な展開になりやすい。

**根本原因:**

| 要因 | 詳細 |
|------|------|
| 近接戦闘のメリット欠如 | 近接武器は遠距離と同等扱いで、あえて近づく理由がない |
| 近接移行トリガーなし | AI が近距離戦に切り替える判断基準が存在しない |
| 一気に詰める手段なし | `max_speed` の範囲内でしか移動できず、遠距離から近接圏への切り込みが間に合わない |
| LOS 概念なし | 障害物が存在しないため、常に全 MS が互いを索敵・射撃できる |

### 1.2 ゴール

- MS がフィールドを高速で動き回り **視覚的に躍動感のあるバトル** を実現
- 遠距離・近接が状況に応じて切り替わる **メリハリのある戦闘展開**
- LOS と障害物を導入し、**隠れながら近づく** という戦術的行動を可能にする

---

## 2. 新システム一覧

| システム | 概要 |
|---------|------|
| [ブーストダッシュ](#3-ブーストダッシュシステム) | EN を消費して一時的に `max_speed` を超える超高速移動 |
| [近接戦闘トリガー](#4-近接戦闘トリガー) | 距離・弾薬残量に基づく近接移行条件 |
| [近接戦闘メリット](#5-近接戦闘メリット) | 格闘武器の耐性無視・コンボ・弾薬消費ゼロ・命中率補正・距離に合った武器選択 |
| [障害物システム](#6-障害物システム) | フィールド上の静的遮蔽物 |
| [LOS（視線遮断）](#7-los視線遮断) | 障害物による射撃・索敵の遮断 |
| [AI 行動拡張](#8-ai行動拡張) | 上記を利用した新 AI 行動・ファジィルール追加 |

---

## 3. ブーストダッシュシステム

> **実装状況:** ✅ Phase B 実装済み (`backend/app/engine/simulation.py`, `backend/app/models/models.py`)

### 3.1 概要

MS がターゲットへの一気の距離詰めを行う専用アクション。  
EN を消費する代わりに **`max_speed` の最大 2 倍** まで一時加速する。

### 3.2 パラメータ（`MobileSuit` フィールド）

| パラメータ | 型 | デフォルト値 | 説明 |
|---|---|---|---|
| `boost_speed_multiplier` | `float` | `2.0` | ブースト時の速度倍率（`max_speed × multiplier`） |
| `boost_en_cost` | `float` | `5.0` | ブースト中の EN 消費量（/s） |
| `boost_max_duration` | `float` | `3.0` | 1 回のブーストの最大継続時間（s） |
| `boost_cooldown` | `float` | `5.0` | ブースト終了後の再使用不可時間（s） |

DB マイグレーション: `alembic/versions/o9p0q1r2s3t4_add_boost_params_to_mobile_suits.py`

**ユニット種別ごとの目安値:**

| ユニット種別 | 通常 `max_speed` | ブースト時速度 | `boost_en_cost` |
|---|---|---|---|
| 通常 MS | 80 m/s | 160 m/s | 5.0 /s |
| 高機動型 MS | 150 m/s | 300 m/s | 8.0 /s |
| MA（モビルアーマー） | 300 m/s | 600 m/s | 12.0 /s |
| 大型機（ビグ・ザム等） | 40 m/s | 80 m/s | 3.0 /s |

### 3.3 `unit_resources` への追加状態

| キー | 型 | 初期値 | 説明 |
|---|---|---|---|
| `is_boosting` | `bool` | `False` | 現在ブースト中か |
| `boost_elapsed` | `float` | `0.0` | 現ブーストの継続時間（s） |
| `boost_cooldown_remaining` | `float` | `0.0` | 残クールダウン時間（s） |

### 3.4 ブースト中の速度計算

```
ブースト時有効最大速度 = max_speed × boost_speed_multiplier

速度更新（慣性モデルを維持したまま速度上限を差し替え）:
  effective_max_speed = max_speed × 地形補正 × 向きの係数
  IF is_boosting AND NOT 後退中:
    effective_max_speed *= boost_speed_multiplier
```

実装: `BattleSimulator._apply_inertia()` の `effective_max_speed` 計算部分。
向きの係数と「後退中」の判定は `battle-engine-feature.md` の「2.3.1 慣性モデル」を参照。

### 3.5 ブースト終了条件

以下のいずれかで `is_boosting = False` に戻る：

1. `boost_elapsed >= boost_max_duration`
2. `current_en <= 0`（EN 切れ）
3. 後退中（胴体の向きと移動の向きのずれが `BACKPEDAL_ANGLE_DEG` を超えている）
4. ターゲットが `MELEE_BOOST_ARRIVAL_RANGE`（`MELEE_RANGE × 2 = 100m`）内に入った
5. 慣性考慮キャンセル（「3.6 ブーストキャンセル判定」参照）
6. 行動が `BOOST_DASH` / `ENGAGE_MELEE` / `DISENGAGE` 以外に変わった（Issue #791）

格闘への突入（`ENGAGE_MELEE`）では、4・5 の代わりに「踏み込んで斬れる距離」に入ったら終える。
詳細は 3.9 を参照。

ブースト終了時: `boost_cooldown_remaining = boost_cooldown` をセットし、毎ステップデクリメントする。  
`boost_cooldown_remaining > 0` の間は `BOOST_DASH` アクションを選択できない。

後退中はブーストを開始しない（`BOOST_DASH` と仕切り直しの開始のどちらも）。

**終えた後の速度:** ブーストの速度は維持しない。上限が通常の `max_speed` に戻り、超えた分は `deceleration` で落ちる。
既定値（減速度 50 m/s²）では 160 → 80 m/s に約 1.6 秒かかり、その間に約 190m 進む。
格闘への突入では、終えたステップで踏み込み（約 167 m/s）に移るため、速いまま斬りかかる。斬った後の速度は 0 から始まる。

### 3.6 ブーストキャンセル判定（慣性考慮）

ブースト中の各ステップで以下の計算を行い、遠距離攻撃が可能な位置で停止できると判断した場合はブーストをキャンセルして攻撃に切り替える。

**停止予想距離の計算:**

$$d_{stop} = \frac{v_{current}^2}{2 \times deceleration}$$

**判定ロジック:**

```
停止予想位置 = 現在位置 + 現在進行方向 × d_stop
停止予想位置からターゲットまでの距離 = d_to_target_from_stop

IF d_to_target_from_stop <= 使用予定の遠距離武器の最大射程:
    → ブーストキャンセル (is_boosting = False)
    → action = "ATTACK"（遠距離武器で攻撃）
ELSE:
    → ブースト継続
```

実装: `BattleSimulator._check_boost_cancel()`

> **補足:** 「使用予定の遠距離武器」は現在クールダウン中でなく弾薬が残っている最初の遠距離武器の `range` を参照する。EN / 弾薬が枯渇していて遠距離武器が使用不可の場合はブースト継続（格闘圏まで詰める）。

### 3.7 EN 消費・クールダウン更新

`BattleSimulator._refresh_phase(dt)` にて毎ステップ処理：

```
IF is_boosting:
    current_en -= boost_en_cost × dt
    boost_elapsed += dt
ELSE:
    current_en = min(current_en + en_recovery × dt, max_en)  # 通常の EN 回復（en_recovery は毎秒）
    boost_cooldown_remaining = max(0, boost_cooldown_remaining - dt)
```

`en_recovery` は **毎秒** の回復量である（Issue #533）。以前は `dt` を掛けずに毎ステップ加算しており、
`dt=0.1s` では実質 `en_recovery × 10` /秒 で回復していた。

### 3.8 BattleLog 記録

| action_type | タイミング | details フィールド |
|---|---|---|
| `BOOST_START` | ブーストダッシュ開始時 | `{"en": 開始時のEN残量}` |
| `BOOST_END` | ブースト終了時 | `{"reason": "終了理由の文字列", "en": 終了時のEN残量}`。EN 枯渇による終了時のみ `"reason_code": "EN_DEPLETED"` を追加 |

EN 残量・`reason_code` の記録方針は `docs/features/battle-log-feature.md` の「EN 残量と EN 不足イベントの記録」を参照。

`BOOST_START` / `BOOST_END` ログを BattleViewer でブーストエフェクト（推進炎等）に利用する（フロントエンド実装は別 issue）。

### 3.9 離れた敵へ間合いを詰めるブースト（Issue #791）

ファジィ推論が `ATTACK` / `MOVE` / `BOOST_DASH` を選んだとき、次の条件がそろえば、間合いを詰める行動に置き換える
（`AiDecisionMixin._approach_boost_action()`）。

| | 格闘を狙う機体 | 射撃で戦う機体 |
|---|---|---|
| 対象 | `tactics.range` が MELEE で格闘武器を持つ。または、使える武器が格闘武器だけ | 左以外で、間合いの基準武器が射撃武器 |
| 行動 | `ENGAGE_MELEE` | `BOOST_DASH` |
| 始める距離 | 踏み込みが届く距離より遠く、`DASH_TRIGGER_DISTANCE`（500m）以内 | 基準武器の射程 + `RANGED_DASH_MARGIN`（50m）より遠い |
| 終える距離 | 踏み込んで斬れる距離（`MELEE_LUNGE_REACH` と格闘武器の射程の短い方） | 基準武器の射程 |

**どちらにも必要な条件:**

* 戦略モードが AGGRESSIVE / ASSAULT で、小隊の後衛（支援・狙撃）ではない
* 再使用待ち・武装の持ち替え中・後退中ではない
* 移動の向きと敵の方向のずれが `DASH_START_MAX_ANGLE_DEG`（45 度）以内
* 最長まで使っても、最も EN を使う武器を 1 回撃てる EN が残る

**格闘へ突入しない機体:** `tactics.range` が RANGED / FLEE で射撃武器を持つ機体（`_keeps_range()`）と、
仕切り直しの後の射撃優先の期間（`_prefers_ranged()`）。

**突入中の扱い:**

* 射撃武器の射程に入っても止まらない（3.6 の慣性考慮キャンセルを使わない）。射撃武器も持つ機体が、斬る前に止まるため
* 撃破するか見失うまで、相手を変えない。変えると胴体だけが先に別の敵を向き、後退中とみなされてブーストが終わる
* 武器を選び直さず、格闘武器で斬る。途中で持ち替えを始めると、攻撃できないまま敵を通り過ぎる

**発動距離の決め方:** 最高速度 80 m/s の機体が 1 回のブーストで進む約 370m と、踏み込みが届く 150m の和に近い 500m とした。
300・500・800m を比べても、ブーストの回数と、間合いに届いた割合の差は小さかった。

**計測結果:** 50 機の個人戦を、同じシードで変更前後 9 戦ずつ。機体はすべて自動生成の NPC（`_create_npc_mobile_suit()`）、
戦域なし、パイロット能力の反映なし。本番の装備ではない。

| 項目 | 変更前 | 変更後 |
|---|---|---|
| ブーストの回数（1 戦あたり） | 57 | 198 |
| 1 回の長さの中央値 | 0.3 秒 | 1.2 秒 |
| ブースト中の時間の割合 | 0.9% | 8.6% |
| 速度の中央値 | 67 m/s | 67 m/s |
| 速度の上位 10% の境目 | 80 m/s | 132 m/s |
| 射撃距離の中央値 | 220m | 224m |
| 格闘の攻撃距離の中央値 | 57m | 57m |
| 攻撃に占める格闘の割合 | 14.4% | 17.5% |
| 戦闘時間の中央値（幅） | 189 秒（174〜222） | 188 秒（161〜206） |
| 時間切れ | 0 戦 | 0 戦 |
| 平均順位 MELEE / BALANCED / RANGED | 26.0 / 25.9 / 24.5 | 26.3 / 25.5 / 24.5 |
| 勝者 MELEE / BALANCED / RANGED | 4 / 3 / 2 | 5 / 3 / 1 |

* 変更前のブーストは、ほとんどが仕切り直しで始まり、後退中になってすぐ終わっていた
* 変更後のブーストの 62% は、格闘の間合いに届いて終わった
* `tactics.range` ごとの平均順位の差は標準誤差（約 1.2）の範囲で、有利な設定は変わっていない
* 値はすべて暫定で、調整は #587 で行う

テストは `backend/tests/unit/test_boost_approach.py`。

---

## 4. 近接戦闘トリガー

> **実装状況:** ✅ Phase C 実装済み

### 4.1 トリガー条件

AI の中階層ファジィ推論に `ENGAGE_MELEE` アクションを新設する。  
以下の **いずれか** の条件が満たされると、ファジィ推論で `ENGAGE_MELEE` が高スコアになる。

#### トリガー A：弾薬・EN 枯渇

| 変数 | 条件 | 説明 |
|---|---|---|
| `ranged_ammo_ratio` | `< 0.10` | 遠距離武器の残弾が 10% 未満 |
| `en_ratio` | `< 0.20` | EN が 20% 未満（ブースト不可、遠距離武器も使用困難） |

> **補足:** どちらかが枯渇していても、近接武器（格闘）は EN・弾薬消費ゼロのため戦闘継続可能。

#### トリガー B：距離近接＋HP 余裕あり

| 変数 | 条件 | 説明 |
|---|---|---|
| `distance_to_nearest_enemy` | MELEE（50m 以内） | 敵が一定距離内に入った |
| `hp_ratio` | `> 0.50` | 自機 HP が 50% 以上（余裕がある状態） |

> **戦略意図:** HP 余裕のある状態で敵が接近してきたら積極的に近接戦へ切り込む。

#### ファジィ変数追加（中階層）

| 変数名 | 範囲 | ファジィ集合 |
|---|---|---|
| `ranged_ammo_ratio` | 0.0〜1.0 | EMPTY / LOW / SUFFICIENT |
| `distance_to_nearest_enemy` | 0〜MAP_MAX | MELEE / CLOSE / MID / FAR |

**ルール例（AGGRESSIVE モード）:**

```
IF ranged_ammo_ratio IS EMPTY THEN action IS ENGAGE_MELEE
IF en_ratio IS LOW AND ranged_ammo_ratio IS LOW THEN action IS ENGAGE_MELEE
IF hp_ratio IS HIGH AND distance_to_nearest_enemy IS CLOSE THEN action IS ENGAGE_MELEE
```

### 4.2 距離定義

| 定数 | 値 | 説明 |
|---|---|---|
| `MELEE_RANGE` | `50 m` | 格闘武器の有効射程（外部パラメータ化済み） |
| `MELEE_BOOST_ARRIVAL_RANGE` | `MELEE_RANGE × 2 = 100 m` | BOOST_DASH の到達目標距離。格闘への突入では、格闘武器が無いときだけ使う |
| `CLOSE_RANGE` | `200 m` | 遠距離武器の命中率ペナルティ / 近距離ボーナス開始 |
| `DASH_TRIGGER_DISTANCE` | `500 m` | 格闘への突入にブーストを使う最大の距離（3.9） |

---

## 5. 近接戦闘メリット

### 5.1 命中率の距離補正

遠距離武器は近すぎると当てにくくなり、近距離武器は近いほど命中しやすくなる。

**命中率補正式（乗算）:**

| 距離 `d` | 遠距離武器補正 | 近距離・格闘補正 |
|---|---|---|
| `d <= MELEE_RANGE (50m)` | × 0.4 | × 1.5 |
| `d <= CLOSE_RANGE (200m)` | × 0.7 | × 1.2 |
| `d > CLOSE_RANGE` | × 1.0 | × 0.8 |

> **武器種別判定:** `weapon.weapon_type` が `MELEE` / `CLOSE_RANGE` か否かで補正テーブルを選択。

### 5.2 格闘武器の耐性無視

`weapon.weapon_type == "MELEE"` の場合、ダメージ計算でターゲットの**ビーム耐性・実弾耐性を無視**する。

```
通常ダメージ = base_damage × (1 - target_resistance)
格闘ダメージ = base_damage × 1.0  # 耐性無視
```

### 5.3 格闘コンボシステム

格闘攻撃が命中したとき、一定確率で **コンボ（連続ヒット）** が発生しダメージが倍増する。

| パラメータ | 値 | 説明 |
|---|---|---|
| `combo_base_chance` | `0.30` | 初回コンボ発生確率（30%） |
| `combo_chain_decay` | `0.50` | 2 連目以降のコンボ継続確率倍率 |
| `combo_damage_multiplier` | `1.5` | コンボ命中 1 回あたりのダメージ倍率 |
| `combo_max_chain` | `3` | 最大コンボ連続回数 |

**コンボ計算例（base_damage = 100, 3 連コンボ発生時）:**

```
1 ヒット目: 100 ダメージ（通常命中）
コンボ発生（30% → 命中）: +100 × 1.5 = 150
コンボ継続（15% → 命中）: +100 × 1.5 = 150
コンボ継続（7.5% → 命中）: +100 × 1.5 = 150
合計: 550 ダメージ
```

### 5.3.1 コンボ BattleViewer 演出

コンボ発生時、`BattleLog` の `combo_message` フィールドに演出用文字列を格納する。  
フロントエンドの `BattleViewer` はこのフィールドを検出してコンボエフェクトを表示する。

**`combo_message` フォーマット:**

```
"{n}Combo {total_damage}ダメージ!!"
例: "2Combo 300ダメージ!!"
    "3Combo 550ダメージ!!"
```

**表示仕様（フロントエンド）:**
- コンボ数に応じてエフェクトの色・サイズを変化させる（1連 → 黄、2連 → オレンジ、3連 → 赤）
- 通常ダメージ表示に重ねてコンボカウンター（`×2`, `×3`）をアニメーション表示

### 5.4 格闘武器の弾薬・EN 消費ゼロ

`weapon.weapon_type == "MELEE"` の場合、攻撃時の弾薬・EN 消費を **ゼロ** にする。  
これにより弾切れ・EN 枯渇後も格闘で戦闘継続が可能。

### 5.5 距離に合った武器を選び、再使用待ちでは持ち替えない（Issue #597）

格闘武器と射撃武器を両方持つ機体が、密着したまま持ち替えを繰り返す問題への対応。
以前は格闘武器の再使用待ち（`cooldown_sec`、既定 1.0s）のたびに「使用不能」として射撃武器へ持ち替えていた。
さらに至近距離でライフルを撃ち（命中補正 ×0.4）、またサーベルへ持ち替える、という空回りが約 1.6 秒周期で続いていた。

**1. 再使用待ちのときは持ち替えずに待つ**（`TargetingMixin._select_weapon_with_switch_policy()`）

手持ち武器が使用不能なときの判定を次のように変えた。

| 使用不能の理由 | 判定 |
|---|---|
| 再使用待ちだけで、残り時間 ≤ 持ち替えの行動不能時間 | 持ち替えずに待つ（攻撃しないステップになる） |
| 再使用待ちだけで、残り時間 > 持ち替えの行動不能時間 | 従来どおり持ち替える |
| 弾切れ・EN 不足 | 従来どおり持ち替える |

- 持ち替えの行動不能時間は `calculate_weapon_switch_lock_sec()` の結果（基礎値 1.5s、REF で最大 30% 短縮）。
- 理由の判定は `_cooldown_only_remaining_sec()` で行う。再使用待ちを 0 とみなして `_check_attack_resources()` を呼び、弾薬・EN が足りるかを確かめる。
- `NEVER` は従来どおり持ち替えない。`RACK_ONLY` / `BALANCED` / `AGGRESSIVE` は、上の表に従って待つ。
- `AGGRESSIVE`（拘束コストを無視するポリシー）にも適用した。待つ時間は持ち替えの行動不能時間以下なので、待っても攻撃できる時刻は遅くならないため。再使用待ちが明けた後のスコア比較では、従来どおり少しでもスコアが高い武器へ持ち替える。

**2. 武器選択に最適距離との比を使う**（`TargetingMixin._select_weapon_fuzzy()`）

武器選択のファジィ推論に、武器ごとの入力を 2 つ追加した（ルールの詳細は `fuzzy-engine.md` 8.6 節）。

| 入力 | 値 |
|---|---|
| `optimal_range_ratio` | 現在の距離 ÷ その武器の `optimal_range`（上限 3.0） |
| `weapon_is_melee` | 格闘武器（`weapon_type == "MELEE"` または `is_melee`）なら 1.0 |

全戦略（5 ファイル）に次の 3 ルールを追加した。

- 射撃武器が近すぎる（比 0.15 以下で最大、0.3 で 0）→ スコア LOW
- 格闘武器が最適距離以内（比 1.0 以下で最大、1.3 で 0）→ スコア HIGH
- 射程外（比 1.3 から立ち上がり、1.6 以上で最大）→ スコア LOW

射程外になる比は武器ごとに違う（射程 ÷ 最適距離。マスターの武器では 1.33〜1.5）。そのため射程外の集合は境界をなだらかにしている。

**計測結果**（`engagement_bench.py`、10 回 × シード 595、`BALANCED×BALANCED`）

| シナリオ / 戦略 | 持ち替え/分 | 格闘ミス最長 | 戦闘時間 p50 |
|---|---|---|---|
| 格闘機同士 AGGRESSIVE | 36.4 → 4.4 | 32.0s → 9.0s | 36s → 14s |
| 格闘機同士 DEFENSIVE | 28.0 → 3.9 | 51.4s → 9.1s | 50s → 13s |
| 格闘機同士 SNIPER | 27.3 → 2.2 | 51.4s → 10.3s | 44s → 17s |
| 格闘機同士 ASSAULT | 36.7 → 4.6 | 35.2s → 8.8s | 41s → 12s |
| 格闘機 vs 射撃機 AGGRESSIVE | 16.7 → 0.8 | 51.2s → 16.7s | 48s → 36s |
| 格闘機 vs 射撃機 ASSAULT | 16.3 → 0.8 | 51.2s → 22.0s | 46s → 36s |

射撃武器 1 本だけの射撃機同士のシナリオは、変更前後で全指標が同じだった。
2 つの変更は片方だけでは効果が小さい。距離比だけでは、再使用待ちの強制持ち替えが残り、持ち替え回数が減らなかった。
再使用待ちの待機だけでは、格闘機同士の格闘ミスの最長時間は 12〜26s までしか縮まなかった（両方では 9〜10s）。

---

## 6. 障害物システム

### 6.1 概要

フィールド上に静的・破壊不可の障害物を配置する。  
障害物は **LOS を遮断** し、機体の **通り道をふさぐ**（機体は回り込む。6.5 節）。

### 6.2 データモデル（`Obstacle`）

```python
@dataclass
class Obstacle:
    obstacle_id: str
    position: Vector3   # 球体中心座標（3D: x, y, z）
    radius: float       # 半径（m）。LOS 判定では 3D 球体として使用
    height: float       # 高さ（m）。BattleViewer の視覚的高さ表現用
```

### 6.3 フィールド定義への追加（`BattleField`）

```python
@dataclass
class BattleField:
    # 既存フィールド省略
    obstacles: list[Obstacle] = field(default_factory=list)
```

### 6.4 障害物配置ガイドライン

| 項目 | 推奨値 |
|---|---|
| 障害物数 | 5〜20 個 |
| 障害物半径 | 50〜300 m |
| 最小間隔 | `radius_a + radius_b + 100 m`（MS が通過できるスペースを確保） |
| 配置領域 | MAP_BOUNDS の中央 60% エリア（端に固まらないよう分散） |

**配置例（5000 m × 5000 m フィールド）:**

```
障害物 A: pos=(1000, 0, 1500), radius=200, height=400
障害物 B: pos=(2500, 0, 1000), radius=150, height=300
障害物 C: pos=(2500, 0, 2500), radius=300, height=600  # 中央大型岩礁
障害物 D: pos=(1500, 0, 3500), radius=100, height=200
障害物 E: pos=(3500, 0, 3000), radius=200, height=400
```

> **配置生成について:** 初期実装は静的定義のみとする。ランダム生成アルゴリズムはバックログとして管理する（参照: [issue_drafts/random-obstacle-placement.md](../issue_drafts/random-obstacle-placement.md)）。

### 6.5 障害物の回り込み

障害物はポテンシャルフィールドの斥力源にしない（Issue #776 で廃止）。引力と釣り合い、縁で止まるため。
合力から進みたい向きを決めた後、その先に障害物があれば接線の方向へ曲げる。
詳細は [battle-engine-feature.md 41 章](battle-engine-feature.md#41-障害物の回り込みissue-776) を参照。

---

### 6.6 移動 AI の基準武器（複数武器編成対応・Issue #393）

> **実装状況:** ✅ 実装済み (`backend/app/engine/movement.py`)

`weapon_slot_count`（[admin-mobile-suits.md](./admin-mobile-suits.md)）により
機体が3丁以上の武器を持てるようになったが、移動 AI が参照する「基準武器」が
`unit.get_active_weapon()`（= 常に `weapons[0]`）に固定されていたため、
実際の攻撃で選ばれる武器（`_select_weapon_fuzzy()` の選択結果）と
移動判断の基準がズレる場合があった。

`_calculate_potential_field()` は `MovementMixin._get_reference_weapon()` を用いて
基準武器を以下の優先順位で決定する。

1. ターゲットが存在する場合: `_select_weapon_fuzzy()` の選択結果（実際に使用される武器）。
   `_select_weapon_fuzzy()` は使用可能な武器が1丁以上あれば必ず `Weapon` を返す実装であり、
   `None` を返すのは使用可能な武器が一つも無い場合のみ
2. ターゲットが存在しない場合: 使用可能な武器（クールダウン・EN・弾薬チェック済み）のうち最大射程のもの
3. 使用可能な武器が一つもない場合（全弾切れ等）: `get_active_weapon()`（`active_weapon_index`
   に依存し、デフォルト値 `0` のため実質先頭武器固定）にフォールバック

この基準武器は高脅威敵への斥力計算（Section 3 の武器射程判定）とストレイフ引力
（`_strafe_attraction()`）の両方で共有され、1ステップあたり同一の武器を参照する。

---

## 7. LOS（視線遮断）

### 7.1 概要

**ハードブロック方式**を採用する。  
障害物が攻撃者とターゲットの間に存在する場合、射撃と索敵の両方を完全に遮断する。  
LOS 判定は **3D 球体（Y 軸を含む）** での Ray-Sphere 交差判定で行う。

### 7.2 LOS チェック関数

**パフォーマンス最適化:** LOS チェック対象を **射撃武器の最大射程内のユニット** に限定することで、計算量を O(N²M) から O(K×M)（K = 射程内ユニット数）に削減する。

```python
def _has_los(
    pos_a: np.ndarray,
    pos_b: np.ndarray,
    obstacles: list[Obstacle],
) -> bool:
    """
    pos_a から pos_b への視線が障害物に遮られていないか判定（3D Ray-Sphere 交差判定）。
    障害物を 3D 球体としてモデル化し、Y 軸（高度）も考慮する。
    a = |unit_dir|² = 1 なので簡略化。
    """
    direction = pos_b - pos_a
    dist = float(np.linalg.norm(direction))
    if dist < 1e-6:
        return True
    unit_dir = direction / dist

    for obs in obstacles:
        obs_center = np.array([obs.position.x, obs.position.y, obs.position.z])
        oc = pos_a - obs_center
        b = 2.0 * float(np.dot(oc, unit_dir))
        c = float(np.dot(oc, oc)) - obs.radius ** 2
        discriminant = b ** 2 - 4.0 * c
        if discriminant < 0:
            continue
        t = (-b - math.sqrt(discriminant)) / 2.0
        if 0.0 < t < dist:
            return False  # 視線遮断あり
    return True


def _get_units_in_weapon_range(
    unit: MobileSuit,
    all_units: list[MobileSuit],
    weapon_max_range: float,
) -> list[MobileSuit]:
    """
    LOS チェック対象を武器射程内のユニットに絞り込む。
    O(N²M) → O(K×M) に削減（K = 射程内ユニット数）。
    """
    pos = np.array([unit.position.x, unit.position.y, unit.position.z])
    result = []
    for other in all_units:
        if other.unit_id == unit.unit_id:
            continue
        other_pos = np.array([other.position.x, other.position.y, other.position.z])
        if float(np.linalg.norm(other_pos - pos)) <= weapon_max_range:
            result.append(other)
    return result
```

### 7.3 射撃への適用

`_process_attack()` にて、攻撃実行前に LOS チェックを追加する。

```
LOS チェック失敗（遮断あり）→ 攻撃スキップ、`BattleLog.action_type = "ATTACK_BLOCKED_LOS"` を記録
LOS チェック成功 → 従来の命中判定へ
```

### 7.4 索敵への適用

`_search_phase()` にて、センサー範囲内の敵ユニットを検出する際に LOS チェックを追加する。

```
センサー範囲内 かつ _has_los() = True → 敵発見
センサー範囲内 かつ _has_los() = False → 発見不可（障害物で隠れている状態）
```

**追跡（追尾）への影響:**  
一度発見した敵でも、LOS が失われた場合は `last_known_position` へ向かって移動するが追跡を継続できない。

**LOS 喪失の判定はチーム単位（Issue #615）:**  
発見済みはチームで共有する（`team_detected_units[team_id]`）。そのため、発見済みから外すのは**チームの生存ユニットの誰からも LOS が通らないとき**だけにする（`TargetingMixin._drop_detections_without_team_los()`）。外した敵の座標は、チームの生存ユニット全員の `last_known_enemy_position` に残す。  
以前は味方 1 機の LOS が切れただけでチーム全体から外していたため、LOS が通る味方まで敵を見失い、障害物の多い戦場の多数機戦で攻撃が頻繁に途切れていた。1 対 1 では挙動は変わらない。  
**例外（Issue #855）:** 発砲の露見だけで見つけた敵は、LOS が通っていても時間で切れる。`battle-engine-feature.md` の49章を参照。

| 状態 | 挙動 |
|---|---|
| LOS あり | 通常の索敵・攻撃 |
| LOS なし（初めて見失った） | `last_known_position` を記憶し、そこへ向かう |
| LOS なし（一度も発見していない） | 移動のみ（攻撃不可） |

---

## 8. AI 行動拡張

### 8.1 新アクション：`BOOST_DASH`

中階層ファジィ推論の出力に `BOOST_DASH` を追加する。

**発動フロー:**

```
1. 中階層で ENGAGE_MELEE が出力、または 3.9 の条件で ENGAGE_MELEE に置き換え
2. ターゲットまでの距離 > 踏み込んで斬れる距離 → BOOST_DASH を実行
3. is_boosting = True、boost_elapsed = 0.0 にセット
4. ポテンシャルフィールドでターゲット方向への強引力（+3.0、`DASH_TARGET_ATTRACTION_COEFF`）を適用
5. 毎ステップ「3.5 ブースト終了条件」を判定
6. ターゲットが踏み込んで斬れる距離に入った → ブースト終了
7. ATTACK（格闘武器）へ遷移 → 踏み込んで斬り、バックステップで離れる
```

**格闘攻撃後のポジショニング:**

格闘攻撃（命中判定まで進んだ攻撃）の後、バックステップで約 50m 離れる。退路が塞がっていれば、その場に残る（Issue #778）。  
再使用待ちなどで攻撃しなかったステップでは、ATTACK と同じ間合い制御で移動する（Issue #598）。  
詳細は `battle-engine-feature.md` の 42 章を参照。

### 8.2 LOS が遮断された場合の行動

現在は `ATTACK` → ターゲットへ引力（+2.0）でまっすぐ向かうが、  
LOS が遮断されている場合は **障害物を迂回する行動** へ切り替える。

**実装方針（段階的）:**

| フェーズ | 実装内容 |
|---|---|
| 初期実装 | LOS 遮断時もターゲットへ向かい、障害物は 6.5 節の回り込みで避ける |
| 拡張実装 | 障害物の端点を経由する迂回ウェイポイントを生成 |

```
LOS 遮断 AND action == "ATTACK":
  → action = "BOOST_DASH" (障害物を迂回しながら近づく)
  → 障害物の回り込み（6.5 節）が迂回する向きを決める
```

### 8.3 新ファジィ変数

**中階層に追加する入力変数:**

| 変数名 | 範囲 | ファジィ集合 | 説明 |
|---|---|---|---|
| `ranged_ammo_ratio` | 0.0〜1.0 | EMPTY / LOW / SUFFICIENT | 遠距離武器の残弾割合 |
| `los_blocked` | 0 or 1 | CLEAR / BLOCKED | 現ターゲットへの LOS 状態 |
| `boost_available` | 0 or 1 | AVAILABLE / UNAVAILABLE | ブースト可否（クールダウン中かどうか） |

**`ASSAULT` StrategyMode 向けルール例:**

```json
{
  "rules": [
    {
      "conditions": [
        { "variable": "ranged_ammo_ratio", "set": "EMPTY" }
      ],
      "output": { "variable": "action", "set": "ENGAGE_MELEE" }
    },
    {
      "conditions": [
        { "variable": "hp_ratio", "set": "HIGH" },
        { "variable": "distance_to_nearest_enemy", "set": "CLOSE" }
      ],
      "output": { "variable": "action", "set": "ENGAGE_MELEE" }
    },
    {
      "conditions": [
        { "variable": "los_blocked", "set": "BLOCKED" },
        { "variable": "boost_available", "set": "AVAILABLE" }
      ],
      "output": { "variable": "action", "set": "BOOST_DASH" }
    }
  ]
}
```

---

### 8.4 新アクション：`DISENGAGE`（仕切り直し、Issue #599）

互角の攻防が続いたとき、または劣勢のときに、ターゲットから斜め後ろへ下がり、射撃武器に切り替える。
射撃武器を持たない機体は、下がった後にターゲットの側面へ回り込んで再突入する。
詳細は `battle-engine-feature.md` 32 章を参照。

仕切り直しの後の射撃優先の間、持ち替えポリシー BALANCED は格闘武器から射撃武器へ必ず持ち替える（5.5 節のスコア差の判定は使わない）。
NEVER / RACK_ONLY / AGGRESSIVE の意味は変えていない。

---

## 9. データモデル変更

### 9.1 `MobileSuit` への追加フィールド

| フィールド | 型 | デフォルト | 説明 |
|---|---|---|---|
| `boost_speed_multiplier` | `float` | `2.0` | ブースト時速度倍率 |
| `boost_en_cost` | `float` | `5.0` | ブースト中 EN 消費（/s） |
| `boost_max_duration` | `float` | `3.0` | ブースト最大継続時間（s） |
| `boost_cooldown` | `float` | `5.0` | ブーストクールダウン（s） |

### 9.2 `unit_resources` への追加状態（DB 非保存）

| キー | 型 | 初期値 | 説明 |
|---|---|---|---|
| `is_boosting` | `bool` | `False` | ブースト中フラグ |
| `boost_elapsed` | `float` | `0.0` | ブースト継続時間（s） |
| `boost_cooldown_remaining` | `float` | `0.0` | 残クールダウン（s） |
| `last_known_enemy_position` | `dict[str, Vector3]` | `{}` | unit_id → 最後に LOS があった座標 |

### 9.3 `BattleLog` への追加

| フィールド | 型 | 説明 |
|---|---|---|
| `action_type` の追加値 | `str` | `"BOOST_START"` / `"BOOST_END"` / `"ATTACK_BLOCKED_LOS"` / `"MELEE_COMBO"` / `"MELEE_POST_POSITION"` |
| `combo_count` | `int \| None` | コンボ連続回数（`MELEE_COMBO` 時のみ） |
| `combo_message` | `str \| None` | BattleViewer 演出用文字列（例: `"2Combo 300ダメージ!!"`） |
| `los_status` | `str \| None` | `"CLEAR"` / `"BLOCKED"` |

### 9.4 `BattleField` への追加

| フィールド | 型 | 説明 |
|---|---|---|
| `obstacles` | `list[Obstacle]` | フィールド上の障害物リスト |

### 9.5 新規モデル：`Obstacle`

```python
@dataclass
class Obstacle:
    obstacle_id: str
    position: Vector3   # 球体中心座標（3D: x, y, z）
    radius: float       # 半径（m）。LOS 判定では 3D 球体として使用
    height: float       # 高さ（m）。BattleViewer の視覚的高さ表現用
```

---

## 10. 定数追加（`constants.py`）

```python
# 距離定義（外部パラメータ化：constants.py から上書き可能）
MELEE_RANGE: float = 50.0                           # 格闘武器の有効射程（m）
MELEE_BOOST_ARRIVAL_RANGE: float = MELEE_RANGE * 2  # BOOST_DASH 終了距離（m）= 100.0
CLOSE_RANGE: float = 200.0                          # 近距離判定閾値（m）
DASH_TRIGGER_DISTANCE: float = 500.0                # 格闘への突入にブーストを使う最大の距離（m）
RANGED_DASH_MARGIN: float = 50.0                    # 射程までの接近にブーストを使う、射程からの余裕（m）
DASH_START_MAX_ANGLE_DEG: float = 45.0              # ブーストを始める、敵の方向とのずれの上限（度）

# ブースト
DEFAULT_BOOST_SPEED_MULTIPLIER: float = 2.0
DEFAULT_BOOST_EN_COST: float = 5.0       # /s
DEFAULT_BOOST_MAX_DURATION: float = 3.0  # s
DEFAULT_BOOST_COOLDOWN: float = 5.0      # s

# 障害物
OBSTACLE_MARGIN: float = 50.0           # 陣形の位置を縁から離す距離（m）
# 回り込みの定数は battle-engine-feature.md 41.4 節を参照

# コンボ
COMBO_BASE_CHANCE: float = 0.30
COMBO_CHAIN_DECAY: float = 0.50
COMBO_DAMAGE_MULTIPLIER: float = 1.5
COMBO_MAX_CHAIN: int = 3

# 命中補正
MELEE_CLOSE_ACCURACY_BONUS: float = 1.5    # d <= MELEE_RANGE
MELEE_MID_ACCURACY_BONUS: float = 1.2     # d <= CLOSE_RANGE
RANGED_CLOSE_ACCURACY_PENALTY: float = 0.4 # d <= MELEE_RANGE
RANGED_MID_ACCURACY_PENALTY: float = 0.7  # d <= CLOSE_RANGE
```

---

## 11. 実装ロードマップ

### Phase A：LOS + 障害物（基盤）

- [x] `Obstacle` データクラスの追加（`backend/app/models/models.py`）
- [x] `BattleField.obstacles` フィールドの追加（`backend/app/models/models.py`）
- [x] `_has_los()` の実装（Ray-Sphere 交差判定、`backend/app/engine/simulation.py`）
- [x] `_get_units_in_weapon_range()` の実装（パフォーマンス最適化用ヘルパー）
- [x] `_detection_phase()` に LOS チェックを追加（LOS 遮断時は発見不可）
- [x] `_process_attack()` に LOS チェックを追加（射撃遮断、`ATTACK_BLOCKED_LOS` ログ）
- [x] `last_known_enemy_position` の管理ロジック（LOS 喪失時に座標を記憶）
- [x] ポテンシャルフィールドに障害物斥力を追加（Issue #776 で回り込みに置き換え）
- [x] `OBSTACLE_MARGIN` を `constants.py` に追加
- [x] ユニットテスト追加（`backend/tests/unit/test_los_obstacle.py`、28 テスト）

### Phase B：ブーストダッシュ

- [x] `MobileSuit` にブースト関連フィールドを追加
- [x] DB マイグレーション追加
- [x] `unit_resources` にブースト状態を追加
- [x] `_apply_inertia()` でブースト時の速度上限切り替え
- [x] EN 消費・クールダウン処理
- [x] `BOOST_START` / `BOOST_END` ログ追加

### Phase C：近接戦闘トリガー + メリット

- [x] 中階層ファジィ変数に `ranged_ammo_ratio` / `los_blocked` / `boost_available` 追加
- [x] `ENGAGE_MELEE` / `BOOST_DASH` アクションの追加
- [x] 命中率の距離補正を `_process_attack()` に実装
- [x] 格闘武器の耐性無視ロジック追加
- [x] 格闘武器の弾薬・EN 消費ゼロ化
- [x] コンボシステムの実装（`MELEE_COMBO` ログ）
- [x] `assault.json` / `aggressive.json` ファジィルールの更新
- [x] `BattleLog` に `combo_count` / `combo_message` フィールドを追加
- [x] `Weapon` に `weapon_type` フィールドを追加
- [x] フロントエンドの `ComboEffect` コンポーネントを追加（コンボ演出）

### Phase D：AI 行動統合・チューニング

- [x] テストシナリオを `backend/scripts/simulation/scenarios/` に追加
  - [x] `scenario_los_obstacle_basic.py` — 障害物 1 個で LOS 遮断・迂回行動を確認
  - [x] `scenario_boost_dash_approach.py` — ASSAULT MS が ENGAGE_MELEE + BOOST_DASH で格闘突入
  - [x] `scenario_melee_combo.py` — 弾切れ MS が格闘戦に移行し MELEE_COMBO が発生
  - [x] `scenario_full_field.py` — 6 障害物・3 チーム戦で全システム統合動作を確認
- [x] LOS 遮断時の迂回行動を検証（ポテンシャルフィールド障害物斥力による自然迂回）
- [x] ブーストダッシュの AI 発動条件を検証（ENGAGE_MELEE 経由の BOOST_START）
- [x] チューニング後パラメータを `constants.py` に反映（下記参照）
- [x] 統合テストを `backend/tests/unit/test_phase_d_integration.py` に追加（37 テスト）

**Phase D 検証済みパラメータ（`constants.py`）:**

| パラメータ | 値 | チューニング結果 |
|---|---|---|
| `DASH_TRIGGER_DISTANCE` | `500.0 m` | Phase D では 800m としたが、エンジンでは使っていなかった。Issue #791 で使い始め、値を見直した（3.9） |
| `DEFAULT_BOOST_SPEED_MULTIPLIER` | `2.0` | 適切。通常速度の 2 倍でストレスなく格闘圏に到達できる |
| `DEFAULT_BOOST_EN_COST` | `5.0 /s` | 適切。EN 枯渇による行動不能が頻発しないバランス |
| `DEFAULT_BOOST_MAX_DURATION` | `3.0 s` | 適切。1 回のブーストで最大 600m（max_speed=100×2×3）を移動できる |
| `DEFAULT_BOOST_COOLDOWN` | `5.0 s` | 適切。ブーストの連続発動を抑制しつつ、格闘圏到達に十分 |
| `OBSTACLE_MARGIN` | `50.0 m` | 適切。障害物と MS の最低間隔を保ちながら自然な迂回経路を形成 |
| `OBSTACLE_REPULSION_COEFF` | `4.0` | 適切。ローカルミニマム対策のランダムベクトル処理と組み合わせて機能 |
| `COMBO_BASE_CHANCE` | `0.30` | 適切。弾切れ格闘戦で平均 2〜3 回の MELEE_COMBO が安定して発生する |

**Phase D 検証シナリオ結果サマリー:**

| シナリオ | 確認事項 | 結果 |
|---|---|---|
| `scenario_los_obstacle_basic` | 障害物 LOS 遮断・迂回行動 | ✅ 障害物を迂回してバトル完了 |
| `scenario_boost_dash_approach` | BOOST_START 発生 | ✅ ENGAGE_MELEE 経由で BOOST_START 確認 |
| `scenario_melee_combo` | MELEE_COMBO 発生 | ✅ 毎回 2〜3 回の MELEE_COMBO が発生 |
| `scenario_full_field` | 全システム統合・ローカルミニマム | ✅ 232 ステップで完了、ローカルミニマム不発 |

---

## 12. 決定済み事項（旧・未決定事項）

| 項目 | 決定内容 |
|---|---|
| `BOOST_DASH` の AI キャンセル条件 | 慣性考慮アルゴリズムを導入。停止予想距離（$v^2 / 2a$）から遠距離射撃可能なら即キャンセルし通常攻撃へ（Section 3.6） |
| 障害物の配置生成 | 初期実装は静的定義のみ。ランダム生成はバックログへ（[issue_drafts/random-obstacle-placement.md](../issue_drafts/random-obstacle-placement.md)） |
| LOS のパフォーマンス | 射撃武器の最大射程内ユニットのみに LOS チェックを限定し O(K×M) に削減（Section 7.2 `_get_units_in_weapon_range()`） |
| コンボの BattleViewer 表現 | `combo_message` フィールドに `"2Combo 300ダメージ!!"`形式で格納、フロントエンドでコンボエフェクトを表示（Section 5.3.1） |
| 格闘武器の射程定義 | BOOST_DASH 終了距離を `MELEE_RANGE × 2 = 100m` とし、格闘攻撃後はバックステップで離れる（Issue #778 で再配置から変更）。定数は外部パラメータ化（Section 3.6, 8.1, 10） |
| 障害物の高さと 3D LOS | Y 軸を含む 3D Ray-Sphere 交差判定を採用。`Obstacle.position` は球体中心（3D座標）として扱う（Section 7.2） |
| 移動 AI の基準武器（複数武器編成） | `unit.get_active_weapon()`（先頭武器固定）ではなく `_select_weapon_fuzzy()` の選択結果、または使用可能な武器のうち最大射程のものを基準とする（Section 6.6、Issue #393） |

---

## 13. 関連ドキュメント

- [battle-engine-feature.md](./battle-engine-feature.md) — 現行バトルエンジン仕様（ポテンシャルフィールド・ファジィ推論）
- [fuzzy-engine.md](./fuzzy-engine.md) — ファジィエンジン詳細
- [issue_drafts/random-obstacle-placement.md](../issue_drafts/random-obstacle-placement.md) — バックログ: 障害物ランダム配置生成
