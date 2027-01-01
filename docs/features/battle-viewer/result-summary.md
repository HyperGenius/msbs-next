# 戦果とデブリーフィング

[BattleViewer 仕様書の目次](../battle-viewer-feature.md)

## 詳細モーダルの構成

導入: Issue #793

- 戦域名とミノフスキー濃度は、ビューア右上のラベルにだけ出す。ヘッダーには出さない。バトルの日時も出さない。
- 「リプレイ」以外のタブを開くと再生を一時停止する。「リプレイ」に戻ると、同じ再生位置とカメラのまま止まっている。自動では再開しない。
- 「リプレイ」以外のタブの間も `BattleViewer` は外さず、透明にして `inert` で操作を止める。`display: none` では 3D の描画領域が 0 になり、
  `visibility` では自分で `visibility` を指定する `CommEffect` が残るため。
  モーダルの高さもリプレイに合わせたまま変わらず、収まらない内容はタブの中でスクロールする。
- `/dev/sim` も `BattleReplayPanel` を使うため、同じタブになる。

---

## デブリーフィングとオペレーター

導入: Issue #799

オペレーターが、出撃ビルドの所見と次の一手を伝える。所見は API の `build_findings`
（[battle-history-digest.md](../battle-history-digest.md#出撃ビルドの所見issue-798)）で、種別と数値だけを持つ。セリフは画面側で作る。

| `build_findings` | 表示 |
|---|---|
| 1〜3件 | ひとことと所見カード。カードは見出し（「伸びしろ」か「持ち味」）・セリフ・根拠の数値を持つ |
| 空配列 | 気になる点が無いことを伝えるひとことだけ |
| null（集計を始める前のバトル） | デブリーフィングのタブと、戦果タブの総評を出さない |

| ファイル | 役割 |
|---|---|
| `frontend/src/types/operator.ts` | 定義の型と、セリフごとに使える差し込み欄（`LINE_PLACEHOLDERS`） |
| `frontend/src/data/operators.ts` | オペレーターの定義。今は全員共通の `MINA_CRAWFORD`（ミナ・クロフォード）だけ |
| `frontend/src/hooks/useOperator.ts` | どのオペレーターを使うかを決める唯一の場所 |
| `frontend/src/utils/operatorReport.ts` | 所見と勝敗から、セリフと根拠の文を作る |
| `frontend/src/components/operator/OperatorMessage.tsx`・`history/DebriefingPanel.tsx` | 表示。定義を受け取るだけで、特定のオペレーターを知らない |

- **定義は JSON にできる値だけで書く。** 後から DB と Admin Tool に移せるようにするため。アイコンも SVG のパスの文字列で持つ
- **オペレーターを足す:** `data/operators.ts` に定義を足し、`useOperator()` で選ぶ。セリフが足りないと型エラーになる。上半身の絵は [scene.md](../scene.md) を参照
- **セリフの種類を足す:** `LINE_PLACEHOLDERS` にキーと差し込み欄を足し、`operatorReport.ts` で選ぶ
- 差し込み欄は `{distance_m}` の形で書く。決めた欄だけを使っていることは `tests/unit/operatorReport.test.ts` で確かめる
- 根拠の文はオペレーターによらず同じ
- セリフは丁寧に、断定せず提案する。負けたときも責めない。見出しに「改善」は使わない
- 見た目は Storybook の `History/DebriefingPanel` で確かめる

---

## 戦果サマリー（`BattleSummaryPanel.tsx`）

「戦果」タブに表示する（Issue #793）。機体のカスタマイズが合っていたかを見直すための画面なので、ダメージなどの数値をそのまま出す。

| 表示 | 元の値 |
|---|---|
| 撃墜数・被攻撃回数 | `BattleResult.kills`・`attacks_received_count`（[戦闘ダイジェスト](../battle-history-digest.md)） |
| 命中率 | `useWeaponAccuracySummary`。武装ごとの `ATTACK` / `MELEE_COMBO` / `MISS` の件数から出す。使わなかった武器も `--%` で並べる |
| 索敵成功 | `useDetectionSummary`。自機が見つけた敵の数 / 敵の総数。発砲の露見で見つけた敵も数える |
| 部位別の被弾・命中 | `usePartHitSummary`（[部位別命中サマリー](#部位別命中サマリー)） |

命中率は、武器名の無いログを「格闘」に数える。`MISS` ログを作る処理を足すときは、`weapon_name` と `weapon_id` を必ず渡す。渡し忘れると、射撃の外れが格闘に混ざる（Issue #523）。

---

## 部位別命中サマリー

導入: Issue #504

どの部位に被弾し、どの武器スロットが命中させたかを集計する。装甲を強化する部位や、主力の武器を見極めるのに使う。

- ログの `hit_part`（被弾部位）と `weapon_slot_role`（`RIGHT_ARM` / `LEFT_ARM` / `RACK`）から集計する
- `Weapon` はスロットの番号を持たないので、`get_weapon_slot_role_for_weapon()` が武器の ID から引く。格闘コンボの追撃は部位を判定し直さず、起点の攻撃の値を引き継ぐ
- 画面では `PartHitSummaryTable.tsx` が、被弾部位別と命中武装別の表を出す

---

## 戦果サマリーの書き込み時集計

導入: Issue #633

被弾部位・武器ごとの命中率・索敵の集計は、`BattleResult` の生成時に1回だけ計算して保存する。
結果画面はログのダウンロードを待たずにサマリーを表示する（モバイル・低速回線向け）。
配信用ログから集計にしか使わない項目を削る準備でもある（Epic #631）。

### 保存する項目

| カラム（`battle_results`） | 形 | 集計関数 |
|---|---|---|
| `part_hit_summary` | `{"taken": {部位: {"hits", "damage"}}, "dealt": {スロット: {"hits", "damage"}}}` | `compute_part_hit_summary()`（Issue #504 で保存済み） |
| `weapon_accuracy_summary` | `[{"weapon_name", "hits", "attempts"}, ...]`（試行数の多い順。同数は装備順・ログに出た順） | `compute_weapon_accuracy_summary()` |
| `detection_summary` | `{"captured": 捕捉した敵機数, "total": enemies_info の件数}` | `compute_detection_summary()` |

* 3つとも nullable の JSON 列。既存の行はバックフィルしない（マイグレーション `n8b9c0d1e2f3`）
* 集計は `backend/app/engine/result_summary.py` の `compute_result_summary_fields(player, logs, enemy_count)` にまとめた。
  DB を使わないため、ローカルシミュレータ（`scripts/simulation/local_sim/run.py`）からも呼ぶ
* 本番の2つの生成箇所（`main.py` の `simulate_battle`・`run_batch.py` の `_save_battle_results`）は
  `compute_battle_digest_fields(..., enemy_count=...)` 経由で呼ぶ。`enemy_count` は `enemies_info` の件数を渡す
* `BattleResultSummary` に載せるため、`GET /api/battles`・`/api/battles/unread`・`/api/battles/{battle_id}` が返す
* 命中率（`hits / attempts`）は保存せず、表示時に計算する

### フロントエンドの表示

* `usePartHitSummary`・`useWeaponAccuracySummary`・`useDetectionSummary` は、`battle` の保存値を優先する。
  保存値が無い項目だけ、ロード済みの `logs` から計算する（既存の結果の表示は変わらない）
* `BattleReplayPanel` は3つとも保存済みなら、ログの読み込み中でも `BattleSummaryPanel` を表示する。
  1つでも無ければ、ログの到着を待つ

### バックエンドとフロントの集計の一致

`backend/tests/fixtures/result_summary_parity.json` に、ログと期待値をまとめた。
`backend/tests/unit/test_result_summary.py` と `frontend/tests/unit/resultSummaryParity.test.ts` が同じファイルを読み、
同じ期待値になることを確かめる。どちらかの集計を変えるときは、このファイルも更新する。
フロントの CI は、このファイルの変更でも動く（`.github/workflows/frontend-ci.yaml` の paths-filter）。
