# 旋回・膠着・鍔迫り合い

[バトルエンジン仕様書の目次](../battle-engine-feature.md)

## 側面の敵への旋回と SNIPER の近距離行動

Issue #596（Epic #594「交戦距離の制御と膠着の解消」の Sub-Issue 2）。

### 背景

SNIPER 同士の 1 対 1 が、毎回 500 秒の時間切れ引き分けになっていた。原因は 2 つある。

1. MOVE 中の胴体が移動方向を向く。ファジィルール `arc_002` / `arc_003`（側面・背面の敵 → MOVE）は「旋回して正面に収める」意図だが、実際は敵の方へ旋回しない。密着した両機が互いの周りを回り続け、対目標角が FLANK のまま変わらない
2. SNIPER は近距離（`CLOSE`）の敵に MOVE しか選ばない（旧 `snp_rule_002` / `snp_rule_008`）。ATTACK のルールはすべて MID / FAR が条件。MOVE は最寄りの敵へ引き寄せられるため距離も開かず、敵を正面に捉えても撃たない

### 変更内容

**胴体の向き（`AiDecisionMixin._update_body_heading()`）**

| 行動 | 胴体の目標方向 |
|---|---|
| ATTACK / ENGAGE_MELEE（ターゲットあり） | ターゲット |
| MOVE（ターゲットが装備武器の最大射程内） | ターゲット（追加） |
| 上記以外 | `movement_heading_deg` |

射程外の敵へ移動しているときは、従来どおり移動方向を向く。全戦略に効く。

**胴体を向けるタイミング（`BattleSimulator.step()`）**

胴体向きの更新を、全ユニット分まとめて行動フェーズの前に行うのをやめた。各ユニットの行動の直前に、その時点の位置で向ける。

まとめて向けると、先に行動した敵の移動が反映されない。距離 5m 前後では敵が 1 ステップ（8m）で反対側へ抜ける。後から行動するユニットから見て射撃弧（30°）の外になり、撃てないまま時間切れになっていた。
MOVE 中も敵を向くようにしたことで、側面・背面からの命中で決着していた戦闘がこの膠着に陥りやすくなった（`test_los_obstacle.py::test_full_simulation_without_obstacles_unchanged` が 56% の確率で失敗した）。この変更で失敗は 0/300 回になった。

**SNIPER のルール（`sniper.json`）**

| ルール | 条件 | 出力 |
|---|---|---|
| `sniper_arc_004`（追加） | FRONTAL かつ HP HIGH かつ CLOSE | ATTACK |
| `sniper_arc_005`（追加） | FRONTAL かつ HP MEDIUM かつ CLOSE | ATTACK |
| `snp_rule_002`（削除） | CLOSE | MOVE |
| `snp_rule_008`（削除） | CLOSE かつ HP MEDIUM | MOVE |

近距離の敵は、正面なら撃ち、側面・背面なら `sniper_arc_002` / `sniper_arc_003` で旋回する。HP LOW のときは従来どおり RETREAT が勝つ。
DEFENSIVE / RETREAT の `arc_001`（FRONTAL かつ HIGH かつ CLOSE → ATTACK）と同じ形にそろえた。
SNIPER が近距離で距離を取る動きは、#598（交戦距離の制御）で扱う。

### 計測結果

`engagement_bench.py`（各 10 試行、シード 595〜604、`tactics.range` は BALANCED×BALANCED）。値は「変更前 → 変更後」。

| シナリオ | 戦略 | 戦闘時間 p50 | 時間切れ | A 勝率 |
|---|---|---|---|---|
| 格闘機同士（ガンダム vs グフ） | SNIPER | 500s → 44s | 100% → 0% | 0% → 90% |
| | DEFENSIVE | 500s → 50s | 90% → 0% | 0% → 90% |
| | AGGRESSIVE | 36s → 36s | 0% → 0% | 100% → 100% |
| | ASSAULT | 42s → 41s | 0% → 0% | 100% → 100% |
| ガンダム vs ザクII | SNIPER | 500s → 19s | 100% → 40% | 0% → 60% |
| | DEFENSIVE | 98s → 49s | 0% → 40% | 60% → 60% |
| | AGGRESSIVE | 261s → 14s | 50% → 0% | 50% → 100% |
| | ASSAULT | 73s → 13s | 20% → 0% | 80% → 100% |
| ゲルググ vs ガンダム | SNIPER | 500s → 70s | 100% → 0% | 0% → 20% |
| | DEFENSIVE | 382s → 84s | 40% → 0% | 0% → 0% |
| | AGGRESSIVE | 62s → 36s | 0% → 0% | 0% → 0% |
| | ASSAULT | 95s → 91s | 0% → 0% | 20% → 30% |
| グフ vs ガンダム | SNIPER | 500s → 52s | 100% → 0% | 0% → 0% |
| | DEFENSIVE | 500s → 62s | 90% → 0% | 10% → 0% |
| | AGGRESSIVE | 43s → 48s | 0% → 0% | 30% → 0% |
| | ASSAULT | 43s → 46s | 0% → 0% | 0% → 0% |

* 時間切れは 16 条件中 7 条件で減り、1 条件（ガンダム vs ザクII の DEFENSIVE）で増えた
* 後から行動するユニットも撃てるようになり、決着が早くなった（ガンダム vs ザクII の AGGRESSIVE 261s → 14s など）
* MOVE 中の機体も敵を向くため、攻撃セクタの FRONT 比率が上がった（例: ゲルググ vs ガンダムの DEFENSIVE で 60% → 97%）
* 残る時間切れ（ガンダム vs ザクII の SNIPER・DEFENSIVE 各 40%）は奇数シードだけで起きる。距離 1〜2m で両機が毎ステップすれ違い、互いが交互に背面へ回る。HP LOW のザクII は RETREAT（撤退ポイントがないため MOVE）を選び続ける。#598 の最小間隔で解消する見込み

### テスト

* `backend/tests/unit/test_phase_6_1_fire_arc.py`: MOVE 中の胴体が、射程内の敵には旋回し、射程外の敵では移動方向に追従する。後から行動するユニットが、先に動いた敵の移動後の位置へ向く
* `backend/tests/unit/test_sniper_close_range.py`: SNIPER の行動選択（近距離で正面 → ATTACK、側面 → MOVE、HP LOW → RETREAT）と、SNIPER 同士の 1 対 1 が時間切れにならないこと

---

## 膠着検知と仕切り直し（DISENGAGE）

Issue #599（Epic #594「交戦距離の制御と膠着の解消」の Sub-Issue 5）。

### 背景

行動判断がその瞬間の値だけで決まるため、外れ続ける格闘を同じように繰り返していた。
格闘機同士（ガンダム vs グフ）では、格闘ミスが 15〜33 秒続く戦闘があった。
攻撃が正面（セクタ倍率 ×0.35）に集中し、グフのヒートロッドは命中率 5〜15% 程度しかない。

そこで、ユニットごとに相手との「交戦記録」を持たせる。
記録から膠着度と優勢度を求めて行動判断の入力にし、互角の攻防が続いたら距離を取って攻撃方法を切り替える行動 DISENGAGE（仕切り直し）を追加した。

### 交戦記録（`backend/app/engine/engagement.py`）

記録の更新と膠着度・優勢度の計算は、エンジンの状態に依存しない独立モジュールにした（将来のマニューバ層へ移しやすくするため）。
記録は `unit_resources[unit_id]["engagement"]`（`EngagementRecord`）に置く。

| フィールド | 内容 |
|---|---|
| `opponent_id` | 相手のユニット ID |
| `started_at` | 交戦開始時刻（相手が `ENGAGEMENT_RECORD_RANGE` 以内に入った時刻） |
| `last_in_range_at` | 最後に `ENGAGEMENT_RECORD_RANGE` 以内にいた時刻 |
| `attacks` / `hits` | 自分の攻撃回数・命中数 |
| `attacked` / `attacked_hits` | 相手からの被攻撃回数・被命中数 |
| `damage_dealt` / `damage_taken` | 与えたダメージ・受けたダメージ |
| `last_hit_at` / `attacks_since_hit` | 自分の最後の命中時刻と、それ以降の攻撃回数 |

- **開始・継続・リセット**（`track_engagement()`）: 行動判断のたびに、現在のターゲットとの距離で更新する。ターゲットが変わったら記録を捨てる。`ENGAGEMENT_RECORD_RANGE` の外に `ENGAGEMENT_RECORD_RESET_SEC` いたら記録を捨てる
- **多対多**: 現在のターゲットとの記録だけを持つ。複数の相手を同時に記録すると、どの相手との膠着かを行動に結び付けにくいため
- **攻撃の記録**（`record_attack()`）: `CombatMixin._process_attack()` が命中・ミスの処理の後に `_record_attack_exchange()` を呼ぶ。攻撃側と防御側のうち、記録の相手が一致する側だけを更新する。ダメージは攻撃前後の HP の差で数える（格闘コンボと LUK の完全回避を含めるため）。命中はダメージが入った攻撃とする
- 攻撃のたびに、両機の `last_attack_exchange_at` も更新する（[撃たない膠着（撤退先の無い RETREAT と MOVE）](#撃たない膠着撤退先の無い-retreat-と-move)に使う）

### 膠着度・優勢度

**優勢度（-1〜1）**（`dominance()`）: `与ダメ ÷ 相手の最大 HP − 被ダメ ÷ 自分の最大 HP`。正なら優勢。

**膠着度（0〜1）**（`stalemate()`）: 次の 3 つのうち最も低い値（ファジィの AND と同じ min）。

| 要素 | 1 になる条件 |
|---|---|
| 攻撃回数 | 自分の最後の命中から `STALEMATE_FULL_ATTACKS`（3）回以上攻撃した |
| 経過時間 | 自分の最後の命中（無ければ交戦開始）から `STALEMATE_FULL_ELAPSED_SEC`（5s）以上たった |
| 互角さ | 優勢度の絶対値が `STALEMATE_DOMINANCE_EVEN`（0.15）以下。`STALEMATE_DOMINANCE_LIMIT`（0.3）で 0 |

攻撃回数と経過時間を「自分の最後の命中から」数えるのは、自分の攻め方が通じていないことを測るため。
交戦開始から数えると、序盤に一度当てただけで優勢度の差が残り、その後に外し続けても膠着と判定されなかった。
相手だけが当てている場合は、優勢度の低下として扱う。

どちらも行動判断のファジィ入力 `stalemate` / `dominance` として渡す（`AiDecisionMixin._compute_engagement_inputs()`）。
ルールとメンバーシップ関数は `fuzzy-engine.md` 6.5 節を参照。

### 行動判断（`AiDecisionMixin._decide_action()`）

活性化度が最も高い行動を選ぶ処理に、仕切り直しの状態管理を加えた。

1. 実行中の仕切り直しがあれば、終える条件を満たすまで DISENGAGE を続ける（最低継続時間）
2. 仕切り直しを始められないときは、活性化度から DISENGAGE を除いて選び直す
3. 既存の制約ガード（`_resolve_final_action()`）を適用する
4. DISENGAGE になったら仕切り直しを始める

**始められる条件**（`_can_start_disengage()`）

- RETREAT 戦略中でない（既存の撤退を優先する）
- 格闘武器を持っている。射撃武器しか持たない機体には切り替える攻撃方法が無く、仕切り直しが後退するだけになるため。計測では、ザクII（MG のみ）が格闘専用機から下がり続け、HP が減ると RETREAT（撤退ポイントが無いため MOVE）で間合いを保って逃げ切る戦闘が 400 秒を超えた
- 交戦記録がある
- 前の仕切り直しから `DISENGAGE_COOLDOWN_SEC` たっている
- ターゲットとの距離が目標距離より近い

**続ける条件**（`_should_continue_disengage()`）

- ターゲットとの距離が目標距離未満で、開始から `DISENGAGE_MAX_SEC` 未満
- RETREAT 戦略になった、または撤退ポイントがあって RETREAT が最も高い活性化度のときは終える
- ターゲットが変わった、索敵済みの敵がいなくなったときも終える

### 仕切り直しの実行

**開始**（`_start_disengage()`）

- 目標距離（`_disengage_target_distance()`）: 射撃武器の目標交戦距離（#598 の間合い）を `DISENGAGE_DISTANCE_MIN`〜`DISENGAGE_DISTANCE_MAX` に収める。射撃武器が無ければ下限
- 自分の交戦記録は捨てる。相手の記録は優勢度の累計だけ 0 に戻す（`restart_bout()`）。昔の命中による優勢が残ると、相手がいつまでも膠着とみなさないため。最後の命中からの数えは残す
- ブーストが使えれば使う（`MovementMixin._start_boost()`）。最大継続時間・EN 枯渇で止まり、仕切り直しを終えるときにも止める。後退中（[慣性モデル（物理制約）](movement.md#慣性モデル物理制約)）は始めず、ブースト中に後退へ入ったときも止める。仕切り直しは敵を向いたまま下がるので、ブーストは下がり始めるまでの短い間しか効かない
- `DISENGAGE` ログを記録する（[膠着検知と仕切り直し（DISENGAGE）](#膠着検知と仕切り直しdisengage)）

**移動**（`MovementMixin._disengage_force()`）: ターゲットから離れる向きを `DISENGAGE_LATERAL_ANGLE_DEG`（35°）横へ傾けた力（`DISENGAGE_REPULSION_COEFF`）。真後ろに下がると、追ってくる相手との距離が開かないため。左右はユニット ID で固定する（ストレイフと同じ `_unit_side_sign()`）。マップ境界の手前では境界へ向かう成分を消す（#598 の間合いと同じ `_suppress_boundary_approach()`）。

**胴体**: ターゲットを向いたまま下がる（`_update_body_heading()`）。背を向けると背面から撃たれるため。

**攻撃**（`ActionHandlerMixin._handle_disengage_action()`）: 射撃武器が射程内なら撃つ。格闘武器では攻撃しない。

**仕切り直しの後**（`_end_disengage()`）

- `DISENGAGE_RANGED_PREFERENCE_SEC` の間、射撃武器を優先する（`_prefers_ranged()`）。この間に命中させたら、その時点で終える
  - 武器選択（`_select_weapon_fuzzy()`）は、使える射撃武器があれば射撃武器だけから選ぶ
  - ENGAGE_MELEE は ATTACK にする
  - 持ち替えポリシー BALANCED は、格闘武器から射撃武器へ必ず持ち替える（候補が射撃武器だけになり、スコア差では判断できないため）。NEVER / RACK_ONLY / AGGRESSIVE の意味は変えない
  - 移動の基準武器（`_get_reference_weapon()`）は、射撃武器が再使用待ちの間も射撃武器のままにする。格闘武器を基準にすると、撃つたびに格闘の間合いへ詰めてしまうため
- 射撃武器を持たない機体は、この期間にターゲットの側面（胴体の向きに対して自機に近い側、`DISENGAGE_REENTRY_FLANK_OFFSET` 先）へ引き寄せられて再突入する（`_reentry_flank_attraction()`）

### 撃たない膠着（撤退先の無い RETREAT と MOVE）

#598 の後、射撃機同士の 1 対 1 で新しい膠着が見つかった（Issue コメント）。
両機の HP が下がり、DEFENSIVE の `def_rule_002`（HP LOW → RETREAT）で両機とも RETREAT を選ぶ。
撤退ポイントが無いと RETREAT は MOVE になり、MOVE は撃たないため、間合いを保って周回したまま時間切れになる。

`_resolve_final_action()` で、撤退先の無い RETREAT は次のように決める（`_is_idle_stalemate()`）。

- 武器の射程内に敵がいるのに、`IDLE_STALEMATE_SEC` 攻撃のやり取り（自分の攻撃・被攻撃）が無ければ ATTACK にする
- 一度そう判定したら、`IDLE_STALEMATE_ATTACK_SEC` は ATTACK を続ける。1 発撃つたびに判定が解けて撃たなくなるのを防ぐため
- それ以外は従来どおり MOVE

撤退ポイントが無い戦場での RETREAT 自体の見直しは、逃走度（#623）・逃走モード（#624）で扱う。

#601 で、同じ判定を MOVE にも使うようにした。FLEE（[戦術設定（tactics.range）とパイロット能力の反映](tactics.md#戦術設定tacticsrangeとパイロット能力の反映)）で射程ぎりぎりを保つと、DEFENSIVE のファジィ規則は 400m 以上を FAR とみなして MOVE を選ぶ。
両機とも撃たずに周回し、ゲルググ vs ガンダム（DEFENSIVE・FLEE×FLEE）が全戦時間切れになったため。

### ログ・セリフ・BattleViewer

**`DISENGAGE` ログ**（`BattleLog.action_type`）: 仕切り直しの開始時に 1 件記録する。

| フィールド | 内容 |
|---|---|
| `target_id` | 仕切り直した相手 |
| `message` | 例: 「[アムロ]のガンダムはグフとの攻防を互角と見て距離を取り、仕切り直す」（劣勢のときは「劣勢と見て」） |
| `chatter` | 性格ごとのセリフ（`BATTLE_CHATTER[...]["disengage"]`、例: 「互角か…一度引く！」）。他のセリフと同じく 30% の確率で付く |
| `details` | `reason`（`STALEMATE` / `DISADVANTAGE`）、`stalemate`、`dominance`、`target_distance`、交戦記録の攻撃・命中・被攻撃・被命中の回数 |

`AI_DECISION` ログのメッセージにも膠着度・優勢度を追加した。

**BattleViewer**（`battle-viewer-feature.md` 参照）: ログ一覧で太字の紫で表示する。3D シーンでは DISENGAGE の後 1.5 秒、機体の上に「↩ 仕切り直し」を出す。自機の仕切り直しはチャプタートラックにも出す。

### 定数（`backend/app/engine/constants.py`）

値はすべて暫定で、調整は総合バランス調整（#587）で行う。

| 定数 | 値 | 内容 |
|---|---|---|
| `ENGAGEMENT_RECORD_RANGE` | 250m | 交戦記録を始める距離 |
| `ENGAGEMENT_RECORD_RESET_SEC` | 5s | 記録の距離の外にこの時間いたら記録を捨てる |
| `STALEMATE_FULL_ATTACKS` | 3 | 膠着度が最大になる、自分の最後の命中からの攻撃回数 |
| `STALEMATE_FULL_ELAPSED_SEC` | 5s | 膠着度が最大になる、自分の最後の命中からの経過時間 |
| `STALEMATE_DOMINANCE_EVEN` / `STALEMATE_DOMINANCE_LIMIT` | 0.15 / 0.3 | 互角とみなす優勢度の幅と、膠着度を 0 にする優勢度 |
| `IDLE_STALEMATE_SEC` / `IDLE_STALEMATE_ATTACK_SEC` | 10s / 5s | 撃たない膠着とみなす時間と、その後 ATTACK を続ける時間 |
| `DISENGAGE_LATERAL_ANGLE_DEG` | 35° | 後退の向きを真後ろから横へずらす角度 |
| `DISENGAGE_REPULSION_COEFF` | 4.0 | 後退の力の係数 |
| `DISENGAGE_DISTANCE_MIN` / `DISENGAGE_DISTANCE_MAX` | 150m / 300m | 目標距離の下限・上限 |
| `DISENGAGE_MAX_SEC` | 3s | 仕切り直しの最大継続時間 |
| `DISENGAGE_RANGED_PREFERENCE_SEC` | 5s | 仕切り直しの後に射撃武器を優先する時間 |
| `DISENGAGE_COOLDOWN_SEC` | 5s | 次の仕切り直しを始められるまでの時間 |
| `DISENGAGE_REENTRY_FLANK_OFFSET` / `DISENGAGE_REENTRY_FLANK_COEFF` | 100m / 2.0 | 射撃武器の無い機体が再突入で目指す側面の位置と、引力の係数 |

### 計測結果

`engagement_bench.py`（各 10 試行、シード 595〜604、`tactics.range` は BALANCED×BALANCED）。値は「変更前（main）→ 変更後」。

| シナリオ | 戦略 | 格闘ミス最長 | 持ち替え/分 | 戦闘時間 p50 | 時間切れ | A 勝率 |
|---|---|---|---|---|---|---|
| 格闘機同士（ガンダム vs グフ） | AGGRESSIVE | 23.3s → 7.4s | 7.5 → 5.9 | 26s → 18s | 0% → 0% | 100% → 100% |
| | DEFENSIVE | 14.8s → 0.0s | 6.3 → 3.5 | 24s → 23s | 0% → 0% | 100% → 100% |
| | SNIPER | 33.0s → 13.3s | 0.6 → 2.5 | 40s → 28s | 0% → 0% | 100% → 100% |
| | ASSAULT | 14.3s → 25.8s | 8.8 → 8.3 | 27s → 23s | 0% → 0% | 100% → 100% |
| 格闘専用機 vs 射撃機（ガンダム[サーベル] vs ザクII） | AGGRESSIVE | 13.2s → 15.7s | - | 26s → 31s | 0% → 0% | 100% → 100% |
| | DEFENSIVE | 7.7s → 14.7s | - | 27s → 26s | 0% → 0% | 100% → 100% |
| | SNIPER | 8.8s → 10.6s | - | 34s → 35s | 0% → 0% | 100% → 100% |
| | ASSAULT | 6.6s → 6.6s | - | 21s → 22s | 0% → 0% | 100% → 100% |
| ゲルググ vs ガンダム | DEFENSIVE | - | - | 63s → 50s | 10% → 0% | 60% → 50% |

* 射撃機同士（ガンダム vs ザクII）は全指標が変わらない。射撃武器しか持たない機体は仕切り直さないため
* グフ vs ガンダム（射撃機）は、ASSAULT の戦闘時間 p50 が 23s → 24s になった以外は変わらない
* ゲルググ vs ガンダムは DEFENSIVE だけが変わった。時間切れ（10%）は、[撃たない膠着（撤退先の無い RETREAT と MOVE）](#撃たない膠着撤退先の無い-retreat-と-move)の対策で 0% になった
* 格闘機同士の 150m 未満の割合は、AGGRESSIVE・DEFENSIVE・ASSAULT で 46〜50% → 31〜42% に下がった（仕切り直しで距離を取る時間が増えたため）。SNIPER は 16% → 20%

**格闘ミス最長 8 秒以内（完了条件）について**: AGGRESSIVE（7.4s）と DEFENSIVE（0.0s）は達成した。SNIPER（13.3s）と ASSAULT（25.8s）は未達。

* 残る長い連続は、どちらも 1〜2 戦の外れ値。正面への攻撃（×0.35）では、サーベルでも約 30%、ヒートロッドは約 15%、ライフル・MG は 5〜25% しか当たらない。格闘ミスの連続は「その機体が何かを命中させる」まで途切れないため、射撃に切り替えても射撃も外し続けると、次の格闘ミスまでが 1 つの連続として数えられる
* 例: ASSAULT のシード 596 では、ガンダムが接近のたびにサーベルを 1 回外し、間のライフルも外し続けて 25.8s（格闘ミス 3 回）になった
* 主要な定数（攻撃回数 2〜3、経過時間 3〜5s、射撃優先 3〜8s、再使用までの時間 3〜5s）を 20 シードで振ったが、全戦略で 8 秒以内に収まる組み合わせは無く、最悪値は外れ値で入れ替わった。そのため Issue の例の値（3 回・5 秒・5 秒）のままにした
* 命中率の底上げ（正面のセクタ倍率など）は総合バランス調整（#587）で扱う

### テスト

* `backend/tests/unit/test_engagement_disengage.py`: 交戦記録の開始・継続・リセット、攻撃による更新、膠着度・優勢度の計算、ファジィ推論の DISENGAGE 選択（膠着・劣勢で選び、優勢では選ばない）、DISENGAGE の最低継続時間と終了条件・RETREAT の優先・再使用までの時間、射撃優先と持ち替え、射撃武器の無い機体の回り込み、後退の向き、撃たない膠着
* `frontend/tests/unit/battleChapters.test.ts` / `battleSnapshot.test.ts` / `logFormatter.test.ts`: 仕切り直しのチャプター・機体上の表示・ログの配色

---

## 鍔迫り合い（正面同士の同時格闘）

Issue #600（Epic #594 Sub-Issue 6）。正面同士で両機がほぼ同時に格闘したとき、通常の命中判定をせず「鍔迫り合い」として両機を押し離す。
斬り合いの後に間合いが生まれ、射撃への切り替えや[仕切り直し](#膠着検知と仕切り直しdisengage)につながる。

### 発生条件（`MeleeClashMixin._try_melee_clash()`、`backend/app/engine/melee_clash.py`）

行動フェーズは各ユニットを順に処理するため、同時攻撃は「先に行動した側」が検出する。
`CombatMixin._process_attack()` が格闘武器のリソースチェックを通した直後、命中判定の前に次をすべて確かめる。

| 条件 | 内容 |
|---|---|
| 自機の武器 | 格闘武器（`weapon_type == "MELEE"` または `is_melee`） |
| 相手のターゲット | 相手のステップ内のターゲット（`_select_target_fuzzy()` のキャッシュ）が自機 |
| 相手の格闘 | 相手が `MELEE_CLASH_WINDOW_SEC`（0.3 秒）以内に自機へ格闘を出す（`_pending_melee_weapon()`）。行動フェーズの武器の選び方に合わせ、ENGAGE_MELEE（`_melee_arrival_range()` 以内）は射程が最も長い格闘武器、ATTACK / HIT_AND_AWAY は手持ちの武器（`active_weapon_id`）で判定する。持ち替え中・撃破済み・撤退済み・射程外は除く |
| 向き | 互いの攻撃セクタ（`calculate_attack_sector()`）がどちらも FRONT |
| 再発までの時間 | どちらの機体も、前回の鍔迫り合いから `MELEE_CLASH_COOLDOWN_SEC`（8 秒）以上たっている |
| 確率 | 上をすべて満たしたとき `MELEE_CLASH_CHANCE`（30%）で発生する。毎回起きると単調になるため |

* 先に行動した側が両機の格闘をまとめて解決するので、「先に動いた側の攻撃で相手が撃破され、相手の攻撃が消える」という処理順の偏りが起きない
* 相手の攻撃が同じステップで先に通常どおり解決された場合、相手の格闘は再使用待ちに入っているため、後から行動する側は鍔迫り合いにしない
* 乱数（`random`）は条件がすべてそろったときだけ引く。条件を満たさない戦闘（射撃機同士など）の乱数列は変わらない
* 再発までの時間は、鍔迫り合いで両機の格闘の再使用待ちがそろい、次の格闘も「同時」になって続けて起きやすいために入れた（入れないと格闘専用機同士の ASSAULT で 9 回/分になった）

### 効果（`_resolve_melee_clash()`）

* 両機の格闘は攻撃したものとして再使用待ちに入る（`_consume_attack_resources()`）。ダメージ・格闘コンボ・斬った後のバックステップ（[ステップ](obstacle-and-step.md#ステップ)）は無い
* 押し離す間隔を `MELEE_CLASH_SEPARATION_MIN`〜`MELEE_CLASH_SEPARATION_MAX`（80〜120m）から一様に選び、押す力の比で両機に分ける（`push_shares()`）。押す力の弱い側が大きく飛ばされる。1 機の受け持ちは `MELEE_CLASH_PUSH_SHARE_MAX`（70%）まで
  * 押す力（`_clash_power()`）= 武器の威力 × 機体の格闘適性（`melee_aptitude`）×（1 + パイロットの MEL × `MELEE_CLASH_MEL_WEIGHT`）
* 両機の速度（`velocity_vec`）を 0 にする。突進の速度が残ると押し離しを打ち消すため
* 交戦記録（[交戦記録（backend/app/engine/engagement.py）](#交戦記録backendappengineengagementpy)）には、両機が互いに 1 回ずつ外した攻撃として残す（`_record_attack_exchange()` をダメージ 0 で 2 回）。攻撃回数と最後の命中からの攻撃回数が増え、膠着度（[膠着度・優勢度](#膠着度優勢度)）が上がる

### 押し離しの移動（慣性モデル）

押し離しは瞬間移動ではなく、機体自身の速度とは別の速度（`unit_resources[unit_id]["knockback"]`、`Knockback`）として持つ。

* `start_knockback()`: `MELEE_CLASH_KNOCKBACK_SEC`（0.8 秒）で速度が 0 になり、合計で受け持ちの距離だけ進む初速と減速度を決める
* `MovementMixin._apply_inertia()` が機体自身の速度による移動に、`_advance_knockback()` の移動量を足す。1 ステップの移動量は速度の平均で求めるので、合計は受け持ちの距離に一致する
* マップの外へ出る分は境界で止める。`_boundary_repulsion()` では押し戻せない速さのため
* 押し離されている間は、踏み込みもバックステップもしない（[ステップ](obstacle-and-step.md#ステップ)）。押し離しを打ち消さないため。ステップの途中で鍔迫り合いになったら、両機のステップを打ち切る

### ログ・セリフ・BattleViewer

**`MELEE_CLASH` ログ**（`BattleLog.action_type`）: 鍔迫り合いを解決した側（先に行動した側）を `actor_id` にして 1 件記録する。

| フィールド | 内容 |
|---|---|
| `target_id` | 相手 |
| `weapon_name` / `weapon_id` | 自機の格闘武器 |
| `damage` | 0 |
| `message` | 例: 「[アムロ]のガンダムの[Beam Saber]とグフの[Heat Rod]が鍔迫り合い！ グフが押し負けて弾き飛ばされる」。受け持ちの差が 1.2 倍以内なら「両機が弾かれて間合いが開く」 |
| `chatter` | 性格ごとのセリフ（`BATTLE_CHATTER[...]["clash"]`、例: 「押し切ってやる！」）。他のセリフと同じく 30% の確率で付く |
| `details` | `target_weapon_name` / `target_weapon_id`（相手の格闘武器）、`actor_push_m` / `target_push_m`（各機が押し離される距離） |

**BattleViewer**（`battle-viewer-feature.md` 参照）: 射線は出さず、両機の武器名と、両機の中間に火花と「鍔迫り合い！」を出す。自機が絡む鍔迫り合いはチャプタートラックと HUD ログにも出す。

### 定数（`backend/app/engine/constants.py`）

値はすべて暫定で、調整は総合バランス調整（#587）で行う。

| 定数 | 値 | 内容 |
|---|---|---|
| `MELEE_CLASH_WINDOW_SEC` | 0.3s | 相手の格闘がこの時間以内に出せるなら同時の攻撃とみなす |
| `MELEE_CLASH_CHANCE` | 0.3 | 条件がそろったときに鍔迫り合いになる確率 |
| `MELEE_CLASH_COOLDOWN_SEC` | 8s | 鍔迫り合いの後、両機が次の鍔迫り合いを起こさない時間 |
| `MELEE_CLASH_SEPARATION_MIN` / `MELEE_CLASH_SEPARATION_MAX` | 80m / 120m | 押し離しで広がる両機の間隔 |
| `MELEE_CLASH_KNOCKBACK_SEC` | 0.8s | 押し離しの速度が 0 になるまでの時間 |
| `MELEE_CLASH_PUSH_SHARE_MAX` | 0.7 | 押し負けた側が受け持つ間隔の割合の上限 |
| `MELEE_CLASH_MEL_WEIGHT` | 0.05 | 押す力に掛ける、MEL 1 あたりの増分 |

### 計測結果

`engagement_bench.py`（各 30 試行、シード 595〜624、`tactics.range` は BALANCED×BALANCED）。変更前は鍔迫り合いを無効にした同じコード。
「鍔迫り合い/分」は両機あわせた回数、「格闘比」は格闘の攻撃（命中判定した格闘 + 鍔迫り合い 1 回につき 2 回）のうち鍔迫り合いになった割合。

| シナリオ | 戦略 | 鍔迫り合い/分 | 格闘比 | 1 戦あたり | 戦闘時間 p50 | 150m 未満 | A 勝率 |
|---|---|---|---|---|---|---|---|
| 格闘専用機同士（ガンダム[サーベル] vs グフ[ヒートロッド]） | AGGRESSIVE | 2.7 | 6% | 1.0 回 | 19s → 22s | 83% → 75% | 100% → 100% |
| | DEFENSIVE | 1.6 | 4% | 0.6 回 | 21s → 21s | 82% → 78% | 100% → 100% |
| | SNIPER | 1.9 | 5% | 0.7 回 | 20s → 22s | 79% → 68% | 93% → 100% |
| | ASSAULT | 4.6 | 10% | 1.7 回 | 16s → 21s | 86% → 80% | 100% → 100% |
| 格闘機同士（ガンダム[サーベル+ライフル] vs グフ[ヒートロッド+MG]） | ASSAULT | 0.1 | 1% | 0.0 回 | 23s → 23s | 40% → 39% | 100% → 100% |

* 格闘機同士（射撃武器あり）は、AGGRESSIVE・DEFENSIVE・SNIPER で 1 回も起きなかった。#598・#599 の後は、グフがほぼザクマシンガンを構えて撃ち合うため、両機が同時に格闘を出す場面が少ない
* 格闘専用機同士でも 1 戦あたり 0.6〜1.7 回で、格闘の 4〜10% にとどまる。多すぎないと判断した
* 確率と再発までの時間は、確率 0.3 / 0.5 × 時間 5 / 8 / 10 秒で比べた。確率 0.5・時間なしでは ASSAULT で 9.1 回/分・戦闘時間 p50 16s → 28s になった
* 射撃武器だけの機体が絡むシナリオ（`ranged_*`、`melee_vs_ranged`、`melee_only_vs_ranged`）は、相手が格闘を出さないため乱数列も含めて変わらない
* `tactics.range` の MELEE×MELEE は BALANCED×BALANCED と同じ結果になった（`tactics.range` の反映は Sub-Issue 7）

### テスト

* `backend/tests/unit/test_melee_clash.py`: 発生条件（正面同士・時間差の範囲内／再使用待ち・移動中・持ち替え中・背後・ターゲット違い・射撃武器では起きない・確率に外れたら通常の命中判定・再発までの時間）、効果（ダメージなし・両機の再使用待ち・ログ・交戦記録）、押し離しの向きと距離（反対向き・弱い側が大きく飛ぶ・割合の上限・合計の移動量）、慣性モデルでの移動（少しずつ動く・マップ境界で止まる・ENGAGE_MELEE でバックステップしない・シミュレーションを進めると間隔が開く）
* `backend/tests/unit/test_engagement_bench.py`: 鍔迫り合いの回数と格闘比の集計
* `frontend/tests/unit/battleHitEffects.test.ts` / `battleChapters.test.ts` / `logFormatter.test.ts`: 鍔迫り合いの演出・HUD ログ・チャプター・ログの配色
