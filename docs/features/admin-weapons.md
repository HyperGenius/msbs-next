# マスター武器データ管理画面 — 管理者専用エディタ

## 概要

開発者・運営がマスター武器データを **Web UI 上で直接編集・追加・削除** できる管理者専用画面。
データは `master_weapons` PostgreSQL テーブルに永続化されるため、デプロイ後も変更が失われない。

> [!NOTE]
> 新しい武器を足したり、武器名を変えたりしたら、バトルビューアの 3D の形も確認する。形は武器名で決まり、分からない名前は剣かライフルになる。
> 手順は [battle-viewer-feature.md](battle-viewer-feature.md) の「機体の 3D モデル」を参照。

---

## API エンドポイント

全エンドポイントは `X-API-Key` ヘッダー（環境変数 `ADMIN_API_KEY`）による認証が必要。

### GET /api/admin/weapons

全マスター武器一覧を返す。

**レスポンス例:**
```json
[
  {
    "id": "beam_rifle",
    "name": "Beam Rifle",
    "price": 800,
    "description": "ガンダム用ビームライフル。高威力・高精度のビーム兵器。",
    "flavor_text": "連邦軍が制式採用した汎用ビーム火器。宇宙世紀を通じ最も生産数の多いMS用武装の一つ。",
    "weapon": {
      "power": 300,
      "range": 600,
      "accuracy": 80,
      "type": "BEAM",
      "weapon_type": "RANGED",
      "optimal_range": 400.0,
      "decay_rate": 0.05,
      "is_melee": false,
      "is_two_handed": false,
      "max_ammo": null,
      "en_cost": 0,
      "cooldown_sec": 1.0,
      "fire_arc_deg": 30.0
    },
    "blueprint": {
      "is_standard_issue": true,
      "duplicate_credit_value": 160,
      "tech_requirements": []
    }
  }
]
```

`blueprint` は設計図設定（Issue #554）。`is_standard_issue` が `true` なら設計図なしで購入できる。`duplicate_credit_value` は入手済みの設計図を再入手したときのクレジット。`tech_requirements` は購入に必要な技術Lv（`[{"tech_id": "psycommu_tech", "required_lv": 2}]`、Issue #569）。仕様は `blueprint-system.md` を参照。

### POST /api/admin/weapons

新規マスター武器を追加する。

**リクエスト:** `MasterWeaponCreate` オブジェクト（`id`, `name`, `price`, `description`, `flavor_text`, `weapon` を含む）
- `weapon`(`MasterWeaponSpec`) は `id`/`name` を含まない。武器の `id`/`name` は `master_weapons` テーブルのカラム（トップレベルの `id`/`name`）を正とする（Issue #400）
- `flavor_text`（購入画面用フレーバーテキスト、1〜2行程度）は nullable。省略・`null` の場合、購入画面では非表示になる（Issue #480）
- `blueprint`（`{"is_standard_issue": bool, "duplicate_credit_value": int}`、各項目とも省略可）は設計図設定。省略した項目は初期値（標準配備・換金額は価格の20%）になる（Issue #554）

**バリデーション:**
- `id` はスネークケース英数字のみ許可（`^[a-z0-9_]+$`）
- `id` が重複する場合は `409 Conflict` を返す
- `blueprint.duplicate_credit_value` が負の場合は `422` を返す
- `blueprint.tech_requirements` に存在しない技術・技術の最大Lvを超えるLv・1未満のLv・同じ技術の重複がある場合は `422` を返す（Issue #569）

**レスポンス:** `201 Created` + 作成された `MasterWeaponEntry`

### PUT /api/admin/weapons/{weapon_id}

既存マスター武器を更新する。

**リクエスト:** `MasterWeaponUpdate` オブジェクト（全フィールド Optional）
- `name`, `price`, `description`, `flavor_text`, `weapon`, `blueprint` を部分的に更新可能
- `blueprint` で省略した項目は変更しない。`price` を変更しても換金額は変わらない
- 設計図マスターが無い武器を保存すると、設計図マスターを作成する（Issue #554）
- `blueprint.duplicate_credit_value` が負の場合は `422 Unprocessable Content`
- `blueprint.tech_requirements` は指定するとその内容で置き換える（空配列で全て外す）。省略すると変更しない。不正な内容は `422`（Issue #569）

**レスポンス:**
- `200 OK` + 更新された `MasterWeaponEntry`
- `404 Not Found`: 対象 `weapon_id` が存在しない場合

### DELETE /api/admin/weapons/{weapon_id}

マスター武器を削除する。

**バリデーション:**
- `player_weapons` テーブルで `master_weapon_id` として参照されている場合は `409 Conflict` を返す

**レスポンス:**
- `204 No Content`: 削除成功
- `404 Not Found`: 対象が存在しない
- `409 Conflict`: `player_weapons` テーブルに参照がある場合

---

## 認証エラー

| ステータス | 条件 |
|-----------|------|
| `401 Unauthorized` | `X-API-Key` ヘッダーが不正または不一致 |
| `422 Unprocessable Content` | `X-API-Key` ヘッダーが存在しない |
| `500 Internal Server Error` | サーバー側で `ADMIN_API_KEY` が未設定 |

---

## データ永続化

### DB スキーマ (`master_weapons`)

```sql
CREATE TABLE master_weapons (
    id          TEXT PRIMARY KEY,       -- スネークケース (例: zaku_mg)
    name        TEXT NOT NULL,
    price       INTEGER NOT NULL,
    description TEXT NOT NULL,
    flavor_text TEXT,                   -- 購入画面用フレーバーテキスト（1〜2行程度、nullable。Issue #480）
    weapon      JSONB NOT NULL,         -- MasterWeaponSpec の全フィールド (id/nameは含まない。テーブルのid/nameが正)
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### マイグレーション

```bash
cd backend
alembic upgrade head
```

### マスターデータの投入

マスターの正本は DB で、値は管理画面で変える。新しい環境へは、本番から書き出したデータを
`seed_master_data.py --data-dir` で投入する。手順は [master-data-persistence.md](../architecture/master-data-persistence.md#2-マスターデータの投入新しい環境) を参照。

### キャッシュ

- マスターデータは `MASTER_DATA_CACHE_TTL_SEC` 秒（デフォルト: 60秒）の TTL キャッシュで保持される
- `GET /api/admin/reload-master` でキャッシュをクリアして最新 DB データを返す

---

## フロントエンド（`admin-tool/` — 独立アプリ）

マスタデータ管理UIは `frontend/` から分離され、リポジトリ直下の独立した Next.js アプリ `admin-tool/`（ポート3100）として提供される。
ゲームバランス調整用のローカル専用ツールであり、アプリ本体のユーザー向け認証（Clerk）とは無関係。アクセス制御は `X-API-Key` のみに依存する（localhost 専用ツールとして運用）。

### ルーティング

`/weapons`（`admin-tool` は全体が管理画面のため `/admin` プレフィックスなし）

### 起動方法

```bash
cd admin-tool && npm run dev   # http://localhost:3100
# もしくはリポジトリルートから ./scripts/dev.sh で frontend/backend と同時起動
```

### 機能一覧

| 機能 | 説明 |
|------|------|
| **武器一覧テーブル** | 名前・価格・設計図（標準配備／要設計図）・換金額・武器種別（BEAM/PHYSICAL）・近接フラグ・威力・射程・命中率・要求ビームジェネレータLvを表示。ソート・フィルタ対応。設計図の種別で絞り込める（Issue #554） |
| **設定漏れの警告バッジ** | 一覧の武器名の下に、リソース消費の設定漏れを示す赤いバッジを表示する。実弾武器（BEAM 以外）で `max_ammo` が未設定または 0 なら「弾数未設定」、ビーム武器で `en_cost` が未設定または 0 なら「EN消費なし」。backend は `max_ammo` が未設定・0 の武器を弾数無制限として扱うため、設定漏れだと弾切れにならない。近接武器（`weapon_type` が MELEE、または `is_melee`）は弾薬・ENを消費しないので対象外。判定は `src/lib/weaponWarnings.ts`（Issue #653） |
| **3Dモデルなしのアイコン** | バトルビューアに専用の形が無い武器は、名前の先頭に取り消し線付きの「3D」を表示する。マウスを乗せると、代わりに使う形（格闘は剣、射撃はライフル）が出る。形は武器名で決まる。判定は `src/lib/battleModel.ts` |
| **詳細編集フォーム** | 全パラメータ（`power`, `range`, `accuracy`, `type`, `weapon_type`, `optimal_range`, `decay_rate`, `is_melee`, `is_two_handed`, `max_ammo`, `en_cost`, `cooldown_sec`, `fire_arc_deg`, `required_beam_generator_lv`）を編集。`required_beam_generator_lv` は `type` が `BEAM` の武器のみ意味を持つため、`PHYSICAL` 選択時は入力欄を無効化し値を0にリセットする（Issue #399） |
| **設計図設定** | 編集フォームの「設計図」欄で標準配備フラグと重複時の換金額を編集する。換金額の空欄は、新規作成では初期値（価格の20%）、編集では変更なしとして送る（Issue #554） |
| **必要な技術Lv** | 「設計図」欄の「必要な技術Lv」で、技術（技術マスターから選択）とLv（1〜最大Lv）の行を追加・削除する。標準配備なら判定しない（Issue #569、`admin-technologies.md`） |
| **新規追加フォーム** | 新規武器の追加。`id`/`name` は基本情報欄のみで入力し、`weapon`(スペック)側には持たせない（Issue #400） |
| **Clone & Edit** | 選択中の武器をベースに新しい ID でコピーを作成 |
| **バランス比較チャート** | 選択中の武器と全武器平均を **レーダーチャート（威力・射程・命中率・最適射程・減衰率の5軸）** で表示。全武器最大値で正規化し、減衰率は反転表示 |
| **トースト通知** | 保存成功・失敗をトーストで通知 |
| **削除確認ダイアログ** | 削除操作の確認ダイアログ |

### コンポーネント構成

```
admin-tool/src/
├── app/weapons/page.tsx                # ページコンポーネント
├── hooks/useAdminWeapons.ts            # SWR フック（CRUD + 楽観的更新）
└── components/admin/
    ├── WeaponTable.tsx                 # 武器一覧テーブル
    ├── WeaponEditForm.tsx              # 全パラメータ編集フォーム（react-hook-form + zod）
    ├── BlueprintSettingsFields.tsx     # 設計図設定の入力欄・一覧用バッジ・絞り込み（機体マスターと共用）
    ├── MissingModelIcon.tsx            # 3Dモデルなしのアイコン（機体マスターと共用）
    ├── WeaponRadarChart.tsx            # バランス比較レーダーチャート（recharts）
    └── WeaponCloneDialog.tsx           # Clone & Edit ダイアログ
```

### 環境変数

| 変数名 | 説明 |
|--------|------|
| `NEXT_PUBLIC_API_URL` | バックエンド API のベース URL（デフォルト: `http://127.0.0.1:8000`） |
| `NEXT_PUBLIC_ADMIN_API_KEY` | 管理者 API キー |

---

## 関連ファイル

- `backend/app/routers/admin.py` — CRUD API ルーター（`weapon_router`）
- `backend/app/services/weapon_service.py` — CRUD ロジック
- `backend/app/core/gamedata.py` — DB 読み書き・TTL キャッシュ（`get_master_weapons` / `save_master_weapons`）
- `backend/app/core/auth.py` — `verify_admin_api_key` 依存関数
- `backend/app/models/models.py` — `MasterWeapon` (テーブルモデル) / `MasterWeaponEntry` / `MasterWeaponCreate` / `MasterWeaponUpdate`
- `backend/scripts/maintenance/export_master_data.py` — DB のマスターを JSON に書き出す
- `backend/scripts/seed/seed_master_data.py` — 書き出したデータを新しい環境へ投入する
- `backend/tests/fixtures/master/weapons.json` — テスト用データ（本番の値とは一致させない）
- `backend/alembic/versions/r1s2t3u4v5w6_add_master_mobile_suits_and_weapons_tables.py` — マイグレーション
- `admin-tool/src/app/weapons/page.tsx` — 管理画面（独立アプリ、ポート3100）
- `admin-tool/src/hooks/useAdminWeapons.ts` — CRUD フック
- `scripts/dev-admin.sh` — admin-tool 起動スクリプト

---

## テスト

### バックエンド

```bash
cd backend && NEON_DATABASE_URL="sqlite:///test.db" ADMIN_API_KEY="test_key" \
  python -m pytest tests/unit/test_admin_weapons.py -v
```

テスト項目:
- 認証テスト（不正キー → 401、キーなし → 422）
- `GET /api/admin/weapons` 全件取得
- `POST` 新規追加・重複 409・不正 ID 422
- `PUT` 更新・スペック更新・存在しない ID 404
- `DELETE` 削除・存在しない ID 404・参照あり 409
- DB 永続化確認
- 設計図設定の取得・作成時の指定・更新・換金額の省略、価格変更で換金額が変わらないこと、負の換金額 422、設計図マスターが無い武器の保存（Issue #554）

### admin-tool

```bash
cd admin-tool && npx vitest run tests/unit/weaponEditFormValidation.test.ts
```

テスト項目:
- エントリー ID・名前・価格のバリデーション
- weapon スペック（power・range・accuracy・type・weapon_type・is_melee・required_beam_generator_lv など）のバリデーション
- 設計図設定のバリデーション・初期値・絞り込み（`tests/unit/blueprintSettings.test.ts`、Issue #554）
- 設定漏れ警告の判定（`tests/unit/weaponWarnings.test.ts`、Issue #653）
- 3Dモデルの有無の判定と、frontend の登録内容との一致（`tests/unit/battleModel.test.ts`）

テストで weapon スペックの一部を差し替えるヘルパー `withWeapon` は、引数の型をスキーマの型（`Partial<WeaponFormValues["weapon"]>`）にしている。テストデータから推論した型にすると、`weapon_type: "MELEE"` や `max_ammo: 8` を渡すテストが型エラーになる。vitest は型チェックをしないため、型エラーは `npx tsc --noEmit -p .` で確認する（Issue #557）。

