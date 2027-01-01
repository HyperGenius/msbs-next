# 戦果とデブリーフィング

[BattleViewer 仕様書の目次](../battle-viewer-feature.md)

## 部位別命中サマリー

導入: Issue #504

### 概要

Issue #501（部位別フィードバック導入）Phase 3。Phase 1（#502, 武器スロットの部位ロール化）と
Phase 2（#503, 命中後の部位判定）の結果を紐付け、バトルログへ出力・集計し、
自機視点の「どの部位に被弾したか」「どの武器スロットが命中させたか」を
バトル結果画面に表示する。改造判断（装甲を強化すべき部位、主力武器スロットの把握）に
使えるデータを提供する目的。

### バックエンド

- `BattleLog`（`backend/app/models/models.py`）に `weapon_slot_role`
  （`RIGHT_ARM`/`LEFT_ARM`/`RACK`）を追加。`hit_part` は Phase 2 で追加済み。
  いずれも Optional で、既存ログ（未設定）との後方互換性を保つ
- `combat.py` の `_process_hit`（ATTACK ログ）・`_process_melee_combo`
  （MELEE_COMBO ログ）で `weapon_slot_role` を設定する。武器選択は
  `Weapon` オブジェクトのみでスロットindexを持たないため、
  `app.engine.constants.get_weapon_slot_role_for_weapon()` で
  `actor.weapons` 内をIDから逆引きしてから `get_weapon_slot_role()` に渡す。
  格闘コンボの追撃は部位を再判定せず、起点となった `_process_hit` の
  `hit_part`/`weapon_slot_role` をそのまま引き継ぐ
- 部位別集計は `app/engine/part_hit_summary.py` の
  `compute_part_hit_summary(player, logs)` が担い、
  `{"taken": {部位名: {"hits", "damage"}}, "dealt": {武器スロットロール: {"hits", "damage"}}}`
  を返す。`app/services/battle_digest_service.py` の
  `compute_battle_digest_fields()`（`battle_digest.py` と同じ「書き込み時に
  1回だけ計算する」パターン）経由で呼ばれるため、`BattleResult` の
  生成箇所2箇所（`backend/main.py` / `backend/scripts/run_batch.py`）に
  個別実装を追加する必要はない
- `BattleResult`/`BattleResultSummary` に `part_hit_summary: dict | None`
  （JSON列）を追加。`GET /api/battles/{battle_id}` のレスポンスに含まれる
- バトルログのGCSオフロード（`battle_log_storage_service.py`）は
  `list[dict]` を素通しするだけのスキーマ非依存実装のため、
  新フィールド追加による変更は不要

### フロントエンド

- `BattleLog`（`frontend/src/types/battleCore.ts`）に `attack_sector`
  ・`hit_part`・`weapon_slot_role` を追加（`attack_sector`/`hit_part` は
  バックエンドには既存だったがフロントエンド型に未反映だったため本Issueで追加）
- `BattleResult` に `part_hit_summary?: PartHitSummary | null` を追加
- `frontend/src/hooks/usePartHitSummary.ts`: `battle.part_hit_summary`
  （バックエンド計算済み）を優先し、`null`（マイグレーション前の既存レコード）の
  場合はロード済みの `logs` からクライアント側で同じロジックを計算して
  フォールバック表示する
- `frontend/src/components/history/PartHitSummaryTable.tsx`:
  被弾部位別・命中武装別の集計テーブルを表示する。`BattleDetailModal.tsx`
  の「戦果」タブ（`BattleSummaryPanel`）に表示する

---

## 概要

従来フロントエンドに存在した「バトルログ」（`BattleLogViewer.tsx`、テキストの時系列ログ一覧）を廃止し、
ユーザー向けフィードバックをバトルビューア側の2要素に統一した。モックアップ:
https://claude.ai/artifact/RNmQeBem8BFxyuYDXhontS

```
BattleDetailModal
├── ModalHeader                        # 勝敗・バトル名・閉じるボタン（1行）
└── BattleReplayPanel
    ├── 「リプレイ」タブ（最初に開く）
    │   ├── BattleViewer               # 3D リプレイビューア（HPパネル拡張、後述）
    │   ├── ChapterTrack               # チャプタートラック（3Dビューア直下に常駐）
    │   └── TurnController             # タイムライン操作
    ├── 「戦果」タブ
    │   └── BattleSummaryPanel         # 戦果サマリー
    │       ├── 撃墜数 / EXP / CREDITS（stat card。報酬が無い /dev/sim では撃墜数だけ）
    │       ├── 戦利品
    │       ├── OperatorMessage        # オペレーターの総評（Issue #799）
    │       ├── 被攻撃回数 / 索敵成功（stat card）
    │       ├── 命中率（useWeaponAccuracySummary）
    │       └── PartHitSummaryTable（既存、Issue #504）
    └── 「デブリーフィング」タブ        # 所見の集計があるバトルだけ（Issue #799）
        └── DebriefingPanel            # オペレーターのひとことと、所見カード（最大3件）
```

---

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

「戦果」タブに表示する（Issue #793）。チャプタートラック/3D演出とは異なり、ここは「自身のカスタマイズの妥当性を
判断する」ための事後分析用途のため、ダメージ等の実数値をそのまま表示する方針とした（issue #521 コメント参照）。

- `usePartHitSummary`（既存、Issue #504）: 部位別の被弾/命中集計
- `useWeaponAccuracySummary`（新規）: 自機の武装ごとの命中率。`ATTACK`/`MELEE_COMBO`/`MISS` の件数から算出し、
  一度も使用しなかった装備武器（`battle.player_info.weapons`）も 0/0・`--%` 表示で一覧に含める。
  `log.weapon_name ?? "格闘"` というフォールバックがあるため、`MISS` ログに `weapon_name`/`weapon_id` が
  正しく記録されていることが前提になる（Issue #523: `combat.py` の `_process_miss()` が長らく
  `BattleLog` 生成時に `weapon_name`/`weapon_id` を渡しておらず、遠隔武器のMISSも全て「格闘」に
  誤集計されるバグがあった。`_process_hit()` 内の完全回避（LUK）分岐で発生する `action_type="MISS"`
  ログも同様に欠落していたため合わせて修正済み）
- `useDetectionSummary`（新規）: 自機が索敵に成功した敵機数（`DETECTION` ログの `target_id` をユニーク集計）/ 総敵機数。発砲の露見で見つけた敵も数える
- 撃墜数・被攻撃回数は `BattleResult.kills`/`attacks_received_count`（Issue #415 の戦闘ダイジェスト、書き込み時に
  1回だけ計算済みの非正規化カラム）をそのまま表示し、ログからの再計算はしない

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
  1つでも無ければ、従来どおりログの到着を待つ
* 表示内容は変えていない

### バックエンドとフロントの集計の一致

`backend/tests/fixtures/result_summary_parity.json` に、ログと期待値をまとめた。
`backend/tests/unit/test_result_summary.py` と `frontend/tests/unit/resultSummaryParity.test.ts` が同じファイルを読み、
同じ期待値になることを確かめる。どちらかの集計を変えるときは、このファイルも更新する。
フロントの CI は、このファイルの変更でも動く（`.github/workflows/frontend-ci.yaml` の paths-filter）。
