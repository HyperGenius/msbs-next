# Battle History ダイジェスト仕様書

## 概要

Battle History 一覧（`/history`）は従来「ミッション名 / WIN-LOSE-DRAW / 日時」のみを機械的に列挙していた。
バトル終了時に一度だけ戦闘ログを集計し、ルールベースでタグ付け→テンプレートプールから一言ログを選択することで、
一覧を戦闘のダイジェスト（結果・撃破数・被弾状況・搭乗機体・一言ログ）として表示する（Issue #415）。

LLM等の外部呼び出しは行わない、完全ルールベースの実装。

---

## データフロー

```
main.py（ソロバトル実行, POST /api/battle 相当）
  └─ sim.step() ループ実行（steps_used をカウント）
  └─ 勝敗・kills 確定
  └─ compute_digest_stats(player, sim.logs, kills, win_loss, steps_used, max_steps)
        → DigestStats（被弾回数・最大一撃・回避回数 等の集計値）
  └─ build_digest(stats, avoid_text)
        → determine_tag(stats) でタグ判定
        → TEMPLATE_POOLS[tag] からランダム選出（直前の一言ログと同一なら除外）
  └─ BattleResult に digest_tag / digest_text 等を保存
```

集計・タグ判定・テンプレート選択はすべて `backend/app/engine/battle_digest.py` に実装されている。

HPは回復要素がない（`simulation.py`/`combat.py` に repair 処理なし）ため、バトル終了時の `player.current_hp` が
そのままバトル中の最低到達HPと一致する前提で `min_hp_percent` を計算している。

---

## `kills`（撃破数）は自機が撃破した数（Issue #471）

`BattleResult.kills` は「自機（そのプレイヤーのユニット）が撃破した敵機の数」であり、フィールド全体
（勝利チーム全体）の撃破数ではない。`backend/scripts/run_batch.py` のバッチ実行（デイリーバトルロイヤル等、
複数プレイヤーが同時に参加するルーム戦）では、以前は敵陣営全体の撃破数を1つだけ計算し、勝利したプレイヤー
全員に同じ値をコピーしていたため、実際には1機も撃破していない勝者にもチームメイトの戦果込みの数が表示される
不具合があった。

`app/engine/battle_digest.py` の `compute_unit_kills(logs, unit_id)` が、`sim.logs`/`simulator.logs` から
指定ユニット自身の撃破数を集計する共通ヘルパー。`DESTROYED` ログの `actor_id` は被撃破ユニット自身であり
撃破者の情報を持たないため、`_process_destruction`（`combat.py`）が撃破に至った `ATTACK`/`MELEE_COMBO` ログを
追加した直後に呼ばれる実装上の性質を利用し、「`DESTROYED` ログの直前のログが同一対象への
`ATTACK`/`MELEE_COMBO` であれば、そのログの `actor_id` を撃破者とみなす」というロジックで撃破者を特定している。

`main.py`（ソロミッション）・`run_batch.py`（バッチ、プレイヤーごとに個別集計）の両方の `BattleResult`
生成箇所がこの `compute_unit_kills()` を経由する。

---

## BattleResult の追加カラム

いずれも nullable。マイグレーション前の既存レコードは全カラム `NULL` のままで、バックフィルは行わない
（フロントエンドは `digest_text == null` の場合に旧表示へフォールバックする）。

| カラム | 型 | 説明 |
|---|---|---|
| `player_survived` | bool | 生還したか（撃墜されなかったか） |
| `min_hp_percent` | int | バトル中の最低到達HP割合 (%) |
| `damage_severity` | str | 被弾ランク: 無傷/軽微/中破/大破/撃墜 |
| `damage_taken_count` | int | 被弾回数（ATTACK/MELEE_COMBOで自機がtarget） |
| `max_hit_damage` | int | 自機が与えた一撃の最大ダメージ（絶対値） |
| `dodge_count` | int | 回避回数（MISSで自機がtarget） |
| `attacks_received_count` | int | 被攻撃回数（`damage_taken_count + dodge_count`） |
| `pilot_ms_name` | str | 搭乗機体名 |
| `digest_tag` | str | 判定されたダイジェストタグ |
| `digest_text` | str | 生成された一言ログ |

## マイグレーション

`backend/alembic/versions/v5w6x7y8z9a0_add_battle_digest_fields.py`（head: `u4v5w6x7y8z9` → `v5w6x7y8z9a0`）。

---

## タグ判定ルールと優先度

`determine_tag()` で判定。**WIN** の場合のみ以下の優先度リストを上から評価し、最初に該当した1つを採用する
（定数は `battle_digest.py` 冒頭に集約。閾値は初期見積もりであり、実プレイの分布を見て調整する前提）。

| 優先度 | タグ | 条件 | 定数 |
|---|---|---|---|
| 1 | 辛勝 | `min_hp_percent < 20` | `SHINSHOU_HP_THRESHOLD` |
| 2 | 完封 | `damage_taken_count == 0` | — |
| 3 | 殲滅 | `kills >= 5` | `ZENMETSU_KILLS_THRESHOLD` |
| 4 | 一撃必殺 | 自機の一撃で `damage / target_max_hp >= 0.4` | `ISSEKI_DAMAGE_RATIO_THRESHOLD` |
| 5 | 長期戦 | `steps_used / max_steps >= 0.7` | `CHOUKISEN_STEP_RATIO_THRESHOLD` |
| 6 | 回避特化 | `attacks_received_count >= 3` かつ `dodge_count / attacks_received_count >= 0.5` | `KAIHI_MIN_ATTACKS` / `KAIHI_DODGE_RATIO_THRESHOLD` |
| — | 通常 | 上記いずれにも該当しない場合のフォールバック | — |

**LOSE**: `kills >= 1` → 「力戦及ばず」、`kills == 0` → 「完敗」。
**DRAW**: 常に「痛み分け」。

---

## テンプレートプール

`battle_digest.py` の `TEMPLATE_POOLS: dict[str, list[str]]` にタグごと3〜5パターン定義。
プレースホルダーは `{ms_name}`（搭乗機体名）/`{min_hp}`（最低到達HP%）/`{kills}`（撃破数）/`{weapon_name}`（最頻出使用武器、無ければ「武装」）/`{max_hit_damage}`（最大一撃ダメージ）。

「直近未使用優先」は、同一ユーザーの直前の `BattleResult.digest_text` を1件だけ取得し（`user_id` があれば）、
同じ文言がプール内に複数候補ある場合はそれを除外してからランダム選出する軽量な実装（専用テーブルは持たない）。

---

## フロントエンド表示

`frontend/src/components/history/BattleList.tsx` の1行表示:

```
[ミッション名]                                    [WIN/LOSE/DRAW]
生還 / 撃破: 3機 / 搭乗機: Gelgoog
獲得Credits: 1,200 / 獲得Exp: 350
「敵ビームライフルの弾幕を掻い潜り、接近戦に持ち込んだ」
[日時]
```

`digest_text` が `null`（マイグレーション前の既存レコード）の場合は、ミッション名を主表示に戻す従来レイアウトにフォールバックする。

「被弾: 中破」等の被弾ラベルは一言ダイジェスト（`digest_text`）の内容と情報が重複するため削除した（辛勝タグ時の「HP最低」表示は維持）。代わりに `BattleResult.credits_gained` / `exp_gained` を要約行に追加し、獲得報酬が一覧から一目でわかるようにした（Issue #423）。

---

## 関連ファイル

| ファイル | 役割 |
|---|---|
| `backend/app/engine/battle_digest.py` | 集計・タグ判定・テンプレート選択のロジック本体 |
| `backend/app/models/models.py` | `BattleResult`/`BattleResultSummary` のカラム定義 |
| `backend/alembic/versions/v5w6x7y8z9a0_...py` | マイグレーション |
| `backend/main.py` | バトル終了時にダイジェストを計算し保存する呼び出し元 |
| `backend/tests/unit/test_battle_digest.py` | タグ判定・テンプレート生成の単体テスト |
| `frontend/src/types/battleCore.ts` | `BattleResult` 型への追加フィールド |
| `frontend/src/components/history/BattleList.tsx` | 一覧表示 |

---

## 出撃ビルドの診断に使う集計（Issue #797）

次の一手を示すための値を、戦闘終了時に `BattleResult.build_diagnosis_stats`（nullable の JSON 列）へ保存する。
保存するのは数値と種別だけで、文言は持たない。所見の選び方は #798、画面は #799 で作る。

集計は `backend/app/engine/build_diagnosis.py` の `compute_build_diagnosis_stats()` が行う。
`compute_result_summary_fields()` から呼ぶため、ソロミッション・バッチ・ローカルシミュレータで同じ項目が入る。

| キー | 内容 |
|---|---|
| `weapons` | 装備武器ごとの攻撃回数・命中数・最適距離、計算上の命中率と最適距離との差の平均。使わなかった武器も0回で入る |
| `blocked_attacks` | 撃てなかった理由ごとの `count`（続いた区間の数）と `steps`（ステップ数。1ステップは0.1秒） |
| `damage_taken` | ビーム・実弾・格闘ごとの被弾回数と、耐性を引いた後のダメージ |
| `resistances` | 自機のビーム・実弾の耐性 |
| `environment` | 自機の地形適性ランク、射撃の回数、射撃の命中率に掛かったミノフスキーと環境の倍率の平均 |

* 撃てなかった理由: `EN_SHORTAGE`（EN 不足）/ `OUT_OF_AMMO`（弾切れ）/ `COOLDOWN`（冷却待ち）/ `WEAPON_SWITCH`（武装切替中）/ `LOS_BLOCKED`（射線切れ）
* 同じ理由の待機が1秒より空いたら、別の区間として数える（`BLOCKED_ATTACK_GAP_SEC`）
* 最適距離との差は、正なら遠く、負なら近い。打ち消し合うため、差の大きさの平均（`avg_abs_distance_gap`）も持つ
* 格闘武器は、最適距離が既定値（300m）のままのことがある。このとき差は間合いの良し悪しを表さないため、所見には使わない
* 命中率は、ステップによる回避を含む最終値。LUK による完全回避は含まない（攻撃回数には数え、命中には数えない）
* コンボの追撃は攻撃回数・被弾回数に数えず、ダメージだけを足す。`weapon_accuracy_summary` はコンボも1回と数えるため、格闘武器の回数が違うことがある
* 1回も攻撃していない項目の平均は null

元の値は `BattleLog.diagnosis` にある。配信用ログには入れないため、ログの再生データは増えない。解析用ログには残る。
導入前の結果は null のままで、バックフィルしない（マイグレーション `s4a5b6c7d8e9`）。
