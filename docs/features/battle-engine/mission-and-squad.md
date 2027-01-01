# 作戦と小隊

[バトルエンジン仕様書の目次](../battle-engine-feature.md)

## 作戦目標

導入: Epic #682 Sub-Issue 1

戦闘の終了と結果を「作戦目標」が決める。殲滅以外の勝利条件（撤退支援 #686、バトルロイヤルの帰還 #617）を足すための土台で、この段階では挙動を変えない。

### インターフェース（`backend/app/engine/objectives.py`）

`BattleObjective` は次の 2 つに答える。DB を参照しない。

| メソッド | 答えること | 呼ぶ場所 |
|---|---|---|
| `is_complete(units, unit_resources)` | 戦闘を終えるか | 撃破後（`CombatMixin`）と撤退判定の後（`_retreat_check_phase()`）。`BattleSimulator._check_objective_complete()` 経由 |
| `evaluate(units, unit_resources, team_id)` | `team_id` のチームから見た結果 | 戦闘後。`BattleSimulator.evaluate_objective()` 経由 |

`evaluate()` は最大ステップ数で打ち切ったとき（`is_complete()` が偽のとき）にも呼ぶ。打ち切ったときの結果も目標が決める。

結果は `ObjectiveResult`:

| フィールド | 意味 |
|---|---|
| `status` | `ObjectiveStatus`（`SUCCESS` / `FAILURE` / `DRAW`） |
| `progress` / `required` | 達成度（例: 離脱させた友軍の数 / 必要数）。`required == 0` は達成度を数えない目標 |
| `is_success` | `status == SUCCESS` |

`BattleSimulator(..., objective=...)` で渡す。省略時は `AnnihilationObjective` を使う。

### 殲滅（`AnnihilationObjective`）

* 終了: 戦闘中（HP > 0 かつ `status == "ACTIVE"`）のユニットが残るチームが 1 つ以下になったら終える。`RETREATED` のユニットは戦闘中に数えない
* 結果: チームに HP の残る機体があれば成功、無ければ失敗。撤退した機体も生き残りに数える。打ち切ったときも同じ基準で、生き残った全チームが成功になる
* `DRAW` は使わない。ソロミッション（`main.py` の `simulate_battle`）の WIN / LOSE / DRAW 判定は、まだ作戦目標を使っていない

### 勝敗の判定

| 経路 | 判定 |
|---|---|
| `run_battle()`（`backend/app/services/battle_execution.py`） | `simulator.evaluate_objective(プレイヤー機のチーム)` を `BattleOutcome.objective_result` に入れ、`player_win` はその `is_success` |
| `_save_battle_results()`（`backend/scripts/run_batch.py`） | プレイヤー・NPC ごとに、自分のチームで `evaluate_objective()` を呼ぶ。デイリーバトルロイヤルは各プレイヤーが別チームなので、プレイヤーごとに結果が変わる |

`run_battle(..., objective=...)` で作戦目標を渡せる。撤退ポイント（`retreat_points`）とロール（`unit_assignments`）も渡せる。

作戦マスターの目標の種類（`Mission.objective`）から作戦目標を作るのは `build_objective()`。作戦ルームではプレイヤーと友軍が1チームになり、`_save_battle_results()` は戦闘に渡した機体のチームで評価する。詳細は [mission-rooms.md](../mission-rooms.md)。

撤退支援（`RetreatSupportObjective`、`RETREAT_SUPPORT`）は [retreat-support-mission.md](../retreat-support-mission.md)。`ObjectiveResult` には `total` / `lost` / `player_survived` を足した（殲滅では 0 / 0 / None のまま）。

### 挙動が変わらないことの確認

`run_battle()` を `main` と比べた（2 / 8 / 20 機 × シード 1〜3、`seed_battle_rngs()` とユニット ID・`PYTHONHASHSEED` を固定）。9 戦すべてで、ログのハッシュ・勝敗・撃墜数・ステップ数が一致した。`engine_ci_smoke.py` も 9 ラウンド完走した。

### テスト

* `backend/tests/unit/test_objectives.py`: 殲滅の終了判定（2 チーム戦闘中、1 チーム残り、撤退は戦闘中に数えない、全滅）、結果（生き残りで成功、全滅で失敗、撤退も生き残り、打ち切り時）、`BattleSimulator` の既定の目標・終了・評価
* `backend/tests/unit/test_battle_execution.py`: 作戦目標を省略したときと殲滅を渡したときで、同じシードのログが一致する。`objective_result` が入る

---

## ユニットのロールと小隊

導入: Epic #682 Sub-Issue 2

ユニットに「ロール」と「所属小隊」を割り当てる。ロールはチームの戦略モードより優先できる。撤退支援（#686）の友軍・敵小隊の陣形（#688）・支援のターゲット選択（#689）のための土台。この段階ではロールを持つユニットを生成しないので、既存の戦闘の挙動は変わらない。

### 割り当て（`backend/app/engine/unit_roles.py`）

`UnitAssignment(role, squad_id)` をユニット ID（str）ごとに `BattleSimulator(..., unit_assignments=...)` で渡す。含まれないユニットはロールも小隊も持たず、今と同じ振る舞いをする。

* ロールと小隊は戦闘ごとの割り当てなので、`MobileSuit` の列にはしない（マイグレーション不要）
* 引くときは `BattleSimulator.unit_role(unit)` / `BattleSimulator.squad_id(unit)`
* 小隊 ID は同じチームの中で組んで動く機体の組を表す。この段階では値を持つだけ

### ロールの値（`VALID_UNIT_ROLES`、`backend/app/engine/constants.py`）

| ロール | 振る舞い |
|---|---|
| `VANGUARD`（前衛） | 同じ小隊の後衛の位置取りの基準になる（[小隊の陣形](#小隊の陣形)）。自機の動きは変えない |
| `SUPPORT`（支援） | 同じ小隊の前衛の後方に位置取る（[小隊の陣形](#小隊の陣形)） |
| `SNIPER`（狙撃） | 同じ小隊の前衛の後方に位置取る（[小隊の陣形](#小隊の陣形)） |
| `COMMANDER`（指揮） | 値のみ |
| `WITHDRAW`（撤退） | [撤退ロール](#撤退ロール) |

ロールは戦略モード（`AGGRESSIVE` / `DEFENSIVE` / `SNIPER` / `ASSAULT` / `RETREAT`）や NPC の性格（`AGGRESSIVE` / `CAUTIOUS` / `SNIPER`）とは別の値。特にロールの `SNIPER` と戦略モードの `SNIPER`、ロールの `WITHDRAW` と戦略モードの `RETREAT` を混同しないこと。許容値に無いロールは `UnitAssignment` の生成時に `ValueError` になる。

### 撤退ロール

自チームが使える撤退ポイント（`team_id` が無いか自チームのもの）があるとき、撤退ロールのユニットは次のように動く。

| 場所 | 振る舞い |
|---|---|
| `BattleSimulator.__init__()` | `strategy_mode` を `RETREAT` にする |
| `_strategy_phase()` | チームの戦略が変わっても `strategy_mode` を書き換えない（`TeamStrategyController.apply()` に渡すユニットから外す） |
| `_ai_decision_phase()` | ファジィ推論をせず、敵の索敵の有無によらず `RETREAT` を選ぶ |
| `_update_body_heading()` | 射程内に敵がいれば敵を向く。いなければ移動方向を向く。撃ち返さない設定のときは常に移動方向を向く |
| `_action_phase()`（`_withdraw_action()`） | 射程内の敵には射撃武器で撃ち返す。敵へは寄らず、撤退ポイントへ移動する。格闘武器は使わない。武装の持ち替え中と、撃ち返さない設定のときは撃たない |
| `_retreat_check_phase()` | 撤退ポイントの半径に入ると、今と同じく `RETREATED` になり戦場から離れる |

* 撃ち返すために敵を向くと後退の移動になり（`FACING_SPEED_MODIFIER_BACK`）、撤退は遅くなる
* 撃ち返さない設定は `UnitAssignment.hold_fire`（作戦マスターの機体の `hold_fire`、Issue #711）。撤退ロールのときだけ効く。撃ち返すと敵の支援ロール（`SUPPORT` の加点、[支援ターゲット選択 SUPPORT / PROTECT](#支援ターゲット選択-support--protect)）が撤退機を狙うため、護衛に狙いを引きつけさせる作戦で使う
* 使える撤退ポイントが無い戦場では、ロールを無視する。チームの戦略モードの切り替えを受け、ファジィ推論で行動を決める
* `TeamMetrics`（生存率・平均 HP）には撤退ロールのユニットも数える

### 挙動が変わらないことの確認

ロールを持たないユニットだけの戦闘を `main` と比べた（撤退ポイントなしの 2 / 8 機、撤退ポイントありの 8 / 20 機。`seed_battle_rngs()` とユニット ID・`PYTHONHASHSEED` を固定）。4 戦すべてでログのハッシュが一致した。`engine_ci_smoke.py` も 9 ラウンド完走した。

### テスト

* `backend/tests/unit/test_unit_roles.py`: 許容値に無いロールの拒否、割り当ての引き当て、撤退ロールの開始時の戦略、撤退ポイントが無い・他チーム専用のときにロールを無視する、チームの戦略変更を受けない、索敵前でも `RETREAT` を選ぶ、チームが `AGGRESSIVE` のまま撤退ポイントで `RETREATED` になる、射程内の敵に撃ち返しつつ撤退ポイントへ向かう、撃ち返さない設定では撃たず敵を向かない、撃ち返さない設定は撤退ロールにだけ効く

---

## 小隊の陣形

導入: Epic #682 Sub-Issue 6

同じ小隊の支援（`SUPPORT`）・狙撃（`SNIPER`）ロールの機体（後衛）を、前衛（`VANGUARD`）の後方に位置取らせる。前衛が敵に詰め、後衛がその後ろから撃つ形を作る。実装は `backend/app/engine/formation.py` の `FormationMixin`。

### 陣形の力

`_calculate_potential_field()` に、後衛を「陣形の位置」へ引き寄せる力（`_formation_force()`）を足した。

陣形の位置（`_formation_anchor()`）:

* 基準の敵は、前衛に最も近い索敵済みの敵。索敵できていない敵は使わない
* 敵から見て前衛の向こう側に置く。敵からの距離は `max(前衛と敵の距離 + FORMATION_MIN_GAP, 後衛の目標交戦距離)`。目標交戦距離は武器の最適射程から決まる（[交戦距離（間合い）の制御](movement.md#交戦距離間合いの制御)）ので、狙撃は遠く、支援は中距離になる
* 索敵済みの敵がいなければ、前衛の胴体の向きの後方 `FORMATION_MIN_GAP` に置く
* 障害物（半径 + `OBSTACLE_MARGIN`）の外へ押し出し、`map_bounds` から `BOUNDARY_MARGIN` 内側に収める。`map_bounds` は収縮後の境界なので、収縮エリアの内側にも収まる

力の大きさは陣形の位置までの距離に比例し、`FORMATION_ANCHOR_SLACK` 以上離れると `FORMATION_ATTRACTION_COEFF` で一定になる。MOVE 中の最寄りの敵への引力（`CLOSEST_ENEMY_ATTRACTION_COEFF`）より強いので、後衛は前衛を追い越さない。

後衛が陣形の位置より敵に近いときは、敵へ向かう成分を消す。陣形の位置へ一直線に向かうと敵の近くを横切り、次の自衛の条件に掛かって行き来するため。成分を消すと、敵から距離を保ったまま敵の周りを回って移る。

### 陣形の力を出さないとき

次のときは力を 0 にし、今の振る舞いに戻す。

| 条件 | 理由 |
|---|---|
| 小隊が無い・ロールが後衛でない | 対象外 |
| 同じ小隊に戦闘中（HP > 0 かつ `status == "ACTIVE"`）の前衛がいない | 前衛が撃破・撤退したら今の振る舞いに戻す |
| 行動が `ATTACK` / `MOVE` 以外 | 撤退・ヒットアンドアウェイ・仕切り直しの動きを優先する |
| 逃走中（`unit_resources["fleeing"]`） | 後退と逃走の扱い（Epic #621）に合わせ、逃走を優先する |
| 目標交戦距離が無い（使える武器が無い） | 距離を決められない |
| 最も近い索敵済みの敵が、目標交戦距離 − 許容幅より近い | 敵に詰められたら、間合いのばねによる後退を優先する |
| 前衛と基準の敵が `FORMATION_VANGUARD_CONTACT_RANGE` 未満 | 格闘中の前衛は敵の周りを速く回るため、遠くの後衛は追いつけない。後衛は今の場所から間合いを保って撃つ |

前衛が複数いる小隊では、後衛は自機に最も近い前衛を基準にする。前衛が撃破されたら、残りの前衛で決め直す。

### 前衛の解決

小隊（チーム ID と小隊 ID の組）ごとの前衛は、1 ステップに 1 回だけ `_resolve_squad_vanguards()` で解決し、`BattleSimulator._squad_vanguards` に置く。`step()` の冒頭で `None` に戻す。同じステップの中で撃破された前衛は、使うときに HP と状態を見て外す。

前衛の振る舞いは変えない。後衛との距離が開いても足を緩めない。

### 定数（`backend/app/engine/constants.py`）

すべて暫定値で、調整は総合バランス調整（#587）で行う。

| 定数 | 値 | 意味 |
|---|---|---|
| `FORMATION_REAR_ROLES` | `SUPPORT` / `SNIPER` | 後衛のロール |
| `FORMATION_ATTRACTION_COEFF` | 3.0 | 陣形の位置への引力の最大値 |
| `FORMATION_ANCHOR_SLACK` | 150.0 | 引力が最大になる陣形の位置からの距離 (m) |
| `FORMATION_MIN_GAP` | 100.0 | 後衛が前衛の後方にあける最小の距離 (m) |
| `FORMATION_VANGUARD_CONTACT_RANGE` | 100.0 | 前衛と敵がこれより近いと、位置取りをやめる (m) |

ロールの値の定数（`UNIT_ROLE_VANGUARD` / `UNIT_ROLE_SUPPORT` / `UNIT_ROLE_SNIPER`）も足した。

### 撤退支援の追撃部隊

撤退支援（[retreat-support-mission.md](../retreat-support-mission.md)）の追撃部隊は、前衛 2 機と狙撃 2 機を別々の小隊にしていた。格闘機と狙撃機を 1 機ずつ組んだ 2 小隊（`pursuit-1` / `pursuit-2`）に変えた。本番への反映は `upsert_retreat_support_mission.py`。

### 計測

前衛 1 機（格闘、機動 1.5）・狙撃 1 機（射程 600、最適射程 500）の小隊と、格闘機 1 機の戦闘（障害物なし、2000m 四方）。狙撃機を前衛より敵に近い位置から始め、前衛が初めて敵に 100m 未満まで近づくまでの、索敵済みのステップを数えた。シード 1〜3、狙撃機の初期位置 2 通り。

| | 狙撃機が前衛より敵から遠いステップ | 狙撃機の発射数（600 ステップ） |
|---|---|---|
| 小隊なし | 30%（74 / 243） | 50〜51 |
| 小隊あり | 100%（130 / 130） | 49 |

* 小隊ありでは、狙撃機が前衛の後ろへ下がるため索敵が遅れ、数えたステップが少ない
* 前衛が格闘距離に入った後は、[陣形の力を出さないとき](#陣形の力を出さないとき) のとおり位置取りをやめる。そのあいだ狙撃機は目標交戦距離を保って撃つ

撤退支援ベンチ（`retreat_support_bench.py --rounds 30`、`PYTHONHASHSEED=0`）を、追撃部隊の小隊の組み替えの前後で比べた。組み替え前は後衛の小隊に前衛がいないので、陣形の力は出ない。

| 目標 | ビルド | 成功率（前 → 後） | 平均離脱数（前 → 後） | プレイヤー機の生存（前 → 後） |
|---|---|---|---|---|
| 撤退支援 | 殲滅向け | 97% → 87% | 2.37 → 2.17 | 53% → 47% |
| 撤退支援 | 中間 | 83% → 90% | 2.33 → 2.40 | 37% → 43% |
| 撤退支援 | 機動・索敵寄り | 83% → 87% | 2.03 → 2.20 | 23% → 27% |
| 殲滅戦 | 殲滅向け | 0% → 20% | - | 0% → 20% |

* 撤退支援の成功率は、殲滅向けが下がり、ほかの 2 つが上がった。30 ラウンドの差で、傾向を言える大きさではない。難易度の調整は #587 で行う
* 殲滅戦（中間・機動）は前後とも 0%

### 挙動が変わらないことの確認

小隊を持たないユニットだけの戦闘を `main` と比べた（撤退ポイントなしの 2 / 8 機、撤退ポイントありの 8 / 20 機 × シード 1〜3。`seed_battle_rngs()` とユニット ID・`PYTHONHASHSEED` を固定）。12 戦すべてで、ログのハッシュ・勝敗・撃墜数・ステップ数が一致した。`engine_ci_smoke.py` も 9 ラウンド完走した。

ローカルバトルシミュレータ（`local_sim run`）のロスターはロールと小隊を持てないため、再生での確認はしていない。

### テスト

* `backend/tests/unit/test_squad_formation.py`: 陣形の位置（前衛が近いと目標交戦距離・遠いと最小の距離・索敵前は胴体の向きの後方・前衛の接触中は無し・境界の内側・障害物の外）、後衛への力（前に出た後衛を下げる、敵へ向かう成分を消す、詰められたとき・逃走中・攻撃と移動以外・小隊に前衛がいないときは 0、前衛の撃破で同じステップのうちに止める、残った前衛で決め直す、小隊なしでは前衛を解決しない）、戦闘で狙撃機が前衛の後方を保って撃つ、撤退支援の追撃部隊の小隊の組み

---

## 支援ターゲット選択 SUPPORT / PROTECT

導入: Epic #682 Sub-Issue 7

味方を攻撃している敵を優先して狙う戦術 `priority`。狙撃機が前衛と交戦している敵を撃つ形や、撤退支援で護衛対象を狙う敵を撃つ形を作る。実装は `backend/app/engine/targeting.py` の `TargetingMixin`。

### 仕様

| priority | 優先する敵 |
|---|---|
| `SUPPORT` | 同じ小隊（小隊がなければ同じチーム）の味方を、直近に攻撃した敵 |
| `PROTECT` | 撤退ロール（`WITHDRAW`）の味方を、直近に攻撃した敵。撤退ロールの味方がいない戦場では `SUPPORT` と同じ |

* 候補は自チームが索敵済みの敵だけ。見えていない敵の攻撃は使わない
* 該当する敵がいなければ、通常の選び方（レガシー実装は `CLOSEST`、ファジィ推論はそのままのスコア）に戻る
* ファジィ推論では、推論したスコア（0〜1）に `PRIORITY_TARGET_SCORE_BONUS`（0.4）を足してから最大の敵を選ぶ。距離や HP の評価は残るので、遠すぎる敵が無条件に選ばれることはない

### 「誰が誰を狙っているか」の決め方

敵の内部状態（ターゲット選択の結果）は読まない。攻撃の記録だけを使う。`_record_attack_exchange()` が `unit_resources` に `last_attack_target_id` / `last_attack_target_at` を書き、`SUPPORT_THREAT_WINDOW_SEC`（5 秒）以内の攻撃を「味方を攻撃している」とみなす。バトルログに出る攻撃から分かる情報だけで決まるため、プレイヤーにも同じ判断ができる。

集計（攻撃した機体 → 攻撃された機体）は `_recent_attack_victims()` がステップごとに一度だけ行う（`_attack_victims_cache`）。ファジィのターゲット選択キャッシュ（Issue #454）は変えていない。攻撃の記録はステップ内で変わるが、集計はそのステップで最初に使われた時点の値を使い回す。

### NPC とプレイヤー

* `build_npc_tactics(personality, role)`: 支援・狙撃ロールの NPC は `priority` が `SUPPORT` になる
* 作戦の機体（`build_mission_unit()`）も、`SUPPORT` / `SNIPER` ロールなら `priority` が `SUPPORT` になる
* プレイヤーはガレージの TACTICS タブの選択肢から選べる。機体更新 API の検証（`TACTICS_PRIORITIES`）にも追加した
* バトルログには「〇〇は味方を援護するため、味方を攻撃している△△をターゲットに切り替えた」と出る（護衛は「護衛対象を守る」）

### 値と今後

`SUPPORT_THREAT_WINDOW_SEC` と `PRIORITY_TARGET_SCORE_BONUS` は暫定値。総合バランス調整は #587 で行う。射撃武器の射程と、遠くから狙撃して敵の足を止める撤退支援の成立しやすさは、この変更では調整していない。

### テスト・計測

* `backend/tests/unit/test_support_targeting.py`: 小隊の前衛を攻撃する敵を優先（レガシー・ファジィ）、`CLOSEST` は影響を受けない、該当なしで元に戻る、古い攻撃は無視、未索敵の敵は候補外、別小隊の味方は対象外、`PROTECT` が撤退ロールを優先・いなければ `SUPPORT` と同じ、バトルログの文言、NPC の戦術、API 検証
* `engine_ci_smoke.py`: 9 ラウンド完走
* `sim_scale_bench.py --sizes 50 --steps 50`: 変更前後とも 0.0506 s/step

---

## 射撃の制圧

導入: Issue #716

射撃（`is_melee=false` の武器）で狙われた機体に「制圧値」をためる。たまった分だけ最高速度を下げ、遠くからの射撃で敵の前進を鈍らせる。実装は `backend/app/engine/suppression.py` の `SuppressionMixin`。

### 仕様

* 射撃 1 発ごとに、狙われた機体へ `SUPPRESSION_PER_COOLDOWN_SEC × max(cooldown_sec, 0.1)` を足す。命中なら `SUPPRESSION_HIT_MULTIPLIER` 倍。1 発の量を再使用待ちに比例させるため、連射武器も単発武器も 1 秒あたりの量は同じになる
* 格闘では制圧しない
* 制圧値は `SUPPRESSION_MAX_VALUE` で止まる。毎ステップ `exp(-SUPPRESSION_DECAY_RATE × dt)` 倍に減り、0.5 未満になると 0 にする
* 最高速度（`_apply_inertia` の `effective_max_speed`。地形・向き・ブーストを掛けた後）に `1 - SUPPRESSION_MAX_SPEED_PENALTY × 制圧値 / 上限` を掛ける。ブースト中も下がる
* `SUPPRESSION_ADVANCE_ONLY` が真（既定）なら、後退・逃走中は減速しない。後退・逃走とみなすのは次のどれかに当てはまるとき
  * 行動が `RETREAT` / `DISENGAGE` / `HIT_AND_AWAY`
  * 逃走中（`fleeing`）
  * 機体の向きと逆向きに動いている（`is_backpedaling`）
* 命中率は下げない。命中補正の足し方（加算か乗算か）は総合バランス調整（#587）で決めるため、ここでは入れていない
* パイロットの耐性（TOU など）は入れていない

### 有効にする範囲

作戦の戦闘でだけ有効にする。`build_mission_battle()` が `MissionBattleSetup.suppression` に `SuppressionConfig()` を入れ、`run_battle(suppression=...)` → `BattleSimulator(suppression=...)` に渡す。`BattleSimulator` の既定は `None`（制圧なし）。毎日のバトルロイヤル（`main.py`）と、`main.py` の旧来の 1 人用の戦闘は変えていない。

計測ツールでは `--suppression` で係数を変えられる（`scripts/simulation/suppression_args.py`）。`off` / `on` / `penalty=0.3,decay=0.5,dirs=all` のように書く。`retreat_support_bench.py` の既定は `on`、`engagement_bench.py` の既定は `off`。

### 定数（`constants.py`）

すべて暫定値。総合バランス調整は #587 で行う。

| 定数 | 値 | 意味 |
|---|---|---|
| `SUPPRESSION_PER_COOLDOWN_SEC` | 20.0 | 再使用待ち 1 秒あたりの制圧量（外れ） |
| `SUPPRESSION_HIT_MULTIPLIER` | 2.0 | 命中したときの倍率 |
| `SUPPRESSION_MIN_COOLDOWN_SEC` | 0.1 | 再使用待ちの下限。再使用待ち 0 の武器でも制圧する |
| `SUPPRESSION_MAX_VALUE` | 100.0 | 制圧値の上限 |
| `SUPPRESSION_DECAY_RATE` | 0.3 | 1 秒あたりの減衰率（約 2.3 秒で半分） |
| `SUPPRESSION_MAX_SPEED_PENALTY` | 0.5 | 上限のときの最高速度の低下（50%） |
| `SUPPRESSION_ADVANCE_ONLY` | True | 後退・逃走中は減速しない |
| `SUPPRESSION_SPARED_ACTIONS` | RETREAT, DISENGAGE, HIT_AND_AWAY | 後退とみなす行動 |
| `SUPPRESSION_LOG_ENTER_VALUE` / `SUPPRESSION_LOG_EXIT_VALUE` | 30 / 15 | `SUPPRESSED` / `SUPPRESSION_END` を出すしきい値 |

### ログ

* ATTACK / MISS の `details.target_suppression`: その射撃の後の、相手の制圧値
* `SUPPRESSED`: 制圧値が 30 以上になった。`actor_id` は制圧された機体、`target_id` は撃った機体。`details` に `suppression`（値）と `speed_multiplier`（最高速度の倍率）
* `SUPPRESSION_END`: 15 未満に戻った。開始と終了のしきい値を分け、境目で何度も出ないようにしている

詳細は [battle-log-feature.md](../battle-log-feature.md#射撃の制圧の記録issue-716)。バトルビューアでの表示は [射撃の制圧の表示](../battle-viewer/feedback.md#射撃の制圧suppressedの表示)。

### 計測

#### 撤退支援・殲滅戦（`retreat_support_bench.py --rounds 120`）

護衛ビルド（`escort`: 射程 600、`PROTECT`）を足した 4 ビルドで計測した。撤退支援の成功率は次のとおり。

| 係数 | annihilator | balanced | mobile | escort |
|---|---|---|---|---|
| off | 87% | 88% | 87% | 84% |
| on（既定） | 88% | 86% | 89% | 86% |
| dirs=all | 87% | 87% | 86% | 87% |
| penalty=0.3 | 87% | 86% | 88% | 85% |
| penalty=0.7 | 88% | 89% | 87% | 87% |
| per_shot=10 | 88% | 86% | 87% | 86% |
| per_shot=40 | 85% | 88% | 89% | 86% |

* どの係数でも、成功率・平均撤退数・撤退機の損失は誤差（120 戦で ±3pt 程度）の範囲でしか変わらなかった。**制圧で機動・護衛ビルドの成功率が上がる結果は出ていない**
* 原因: 撤退機の被害はすべて敵の狙撃機（`SNIPER`）のロングライフルによるもので、撃墜は開始から平均 2.6 秒で起きていた（escort ビルド・60 戦。off: 56 機、on: 53 機）。追ってくる格闘機を遅くしても、撤退機の損失は減らない。成功率を上げるには、狙撃機の初期配置や射程など撤退支援の作戦側の調整が要る（#587）
* 殲滅戦の勝率: off では annihilator 6% / ほか 0〜1%、on では annihilator 9% / balanced 7% / ほか 0〜1%。殲滅向けビルドの優位は変わらない
* 小隊戦（殲滅戦の小隊ロール別、120 戦）: 前衛（格闘）の生存率は off → on で annihilator 92% → 87%、balanced 95% → 95%、mobile 100% → 98%。撃墜数も大きくは変わらず、格闘機が一方的に不利になる結果は出ていない

最初は「撃ってきた機体へ近づくときだけ減速」にしていた。この形では、撤退機を追う格闘機を護衛が横から撃っても減速せず、成功率も off と同じだった（off 86/86/89%、on 83/86/88%）。そのため、後退・逃走以外のすべての移動で減速する形に変えた。

#### 1 対 1（`engagement_bench.py --master-dir tests/fixtures/master --rounds 30`、off と on の比較）

* 勝率はどのシナリオ・戦術でも変わらない（fixture の組は勝敗が一方的なため。例外は `ranged_gelgoog_gundam` の DEFENSIVE で 20% → 13%）
* `melee_only_vs_ranged`（格闘専用機が射撃機へ寄る）: 初格闘 p50 が 8.4〜9.8 秒から 9.3〜12.9 秒に遅れ、<150m の割合が 7〜15pt 下がった。勝率は 100% のまま
* `melee_vs_ranged`（引き撃ち）: 距離 p50 の差は −5〜+1m で、引き撃ちが強くなりすぎる結果は出ていない
* `melee_duel` / `melee_only_duel`: ほぼ変わらない

### 変わらないことの確認

* バトルロイヤル: 2 / 8 / 20 機 × 撤退ポイントあり・なし × 3 シードの 18 戦で、`main` とバトルログのハッシュが一致した
* `engine_ci_smoke.py`: 9 ラウンド完走

### テスト

* `backend/tests/unit/test_suppression.py`: 1 発の量（再使用待ちに比例、命中倍率、下限）、上限、減衰、速度の倍率、後退・逃走の判定、射撃で命中・外れともにたまる、格闘ではたまらない、無効なら何も変えない、`SUPPRESSED` / `SUPPRESSION_END` のログ、前進は減速・後退は減速しない・`dirs=all` なら後退も減速、ブースト中も減速、作戦の戦闘で有効になる
* `frontend/tests/unit/battleSnapshot.test.ts`: スナップショットの `isSuppressed`

### 今後の候補

* 命中率の低下（#587 で命中補正の足し方を決めてから）
* パイロットの耐性（TOU）
* 武器ごとの制圧量（武器マスターに `suppression` を持たせる）
* 撤退支援で制圧が効く形にする作戦側の調整（狙撃機の配置・射程）
