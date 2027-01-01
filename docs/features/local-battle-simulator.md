# ローカルバトルシミュレータ

## 概要

本番の参加機体を使って、バトルをローカルで実行する開発用のツール。
Epic #608 で作る。このドキュメントは Sub-Issue 1〜5（Issue #609〜#613）、7（Issue #699）、10（Issue #703）の範囲を書く。

* 戦闘処理は本番バッチと同じモジュール（`app/services/battle_execution.py`）を使う
* `fetch` で本番DBから参加機体・NPC・エースと戦域条件を読み、手元の JSON（ロスター）に保存する
* 本番DBへの接続は `fetch` の1回だけ。以降の実行（`run`）はロスターだけで行い、DB には接続しない
* `run` は同じロスター・同じシードなら同じログを再現する。1回の `run` を1世代として保存し、直近5世代を残す
* 本番DBには書き込まない。SELECT 権限だけのロールと `default_transaction_read_only` の2つで防ぐ
* 保存した結果は、開発環境の `/dev/sim` で本番の履歴詳細と同じ画面で再生できる
* `report` / `compare` で世代の勝率・戦闘時間・行動分布などを集計し、2つの世代を比べられる。`/dev/sim` でも比べられ、再生中に AI の判断（ファジィスコア）を確かめられる
* `log-bench` / `log-compare` で、シード固定の50機の戦闘のログのサイズと端末の負荷を、保存形式ごとに測って比べられる（Epic #631 の計測基準。Issue #632）
* `replay-fixture` で、旧形式と配信用ログの一致テストに使う戦闘のログを作れる（Issue #634）
* `refresh` で、保存済みのロスターを本番DBの最新の値にまとめて更新できる（Issue #802）
* `fetch-log` で、本番の戦闘の解析用ログ（GCS）を取得し、`/dev/sim` でファジィスコア付きで再生できる（Issue #637）
* `fetch --mission` で作戦（友軍・敵機・ロール・小隊・撤退ポイント・作戦目標）をロスターに入れ、本番の作戦ルームと同じ手順で戦い、`/dev/sim` で撤退ポイントとロールを描いて再生できる（Issue #699）
* Admin Tool の `/local-sim` から `run` を実行し、世代の一覧・集計を確認できる（Issue #701）
* Admin Tool の `/local-sim` から `fetch` でロスターを作れる。プレイヤーは所有機から出撃機体を選ぶ（Issue #705）
* Admin Tool の `/local-sim/rosters/[name]` でロスターの機体・戦域・作戦の値を編集し、本番DBを変えずに別名のロスターとして保存できる（Issue #703）

### 今後の予定（Epic #608）

| Sub-Issue | 内容 |
|---|---|
| 1 | 本番バッチの戦闘実行処理を `app/services/` へ切り出す（Issue #609、実装済み。本ドキュメントの「[戦闘実行の共通モジュール](local-battle-simulator/run.md#戦闘実行の共通モジュール)」） |
| 2 | Read Only 接続と参加機体の取得 `fetch`（Issue #610、実装済み。本ドキュメントの「[fetch: 参加機体の取得](local-battle-simulator/roster.md#fetch-参加機体の取得)」） |
| 3 | ロスターからの実行と世代管理 `run`（Issue #611、実装済み。本ドキュメントの「[run: ロスターからの実行](local-battle-simulator/run.md#run-ロスターからの実行)」「[世代管理](local-battle-simulator/run.md#世代管理-list--pin--unpin)」） |
| 4 | 開発用バトルビューア `/dev/sim`（Issue #612、実装済み。本ドキュメントの「[/dev/sim: 開発用バトルビューア](local-battle-simulator/dev-sim.md#devsim-開発用バトルビューア-1)」） |
| 5 | 世代間の比較とバランス分析表示（Issue #613、実装済み。本ドキュメントの「[report / compare: 世代の集計と比較](local-battle-simulator/report.md#report--compare-世代の集計と比較)」「[世代の比較とAIの判断の表示](local-battle-simulator/dev-sim.md#devsim-世代の比較とaiの判断の表示)」） |
| 6 | エースパイロットの参加必須指定（Issue #614） |
| 7 | 作戦の戦闘の実行と再生（Issue #699、実装済み。本ドキュメントの「[作戦の戦闘](local-battle-simulator/run.md#作戦の戦闘)」） |

---

## コマンドと画面

コマンドは `backend/` で `python -m scripts.simulation.local_sim <コマンド>` の形で実行する。

| コマンド・画面 | 用途 | 説明 |
|---|---|---|
| `check-readonly` | Read Only の接続を確かめる | [準備](#3-書き込みが拒否されることを確かめる) |
| `fetch` | 本番DBから参加機体を読み、ロスターに保存する | [roster.md](local-battle-simulator/roster.md#fetch-参加機体の取得) |
| `refresh` | 保存済みのロスターを、本番DBの最新の値に更新する | [roster.md](local-battle-simulator/roster.md#refresh-ロスターの更新) |
| `roster-save` | 編集したロスターを、別の名前で保存する | [roster.md](local-battle-simulator/roster.md#ロスターの編集-roster-save) |
| `run` | ロスターで戦闘を実行し、世代として保存する | [run.md](local-battle-simulator/run.md#run-ロスターからの実行) |
| `list` / `pin` / `unpin` | 世代の一覧とピン留め | [run.md](local-battle-simulator/run.md#世代管理-list--pin--unpin) |
| `report` / `compare` | 世代の集計と、2 つの世代の比較 | [report.md](local-battle-simulator/report.md) |
| `fetch-log` | 本番の戦闘の解析用ログを取得する | [logs.md](local-battle-simulator/logs.md#fetch-log-本番の解析用ログの取得) |
| `log-bench` / `log-compare` | ログのサイズと端末の負荷を測る | [logs.md](local-battle-simulator/logs.md#log-bench--log-compare-ログのサイズと端末負荷の計測) |
| `replay-fixture` | 旧形式と配信用ログの一致テストのログを作る | [logs.md](local-battle-simulator/logs.md#replay-fixture-旧形式と配信用ログの一致テストのログ) |
| `/dev/sim`（frontend） | 世代の再生・比較と、AI の判断の表示 | [dev-sim.md](local-battle-simulator/dev-sim.md) |
| `/local-sim`（Admin Tool） | ロスターの作成・編集、`run` の実行、結果の確認 | [admin-local-sim.md](local-battle-simulator/admin-local-sim.md) |

---

## 準備: Read Only の接続

### 1. SELECT 権限だけのロールを作る（オーナー作業）

Neon の Console / API / CLI で作ったロールには `neon_superuser` が付く。SQL で作ること。

```sql
CREATE ROLE msbs_readonly WITH LOGIN PASSWORD '...';
GRANT CONNECT ON DATABASE <db名> TO msbs_readonly;
GRANT USAGE ON SCHEMA public TO msbs_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO msbs_readonly;
-- 今後 Alembic で追加されるテーブルにも SELECT を付ける（<owner> はマイグレーションを実行するロール）
ALTER DEFAULT PRIVILEGES FOR ROLE <owner> IN SCHEMA public GRANT SELECT ON TABLES TO msbs_readonly;
```

### 2. 接続文字列を設定する

`backend/.env` に `NEON_READONLY_DATABASE_URL` を書く（`backend/.env.example` 参照）。

* 未設定ならエラーで終了する。`NEON_DATABASE_URL` にはフォールバックしない
* 接続時に `options` へ `-c default_transaction_read_only=on` を足す。Neon の `options=endpoint%3D...` は残す

### 3. 書き込みが拒否されることを確かめる

```bash
cd backend
python -m scripts.simulation.local_sim check-readonly
```

次の2つを試し、両方とも拒否されれば終了コード 0 になる。

| 確認 | 期待するエラー |
|---|---|
| `UPDATE pilots ... WHERE false`（既定の Read Only トランザクション） | `25006 cannot execute UPDATE in a read-only transaction` |
| `SET TRANSACTION READ WRITE` で Read Only を外した後の `INSERT INTO pilots SELECT ... WHERE false` | `42501 permission denied for table pilots` |

`default_transaction_read_only` はセッション側で外せる。そのため、ロールの権限で拒否されることも確かめる。
どの文も `WHERE false` で0行を対象にし、最後にロールバックする。防御が効いていなくてもデータは変わらない。

### 仕組み

`app/db.py` は import 時に `NEON_DATABASE_URL` を読んでエンジンを作る。
`readonly_db.use_readonly_database()` は、`app` を import する前に `NEON_DATABASE_URL` を Read Only の接続文字列で上書きする。
`app/core/gamedata.py`（エースのマスター読み込み）など `app.db.engine` を直接使う箇所も、同じ Read Only のエンジンを使う。

* `app.db` が先に import されていたら、書き込み可能なエンジンが残っているためエラーで終了する
* 接続後に `SHOW transaction_read_only` が `on` であることを確かめてから処理を始める
* 取得中のセッションは `autoflush=False` で作り、コミットしない。最後にロールバックする
