# ロスターの取得・更新・編集

[ローカルバトルシミュレータの目次](../local-battle-simulator.md)

## fetch: 参加機体の取得

```bash
cd backend
python -m scripts.simulation.local_sim fetch --pilot user_xxx --npc 7
python -m scripts.simulation.local_sim fetch --ms <機体ID>:A --ms <機体ID>:A --ace 1 --npc 4
python -m scripts.simulation.local_sim fetch --pilot user_xxx --npc 9 --theater solomon --minovsky 0.6 --name solomon_test
```

| オプション | 説明 |
|---|---|
| `--ms <機体ID>[:<チーム>]` | 指定した機体を参加させる（複数指定可） |
| `--pilot <パイロットID>[:<チーム>]` | パイロットの出撃機体（`active_mobile_suit_id`）を参加させる。ID は `pilots.id` か `user_id`（複数指定可）。プレイヤーの出撃機体はエントリーごとに選ぶため `active_mobile_suit_id` が未設定のことがある。その場合はエラーになるので `--ms` で機体を直接指定する（戦域ごとにビルドが異なるため、所有機の先頭へのフォールバックはしない）。Admin Tool ではプレイヤーを選ぶと所有機の一覧が出るので、そこから選ぶ（[ロスター作成](admin-local-sim.md#ロスター作成fetchissue-705)） |
| `--npc N` | 本番の永続化NPCから N 機を選ぶ。足りない分は本番と同様に NPC を生成して補う |
| `--ace N` | エースパイロットをランダムに N 機参加させる。同じエースは重ねない |
| `--ace-id <エースID>` | 必ず参加させるエース（複数指定可）。`--ace N` と併用すると、指定したエースを含めて N 機にする。存在しない ID と重複はエラー（Issue #702、#614） |
| `--theater <戦域ID>` | 戦域。省略すると戦域なし（宇宙） |
| `--minovsky <0〜1>` | ミノフスキー濃度。省略すると戦域の `base_minovsky`（戦域なしなら 0） |
| `--mission <作戦ID>` | 本番の作戦マスター（`missions`）で戦う。[作戦の戦闘](run.md#作戦の戦闘)を参照 |
| `--mission-builder <名前>` | 本番に反映する前の作戦を、リポジトリの定義から作る（`retreat_support`）。`--mission` とは併用できない |
| `--name <名前>` | ロスター名。省略すると日時（例: `20261005-213000`） |
| `--force` | 同名のロスターを上書きする |

参加機体が2機未満のときはエラーにする（作戦では1機以上）。

### 機体の選び方とスナップショット

スナップショットは本番と同じ関数で作る。

| 取得元 | 選び方 | スナップショット |
|---|---|---|
| `--ms` / `--pilot`（プレイヤー） | 指定どおり | エントリー登録と同じ。`WeaponService.resync_mobile_suit_weapons()` の後に `MobileSuitService.build_entry_snapshot()`（地形適正は機体マスターの値） |
| `--ms` / `--pilot`（NPC のパイロット） | 指定どおり。出撃機体が未設定なら所有機の先頭 | マッチングと同じ `build_npc_entry_snapshot()`（`npc_pilot_level` 付き）。初期位置をランダムにし、HP を全快にする |
| `--npc` | `MatchingService.choose_npcs()`。本番の `select_npcs_for_room()` と同じ選び方で、出撃機体を保存しない | 同上。ロスターに入っている機体は選ばない |
| `--npc` の不足分 | `MatchingService._create_npc_mobile_suit()` で生成 | 同上（レベル1） |
| `--ace` / `--ace-id` | `--ace-id` のエースを先に入れ、`--ace` の残りをエースのマスターから重複なしでランダムに選ぶ | `MatchingService.build_ace_mobile_suit()` で作り、`build_npc_entry_snapshot()` |

* チームを付けた機体は、スナップショットの `team_id` にチーム名を入れ、`side` を `PLAYER` にする（本番のチームエントリーと同じ）
* チームを付けない機体と NPC・エースは `team_id` が `null`。本番と同様に個人戦扱い（実行時に `team_id` = 機体ID）
* 生成した NPC・エースの機体ID は本番DBに無い

### ロスターの形式

保存先は `battle_logs/local_sim/rosters/<名前>.json`（gitignore 済み）。世代管理（Sub-Issue 3）の対象外。
手で編集して条件を変えられるよう、整形した JSON で保存する。
スキーマは `backend/scripts/simulation/local_sim/roster.py` の Pydantic モデル（`Roster`）。

```json
{
  "schema_version": 3,
  "name": "solomon_test",
  "fetched_at": "2026-10-05T12:30:00Z",
  "conditions": {
    "theater_id": "solomon",
    "environment": "SPACE",
    "environment_profile": { "environment_id": "SPACE", "sensor_range_multiplier": 1.0, "...": "..." },
    "theater_name": "ソロモン宙域",
    "environment_name": "宇宙",
    "viewer_preset": "SPACE",
    "minovsky_density": 0.6,
    "battlefield": { "obstacles": [], "spawn_zones": [], "obstacle_density": "MEDIUM", "spawn_layout": "CLUSTERED" }
  },
  "entries": [
    {
      "source": {
        "kind": "pilot",
        "mobile_suit_id": "…",
        "pilot_id": "…",
        "pilot_name": "…",
        "ace_id": null
      },
      "is_npc": false,
      "snapshot": { "name": "Zaku II", "team_id": null, "...": "BattleEntry.mobile_suit_snapshot と同じ" }
    }
  ],
  "ace_pilots": [ { "id": "ace_char_aznable", "mobile_suit": { "...": "..." }, "skills": { "flanking": 3 } } ],
  "master_mobile_suits": [],
  "mission": null
}
```

`battlefield.spawn_layout` が無いロスター（Issue #796 より前に取得したもの）は、以前の円周配置で戦う。
新しい配置で試すには、[`refresh`](#refresh-ロスターの更新) で更新する。

| 項目 | 内容 |
|---|---|
| `conditions` | `TheaterService.battle_conditions()` で解決した戦域条件（`BattleConditions` と同じ項目） |
| `conditions.theater_name` / `environment_name` / `viewer_preset` | 戦域・環境タイプの表示名とビューアの背景プリセット。`run` は DB を読まないため、結果に載せる値を取得時に保存する |
| `entries[].source.kind` | `mobile_suit` / `pilot` / `npc` / `generated_npc` / `ace` |
| `entries[].snapshot` | 本番の `BattleEntry.mobile_suit_snapshot` と同じ形式 |
| `ace_pilots` | 参加エースと、作戦に置いたエースの `ace_pilots` マスター。エンジンは戦闘中に `get_ace_pilot_by_id()` でエースのスキルを読むため、`run` はこの値を使って DB を読まずに実行する |
| `master_mobile_suits` | 作戦の機体が参照する `master_mobile_suits`（`created_at` / `updated_at` を除く）。武器の `master_weapon_id` は書き込み済み。`run` はこの値から作戦の機体を作る。`schema_version` 2 以前のロスターは空として読む |
| `mission` | 作戦（[作戦の戦闘](run.md#作戦の戦闘)）。`null` なら `entries` の機体だけで戦う。`schema_version` 1 のロスターは作戦なしとして読む |

### 本番マッチングとの共通化

`MatchingService` から DB に書かない部分を切り出し、本番とローカルシミュレータの両方から呼ぶ。本番の挙動は変えない。

| 関数 | 内容 |
|---|---|
| `MatchingService.choose_npcs()` | 永続化NPCをランダムに選ぶ。DB に書かない。`select_npcs_for_room()` はこれを呼んでから出撃機体を保存する |
| `MatchingService.build_ace_mobile_suit()` | エースのマスター1件から出撃機体を作る。`_create_ace_pilot()` はこれをランダムな1件で呼ぶ |
| `build_npc_entry_snapshot()` | NPC・エースのエントリー用スナップショット |
| `reset_npc_for_battle()` | 永続化NPCの機体を出撃前の状態（ランダムな初期位置・HP全快）に戻す |

### 検証

* `tests/unit/test_local_sim_fetch.py`: 機体の選択、DB に書かないこと、戦域条件、ロスターの保存、Read Only の接続文字列
* ローカルの PostgreSQL に上記の SQL で SELECT 権限だけのロールを作り、`check-readonly` で2つの書き込みが拒否されることと、`fetch` の前後で全テーブルの内容（`pg_dump`）と `pg_stat_user_tables` の書き込み件数が変わらないことを確認した

---

## refresh: ロスターの更新

導入: Issue #802

戦域や機体の設定を変えた後に、保存済みのロスターを更新する。`fetch` し直すのと違い、参加機体は変わらない。

```bash
cd backend
python -m scripts.simulation.local_sim refresh --all --dry-run   # 変わる項目を見る
python -m scripts.simulation.local_sim refresh --all
python -m scripts.simulation.local_sim refresh --roster jungle --units
```

| オプション | 説明 |
|---|---|
| `--roster <名前>` | 更新するロスター（複数指定可）。ファイルのパスは使えない |
| `--all` | 保存済みのロスターをすべて更新する。`--roster` とは併用できない |
| `--units` | 機体も読み直す |
| `--dry-run` | 変わる項目を出すだけで保存しない |

| 対象 | 既定 | `--units` |
|---|---|---|
| 戦域・環境タイプの効果・障害物密度・配置形式 | 更新 | 更新 |
| プレイヤー機・本番の NPC | そのまま | 同じ機体IDで読み直す |
| エース、作戦が参照する機体とエースのマスター | そのまま | マスターから作り直す |
| 自動生成の NPC、本番DBに無くなった機体 | そのまま | そのまま（一覧に出す） |
| ミノフスキー濃度、作戦の定義（`mission.master`）、チーム、機体ID | そのまま | そのまま |

* 上書きの前に、元のファイルを `battle_logs/local_sim/roster_backups/<名前>_<日時>.json` に控える。自動では消さない
* 変わるものが無ければ保存しない。`fetched_at` は `--units` のときだけ新しくする
* 画面で編集したロスターでは、編集した戦域の条件も本番DBの値に戻る（`--units` では機体の値も）。先に `--dry-run` で確かめる
* 更新できないロスター（戦域が本番DBに無いなど）は変えずに理由を出し、残りを続ける。最後に終了コード 1 を返す
* DB は `fetch` と同じ Read Only の接続で読む

テスト: `backend/tests/unit/test_local_sim_refresh.py`

---

## ロスターの編集: roster-save

導入: Issue #703

調整したい値（機体の HP・装甲・機動性・武装、戦域の条件、作戦の敵の編成）を、本番DBのマスターに書かずに試す。
ロスターを編集して別名で保存し、元のロスターと同じシードで `run` して、世代の比較で効果を確かめる。
確かめた値を本番に反映するときは、今までどおり Admin Tool のマスター編集で行う（本機能の対象外）。

### CLI

```bash
cd backend
python -m scripts.simulation.local_sim roster-save --name <名前> [--force] < roster.json
```

| オプション | 説明 |
|---|---|
| `--name <名前>` | 保存するロスター名。標準入力の JSON の `name` は無視してこの名前にする |
| `--force` | 同名のロスターを上書きする。既定では上書きしない |

標準入力のロスターを `Roster`（Pydantic）で検証してから保存する。形式が合わない、またはロスター名が使えないときは、保存せず終了コード 1 で終わる。
Admin Tool に形式の定義を重ねて書かないため、形式のチェックはこの CLI に任せている。保存は DB に接続しない。

### Admin Tool

`/local-sim` の「実行」でロスターを選び、「このロスターを編集」から `/local-sim/rosters/[name]` を開く。

| 区分 | 編集できる項目 |
|---|---|
| 機体（`entries[].snapshot`） | HP・装甲・機動性・索敵範囲・耐性・EN・適性/補正・戦術・欠損部位・武器スロット数・武装・地形適正。機体の複製・取り外し |
| 戦域の条件（`conditions`） | 環境（環境タイプの効果の写しも取り替える）・ミノフスキー濃度・障害物の密度 |
| 作戦（`mission.master`） | 友軍・敵機の機体名・HP・装甲・機動性・ロール・小隊・武器の威力/射程/命中率、機体の複製・取り外し、作戦目標の必要数（`params.required`）。機体マスター・エースを参照する機体は、参照先を表示し、表示名・開始時の HP の割合・ロール・小隊を変える（性能は `master_mobile_suits` / `ace_pilots` の JSON を手で直す） |

* 機体の入力欄は NPC 機・エース機の編集と同じ部品（`MobileSuitSpecSection`・`WeaponListSection`・`TerrainAdaptabilityFields`）と同じ検証（武装数はスロット数以下・武器 ID の重複なし）を使う。
  フォームで扱わない項目（位置・`team_id`・武器の `weapon_type` など）は元の値を引き継ぐ（`mergeWeaponSources()` と同じ考え方）。
  最大 HP を変えると現在 HP も揃える
* フォームを通しても値が変わらなかった機体は、元のスナップショットをそのまま保存する（狙う部位配分の丸めなどを変更として扱わない）
* 元のロスターから変えた値は、琥珀色の枠と「元: …」で強調する。機体ごとに変更点の一覧も出す。複製した機体は「追加した機体」として扱う
* 「名前を付けて保存」は既定で `<元の名前>-edit` に保存する。同名があると 409 になり、「上書きする」にチェックを入れたときだけ上書きする
* 入力が不正なとき（赤い項目、ミノフスキー濃度が 0〜1 の外、作戦の機体の値が数でない）は保存を押せない。最終的な形式のチェックは CLI の `Roster` が行う

### Route Handler

| ルート | 説明 |
|---|---|
| `GET /api/local-sim/rosters/{名前}` | ロスターの JSON を返す。無ければ 404 |
| `POST /api/local-sim/rosters/{名前}/save` | body `{ roster, force? }` を `roster-save` で `{名前}` として保存する。同名があり force でなければ 409、形式が不正なら 422 |

どちらも開発環境（`next dev`）でだけ動く。

### 比較の流れ

1. `/local-sim/rosters/<元>` で値を変えて `<元>-edit` に保存する
2. `/local-sim` で両方のロスターを同じシードで実行する（ラベルを分けると世代を見分けやすい）
3. `/dev/sim` で2つの世代を比較する（[世代の比較](dev-sim.md#devsim-世代の比較とaiの判断の表示)）

### 検証（roster-save）

* `backend/tests/unit/test_local_sim_roster_save.py`: 名前の付け替え、`--force` なしでは上書きしないこと、形式・ロスター名が不正なときは保存しないこと
* `admin-tool/tests/unit/rosterEdit.test.ts`: フォーム値とスナップショットの変換（引き継ぎ・最大 HP・狙う部位配分）、変更点の比較、機体の複製
