# CLAUDE.md

このファイルは、Claude Code がこのリポジトリの `backend` ディレクトリで作業する際の規約をまとめたものです。

書くのは「知らないと間違える規約」だけにすること。経緯、計測の結果、仕組みの説明は `docs/` に書き、ここからリンクする。

## バックエンドの構造

```
backend/
├── main.py                 ← FastAPI の入口。即時シミュレーションと戦闘ログの配信
├── app/
│   ├── core/               ← 認証・マスターデータの読み込み・スキル・ランク
│   ├── engine/             ← バトルエンジン（DB を使わない）
│   │   ├── simulation.py   ← BattleSimulator 本体。索敵・AI・移動・攻撃は Mixin に分かれる
│   │   ├── calculator.py   ← PilotStats と、命中・ダメージの計算
│   │   └── constants.py    ← 戦闘の定数
│   ├── models/models.py    ← SQLModel の全テーブル定義
│   ├── routers/            ← API エンドポイント
│   └── services/           ← ビジネスロジック
├── alembic/versions/       ← DB マイグレーション
├── data/
│   ├── fuzzy_rules/        ← AI のファジィルール（JSON）
│   └── master/             ← backgrounds.json・thresholds.json
├── scripts/
│   ├── run_batch.py        ← 定期バトルのバッチ
│   ├── local_batch/        ← バッチを手元で定期実行する設定
│   ├── maintenance/        ← DB の修正・同期
│   ├── seed/               ← 初期データの投入
│   ├── simulation/         ← バランスと処理時間の計測
│   └── verify/             ← 動作と実データの確認
└── tests/
    ├── fixtures/master/    ← テスト専用のマスターデータ（本番の値とは一致させない）
    ├── unit/               ← 単体テスト
    └── integration/        ← バッチなどの統合テスト
```

## パイロットステータス

ステータスは `sht`（射撃）・`mel`（格闘）・`intel`（直感）・`ref`（反応）・`tou`（耐久）・`luk`（幸運）の 6 つ。定義は `app/engine/calculator.py` の `PilotStats`。

- **`dex` は廃止済み。** 新しいコードで使わない
- `calculate_hit_chance()` の引数 `attacker_dex` は、名前だけが残っている。射撃武器なら `sht`、格闘武器なら `mel` を渡す
- `calculate_damage_variance()` の引数 `defender_dex` には `0` を渡す

## `backgrounds.json` は 2 か所を同期する

`backend/data/master/backgrounds.json`（API が読む）と `frontend/src/data/backgrounds.json`（オンボーディング画面が読む）は、必ず両方を直すこと。

## マスターデータの正本は DB

機体・武器・エースパイロット・技術・環境タイプ・戦域（と付随する設計図マスター）の正本は DB（`master_*` テーブル・`ace_pilots`）である。
**値を変えるときは、管理画面か `scripts/maintenance/` のスクリプトで DB を直すこと。** JSON を直しても本番には反映されない
（かつて `data/master/` にあった JSON だけを直し、本番が古いままになった。Issue #576・#659）。

- `tests/fixtures/master/` はテスト専用の固定データで、本番の値とは一致させない。テストの期待値はこの値に依存する
- 本番の値が必要なら `scripts/maintenance/export_master_data.py` で書き出す（本番 DB を読み取り専用で読む）。書き出したデータは Git に入れない
- 新しい環境は「書き出す → `scripts/seed/seed_master_data.py --data-dir` で投入する」で作る。`--force` は管理画面で直した値も上書きするので、本番 DB には使わない
- バランス計測ツール（`engagement_bench.py` / `terrain_balance_bench.py`）は既定で本番 DB を読み取り専用で読む。`--master-dir` で JSON ディレクトリを渡せる
- `data/master/` に残る `backgrounds.json`・`thresholds.json` は DB テーブルを持たず、実行時に読む JSON が正本

## Neon DB（`NEON_DATABASE_URL`）は共有のリモート DB

- `backend/.env` の接続先は、手元専用の DB ではない。`alembic upgrade` / `downgrade` を含め、**書き込む操作はユーザーに確認してから実行すること**
- マイグレーションの確認だけなら、DB に当てずに `alembic heads`・`alembic history`・`python -m py_compile` を使う
- 直近のバトル結果は `scripts/verify/fetch_recent_battles.py` で見られる（読み取り専用。使い方は `docs/features/balance-cli-tools.md`）

## 武器データ（`player_weapons` / `MobileSuit.weapons`）

- 装備状態の正は `PlayerWeapon.equipped_ms_id` / `equipped_slot`。`MobileSuit.weapons` は、バトルエンジンが読むための写し
- **`MobileSuit.weapons` を書き直すときは、機体強化の加算値 `weapon_power_bonus` を `EngineeringService.add_weapon_power_bonus()` で足し直すこと。** 購入した武器のスロットは `WeaponService.build_slot_weapon()` を使う。足し直さないと、払ったクレジット分の威力が消える
- 装備中の武器の `custom_stats` を変えたら、`WeaponService.resync_mobile_suit_weapons()` で写しを更新する
- 武器マスターを変えたら、`scripts/maintenance/sync_weapon_master.py` で所持品へ反映する

詳細は `docs/features/weapon-data-model.md`。

## バトルビューアの表示が依存しているデータ

フロントエンドの 3D ビューアは、次のデータから機体の見た目を決める。意味を変えるときは、
`frontend/src/components/BattleViewer/models/` も一緒に直すこと。

| データ | ビューアでの使い方 |
|---|---|
| `MobileSuit.weapons` の並び順 | 0 番目を右手、1 番目を左手、2 番目以降を背中に付ける。`get_weapon_slot_role()` と同じ対応 |
| `Weapon.name` | 武器の形を選ぶ。英語と日本語の言葉（rifle、サーベルなど）で判定する |
| `Weapon.is_melee` / `weapon_type` | 名前で分からない武器を、剣かライフルに分ける |
| `master_mobile_suit_id` | 機体の形を選ぶ。無ければ、末尾の ` (NPC)` を除いた機体名で選ぶ |
| `missing_parts` | 失っている腕の武器と盾を表示しない |
| `BattleLog.heading` | 機体の向き |
| `BattleLog.weapon_id` | 射線を出す武器を探す |

- 武器 ID から武器の種類は分からない。自動生成の NPC は `npc_weapon_<乱数>` で、装備品の ID には重複回避の接尾辞が付く。
  元の武器マスターは `Weapon.master_weapon_id` で分かるが、入っていないことがある。フロントエンドの `Weapon` 型には、まだ無い
- 自動生成の NPC の `Heat Hawk` は格闘武器（`is_melee=True`・`weapon_type="MELEE"`）。ただし、過去のバトル結果の `Heat Hawk` には付いていない。
  格闘武器でも `is_melee` と `weapon_type` の片方しか付いていないことがある。バックエンドでは `is_melee_weapon()` で判定する
- `BattleLog.heading` は胴体の向き（`body_heading_deg`）で、移動方向（`movement_heading_deg`）ではない。
  攻撃中や、射程内に敵がいるときの移動では、敵の方を向く（`_update_body_heading()`）

## バトル結果（`BattleResult`）

- **生成箇所は 2 つある。** `main.py` の `simulate_battle` と、`scripts/run_batch.py` の `_save_battle_results`。カラムを足すときは両方に入れる。片方だけだと、もう片方は `NULL` のままになる
- 集計値は、生成時に 1 回だけ計算して保存する。一覧の表示のたびにログから計算し直さない
- ダイジェストの集計は `compute_battle_digest_fields()` を使う。2 か所に書き写さない
- 集計にはバトル後の機体を使う。`run_batch.py` では `live_units_by_id` から引く。`entry_unit_for_info` はバトル前の状態なので使わない
- 追加するカラムは nullable にし、既存の行は埋めない。フロントエンドで `null` のときの表示を用意する
- **閾値の判定に使う割合は `round()` で丸めず、`int()` で切り捨てる**
- HP を回復する処理は無い前提で、最低到達 HP を終了時の HP から求めている。回復を足すなら `battle_digest.py` も直す

詳細は `docs/features/battle-history-digest.md`。

## バトルログ

- **`DESTROYED` のログには `velocity_snapshot` が無い。** ビューアは直前の位置と速度から表示位置を求めるので、`BattleLog` の生成箇所を変えるときは、ビューアの補間（`useBattleSnapshot.ts`）に影響しないか確かめる
- リプレイの読み込みが極端に遅いときや、DB のコンソールで行を開けないときは、GCS へ移っていない行（`gcs_path IS NULL`）を疑う
- `offload_battle_logs_to_gcs.py` を手元で動かすには、`BATTLE_LOG_GCS_BUCKET` と `gcloud auth application-default login` の両方が要る
- 「条件に合う行を取得 → 処理」を繰り返すループは、全件が失敗しても終わるように書く。失敗した行の状態は変わらないので、除外しないと同じ行を取り続ける

詳細は `docs/features/battle-log-feature.md`。

## バトルエンジン

仕様は `docs/features/battle-engine/` に、話題ごとに置いている。目次は `docs/features/battle-engine-feature.md`。

### ユニット

- `BattleSimulator` には、`to_battle_units()` で変換した機体を渡す。元の `MobileSuit` と状態を共有するので、戦闘後の HP は元の機体から読める
- 変換した側と元の機体は別のオブジェクトなので、`is` ではなく ID で比べる
- エンジン内で ID の文字列が要るときは、`str(unit.id)` ではなく `unit.id_str` を使う

### 索敵（`detection.md`）

- `team_detected_units` は、ユニットではなくチーム単位の状態
- 発見済みの敵の LOS は、距離に関わらず毎ステップ確かめる。障害物に隠れた敵を外すための仕様なので、「遠ければ省く」最適化を入れない

### グリッドでの近傍探索（`spatial_grid.py`、`performance-grid.md`）

- セルの大きさを、探索したい最大の距離に合わせない。フィールドが数セルに収まり、全機を調べるのと同じになる。セルは小さく保ち、遠くまで探すときは `nearest()` / `radius_neighbors()` を使う
- 外側へ広げるときは、殻のセルだけを列挙する（`_shell_offsets()`）。立方体の全体を回して絞り込まない
- **`UnitSpatialGrid.nearest()` に、「発見済みの敵」のような該当が 0 機になりうる条件を渡さない。** 全域を調べ尽くし、50 機の 1 戦が 10 分以上終わらなくなった（Issue #796）。候補の一覧があるなら直接比べる（`_nearest_known_enemy()`）
- 索敵のグリッドだけは、セルの大きさを索敵範囲の最大値にしている。索敵範囲が極端に広い機体を足すときは見直す
- 移動用のグリッドは、1 ステップに 1 回だけ作って使い回す。用途ごとにセルの大きさが違うので、共有しない

### キャッシュとファジィ推論（`performance-inference.md`）

- ステップ内で結果をキャッシュするときは、呼び出しの間に状態（HP・位置・EN・クールダウン）が変わるかを先に調べる。ユニットは順に行動するので、先の機体の攻撃と移動が後の機体に影響する
- 速くするときは、`cProfile` で重い箇所を特定してから直す
- **`FuzzyEngine` は、生成後に `rule_set` を書き換えても反映されない。** ルールを変えるときは作り直す

### スポーンの距離の保証（`field-and-spawn.md`）

- 実際に参加する機体の `sensor_range` を使う。既定値で計算しない
- 中心間の距離ではなく、領域の半径と、障害物を避けるジッター（2 領域分）を差し引いた縁と縁の距離で判定する
- 障害物ありの条件でもテストする。障害物が無いとジッターが起きない
- 索敵範囲を伸ばすスキルや改造を足すときは、この計算が強化後の値を使うか確かめる

## コーディング規約

`Agent.md` の「4. コーディング規約」を参照。

## テスト規約

方針は `Agent.md` の「5. テスト方針」、詳細は `docs/setup/testing-guide.md` を参照。

- 出力を減らすときは、パイプ（`| tail` など）ではなく `--tb=short` か `--tb=line` を使う

  ```bash
  cd backend && python -m pytest tests/unit --tb=short
  ```

- `tests/` の全件は `-n 2` で並列に実行する。`-n auto` は、かえって遅いことがある
- 乱数に左右される不安定なテストは、削除せずに `xfail`（`strict=False`）にする。先に、同じ機構を検証する決定論的なテストがあることを確かめ、無ければ足す
- 新しいテーブルを足したら、`tests/conftest.py` の `setup_master_data_db` のクリア対象にも足す
- リトライやバックフィルのテストでは、外部 I/O だけをモックする。状態を更新する関数を丸ごとモックすると、ループが終わらない
