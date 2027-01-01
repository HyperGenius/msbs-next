# 移動と間合い

[バトルエンジン仕様書の目次](../battle-engine-feature.md)

## 移動：ポテンシャルフィールドと慣性モデル

現在の単純な直線移動に代わり、**ポテンシャルフィールド法**による目標方向の決定と**慣性モデル**による物理的な移動制約を組み合わせる。

### 慣性モデル（物理制約）

MSの機動戦をリアルに再現するため、各ユニットは以下の物理パラメータを持つ。

| パラメータ | 説明 |
|---|---|
| `max_speed` | 最大速度 (m/s) |
| `acceleration` | 加速度 (m/s²) |
| `deceleration` | 減速度 (m/s²) |
| `max_turn_rate` | 最大旋回速度 (deg/s) |

**制約ルール**

- **突然停止の禁止:** 現在速度から `deceleration × dt` ずつしか減速できない。完全停止には `current_speed / deceleration` 秒必要。
- **旋回制限:** 1ステップで変更できる向きに `max_turn_rate × dt` deg の上限がある。
  - 通常MS（`max_turn_rate = 360 deg/s`、`dt = 0.1s`）→ 1ステップ最大 36° 旋回（180° 旋回は約0.5s）
  - MA・大型MS（`max_turn_rate = 30 deg/s`）→ 1ステップ最大 3° 旋回（180° 旋回に約6s必要）
- **加速制限:** 現在速度は `acceleration × dt` ずつしか増加できない。
- **機体の補正:** 機体強化でも上がる `acceleration_bonus` を `acceleration` に、`turning_bonus` を `max_turn_rate` に掛ける（基準値 1.0）。減速度・最高速度・胴体の旋回速度（`body_turn_rate`）には掛けない。

**向きによる最高速度の割引（後退の減速、`backend/app/engine/facing.py`）**

胴体の向き（`body_heading_deg`）と移動の向き（`movement_heading_deg`）のずれ θ（0〜180°）に応じて、最高速度に係数を掛ける。
射撃機が、同じ速度の格闘機から引き撃ちで逃げ続けられないようにするため。「撃ち続けたいなら遅くなる」代償を後退に持たせ、詰める側を有利にする。

| θ | 係数（定数） | 動き |
|---|---|---|
| 0° | `FACING_SPEED_MODIFIER_FRONT`（1.0） | 前進 |
| 90° | `FACING_SPEED_MODIFIER_SIDE`（0.85） | 横移動（ストレイフ）。周回しながら撃つ動きの価値を残すため、割引を小さくする |
| 180° | `FACING_SPEED_MODIFIER_BACK`（0.6） | 敵を向いたまま真後ろへ下がる |

* 値はすべて暫定で、調整は総合バランス調整（#587）で行う
* 間の角度は 90° ごとの区間で、両端の傾きが 0 になる曲線（`(1 - cos)/2`）でつなぐ（`facing_speed_modifier()`）。向きのわずかな揺れで速度が変わらないようにするため
* 行動の種類では場合分けしない。胴体の向きは行動で決まる（`_update_body_heading()`）ので、ATTACK・ENGAGE_MELEE・DISENGAGE、射程内に敵がいる MOVE で敵から離れる動きは遅くなる。胴体が移動方向を向く移動は割り引かれない
* `effective_max_speed = max_speed × 地形適正・重力井戸の補正（_get_terrain_modifier()） × 向きの係数`。今の速度が上限を超えたときは、瞬時に止めず `deceleration` で徐々に落とす
* 同じ最高速度なら、前進で詰める格闘機は、後ろ 0.6 で下がる射撃機の約 1.7 倍の速さで近づける

**後退中のブースト禁止**

θ が `BACKPEDAL_ANGLE_DEG`（90°）を超えている間は「後退中」とみなす（`is_backpedaling()`）。

* 後退中はブーストを開始しない。`BOOST_DASH`（`_handle_boost_dash_action()`）と仕切り直しの開始（`_start_disengage()`）の両方で判定する
* ブースト中に後退へ入ったら、そのステップから速度倍率（`boost_speed_multiplier`）を掛けない（`_apply_inertia()`）。次のブースト終了判定（`_check_boost_cancel()`）でブーストを終え、`BOOST_END`（理由「後退中」）を記録する
* 仕切り直しは敵を向いたまま斜め後ろへ下がるため、始めた直後に後退中となりブーストを終える。BattleViewer の演出の追加は無く、後退する機体が前進する機体より遅く見える

**計測結果（`engagement_bench.py`、各条件 10 戦、変更前 → 変更後）**

「初格闘」は最初の格闘攻撃までの時間（p50）で、格闘機が相手に追いつくまでの時間の目安として追加した指標。

| シナリオ | 条件 | 初格闘 p50 | 距離 p50 | <150m | 戦闘時間 p50 |
|---|---|---|---|---|---|
| 格闘専用機 vs 射撃機（`melee_only_vs_ranged`） | AGGRESSIVE/BALANCED | 14.2s → 9.3s | 138m → 104m | 59% → 79% | 34s → 24s |
| 同上 | DEFENSIVE/BALANCED | 14.1s → 9.3s | 149m → 105m | 53% → 75% | 26s → 20s |
| 同上 | SNIPER/BALANCED | 16.6s → 9.8s | 133m → 123m | 59% → 77% | 37s → 23s |
| 同上 | ASSAULT/BALANCED | 9.8s → 8.4s | 122m → 86m | 73% → 83% | 22s → 26s |

* 射撃機同士（`ranged_gundam_zaku`・`ranged_gelgoog_gundam`）の射撃の最適比 p50 は 0.78〜1.20 で、#598 の目標帯（0.6〜1.3）に収まる（変更前 0.79〜1.20）
* 格闘機 vs 射撃機（`melee_vs_ranged`）では射撃機が下がりきれず、距離 p50 が 7〜37m 縮んだ（射撃の最適比 p50 0.79〜1.01 → 0.69〜0.85）
* 時間切れはどのシナリオでも 0% のまま

**ユニット種別のデフォルト値目安**

| ユニット種別 | `max_speed` | `acceleration` | `deceleration` | `max_turn_rate` |
|---|---|---|---|---|
| 通常MS | 80 m/s | 30 m/s² | 50 m/s² | 360 deg/s |
| 高機動型MS | 150 m/s | 60 m/s² | 80 m/s² | 540 deg/s |
| MA（モビルアーマー） | 300 m/s | 15 m/s² | 8 m/s² | 30 deg/s |
| 大型機（ビグ・ザム等） | 40 m/s | 10 m/s² | 20 m/s² | 90 deg/s |

**機体ごとの最高速度（Issue #729）**

最高速度は機体マスターの `specs.max_speed` で決める。キーが無い機体は既定値 `DEFAULT_MAX_SPEED`（80 m/s）になる。
`mobility` からは計算しない。`mobility` は回避にだけ効くため、「速いが避けにくい」機体も作れる。

* 購入・初期支給・NPC・作戦の機体は機体マスターから、エース機は `ace_pilots.mobile_suit` からコピーする
* 作戦の機体に `MissionUnitConfig.max_speed` があれば、そちらを優先する
* 機体マスターが無い自動生成の NPC は既定値のまま
* 各機体の値は [射撃武器の射程と索敵範囲](detection.md#射撃武器の射程と索敵範囲) で決めた
* 所有済みの機体には `sync_mobile_suit_en.py` で反映する（[admin-mobile-suits.md](../admin-mobile-suits.md)）

候補の値の計測（テスト用マスター。本番の値とは異なる）。決めた値は [射撃武器の射程と索敵範囲](detection.md#射撃武器の射程と索敵範囲)にある。

| 案 | gundam | gelgoog | gouf | gm | zaku_ii | dom | 練習機 |
|---|---|---|---|---|---|---|---|
| 機動性順 | 96 | 93 | 90 | 83 | 80 | 74 | 77 |
| 格闘機最速 | 92 | 90 | 96 | 82 | 80 | 76 | 77 |

16 機（8 機種 × 2）のバトルロイヤルの平均順位（各 30 戦、± は標準誤差、小さいほど上位）:

| 案 | gundam | gelgoog | gouf | dom | gm | zaku_ii |
|---|---|---|---|---|---|---|
| 全機 80 m/s | 3.9±0.5 | 6.3±0.6 | 7.9±0.6 | 8.8±0.5 | 9.3±0.6 | 10.2±0.5 |
| 機動性順 | 4.7±0.5 | 6.0±0.6 | 9.2±0.6 | 7.8±0.5 | 9.8±0.6 | 9.5±0.6 |
| 格闘機最速 | 3.7±0.4 | 6.2±0.5 | 8.9±0.6 | 8.0±0.5 | 9.6±0.6 | 9.5±0.5 |

* どちらの案も、順位の変化は誤差と区別できない
* 1対1（`engagement_bench.py`、格闘機最速、各条件 40 戦）では、最初の格闘までの時間 p50 が約 0.4 秒縮んだ。勝率は変わらない
* ±20% 程度の速さの差だけでは、勝敗の分布は大きく変わらない

### ポテンシャルフィールド

ポテンシャルフィールド法で「目標方向ベクトル」を算出し、慣性モデルで実際の速度・位置を更新する。

| ソース | 種別 | 係数（絶対値）| 条件 |
|--------|------|------|------|
| 攻撃対象の敵 | 間合いのばね（[交戦距離（間合い）の制御](#交戦距離間合いの制御) 参照） | `2.0`（`ATTACK_TARGET_ATTRACTION_COEFF`） | `current_action == "ATTACK"` かつターゲット選択済み |
| 突入するターゲット | 強引力（間合いのばねは使わない） | `3.0`（`DASH_TARGET_ATTRACTION_COEFF`） | `current_action` が `BOOST_DASH` / `ENGAGE_MELEE` かつターゲット選択済み |
| MOVE 行動時の最近敵 | 引力。索敵済みかつ射程内なら間合いのばね | `1.5`（`CLOSEST_ENEMY_ATTRACTION_COEFF`） | `current_action == "MOVE"` |
| 攻撃範囲外の高脅威敵 | 斥力（away_vec 方向に加算） | `1.5` | 脅威スコア（攻撃力/自機最大HP）> `HIGH_THREAT_THRESHOLD(0.5)` かつ射程外 |
| 敵ユニット（最小間隔） | 強い斥力（[交戦距離（間合い）の制御](#交戦距離間合いの制御) 参照） | 最大 `10.0`（`ENEMY_SEPARATION_COEFF`） | 距離 < `ENEMY_MIN_SEPARATION(10m)` |
| 味方ユニット | 弱い斥力（away_vec 方向に加算） | `0.8` | 距離 ≤ `ALLY_REPULSION_RADIUS(150m)` |
| マップ境界 | 斥力（境界から離れる方向に加算） | `3.0` | 境界からの距離 < `BOUNDARY_MARGIN(200m)` |
| 撤退ポイント | 強引力 | `+5.0` | `current_action == "RETREAT"` かつ撤退ポイント設定済み（Phase 3-3） |

**実装クラス:** `BattleSimulator._calculate_potential_field(unit, target, retreat_points)`

**ポテンシャル計算式:**
```
引力: contribution = coeff × (pos_s - pos_unit) / ‖pos_s - pos_unit‖
斥力: contribution = coeff × (pos_unit - pos_s) / max(‖pos_unit - pos_s‖, 1.0)
合計ベクトルを XZ 平面に投影して正規化 → desired_direction を得る
```

**ローカルミニマム対策:** 合算後のベクトルが `1e-6` 以下ならランダム単位ベクトルを返す。

**関連定数（`backend/app/engine/constants.py`）:**
- `ALLY_REPULSION_RADIUS = 150.0` m
- `BOUNDARY_MARGIN = 200.0` m
- `HIGH_THREAT_THRESHOLD = 0.5`
- `MAP_BOUNDS = (0.0, 5000.0)` m
- `RETREAT_ATTRACTION_COEFF = 5.0`（Phase 3-3）

**移動ログの間引き:** `MOVE_LOG_MIN_DIST = 100.0` m — 残距離がこの値未満のステップでは MOVE ログを抑制し、ログ量を削減する。

### 撤退行動の制約

`RETREAT` 行動を選択したユニットは、フィールド上に設定された**撤退ポイント**（`RetreatPoint`）への強引力（係数 `RETREAT_ATTRACTION_COEFF = 5.0`）によって撤退経路へ誘導される。撤退ポイントが未設定（`retreat_points=[]`）のフィールドでは `RETREAT` はファジィルールの出力から除外され、`MOVE` にフォールバックされる。

**撤退フロー:**

```
1. ファジィ推論で RETREAT が出力
2. retreat_points が空 → MOVE にフォールバック（殲滅戦）
3. retreat_points が設定されている → RETREAT を確定
4. _calculate_potential_field() が RETREAT 中ユニットに撤退ポイントへの強引力を適用
5. ステップ末に _retreat_check_phase() を実行
6. 撤退ポイントの radius 内に入ったユニットを RETREATED ステータスに変更
7. BattleLog に action_type="RETREAT_COMPLETE" を記録
8. ACTIVE な生存ユニットが 1 チーム以下 → 戦闘終了
```

**ユニットステータス管理（`unit_resources[unit_id]["status"]`）:**

| ステータス | 説明 |
|---|---|
| `ACTIVE` | 通常の戦闘参加状態 |
| `RETREATED` | 撤退ポイントから離脱完了 |
| `DESTROYED` | 撃破済み（HP=0） |

撤退ポイントの詳細は「2.5 バトルフィールド定義」を参照。

### 交戦距離（間合い）の制御

ユニットは「目標交戦距離」を持ち、遠ければ近づき、近すぎれば離れる。射撃・格闘の両方が対象。
以前は ATTACK 中にターゲットへ一定の力で引き寄せられ続けたため、射撃機同士でも 0〜10m まで密着していた。

**目標交戦距離（`MovementMixin._engagement_range()`）**

| 項目 | 内容 |
|---|---|
| 基準武器 | `_get_reference_weapon()` が返す武器（移動判断の基準武器） |
| 目標距離 | `optimal_range × 戦略モード倍率`。許容幅の外側の端が射程を超えないよう `range / (1 + 許容幅の割合)` で上限を設ける |
| 戦略モード倍率 | `ENGAGEMENT_RANGE_STRATEGY_MULTIPLIERS`（SNIPER `1.2`、ASSAULT `0.8`、その他 `1.0`） |
| `tactics.range` | 戦略モード倍率を掛けた後に補正する。FLEE の射撃武器は射程の上限を目標にする。基準武器の選び方も変わる（[戦術設定（tactics.range）とパイロット能力の反映](tactics.md#戦術設定tacticsrangeとパイロット能力の反映)） |
| 許容幅 | 目標距離 × `ENGAGEMENT_RANGE_TOLERANCE_RATIO(0.2)` |
| 格闘武器の下限 | `MELEE_ENGAGEMENT_RANGE_MIN(20m)` |
| 間合いを持たない場合 | 武器が無い、または待っても使えない場合（弾切れ、EN の回復が無い機体の EN 不足、最大 EN を超えるコスト）は `None`。従来どおり一定の力で近づく。再使用待ちと EN の回復待ちの武器は基準として扱う（[EN の回復待ちでも間合いを保つ](detection.md#en-の回復待ちでも間合いを保つ)） |

計算結果は毎ステップ `unit_resources[unit_id]["engagement_range"]`（`EngagementRange(distance, tolerance)`）に残す。

**間合いのばね（`_engagement_spring()` / `_engagement_force()`）**

目標距離からのずれを許容幅で割った値を `x` とする（正なら遠い）。力はターゲット方向に `係数 × r(x)` で働く。
ターゲットへの射線が障害物で遮られているときは、ばねにせず従来どおり一定の力で近づく。射線が遮られたまま間合いを保つと、撃てず索敵も外れたまま止まるため（障害物の多い戦場で時間切れが急増した）。

| 範囲 | `r(x)` | 動き |
|---|---|---|
| `abs(x) ≤ 1`（許容幅の中） | `ENGAGEMENT_BAND_FORCE_RATIO(0.25) × x` | ストレイフ（係数 1.0）が主になり、ターゲットの周りを回る |
| `1 < abs(x) < 2` | 端の値から `±1` まで線形に強める | 許容幅へ戻る |
| `abs(x) ≥ 2` | `±1` | 遠ければ係数いっぱいで近づき、近ければ係数いっぱいで離れる |

* 境界の斥力は境界の数 m 手前でしか効かない。そのため後退の力（ターゲットから離れる向き）は、`BOUNDARY_MARGIN` 以内で境界へ向かう成分を 0 にする。壁際に追い込まれた機体は壁沿いに横へ逃げる
* 格闘武器はストレイフが無いため、許容幅を挟んで「踏み込んでは離れる」動きになる
* ポテンシャルフィールドは合力を正規化して向きだけを使い、慣性モデルは常に最高速まで加速する。そのため間合いの中で止まることはなく、周回または往復になる。機動力（速度）の差はそのまま残り、速い機体は遅い機体に追いつける（遅い格闘機は速い射撃機に引き撃ちされる）
* 敵を向いたまま離れる動き（後退）は、最高速度が割り引かれる（[慣性モデル（物理制約）](#慣性モデル物理制約)「向きによる最高速度の割引」）。同じ速度なら、前進で詰める機体が追いつける

**MOVE 中の最近敵**

最近敵が索敵済み（`team_detected_units`）かつ基準武器の射程内にいて、射線が通るときだけ、同じばねにする。それ以外は従来どおり一定の力で引き寄せる。

ATTACK 中にターゲットを見失った（索敵済みの敵がいるが、ターゲット選定が `None` を返した）ときも、MOVE と同じ最近敵への引力で動く。以前はこの状態でターゲットへの力が何も働かず、漂っていた。

**敵との最小間隔（`_enemy_separation_repulsion()`）**

`ENEMY_MIN_SEPARATION(10m)` より近い敵から、距離 0 で `ENEMY_SEPARATION_COEFF(10.0)`、最小間隔で 0 になる斥力を受ける。行動の種類によらず働く。完全に重なった 2 機は ID の大小で逆向きに押し出す。

**格闘攻撃後の動き（`ActionHandlerMixin._process_engage_melee()`）**

* `_process_attack()` は命中判定まで進んだかを `bool` で返す
* 攻撃した後は、バックステップで離れる（[ステップ](obstacle-and-step.md#ステップ)）。以前はターゲットから 20m の位置へ瞬間移動していた
* 再使用待ちなどで攻撃しなかったときは、ATTACK として間合いの移動をする（以前は毎ステップ 10m 地点へ再配置し、密着したまま止まっていた）

**計測結果（`engagement_bench.py`、各条件 10 戦、交戦中の距離の中央値）**

| シナリオ | 戦略 | 変更前 | 変更後 | 最適距離との比（射撃 p50） |
|---|---|---|---|---|
| ガンダム[ライフル] vs ザクII[MG] | AGGRESSIVE / DEFENSIVE / SNIPER / ASSAULT | 4 / 1 / 2 / 5m | 318 / 313 / 333 / 274m | 0.99 / 0.79 / 0.83 / 0.83 |
| ゲルググ[ライフル] vs ガンダム[ライフル] | 同上 | 9 / 7 / 8 / 12m | 396 / 400 / 479 / 319m | 0.99 / 0.98 / 1.20 / 0.80 |
| 格闘機同士（ガンダム vs グフ） | 同上 | 15 / 16 / 16 / 15m | 150 / 159 / 192 / 150m | 50m 未満の割合 78〜86% → 0% |
| ガンダム[サーベル] vs ザクII[MG] | 同上 | — | 117 / 123 / 124 / 118m | 格闘機の勝率 100% |

* 射撃機同士の交戦距離は最適距離の 0.79〜1.20 倍に収まる（目標は 0.6〜1.3 倍）
* 時間切れは、ガンダム vs ザクII の DEFENSIVE・SNIPER（各 40%）が 0% になった。ゲルググ vs ガンダムの DEFENSIVE で 10%（1 戦）が新たに時間切れになった。両機の HP が下がって RETREAT（撤退ポイントが無いので MOVE）を選び続け、MOVE 中は攻撃しないまま間合いを保ったため。膠着の検知と仕切り直しは Sub-Issue 5（#599）で扱う
* 交戦距離が伸びたため、攻撃セクタはほぼすべて FRONT になる。回り込みは後続の Sub-Issue で扱う
* `engine_ci_smoke` と合成ユニットの多数機戦（障害物なし、2・8・20 機、各 10 戦）で、戦闘時間・時間切れ率に大きな変化は無い。敵同士が 10m 未満にいた割合は 0.1〜12% → 0% になった

**障害物の多い戦場（合成ユニット 8 機、障害物 DENSE、各 60 戦）**

| 条件 | 時間切れ | 戦闘時間 中央値 |
|---|---|---|
| 変更前（#615 適用済みの main） | 7% | 43s |
| 変更後 | 13% | 53s |

間合いを保つと射線が切れやすくなるため、障害物の多い戦場では戦闘がやや長引く。射線が遮られたときに近づく処理を入れる前は、時間切れが 90% に達した（#615 適用前、10 戦）。#615（射線喪失による索敵の除外をチーム単位にする）より前の main と比べると、変更前 23% → 変更後 43% だった。

---

## 攻撃中の慣性継続と射撃反動アニメーション

### 概要

従来はユニットが攻撃射程内に入ると `_process_movement()` が呼ばれず、MSが完全に静止したまま攻撃し続けるという不自然な挙動があった。
Issue #365 では以下の2点を実装する。

1. **Backend:** 攻撃行動中（`ATTACK`/`BOOST_DASH` キャンセル後）も `_process_movement()` を呼び、慣性・ポテンシャルフィールドによる位置更新を継続する。
2. **Frontend:** 攻撃アクション中のユニットに射撃反動アニメーション（減衰振動）を適用する。

### Backend: `action_handler.py` 変更点

`ActionHandlerMixin._action_phase()` の `ATTACK` 射程内ブランチと `BOOST_DASH` キャンセル後ブランチで、`_process_attack()` の直後に `_process_movement()` を追加した。

```python
# ATTACK 射程内ブランチ（変更後）
if weapon and distance <= weapon.range:
    self._process_attack(actor, target, distance, pos_actor, weapon)
    # 攻撃中も慣性を継続させるため移動処理を実行 (Issue #365/#366)
    self._process_movement(actor, pos_actor, pos_target, diff_vector, distance, dt, target=target)

# BOOST_DASH キャンセル後ブランチ（変更後）
if weapon and isinstance(weapon, Weapon) and distance <= weapon.range:
    self._process_attack(actor, target, distance, pos_actor, weapon)
    # ブーストキャンセル後も慣性を継続させる (Issue #365/#366)
    self._process_movement(actor, pos_actor, pos_target, diff_vector, distance, dt, target=target)
```

`_process_attack()` はアクターの位置を変更しないため、呼び出し前後の `pos_actor`/`diff_vector` は有効のまま `_process_movement()` に渡せる。

### Frontend: 射撃反動アニメーション

**`useBattleEvents.ts`:**

返却型を `BattleEventsResult` インターフェースに変更し、`attackingUnitIds: Set<string>` を追加した。

```typescript
export interface BattleEventsResult {
    events: Map<string, BattleEventEffect | null>;
    attackingUnitIds: Set<string>; // ATTACK / MELEE_COMBO ログを出したユニット ID セット
}
```

> Issue #531 で `events` は `attacks: AttackEvent[]` と `criticalTargetIds: Set<string>` に置き換えた
> （`docs/features/battle-viewer-feature.md` の「攻撃エフェクト（ヒット演出）」参照）。`attackingUnitIds` は変更なし。

**`MobileSuitMesh.tsx`:**

`isAttacking?: boolean` prop を追加し、`useFrame` で減衰振動アニメーションを実装。

```typescript
// 射撃反動アニメーション: 攻撃検出時にタイマーをリセットし、sin 波 × 線形減衰で振動
const RECOIL_DURATION = 0.25; // 秒
useFrame((_, delta) => {
    if (isAttacking) recoilTimeRef.current = RECOIL_DURATION;
    if (recoilTimeRef.current > 0) {
        recoilTimeRef.current = Math.max(0, recoilTimeRef.current - delta);
        const t = 1 - recoilTimeRef.current / RECOIL_DURATION;
        innerGroupRef.current.position.x = Math.sin(t * Math.PI * 5) * 0.12 * (1 - t);
    }
});
```

外側 `<group position={vec}>` は位置制御用のまま維持し、内側 `<group ref={innerGroupRef}>` に mesh コンテンツを移して反動オフセットを適用する。

---

## 攻撃中の軌道旋回移動（ストレイフ）

導入: Issue #366

### 概要

攻撃射程内でユニットが静止せず、ターゲットを中心に軌道を描くよう旋回（ストレイフ）する引力をポテンシャルフィールドに追加する。

- **発動条件:** `current_action == "ATTACK"` かつ距離 ≤ `weapon.range × STRAFE_MIN_RANGE_RATIO`
- **格闘武器は除外:** 体当たり系武器（`is_melee=True`）ではゼロベクトルを返す
- **旋回方向:** ユニット UUID の16進数ハッシュで決定論的に固定（`uid_int % 2 == 0` なら +1、奇数なら -1）

### 新規定数（`constants.py`）

```python
# 軌道旋回（ストレイフ）定数 (Issue #366)
STRAFE_ATTRACTION_COEFF: float = 1.0   # ストレイフ引力係数
STRAFE_MIN_RANGE_RATIO: float = 0.8    # 射程のこの割合以内のとき発動（0.8 = 射程の80%以内）
```

### `_strafe_attraction()` メソッド（`movement.py`）

```python
def _strafe_attraction(self, unit: MobileSuit, target: MobileSuit) -> np.ndarray:
    """攻撃中の軌道旋回（ストレイフ）引力ベクトルを計算する (Issue #366)."""
    # 格闘武器はストレイフ不要
    weapon = unit.get_active_weapon()
    if weapon is None or getattr(weapon, "is_melee", False):
        return np.zeros(3)

    radial_vec = pos_unit - pos_target  # ターゲットからユニットへの方向（XZ 平面）
    # 射程の STRAFE_MIN_RANGE_RATIO 以内のときのみ発動
    if dist > float(weapon.range) * STRAFE_MIN_RANGE_RATIO:
        return np.zeros(3)

    # 上向きベクトルとのクロス積で接線ベクトル（XZ 平面の垂直方向）を計算
    up = np.array([0.0, 1.0, 0.0])
    tangent = np.cross(up, radial_vec / dist)

    # UUID ハッシュで旋回方向を固定
    uid_int = int(str(unit.id).replace("-", ""), 16)
    direction = 1 if uid_int % 2 == 0 else -1

    return STRAFE_ATTRACTION_COEFF * direction * tangent
```

### ポテンシャルフィールドへの組み込み

`_calculate_potential_field()` でフランキング引力（#8）の直後に追加：

```python
# 9. ストレイフ引力（攻撃中・射程内・非格闘武器）(Issue #366)
if current_action == "ATTACK" and target is not None:
    total_force += self._strafe_attraction(unit, target)
```

### ポテンシャルフィールド定数一覧（更新版）

| ソース | 種別 | 係数 | 条件 |
|--------|------|------|------|
| 攻撃対象の敵 | 間合いのばね | `2.0` | `ATTACK` かつターゲット選択済み（[交戦距離（間合い）の制御](#交戦距離間合いの制御) 参照） |
| 突入するターゲット | 強引力 | `3.0` | `BOOST_DASH` / `ENGAGE_MELEE` かつターゲット選択済み |
| MOVE 行動時の最近敵 | 引力（索敵済み・射程内なら間合いのばね） | `1.5` | `MOVE` |
| 攻撃範囲外の高脅威敵 | 斥力 | `1.5` | 脅威スコア > `0.5` かつ射程外 |
| 敵ユニット（最小間隔） | 強い斥力 | 最大 `10.0` | 距離 < `ENEMY_MIN_SEPARATION(10m)` |
| 味方ユニット | 斥力 | `0.8` | 距離 ≤ `ALLY_REPULSION_RADIUS(150m)` |
| マップ境界 | 斥力 | `3.0` | 境界からの距離 < `BOUNDARY_MARGIN(200m)` |
| 撤退ポイント | 引力 | `+5.0` | `RETREAT` かつ撤退ポイント設定済み |
| 障害物 | 斥力 | `4.0` | 障害物から `radius + OBSTACLE_MARGIN` 以内 |
| フランキング | 引力（接線） | `+1.5` | フランキングスキル + 確率発動 |
| **ストレイフ** | **引力（接線）** | **`+1.0`** | **`ATTACK` かつ距離 ≤ `weapon.range × 0.8` かつ非格闘武器** |
