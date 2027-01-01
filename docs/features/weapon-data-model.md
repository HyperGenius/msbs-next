# 武器データモデル（`master_weapons` / `player_weapons` / 改造差分）

## 概要

武器改造（強化）機能の実装に向けて、武器データモデルの整理を行った（Issue #404）。
`PlayerWeapon.custom_stats` は以前から `player_weapons` テーブルの予約フィールドとして存在していたが、書き込み・読み取りロジックが一切なく常に空 `{}` だった。本Issueで `custom_stats` のスキーマを定義し、`base_snapshot + custom_stats` をマージして実効スペックを計算するロジックを実装した。

本Issueは**データモデル整理が主目的**であり、UI（改造画面）の実装は別Issueに切り出す。

---

## テーブル構成

```
master_weapons (マスター武器定義)
├── id: str                   ← スネークケースID (例: zaku_mg)
├── name / price / description
└── weapon: JSON               ← Weapon スペック本体

player_weapons (プレイヤー武器インスタンス)
├── id: UUID
├── user_id: str                ← 所有者
├── master_weapon_id: str       ← master_weapons への論理FK
├── base_snapshot: JSON         ← 武器マスターに追従する Weapon スペック（購入時に作り、マスター変更時に同期スクリプトで更新）
├── custom_stats: JSON          ← 強化・改造による差分（本Issueでスキーマ定義）
├── equipped_ms_id / equipped_slot ← 装備状態の正
└── acquired_at: datetime
```

`MobileSuit.weapons`（JSON列）はバトルエンジンが直接参照するためのスナップショットであり、装備操作のたびに `PlayerWeapon` の内容（`base_snapshot + custom_stats` のマージ結果）が dual-write される。装備状態やスペックの問い合わせは常に `PlayerWeapon` 側を正として使うこと。1スロット1武器は `UniqueConstraint(equipped_ms_id, equipped_slot)` で担保する。

---

## `weapon_power`（機体強化）と武器改造の関係 — 方針(b)を採用

既存の機体強化機能 `EngineeringService` には `weapon_power` という強化項目があり、装備中の**全武器**の `MobileSuit.weapons[*].power` に一律加算する（`_apply_weapon_power_upgrade`）。Issue #404 の時点では加算値をどこにも記録していなかったため、武器を外す・付け替えると強化投資が失われる制約があった。この制約は Issue #657 で解消した（下記「機体強化の加算値を機体に持つ」）。

本Issueでは、以下の理由から **`weapon_power` を武器インスタンス単位の `custom_stats` へ統合しない（方針(b)）** ことを決定した:

- 過去に武器を付け替えたプレイヤーは、その時点で強化投資が既に失われている。現在の `MobileSuit.weapons[*].power` と `PlayerWeapon.base_snapshot` の差分は「現在装備中の武器」についてしか計算できず、正確な移行スクリプトを書けない
- 既存データを破壊せずに済む安全な選択肢を優先した

そのため `weapon_power` は「機体側のパイロット/システム補正」として用途を再定義し、`EngineeringService` の実装はそのまま維持する。武器インスタンス単位の改造（`custom_stats`）とは別軸の強化として、コード上のコメント・将来のUIコピーで明確に区別する（`EngineeringService` docstring 参照）。

この決定に伴い、**Alembic マイグレーションは本Issueでは不要**（`custom_stats` は既存カラムで、スキーマ変更を伴わない）。

### 機体強化の加算値を機体に持つ（Issue #657）

以前は `weapon_power` の加算値を記録していなかった。そのため `MobileSuit.weapons` を書き直す処理が、加算を消していた。

- 購入した武器のスロット: `resync_mobile_suit_weapons`（バトルエントリー時・武器改造時）が `base_snapshot + custom_stats` で置き換えていた。払ったクレジット分の威力が、次のエントリーで消えていた
- 初期装備のスロット: 武器マスターの同期（Issue #656）が、マスターの `power` で上書きしていた

加算値を `MobileSuit.weapon_power_bonus`（int、既定 0）に持つようにした。`MobileSuit.weapons[*].power` には引き続き加算済みの値を書く。バトルエンジン・フロントエンドは `MobileSuit.weapons` をそのまま読めばよい。

`MobileSuit.weapons` を書き直す処理は、すべて `EngineeringService.add_weapon_power_bonus(power, bonus)` で加算値を足し直す。

| 処理 | 書き込む威力 |
|---|---|
| 機体強化（`_apply_weapon_power_upgrade`） | `weapon_power_bonus` を `WEAPON_POWER_INCREASE` 増やし、全スロットの威力にも同じ値を足す |
| 装備（`equip_weapon`）・resync（`resync_mobile_suit_weapons`） | `WeaponService.build_slot_weapon`: `base_snapshot + custom_stats` の威力 + `weapon_power_bonus` |
| 武器マスターの同期の初期装備スロット | マスターの威力 + `weapon_power_bonus` |

- 加算後の威力は `MAX_WEAPON_POWER_CAP` で止める。元の威力が上限以上の武器には足さない（以前は上限まで下げていた）
- 武器を付け替えても加算値は機体に残り、新しい武器にも足される
- 強化コストと上限判定は、従来どおりスロット0の武器の威力から計算する

#### 既存データの移行

マイグレーション `o9c0d1e2f3a4` は `weapon_power_bonus` を 0 で追加する。既存の機体の加算値は `backend/scripts/maintenance/backfill_weapon_power_bonus.py` で推定して設定する（使い方は `backend/scripts/maintenance/README.md`）。

- 各スロットの「威力 − 加算前の威力」を求める。加算前の威力は、購入した武器なら `base_snapshot + custom_stats`、初期装備なら武器マスターの値
- 差の最大値を `WEAPON_POWER_INCREASE` の倍数に切り捨てて加算値にする。購入した武器のスロットは resync で加算が消えている場合があるため、最大値を採る
- 設定後に resync し、購入した武器のスロットに加算を戻す
- 加算値を正確に復元できない場合がある。武器マスターの威力を後から変えた場合は、初期装備の差がずれる。初期装備をすべて外した機体は、差が残っていない。差がスロット間で揃わない機体は、スクリプトが「※差がスロット間で揃っていません」と表示する
- `sync_weapon_master.py` より先に実行する。同期は初期装備の威力をマスターの値 + `weapon_power_bonus` に直すため、`weapon_power_bonus` が 0 のままだと推定に使う差が消える

---

## `custom_stats` スキーマ

`app/models/models.py` の `WeaponCustomStats`（`SQLModel`、テーブル定義ではなくスキーマ定義用）:

| キー | 型 | デフォルト | 説明 |
|---|---|---|---|
| `power_bonus` | `int` | `0` | 威力への加算値 |
| `accuracy_bonus` | `float` | `0.0` | 命中率への加算値(%) |
| `upgrade_level` | `int` | `0` | 改造レベル（将来の改造ツリー・表示用、現状は算出に使用しない） |
| `aim_distribution` | `dict[str, float] \| None` | `None` | 狙う部位配分のユーザー設定上書き（Issue #505）。`power_bonus`/`accuracy_bonus` と異なりクレジットを消費しない無償の戦術設定。詳細は `docs/features/mobile-suit-parts.md` の「武器ごとの狙う部位配分と距離減衰」を参照 |

`custom_stats` カラム自体は引き続き自由形式の `dict`（JSON）。キー欠損時は `WeaponCustomStats` のデフォルト値（0/未変更、`aim_distribution` は `None`）として扱われるため、既存の空 `{}` の行も安全にマージできる。

---

## 実効スペックのマージ

`app/services/weapon_service.py` の `WeaponService.apply_effective_spec(base_snapshot, custom_stats) -> Weapon`:

```python
diff = WeaponCustomStats(**custom_stats)
merged = dict(base_snapshot)
merged["power"] = merged.get("power", 0) + diff.power_bonus
merged["accuracy"] = merged.get("accuracy", 0.0) + diff.accuracy_bonus
return Weapon(**merged)
```

`WeaponService.equip_weapon` は装備時、`MobileSuit.weapons` に書き込む値としてこのマージ結果を使用する（`base_snapshot` をそのまま書き込んでいた従来の実装から変更）。これにより、将来 `custom_stats` に改造差分が書き込まれるようになれば、装備し直すだけでバトルエンジン側にも反映される。

本Issue時点では `custom_stats` を書き込むAPI・UIは未実装だったが、Issue #411（`power_bonus`/`accuracy_bonus` の武器改造）・Issue #505（`aim_distribution` の狙う部位配分設定）でそれぞれ書き込みAPIが追加されている。

---

## 関連ファイル

- `backend/app/models/models.py` — `WeaponCustomStats`、`PlayerWeapon.custom_stats` の docstring 更新
- `backend/app/services/weapon_service.py` — `apply_effective_spec` 追加、`equip_weapon` を更新
- `backend/app/services/engineering_service.py` — `weapon_power` の位置づけをdocstringで明記
- `backend/tests/unit/test_weapon_custom_stats.py` — マージロジックのユニットテスト
- `backend/tests/test_weapon_shop.py` — 装備フローで改造差分が反映されることのテスト（`test_equip_weapon_reflects_custom_stats_bonus_in_mobile_suit_weapons`）
- `frontend/src/types/shop.ts` — `WeaponCustomStats` 型、`PlayerWeapon.custom_stats` の型を具体化

---

## 武器改造機能（Issue #411）

`custom_stats`（`power_bonus` / `accuracy_bonus`）を実際に読み書きする改造ロジック・APIを実装した。UI（改造画面）は本Issueの対象外で別Issueに切り出す。

### `WeaponEngineeringService`（`app/services/weapon_engineering_service.py`）

`EngineeringService`（機体強化）と同様に、サーバーサイドで段階コスト計算・上限キャップ検証を行い `pilot.credits` を消費する。対象は `PlayerWeapon` インスタンス単位で、**未装備の武器も改造可能**（`weapon_power` と異なり、改造投資は武器を外しても失われない）。

- `power_bonus`: 1ステップ +5、コスト `int(60 * (1 + current_bonus / 30))`
- `accuracy_bonus`: 1ステップ +1.0、コスト `int(100 * (1 + current_bonus / 5))`
- 上限キャップは **base値（`base_snapshot`）に対する倍率**で表現する（絶対値キャップの `weapon_power` とは計算方法が異なる点に注意）:
  - `power_bonus`: 実効値（`base.power + power_bonus`）が `base.power` の **200%** に達するまで
  - `accuracy_bonus`: 実効値が `base.accuracy` の **130%** に達するまで
- 改造回数の上限はなし（キャップまで何度でも改造可能）。失敗要素・改造のリセット機能はなし

### APIエンドポイント（`app/routers/player_weapons.py`）

- `POST /api/player-weapons/{pw_id}/upgrade` — `{ target_stat, steps }` を受け取り改造を実行
- `GET /api/player-weapons/{pw_id}/upgrade-preview/{stat_type}` — 次の1ステップのコスト・変化後の値をプレビュー

### バトルへの反映（装備中武器を改造した場合）

装備時の dual-write（`equip_weapon`）だけでは、装備中の武器を後から改造しても `MobileSuit.weapons` に反映されない。これを解消するため `WeaponService.resync_mobile_suit_weapons(session, mobile_suit)` を新設し、バトルエントリー登録時（`app/routers/entries.py` の `create_entry`、機体スナップショットを保存する直前）に呼び出すことで、**再装備しなくてもバトル開始前に改造差分が反映される**。

**Issue #476 追記**: 上記のバトルエントリー時resyncだけでは、装備換装（Loadout）画面の威力/命中ランク表示（`MobileSuit.weapons[slot]` を参照）が改造直後に更新されず、次のバトルエントリーまで古いランクのまま表示され続ける不具合があった。武器改造モーダル（`PlayerWeapon.base_snapshot + custom_stats` を都度計算する実効値を参照）とのランク表示乖離として顕在化した。これを解消するため、`WeaponEngineeringService.upgrade_stat()` 内でも改造対象の `PlayerWeapon.equipped_ms_id` が設定されている場合（＝装備中）は `WeaponService.resync_mobile_suit_weapons()` を呼び出し、改造完了と同時に `MobileSuit.weapons` を再同期するようにした。バトルエントリー時のresyncは引き続き保持している（安全のための二重呼び出しだが、`resync_mobile_suit_weapons` は冪等な全量再計算のため無害）。

### フロントエンド

- `frontend/src/types/shop.ts`: `WeaponUpgradeRequest` / `WeaponUpgradeResponse` / `WeaponUpgradePreview` 型を追加
- `frontend/src/services/weaponEngineering.ts`: `upgradePlayerWeapon` / `getWeaponUpgradePreview`（`services/upgrades.ts` と同型のAPIクライアント）。UIからの呼び出しは別Issueで実装

## 今後の拡張（別Issue）

- 武器改造UI（Garage/Engineering画面への統合、コスト・プレビュー表示）
- `docs/features/garage-weapon-inventory.md` の所持武器一覧に改造状態（`custom_stats` 由来の差分）を表示する拡張
- 改造の種類・コスト体系をマスターデータ化するかどうかの検討（現状は対象外）

---

## 武器マスターの変更をコピー先へ同期する（Issue #656）

武器スペックは参照ではなくコピーで持たれている。武器マスター（`master_weapons`）を変えても、次のコピーは自動では変わらない。`backend/scripts/maintenance/sync_weapon_master.py` で同期する（使い方は `backend/scripts/maintenance/README.md`）。

| 同期先 | いつ書かれるか | 同期のしかた |
|---|---|---|
| `player_weapons.base_snapshot` | 武器の購入時 | マスターの値で上書きする。`custom_stats`（改造差分・部位配分の上書き）は触らない |
| `mobile_suits.weapons` の購入した武器のスロット | 装備時の dual-write、`resync_mobile_suit_weapons` | `base_snapshot` を直したあと、`resync_mobile_suit_weapons` で作り直す |
| `mobile_suits.weapons` の初期装備のスロット（`player_weapons` の行が無い） | 機体の購入・スターター機体・NPC 機体の作成時に、機体マスターの `specs.weapons` をコピー | マスターの値で上書きする。`power` はマスターの値 + `weapon_power_bonus`。初期装備は改造できないものとして扱う |
| `master_mobile_suits.specs.weapons` | 機体マスターの登録・編集時 | マスターの値で上書きする。これから作られる機体のコピー元になる |

- `base_snapshot` は「購入時のスペック」ではなく「武器マスターに追従するスペック」として扱う。
- 同期するのは `WeaponSpecBase` のスペックフィールドと `name`。`id` と `master_weapon_id` は対応付けのキーなので変えない。スロットは `master_weapon_id`、無ければ `id` で武器マスターと対応付ける。
- 機体マスターの武器は既定値のキーを省いて保存されているため、キーが無いフィールドは既定値として比べる。差分のあるキーだけを書き足す。
- 武器マスターに無い武器（練習機の専用武器）は、機体の `master_mobile_suit_id` が指す機体マスターの `specs.weapons` を元に、初期装備のスロットだけを同期する（#808）。
- エースパイロット（`ace_pilots.mobile_suit.weapons`）は武器マスターとの対応付けが保証されないため更新しない。差分の件数だけを表示する。
- エントリー済みの `battle_entries.mobile_suit_snapshot` はエントリー時点のスナップショットなので対象外。次のエントリーから反映される。
- 機体強化（`weapon_power`）の加算は `weapon_power_bonus` から足し直すため、同期で消えない（#657）。

### Actions からの実行（Issue #662）

`.github/workflows/sync-weapon-master.yml`（`workflow_dispatch` のみ）から手動で実行できる。接続先は `secrets.NEON_DATABASE_URL`。

| 入力 | 既定 | スクリプトへの渡し方 |
|---|---|---|
| `weapon_ids` | 空（全武器） | `--weapon-id` |
| `fields` | 空（全フィールド） | `--fields` |
| `apply` | `false` | `true` のときだけ `--apply --yes` |

- 既定は読み取りのみ。差分はジョブのログとジョブサマリーに出る。サマリーの先頭に実行モード・入力値・実行者を書く。
- `apply: true` でも、書き込む前に同じ差分を出す。読み取りのみで確認したときの差分と見比べられる。
- 入力は `env:` で環境変数として渡し、シェルで引用符付きで展開する。`concurrency` で同時実行は1つに限る。
- 不正な武器IDやフィールドではスクリプトが異常終了し、ジョブも失敗する。
- 定期実行と pre-commit は採らない。承認なしで全ユーザーのデータへ広がること、行ロックなしの書き戻しが同時の装備変更を上書きすることが理由。
- 同期後も、マスターデータのキャッシュ（`MASTER_DATA_CACHE_TTL_SEC`）が切れるまでショップの表示は古い値のまま。

実装は `app/services/weapon_master_sync_service.py` の `sync_weapon_master`。commit せずに変更を session に積むので、スクリプトは結果を表示してから commit か rollback を選ぶ。autoflush を止めているので、読み取りのみの実行では DB に書き込まない。

---

## 武器スロットの部位ロール化（Issue #502, #501 Phase 1）

`equipped_slot`（整数index）に「部位」の意味を持たせるため、スロットindexと部位ロールの対応を明文化した。**本フェーズはラベリング・UI表示の整備のみが目的で、持ち替えペナルティやエンジン側の武器選択制約（`_select_weapon_fuzzy()`）は導入しない。**

### スロットindex→部位ロール対応

| スロットindex | 部位ロール |
|---|---|
| 0 | 右腕（`RIGHT_ARM`） |
| 1 | 左腕（`LEFT_ARM`） |
| 2以降 | 武装ラック（`RACK`、1始まりの連番でラベリング: ラック1, ラック2, ...） |

- `backend/app/engine/constants.py`: `WEAPON_SLOT_ROLE_RIGHT_ARM` / `WEAPON_SLOT_ROLE_LEFT_ARM` / `WEAPON_SLOT_ROLE_RACK` と `get_weapon_slot_role(slot_index) -> str` を追加。`PlayerWeapon.equipped_slot`（`backend/app/models/models.py`）自体のスキーマ変更はなし（既存の整数indexをそのまま解釈する）
- `frontend/src/app/garage/constants.ts`: `getWeaponSlots()` が生成するラベルを `Slot N` / `スロットN` から `Right Arm` / `Left Arm` / `Rack N`（`右腕` / `左腕` / `ラックN`）に変更。単一のスロットindexからラベルだけを解決したい箇所向けに `getWeaponSlotLabel(index)` も追加した
- `weapon_slot_count` が2以下のMS（右腕・左腕のみ）にもそのまま適用できる。腕を持たないMS（部位欠損）の正式対応は本フェーズのスコープ外（Phase 2以降または別Issueで検討）
- `active_weapon_index` は現状 `targeting.py`/`combat.py`/`simulation.py` のどこからも参照されておらず、戦闘中の武器選択は `_select_weapon_fuzzy()` がスロット概念を無視して自由に選択している（＝「持ち替え」制約自体がエンジン内に存在しない）。本フェーズはこの状態を変更しない

### 両手持ち（Issue #854）

武器スペックの `is_two_handed`（既定 `false`）が真の武器は、右腕（index 0）にだけ装備できる。
装備している間は左手がふさがるため、index 1 もラックになり、ラックの番号が1つずれる（1 → ラック1、2 → ラック2）。

- スロットの役割: `get_weapon_slot_role(slot_index, both_hands_used=...)`。フロントエンドは `usesBothHands()`（`src/utils/weaponSlots.ts`）の結果を `getWeaponSlots()`・`getWeaponSlotLabel()` に渡す。Admin Tool の `weaponSlotLabel()` も同じ
- 検証: プレイヤーの装備は `_validate_equip_constraints()` が `400`、機体マスター・NPC 機・エース機は `validate_two_handed_weapons()` が `422` で断る
- 命中や威力の補正は無い。両手持ちの強さは、武器の値そのものに含める
- 武器の JSON 列に入るため、マイグレーションは無い。項目の無い既存の武器は片手になる

### バトルビューアでの表示（Issue #764）

3D ビューアは、この対応に合わせて武器を右手・左手・背中に付ける。対応は `frontend/src/components/BattleViewer/models/loadout.ts` にもあるため、変えるときは両方を直す。
武器の形は武器名で選ぶ。詳しくは [battle-viewer-feature.md](battle-viewer-feature.md) の「装備中の武器と盾」を参照。

### 表示が変わる箇所

`getWeaponSlots()` を利用する `LoadoutManager.tsx`（装備換装スロット表示）・`WeaponInventoryList.tsx`（未装備武器の装備先スロット選択）は変更不要で新ラベルが自動反映される。装備済みスロット表示（`WeaponInventoryList.tsx` の「→ {MS名}へ移動（スロットN）」）のみ `getWeaponSlotLabel()` を使うよう個別に更新した（`getWeaponSlots()` はMSの `weapon_slot_count` が必要だが、この表示は装備先MSのスロット総数を問わずindexのみから解決できるため）。

### 関連ファイル

- `backend/app/engine/constants.py` — 部位ロール定数・`get_weapon_slot_role()`
- `backend/tests/unit/test_weapon_slot_roles.py` — 対応関係のユニットテスト
- `frontend/src/app/garage/constants.ts` — `getWeaponSlots()` のラベル変更、`getWeaponSlotLabel()` 追加
- `frontend/src/app/garage/components/WeaponInventoryList.tsx` — 装備済みスロット表示を新ラベルに更新
- `frontend/tests/unit/garageConstants.test.ts` — ラベリングのユニットテスト

---

## テスト

```bash
cd backend && python -m pytest tests/unit/test_weapon_custom_stats.py tests/test_weapon_shop.py tests/test_weapon_engineering.py --tb=short
cd frontend && ./node_modules/.bin/tsc --noEmit
cd frontend && npx vitest run tests/unit/weaponEngineeringService.test.ts
```
