# マスター機体データ管理画面 — 管理者専用エディタ

## 概要

マスター機体データを Web UI 上で直接編集・追加・削除できる管理者専用画面。
データは `master_mobile_suits` PostgreSQL テーブルに永続化されるため、デプロイ後も変更が失われない。

> [!NOTE]
> Issue #383 で `name_ja`（日本語表示名）を追加したが、ゲーム側フロントエンド（`frontend/`）に
> 言語切替UI・国際化（i18n）フレームワークは未導入のため、現状は管理画面での編集・保存までがスコープ。
> 言語選択に応じた表示切替は別途対応が必要。

> [!NOTE]
> Issue #392 で `weapon_slot_count` をプレイヤー向け `GET /api/mobile_suits` レスポンスにも
> 含めるようになり、ガレージの換装UI（`LoadoutManager.tsx` / `WeaponChangeModal.tsx`）が
> 機体ごとの武器スロット数に応じて可変枠数で表示・換装できるようになった。詳細は
> 「ゲーム側フロントエンドでの `weapon_slot_count` 利用（Issue #392）」を参照。

> [!NOTE]
> 新しい機体を足したら、バトルビューアの 3D の形も確認する。形を登録するまでは、既定の人型で表示される。
> 手順は [battle-viewer-feature.md](battle-viewer-feature.md) の「機体の 3D モデル」を参照。

---

## Backend API

### エンドポイント一覧

すべてのエンドポイントは `X-API-Key` ヘッダーによる認証が必要。

| メソッド | パス | 説明 |
|---|---|---|
| `GET` | `/api/admin/mobile-suits` | 全マスター機体一覧取得 |
| `POST` | `/api/admin/mobile-suits` | 新規機体追加 |
| `PUT` | `/api/admin/mobile-suits/{ms_id}` | 既存機体の更新 |
| `DELETE` | `/api/admin/mobile-suits/{ms_id}` | 機体削除 |
| `GET` | `/api/admin/mobile-suits/{ms_id}/sync-preview` | 作成済みの機体との差分を取得。書き込まない（Issue #835）。`?include_npc=true` で NPC 機も含める（Issue #836） |
| `POST` | `/api/admin/mobile-suits/{ms_id}/sync` | 作成済みの機体へ反映し、変えた内容を返す（Issue #835）。`?include_npc=true` で NPC 機も含める（Issue #836） |
| `POST` | `/api/admin/simulate-combat` | 1対1 攻撃シミュレーション（ダメージ・命中率）（Issue #381） |

### 認証

リクエストヘッダーに以下を付与する：

```
X-API-Key: <ADMIN_API_KEY>
```

`ADMIN_API_KEY` は環境変数で設定する。未設定の場合は `500` を返す。

### ステータスコード

| コード | 意味 |
|---|---|
| `200` | 成功 (GET / PUT) |
| `201` | 作成成功 (POST) |
| `204` | 削除成功 (DELETE) |
| `401` | APIキー不正 |
| `404` | 対象機体が見つからない |
| `409` | ID重複 / ショップ在庫参照 |
| `422` | バリデーションエラー（ID形式不正 / weapons 空 / 換金額が負など） |

### バリデーションルール

- 機体 `id`: スネークケース英数字のみ（例: `rx_78_2`）。正規表現 `^[a-z0-9_]+$`
- `specs.weapons`: 最低1件必須
- `weapon_slot_count`: 1以上の整数。`specs.weapons` の件数が `weapon_slot_count` を超える場合は `422`（Issue #383）
- `specs.weapons` の2番目以降に `is_two_handed` の武器が含まれる場合は `422`（Issue #854）
- `beam_generator_lv`: 0以上の整数。`specs.weapons` 内に `type == "BEAM"` かつ `required_beam_generator_lv` が `beam_generator_lv` を超える武器が含まれる場合は `422`（Issue #383）
- `blueprint.duplicate_credit_value`: 0以上の整数。負の場合は `422`（Issue #554）
- `blueprint.tech_requirements`: 購入に必要な技術Lvの一覧。存在しない技術・最大Lv超え・1未満・重複は `422`。指定するとその内容で置き換え、省略すると変更しない（Issue #569）
- `specs.max_en` / `specs.en_recovery`: 0以上の整数。最大 EN と毎秒の EN 回復量。省略すると `1000` / `100`（`MobileSuit` と同じ既定値）。PUT で `specs` に含めなければ変更しない（Issue #675）
- `specs.terrain_adaptability`: 環境タイプID → 地形適正ランク（`S`〜`D`）。それ以外のランクは `422`。キーが無い環境は環境タイプの既定ランクを使う。PUT で `specs` に含めるとその内容で置き換え、含めなければ変更しない（Issue #579）
- `starter_faction`: `FEDERATION` / `ZEON` / `null`。練習機（`is_trainer: true`）以外に設定すると `422`（Issue #680）
- `is_trainer`: 作成時だけ指定できる。PUT では変更できない（設計図マスターの有無が変わるため）
- DELETE 時: 同名機体がプレイヤー所有の mobile_suits テーブルに存在する場合は `409`

### リクエスト例

#### POST — 新規機体追加

```json
POST /api/admin/mobile-suits
X-API-Key: <key>
Content-Type: application/json

{
  "id": "rx_78_2",
  "name": "RX-78-2 Gundam",
  "name_ja": "ガンダム",
  "model_number": "RX-78-2",
  "price": 1500,
  "faction": "FEDERATION",
  "description": "宇宙世紀を代表する機体。",
  "weapon_slot_count": 2,
  "beam_generator_lv": 1,
  "flavor_text": "「連邦にもいい機体があったんだな」——一年戦争の象徴となった一機。",
  "specs": {
    "max_hp": 1000,
    "armor": 80,
    "mobility": 1.2,
    "sensor_range": 600,
    "beam_resistance": 0.1,
    "physical_resistance": 0.2,
    "melee_aptitude": 1.2,
    "shooting_aptitude": 1.3,
    "accuracy_bonus": 5.0,
    "evasion_bonus": 0.0,
    "acceleration_bonus": 1.0,
    "turning_bonus": 1.0,
    "max_speed": 80.0,
    "weapons": [
      {
        "id": "beam_rifle",
        "name": "Beam Rifle",
        "power": 150,
        "range": 500,
        "accuracy": 75,
        "type": "BEAM",
        "optimal_range": 320,
        "decay_rate": 0.09,
        "is_melee": false,
        "required_beam_generator_lv": 1
      }
    ]
  }
}
```

> `name_ja` / `model_number` / `weapon_slot_count` / `beam_generator_lv` を省略した場合、それぞれ既定値
> (`""` / `""` / `1` / `0`) が使われる（Issue #383）。`flavor_text`（購入画面用フレーバーテキスト、
> 1〜2行程度）は nullable。省略・`null` の場合、購入画面では非表示になる（Issue #483）。
>
> 設計図設定 `blueprint`（`{"is_standard_issue": bool, "duplicate_credit_value": int, "tech_requirements": [{"tech_id": str, "required_lv": int}]}`、各項目とも省略可）も指定できる。
> 省略した項目は初期値（標準配備・換金額は価格の20%）になる。GET・POST・PUT のレスポンスには常に `blueprint` が含まれる（Issue #554）。
> 仕様は `blueprint-system.md` を参照。

#### PUT — 既存機体の部分更新

```json
PUT /api/admin/mobile-suits/rx_78_2
X-API-Key: <key>
Content-Type: application/json

{
  "price": 1800,
  "description": "改良型仕様。",
  "blueprint": { "is_standard_issue": false }
}
```

> `blueprint` で省略した項目は変更しない。`price` を変更しても換金額は変わらない。
> 設計図マスターが無い機体を保存すると、設計図マスターを作成する（Issue #554）。

---

## ダメージ・命中率シミュレーション API（Issue #381）

`POST /api/admin/simulate-combat` は、機体スペック・武器・パイロットステータスを入力として、
実戦（`backend/app/engine/combat.py`）と同一の計算式で命中率・クリティカル率・ダメージを算出する。

### 計算の実装

`backend/app/engine/combat_preview.py` に `BattleSimulator` インスタンス状態に依存しない純粋関数として実装。
シグモイドダメージ式（[`docs/features/sigmoid-damage-calculation.md`](./sigmoid-damage-calculation.md)）や
`calculator.py` のパイロットステータス補正関数をそのまま再利用しており、実戦の挙動と乖離しない。
確率で起きる回避ステップの命中補正（[命中率への補正](battle-engine/obstacle-and-step.md#命中率への補正)）は含めない。

### 乱数を含む計算への対応

命中判定・クリティカル判定・ダメージ分散は本来 `random` モジュールに依存するため、同一入力でも結果が毎回変わる。
これに対応するため、本APIは2種類の値を返す:

- **決定論値**（常に返す）: 乱数を振らず、命中率(%)・クリティカル率(%)・理論ダメージ値を返す
- **モンテカルロ試行**（`trials` 指定時のみ）: サーバー側で実際に乱数判定をN回（最大5000回）試行し、
  実測命中率・平均/最小/最大ダメージ・クリティカル発生率・完全回避発生率（LUKステータス由来）を集計して返す

### リクエスト例

```json
POST /api/admin/simulate-combat
X-API-Key: <key>
Content-Type: application/json

{
  "attacker_spec": { "...": "MasterMobileSuitSpec と同形" },
  "attacker_weapon_id": "beam_rifle",
  "attacker_pilot": { "sht": 50, "mel": 0, "intel": 0, "ref": 0, "tou": 0, "luk": 0 },
  "defender_spec": { "...": "MasterMobileSuitSpec と同形" },
  "defender_pilot": { "sht": 0, "mel": 0, "intel": 0, "ref": 0, "tou": 20, "luk": 0 },
  "distance": 320,
  "attack_sector": "FRONT_SIDE",
  "trials": 1000
}
```

### レスポンス例

```json
{
  "hit_chance": 65.0,
  "crit_chance": 5.0,
  "base_damage": 116,
  "crit_damage": 180,
  "resistance_applied_damage": 116,
  "monte_carlo": {
    "trials": 1000,
    "actual_hit_rate": 66.2,
    "actual_crit_rate": 5.4,
    "avg_damage": 119.1,
    "min_damage": 104,
    "max_damage": 197,
    "perfect_evade_rate": 0.0
  }
}
```

`trials` を省略した場合は `monte_carlo` が `null` になり、決定論値のみが返る。

### バリデーション

| ケース | ステータスコード |
|---|---|
| `attacker_weapon_id` が `attacker_spec.weapons` に存在しない | `422` |
| `attack_sector` が `FRONT`/`FRONT_SIDE`/`REAR_SIDE`/`REAR` 以外 | `422` |
| `trials` が範囲外（1〜5000）| `422` |

### 管理画面UI

マスター機体編集画面の「ダメージ・命中率シミュレーション」パネル（`CombatSimulationPanel`）から利用できる。
攻撃側は選択中の機体、防御側はマスター機体一覧から選択する。距離・攻撃セクタ・双方のパイロットステータスを
調整しながら「理論値を計算」（決定論値のみ）・「N回試行」（モンテカルロ統計付き）を実行できる。

---

## データ永続化

### DB スキーマ (`master_mobile_suits`)

```sql
CREATE TABLE master_mobile_suits (
    id                 TEXT PRIMARY KEY,       -- スネークケース (例: rx_78_2)
    name               TEXT NOT NULL,
    name_ja            TEXT NOT NULL DEFAULT '',  -- 日本語表示名（Issue #383）
    model_number       TEXT NOT NULL DEFAULT '',  -- 型番 例: RGM-79（Issue #383）
    price              INTEGER NOT NULL,
    faction            TEXT NOT NULL DEFAULT '',
    description        TEXT NOT NULL,
    weapon_slot_count  INTEGER NOT NULL DEFAULT 1,  -- 武器スロット数、1以上（Issue #383）
    beam_generator_lv  INTEGER NOT NULL DEFAULT 0,  -- ビームジェネレータLv、0以上（Issue #383）
    flavor_text        TEXT,                   -- 購入画面用フレーバーテキスト（1〜2行程度、nullable。Issue #483）
    is_trainer         BOOLEAN NOT NULL DEFAULT false,  -- 練習機か（Issue #680）
    starter_faction    TEXT,                   -- パイロット登録時に配る勢力 FEDERATION/ZEON（nullable。Issue #680）
    specs              JSONB NOT NULL,         -- MasterMobileSuitSpec の全フィールド
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

`Weapon`（`specs.weapons` 内の各要素）には `required_beam_generator_lv`（装備に必要なビームジェネレータLv、`type == "BEAM"` の武器のみ有効、既定値0）が追加されている（Issue #383）。

### マイグレーション

```bash
cd backend
alembic upgrade head
```

### マスターデータの投入

マスターの正本は DB で、値は管理画面で変える。新しい環境へは、本番から書き出したデータを
`seed_master_data.py --data-dir` で投入する。手順は [master-data-persistence.md](../architecture/master-data-persistence.md#2-マスターデータの投入新しい環境) を参照。

### EN（`max_en` / `en_recovery`）・最高速度（`max_speed`）・索敵範囲（`sensor_range`）と作成済みの機体への反映（Issue #675・#729・#808）

機体マスターの `specs.max_en` / `specs.en_recovery` は、機体の購入（`POST /api/shop/purchase/{id}`）と
NPC 機の作成時に `mobile_suits` の同名カラムへコピーされる。バトルは `mobile_suits` 側の値を使う。
`specs` にキーが無い機体マスター（Issue #675 より前に作ったもの）は既定値（`1000` / `100`）として扱う。
最高速度 `specs.max_speed`（m/s）も同じ扱いで、キーが無ければ既定値 `80` になる。

コピーなので、機体マスターの EN・最高速度・索敵範囲を変えても**作成済みの機体は古い値のまま**になる。
編集フォームの「作成済みの機体にも反映」から反映できる（Issue #835）。NPC 機は、ダイアログの「NPC 機も含める」を選んだときだけ反映する（Issue #836）。登録済みの出撃エントリーは
登録時のスナップショットで戦うため、反映後に出撃登録し直すと新しい値になる。

複数の機体マスターをまとめて反映するときは
`backend/scripts/maintenance/sync_mobile_suit_en.py` を実行する（既定は差分の表示のみ。`--apply` で書き込む）。
GitHub Actions の `Sync Mobile Suit EN`（`.github/workflows/sync-mobile-suit-en.yml`）からも手動で実行できる。
使い方は `backend/scripts/maintenance/README.md` を参照。

コピー元は次の順に引く。`master_mobile_suit_id` は Issue #545 で追加したカラムで、それより前に購入した機体と、Issue #680 より前に配った練習機は NULL のため。
練習機も機体マスターにある（「練習機（初期支給機体）」を参照）。

1. `master_mobile_suit_id` が指す機体マスター
2. 機体名が一致する機体マスター（地形適正・武器スロット数の解決と同じ。機体名を変えた機体は引けない）

| 同期先 | 扱い |
|---|---|
| プレイヤー機 | 同期する |
| NPC 機（`user_id` が `npc-` で始まる） | 管理画面で機体ごとに調整するため、`--include-npc`（管理画面では「NPC 機も含める」）を指定したときだけ同期する。機体名では引けないため、`master_mobile_suit_id` のある機体だけが対象（[admin-npcs.md](admin-npcs.md) の「自動生成 NPC と機体マスターの対応づけ」） |
| エース機（`ace_pilots.mobile_suit`） | 同期しない。エース専用の値を [admin-ace-pilots.md](admin-ace-pilots.md) の画面で設定する |
| 練習機 | プレイヤー機と同じく、練習機の機体マスターの値へ同期する。投入時の値は `max_en` 200 / `en_recovery` 10（練習機はビーム兵器を使う前提にしないため低くしている） |

EN・最高速度・索敵範囲は機体強化（`/api/engineering/*`）の対象ではないため、機体マスターの値でそのまま上書きしてよい。

### 練習機（初期支給機体）（Issue #680）

パイロット登録（`POST /api/pilots/register`）で配る練習機は、機体マスターの行として管理する。
以前は `app/core/gamedata.py` の `STARTER_KITS` にハードコードしていた。

| カラム | 内容 |
|---|---|
| `is_trainer` | 練習機か。作成後は変更できない |
| `starter_faction` | パイロット登録時にこの練習機を配る勢力。1勢力に1機。設定すると、同じ勢力に配っていた練習機の `starter_faction` は `NULL` になる |

- マイグレーション（`r3f4a5b6c7d8`）で、`STARTER_KITS` の値の練習機を2機投入した（`gm_trainer` → 連邦、`zaku_ii_trainer` → ジオン）。
  武器スロット数は 2。機体マスターに無かったころ、所持している練習機のスロット数は `MAX_WEAPON_SLOTS`（2）で解決していたため
- 練習機は**ショップに並べない**。`SHOP_LISTINGS` に含めず、`POST /api/shop/purchase/{id}` は `404` になる
- 練習機は**設計図マスターを持たない**。そのため設計図のドロップ（ドロップテーブル）・設計図コレクションに出ない。API の `blueprint` は `null`、`blueprint` を送っても無視する
- パイロット登録で作る機体には `master_mobile_suit_id` に練習機の機体マスターIDを設定する。これで地形適正・武器スロット数・EN 同期は、ほかの機体と同じ経路で練習機の機体マスターを引く
- 勢力に配る練習機が未設定の場合、パイロット登録は `500`（`Starter kit not found for the specified faction`）にする。パイロットも作らない。
  既定の機体で代用すると、管理画面の設定漏れに気づけないため。パイロットを作ってから失敗すると、設定後に登録し直せない（既存パイロットで `400`）ため、練習機の取得はパイロット作成より前に行う
- `PilotService.get_or_create_pilot()`（勢力を持たないパイロットを作る旧経路。`main.py` のソロ出撃と `run_batch.py` から呼ばれる）は、従来どおり機体マスター `zaku_ii` を配る。勢力が無く、配る練習機を決められないため変更していない
- 機体名で照合している箇所（`frontend` の登録画面の表示名など）があるため、練習機の機体名を変えるときは注意する

既存の練習機（`master_mobile_suit_id` が NULL で、機体名が練習機と一致する行）は
`backend/scripts/maintenance/backfill_trainer_master_id.py` で機体マスターIDを設定する（既定は件数の表示のみ。`--apply` で書き込む）。
本番では読み取りのみの実行結果を確認・承認してから `--apply` を付ける。

### キャッシュ

- マスターデータは `MASTER_DATA_CACHE_TTL_SEC` 秒（デフォルト: 60秒）の TTL キャッシュで保持される
- `GET /api/admin/reload-master` でキャッシュをクリアして最新 DB データを返す
- テスト環境では `MASTER_DATA_CACHE_TTL_SEC=0` でキャッシュを無効化できる

---

## Frontend（`admin-tool/` — 独立アプリ）

マスタデータ管理UIは `frontend/` から分離され、リポジトリ直下の独立した Next.js アプリ `admin-tool/`（ポート3100）として提供される。
ゲームバランス調整用のローカル専用ツールであり、アプリ本体のユーザー向け認証（Clerk）とは無関係。

### ルーティング

`/mobile-suits`（`admin-tool/` は全体が管理画面のため `/admin` プレフィックスなし）

### アクセス制御

`admin-tool/` に認証機構は無い（localhost 専用ツールとして運用）。データ保護は下記の `X-API-Key` のみに依存する。

### 環境変数

| 変数名 | 説明 |
|---|---|
| `NEXT_PUBLIC_API_URL` | バックエンド API の URL（デフォルト: `http://127.0.0.1:8000`） |
| `NEXT_PUBLIC_ADMIN_API_KEY` | 管理者 API キー（admin-tool からバックエンドへの X-API-Key） |

#### `NEXT_PUBLIC_ADMIN_API_KEY` の設定方法

`admin-tool` が `X-API-Key` ヘッダーに付与する値は、バックエンドの `ADMIN_API_KEY` 環境変数と一致させる必要がある。

`admin-tool/.env.local` に記載する（`.gitignore` 対象なのでコミットしない）：

```env
NEXT_PUBLIC_ADMIN_API_KEY=your_secret_key_here
```

バックエンド側にも同じ値を設定する：

```env
# backend/.env
ADMIN_API_KEY=your_secret_key_here
```

`your_secret_key_here` は任意の安全なランダム文字列を使用する（例: `openssl rand -hex 32` で生成）。

> [!NOTE]
> 現状は「まずローカル開発環境で完結するツール」として構築されている。本番公開する場合はアクセス制御方式を別途検討すること。

### 起動方法

```bash
cd admin-tool && npm run dev   # http://localhost:3100
# もしくはリポジトリルートから ./scripts/dev.sh で frontend/backend と同時起動
```

### コンポーネント構成

```
admin-tool/src/
├── app/
│   ├── mobile-suits/
│   │   └── page.tsx               # 管理画面エントリーポイント
│   └── weapons/
│       └── page.tsx
├── components/
│   ├── admin/
│   │   ├── MobileSuitTable.tsx    # 機体一覧テーブル（ソート・フィルタ付き）
│   │   ├── MobileSuitEditForm.tsx # 全パラメータ編集フォーム（Zod バリデーション）
│   │   ├── BlueprintSettingsFields.tsx # 設計図設定の入力欄・一覧用バッジ・絞り込み（Issue #554）
│   │   ├── MissingModelIcon.tsx   # 3Dモデルなしのアイコン（武器マスターと共用）
│   │   ├── TerrainAdaptabilityFields.tsx # 環境タイプごとの地形適正の入力欄（Issue #579）
│   │   ├── MobileSuitRadarChart.tsx # バランス比較レーダーチャート（recharts）
│   │   ├── CombatSimulationPanel.tsx # ダメージ・命中率シミュレーションパネル（Issue #381）
│   │   ├── MobileSuitSyncDialog.tsx # 作成済みの機体へ反映する前の差分確認ダイアログ（Issue #835）
│   │   ├── EnRecoveryHint.tsx     # EN 回復量の 100 秒あたりの表示（Issue #835）
│   │   └── CloneDialog.tsx        # Clone & Edit ダイアログ
│   └── ui/                        # SciFiPanel / SciFiButton / SciFiHeading（frontendから移植）
└── hooks/
    ├── useAdminMobileSuits.ts     # SWR を用いた CRUD フック
    └── useCombatSimulation.ts     # シミュレーションAPI呼び出しフック（Issue #381）
```

### 機能詳細

#### 機体一覧テーブル (`MobileSuitTable`)

- ID・型番・名前・勢力・価格・設計図・換金額・HP・装甲・機動性を表示（型番列は Issue #383、設計図・換金額列は Issue #554 で追加）
- 各列ヘッダークリックでソート（昇順/降順）
- テキストフィルタ（name / name_ja / model_number / id / faction で絞り込み、Issue #383 で name_ja / model_number を追加）
- 設計図の種別（すべて / 標準配備のみ / 要設計図のみ）で絞り込み（Issue #554）。練習機は設計図を持たないため「すべて」のときだけ出る
- 名前の横に練習機のバッジ（配る勢力があれば「練習機・連邦に配布」など）を表示し、種別（すべて / ショップ機体のみ / 練習機のみ）で絞り込める。練習機の設計図・換金額列は「—」（Issue #680）
- バトルビューアの 3D モデルが無い機体は、名前の先頭に取り消し線付きの「3D」を表示する。判定は機体マスターの ID で行う（`src/lib/battleModel.ts`）
- 編集中の機体は行がハイライト表示

#### 詳細編集フォーム (`MobileSuitEditForm`)

- `react-hook-form` + `zod` によるバリデーション
- 全スペック・武装パラメータを編集可能（型番・日本語名・武器スロット数・ビームジェネレータLvを含む、Issue #383）
- スペック欄で最大 EN・EN 回復量（/秒）を編集（Issue #675）。NPC 機・エース機の編集画面で機体マスターを取り込むと、EN もマスターの値で上書きする。取り込み後はラベルにマスターの値を併記し、異なる値は色を変える
- EN 回復量の下に 100 秒あたりの回復量を表示する（Issue #835）。NPC 機・エース機の編集画面も同じ。保存する値は毎秒のまま
- 「保存」の下の「作成済みの機体にも反映」で、保存済みの EN・最高速度・索敵範囲を作成済みの機体へ反映する（Issue #835）
  - 先に差分（変更前 → 変更後、機体数）をダイアログで見せ、「反映する」で書き込む。差分が無ければ「変更なし」と出す
  - 未保存の変更があるときは押せない。新規追加では出さない
  - 「NPC 機も含める」（既定はオフ）を選ぶと、NPC 機の差分をプレイヤー機と分けて表示し、NPC 機にも反映する（Issue #836）。管理画面で個別に調整した値も上書きする
  - エース機は変えない
- 購入画面用フレーバーテキスト（`flavor_text`、1〜2行推奨）入力欄を追加（`WeaponEditForm` と同様、未入力は `null` に正規化して送信、Issue #483）
- 「設計図」欄で標準配備フラグと重複時の換金額を編集（Issue #554）。換金額の空欄は、新規作成では初期値（価格の20%）、編集では変更なしとして送る
- 「練習機（初期支給機体）」欄で練習機フラグとパイロット登録時に配る勢力を編集（Issue #680）。練習機フラグは新規作成時だけ変えられる。練習機では「設計図」欄を出さず、`blueprint` を送らない
- 配る勢力を設定して保存すると、同じ勢力に配っていた練習機の設定も外れるため、一覧を取り直す（`useAdminMobileSuits`）
- Clone & Edit では配る勢力を引き継がない（1勢力に1機のため）
- 「地形適正」欄で、環境タイプのマスター（`GET /api/admin/environments`）ごとに `S`〜`D` か「既定」を選ぶ（Issue #579）
  - 「既定」はキーを保存しない。戦闘時は環境タイプの既定ランク（`default_terrain_grade`）を使うため、既定ランクを変えると追従する
  - 環境タイプのマスターに無いキー（初期データの `GROUND`・`COLONY`・`UNDERWATER` など）は入力欄を出さず、値をそのまま保存する
  - 環境タイプの追加・編集は [admin-theaters.md](admin-theaters.md) の画面で行う
- フィールド横にインラインエラーメッセージ表示
- 武装リストの動的追加・削除
- 武器数が武器スロット数を超える場合、およびBEAM武器の要求ビームジェネレータLvが機体のビームジェネレータLvを超える場合はクライアント側 (`zod.superRefine`) でもエラー表示（Issue #383）

> [!NOTE]
> `MobileSuitEditForm` は React Compiler（`next.config.ts` の `reactCompiler: true`）対象外の
> `"use no memo"` ディレクティブ付きで実装している。React Compiler の自動メモ化が、
> `react-hook-form` の `register()` でバインドした非制御 `<input>` に対する `reset()` のDOM反映を
> 阻害し、機体選択切り替え時に「勢力」以外のフィールドが前の機体の値のまま更新されない不具合が
> あったため（Issue #388）。同様に非制御inputを`register()`でバインドするフォームを新規実装する
> 場合は同じ問題が起きうる点に注意すること。

#### バランス比較チャート (`MobileSuitRadarChart`)

- `recharts` の `RadarChart` を使用
- 5軸: HP・装甲・機動性・射撃適性・格闘適性
- 各軸は全機体最大値を 100 として正規化
- 選択機体（橙）と全機体平均（シアン点線）の2系列表示

#### Clone & Edit (`CloneDialog`)

- 選択中の機体をコピーして新しい ID を付けて新規追加
- ID バリデーション（スネークケース英数字のみ）

#### ダメージ・命中率シミュレーション (`CombatSimulationPanel`, Issue #381)

- 攻撃側（選択中の機体・武装・パイロットステータス）と防御側（機体一覧から選択・パイロットステータス）を入力
- 距離スライダー・攻撃セクタ選択で条件を調整可能
- 「理論値を計算」で決定論値（命中率・クリティカル率・非クリ/クリダメージ）を表示
- 「N回試行」でモンテカルロ試行を実行し、実測統計値を理論値と並べて表示
- バックエンドAPI: `POST /api/admin/simulate-combat`（詳細は本ドキュメント上部「ダメージ・命中率シミュレーション API」セクション参照）

#### 楽観的更新とロールバック

`useAdminMobileSuits` フックで SWR の `mutate` を使用し、API 呼び出し前にキャッシュを先行更新。
エラー時は自動ロールバック（`rollbackOnError: true`）。

---

## ゲーム側フロントエンドでの `weapon_slot_count` 利用（Issue #392）

管理画面で登録した `weapon_slot_count`（1以上）を、プレイヤー向けのガレージ換装UIでも
反映できるようにした。武器スロットは「MAIN/SUB」の2枠固定ではなく、機体ごとの
`weapon_slot_count` に応じた可変枠数として扱う。

### Backend

- `MobileSuitResponse`（`backend/app/models/models.py`）に `weapon_slot_count: int` を追加。
  `from_mobile_suit()` は第2引数 `weapon_slot_count: int | None` を受け取り、値が未指定の場合は
  `max(len(ms.weapons), 1)` にフォールバックする（後方互換）。
- プレイヤー所持機体（`MobileSuit` テーブル）はマスター機体（`MasterMobileSuit`）と `name` で
  紐づいているため、`MobileSuitService.get_master_mobile_suit_map()` で名前をキーに
  マスターレコードを引き、`weapon_slot_count` / `beam_generator_lv` を
  `GET /api/mobile_suits` などのレスポンス生成時に渡す。
- `WeaponService.equip_weapon()` のスロット範囲検証も、戦闘シミュレーション用の
  固定値 `MAX_WEAPON_SLOTS`（=2、`app/engine/constants.py`）ではなく、対象機体の実際の
  `weapon_slot_count` を用いるように変更（マスターと紐づかない機体は `MAX_WEAPON_SLOTS` に
  フォールバック）。これにより3枠以上の機体でも3枠目以降への装備が可能になる。

### Frontend

- `frontend/src/types/mobileSuit.ts` の `MobileSuit` に `weapon_slot_count?: number` を追加。
- `frontend/src/app/garage/constants.ts` の固定配列 `WEAPON_SLOTS` を廃止し、
  `getWeaponSlots(weaponSlotCount?: number)` 関数に変更。未設定・不正値の場合は
  `DEFAULT_WEAPON_SLOT_COUNT`（=2）にフォールバックする。
- `LoadoutManager.tsx` / `WeaponChangeModal.tsx` の `MAIN/SUB` 決め打ち表記を廃止し、
  「スロット1」「スロット2」…のように可変枠数に対応した表記に変更。

> [!NOTE]
> バトルシミュレーション側（`useBattleSnapshot.ts` の武器選択ロジック）やショップ一覧・詳細、
> `BattleOverlay.tsx` の弾数表示など、3枠目以降の武器を実戦闘に反映させる対応は別Issueとする
> （本Issueのスコープはガレージの換装UIに限定）。

## 換装時のビームジェネレータLv制約（Issue #392）

管理画面の新規追加/更新（`_validate_weapon_constraints()`）では従来から、BEAM武器の
`required_beam_generator_lv` が機体の `beam_generator_lv` を超える場合に `422` を返す
制約があったが、プレイヤーがガレージで武器を換装するAPI（`PUT /api/mobile_suits/{id}/equip`）
にはこの制約が入っていなかった。ビームジェネレータLv不足の機体に高Lv要求のBEAM武器を
装備できてしまう不整合を防ぐため、換装時にも同様の検証を追加した。

### Backend

- `WeaponService.equip_weapon()` からスロット範囲検証・ビームジェネレータLv検証を
  `WeaponService._validate_equip_constraints()` に切り出し、対象機体の `beam_generator_lv`
  （`MobileSuitService.get_master_mobile_suit_map()` で name から解決）と
  装備しようとしている `PlayerWeapon.base_snapshot` の `type` / `required_beam_generator_lv`
  を比較し、不足時は `400` を返す。
- マスターと紐づかない機体は `beam_generator_lv=0` にフォールバックする（後方互換）。
- `MobileSuit.weapons` はスロット番号＝配列インデックスで管理しているため、手前のスロット
  （`0〜slot_index-1`）が未装備のまま先のスロットへ装備しようとした場合も `400` を返す
  （可変スロット対応により発生し得るようになった、スロット番号と配列インデックスのズレを防止）。

### Frontend

- `MobileSuitResponse` に `beam_generator_lv: int` を追加し、`types/mobileSuit.ts` の
  `MobileSuit` にも `beam_generator_lv?: number` を追加。
- `types/weapon.ts` の `Weapon` に `required_beam_generator_lv?: number` を追加。
- `WeaponChangeModal.tsx` で、`weapon.type === "BEAM"` かつ
  `required_beam_generator_lv > selectedMs.beam_generator_lv` の武器は選択不可
  （在庫切れと同様にグレーアウトし、必要Lvを表示）にした。

---

## テスト

### Backend

```bash
cd backend
NEON_DATABASE_URL="sqlite:///test.db" ADMIN_API_KEY="test_key" python -m pytest tests/unit/test_admin_mobile_suits.py -v
```

テスト内容:
- 認証チェック（キーなし / 不正キー）
- GET 一覧取得
- POST 新規追加（正常 / ID 重複 409 / ID 不正 422 / weapons 空 422）
- PUT 更新（正常 / 404 / weapons 空 422）
- DELETE 削除（正常 / 404 / 在庫参照 409）
- DB 永続化確認
- `name_ja` / `model_number` / `weapon_slot_count` / `beam_generator_lv` の保存・既定値（Issue #383）
- 武器数が `weapon_slot_count` を超える場合の 422（新規追加・更新の両方）（Issue #383）
- BEAM武器の `required_beam_generator_lv` が `beam_generator_lv` を超える場合の 422（Issue #383）
- 設計図設定の取得・作成時の指定・更新、価格変更で換金額が変わらないこと、負の換金額 422、設計図マスターが無い機体の保存（Issue #554）
- `max_en` / `en_recovery` の既定値・保存・EN を含まない更新で変わらないこと・負の値 422（Issue #675）

`tests/unit/test_mobile_suit_en_sync.py`（Issue #675）: 作成済みの機体への EN の同期（読み取りのみ・プレイヤー機のみ更新・`include_npc`・キーが無い機体マスターの既定値・冪等性・不正ID）。
`tests/unit/test_admin_mobile_suit_sync.py`（Issue #835）: 差分の確認で書き込まないこと、対象のプレイヤー機だけを変えること、`include_npc` で NPC 機の差分を分けて返し反映すること（Issue #836）、変更なし・404・401。
`tests/test_shop.py` の `test_purchase_mobile_suit_copies_en_from_master`: 購入した機体に機体マスターの EN がコピーされること。

```bash
cd backend
NEON_DATABASE_URL="sqlite:///test.db" ADMIN_API_KEY="test_key" python -m pytest tests/unit/test_admin_combat_simulation.py -v
```

テスト内容 (`tests/unit/test_admin_combat_simulation.py`, Issue #381):
- 認証チェック（キーなし / 不正キー）
- 決定論値の計算式検証（命中率・クリティカル率・クリダメージ倍率）
- パイロットステータス（SHT/INT/TOU）が命中率・クリティカル率に反映されること
- 格闘武器は耐性計算をスキップする現行仕様との整合性
- モンテカルロ試行の実測値が理論値に近似すること（大数の法則）
- 武器ID不正・攻撃セクタ不正・試行回数範囲外の 422 エラー

### admin-tool

```bash
cd admin-tool
npx vitest run tests/unit/
```

テスト内容 (`tests/unit/mobileSuitEditFormValidation.test.ts`):
- `weaponSchema`: id 形式 / 必須フィールド / accuracy 範囲 / type enum など
- `masterMobileSuitSchema`: id 形式 / 価格 / スペック値範囲（EN は0以上の整数、Issue #675） / weapons 必須 1 件以上

テスト内容 (`tests/unit/blueprintSettings.test.ts`, Issue #554):
- 設計図設定のバリデーション（負・小数の換金額はエラー、空欄は許可）
- 新規作成時の初期値、楽観的更新での設定の重ね合わせ、標準配備・要設計図の絞り込み

テスト内容 (`tests/unit/enRecovery.test.ts`, Issue #835): EN 回復量の 100 秒あたりの表示と、不正な値で表示しないこと

テスト内容 (`tests/unit/battleModel.test.ts`): 3Dモデルの有無の判定と、frontend の登録内容との一致

---

## 関連ファイル

- `backend/app/routers/admin.py` — CRUD API ルーター
- `backend/app/services/mobile_suit_service.py` — CRUD ロジック
- `backend/app/core/gamedata.py` — DB 読み書き・TTL キャッシュ
- `backend/app/core/auth.py` — `verify_admin_api_key` 依存関数
- `backend/app/services/mobile_suit_en_sync_service.py` / `backend/scripts/maintenance/sync_mobile_suit_en.py` — 作成済みの機体への EN の同期（Issue #675）
- `backend/app/models/models.py` — `MasterMobileSuit` (テーブルモデル) / `MasterMobileSuitEntry` / `MasterMobileSuitCreate` / `MasterMobileSuitUpdate`
- `backend/scripts/maintenance/export_master_data.py` — DB のマスターを JSON に書き出す
- `backend/scripts/seed/seed_master_data.py` — 書き出したデータを新しい環境へ投入する
- `backend/tests/fixtures/master/mobile_suits.json` — テスト用データ（本番の値とは一致させない）
- `backend/alembic/versions/r1s2t3u4v5w6_add_master_mobile_suits_and_weapons_tables.py` — マイグレーション
- `backend/alembic/versions/u4v5w6x7y8z9_add_model_number_name_ja_slots_beam_lv.py` — 型番/日本語名/武器スロット数/ビームジェネレータLv追加マイグレーション（Issue #383）
- `admin-tool/src/app/mobile-suits/page.tsx` — 管理画面（独立アプリ、ポート3100）
- `admin-tool/src/hooks/useAdminMobileSuits.ts` — CRUD フック
- `backend/app/engine/combat_preview.py` — 1対1 攻撃シミュレーション計算ロジック（決定論値・モンテカルロ）（Issue #381）
- `backend/app/services/combat_simulation_service.py` — シミュレーションサービス（Issue #381）
- `backend/tests/unit/test_admin_combat_simulation.py` — シミュレーションAPIテスト（Issue #381）
- `admin-tool/src/components/admin/CombatSimulationPanel.tsx` — シミュレーションパネルUI（Issue #381）
- `admin-tool/src/hooks/useCombatSimulation.ts` — シミュレーションAPI呼び出しフック（Issue #381）
- `scripts/dev-admin.sh` — admin-tool 起動スクリプト

