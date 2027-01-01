# CLAUDE.md

このファイルは、Claude Code が `admin-tool` ディレクトリで作業する際の方針を記述します。
リポジトリ全体の規約はルートの `CLAUDE.md` を参照してください。

## Admin Tool の基本方針: Garage でできることは Admin Tool でもできるようにする

プレイヤーが Garage 画面（`frontend/src/app/garage/`）で機体に対してできる操作は、
管理者が Admin Tool から NPC 機体・エース機体に対しても行えるようにする。
NPC の挙動確認・バランス調整を、プレイヤーと同じ条件で行えるようにするため。

- Garage に機能を追加・変更する場合は、Admin Tool の NPC 機体（`/npcs`）とエース機体（`/ace-pilots`）にも対応する操作があるか確認する。
- 対応がない場合は、同じ PR で追加するか、下表の「未対応」に追記したうえで Issue を起票する。
- Admin Tool ではクレジット消費や改造段階を経由しない。最終的な値を直接編集できればよい。

### Garage と Admin Tool の対応表

| Garage の操作 | Garage 側の実装 | Admin Tool（NPC 機・エース機） |
|---|---|---|
| 機体名の変更 | 画面なし（API は `PUT /api/mobile_suits/{id}`） | 対応済み（機体タブ） |
| 戦術（ターゲット優先度・交戦距離） | `TacticsSelector` | 対応済み（機体タブ） |
| 戦術（武装持ち替えポリシー `weapon_switch_policy`） | `TacticsSelector` | 対応済み（機体タブ） |
| 機体ステータス強化（HP・装甲・機動性・適性/補正） | `StatusTab` / `/api/engineering/*` | 対応済み（値を直接編集。適性/補正は NPC 機のみ） |
| 機体ステータス強化（武器威力 `weapon_power`） | `StatusTab` | 対応済み（武装タブで各武器の威力を直接編集） |
| 武装の装備変更（インベントリから武器スロットへ） | `WeaponChangeModal` / `PUT /api/mobile_suits/{id}/equip` | 対応済み（武装タブで武器マスターから選択、または手入力。スロット数は機体タブで設定し、超える武装は保存できない） |
| 武器改造（威力・命中ボーナス） | `WeaponUpgradeModal` / `/api/player-weapons/{id}/upgrade` | 対応済み（各武器の威力・命中率を直接編集） |
| 狙い部位配分（`aim_distribution`） | `AimDistributionEditor` | 対応済み（武装タブで武器ごとに % で編集。検証は Garage と共通） |

## NPC 機体・エース機体のデータの持ち方

- 通常 NPC 機: `mobile_suits` テーブルの行（`user_id = 'npc-{uuid}'`、`side = 'ENEMY'`）。武装は `mobile_suits.weapons`（JSON）に機体ごとに保存する。
  プレイヤーと違い `player_weapons` の行を持たないため、`weapons` の JSON がそのままバトルで使われる。
- エース機: `ace_pilots.mobile_suit`（JSON）が雛形。マッチングのたびに `mobile_suits` へコピーされる。
  Admin Tool で編集するのは雛形の方。コピー後の `mobile_suits` の行は編集対象にしない。
- 武器スロット数（`weapon_slot_count`）は `mobile_suits.weapon_slot_count` → 機体名で引いた機体マスター → `max(装備数, 2)` の順に解決する
  （`resolve_weapon_slot_count()`、Issue #543）。プレイヤー機は NULL のまま機体マスターから解決する。
  NPC 機は機体名が `"{機体マスター名} (NPC)"` で機体マスターを引けないため、機体ごとに値を持つ。エース機は雛形の `mobile_suit.weapon_slot_count` をマッチング時にコピーする。
- NPC 機・エース機の武装は、本数がスロット数以下で、武器 ID が重複しないこと（弾数・クールダウンを武器 ID で管理するため）。
  ビームジェネレータLv の条件は適用しない。

## 機体・武器を足すときは、バトルビューアの形も確認する

機体マスター・武器マスターは Admin Tool だけで足せるが、バトルビューアの 3D の形はフロントエンドのコードにある。

- 新しい機体は、形を登録するまで既定の人型で表示される
- 新しい武器は、武器名で形が決まる。名前で分からなければ、格闘は剣、射撃はライフルになる
- 武器名を変えると、ビューアでの形も変わることがある
- 武器の並び順は、持つ場所（右手・左手・背中）になる

形の足し方は `docs/features/battle-viewer/mobile-suit-models.md` の「機体を足すとき」「武器の形を足すとき」を参照。

## 画面を変えるとき

利用者は管理者だけなので、見た目の比較より、値が正しく保存・反映されることを優先する。`/ui-shots` での撮影は要らない。

- 着手前: 部品の配置に迷うときだけ、案を見せてユーザーに確認する。迷わなければ、そのまま実装してよい
- 実装後: 使い捨ての SQLite につないだバックエンドとブラウザで、操作から DB の値までを確かめる。共有の DB（`backend/.env` の `NEON_DATABASE_URL`）は使わない
- PR には、確かめた操作と、確かめていない画面を書く

## フォーム実装の注意

- `react-hook-form` を使うフォームコンポーネントには `"use no memo"` を付ける。React Compiler の自動メモ化が `reset()` を阻害するため（Issue #388）。
- 機体スペック・武装の入力欄は `src/components/admin/MobileSuitSpecFields.tsx` の共通部品を使う。NPC 機とエース機で入力項目をそろえるため。
- フォームで扱わない武器項目（`weapon_type` / `cooldown_sec` / `fire_arc_deg` 等）は、送信時に同じ武器 ID の取り込み元から引き継ぐ（`mergeWeaponSources()`）。引き継がないと既定値に戻ってしまう。
  機体マスターのフォームでは、同じ目的の `mergeMobileSuitSpecs()` を使う。
  取り込み元は、既存の武装・機体マスターから取り込んだ武装・武器マスターから追加した武装（`WeaponListSection` の `onImportWeapon`）。
- `tactics` はフォームで扱わないキーも既存値とマージして送る（`mergeTactics()`）。丸ごと送ると、そのキーが保存時に消えるため。
