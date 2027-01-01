# 状態と出来事の表示

[BattleViewer 仕様書の目次](../battle-viewer-feature.md)

## 自機向き・ターゲット方向の可視化

### 概要

自機MSの向き矢印、ターゲット照準線、ターゲットMSのハイライトを3Dシーンに表示する。

### 1. 自機向き矢印（Heading Arrow）

自機の足元から現在の胴体向きに青い矢印を表示する。

| 項目 | 内容 |
|------|------|
| データソース | `BattleLog.heading`（度数法、XZ平面）|
| 実装 | `THREE.ArrowHelper`（`<primitive>`経由） |
| 色 | `0x4488ff`（青系） |
| 対象 | 自機のみ（敵MSには表示しない） |

```typescript
// MobileSuitMesh.tsx 内部
const headingRad = (heading * Math.PI) / 180;
const dir = new THREE.Vector3(
    Math.sin(headingRad), 0, Math.cos(headingRad)
).normalize();
const arrow = new THREE.ArrowHelper(dir, origin, 0.8, 0x4488ff, 0.3, 0.2); // 長さは機体の高さに対する比率
```

### 2. ターゲット照準線

自機からターゲット敵MSに向けた破線を描画する。

| 項目 | 内容 |
|------|------|
| データソース | `UnitSnapshot.targetId`（TARGET_SELECTION ログから追跡） |
| 実装 | `THREE.LineDashedMaterial` + `THREE.Line`（`<primitive>`経由） |
| 色 | `0xff4444`（赤系） |
| 表示条件 | ターゲットが存在し、かつターゲットMSが生存している場合のみ |

### 3. ターゲットMSハイライト

現在ターゲットされている敵MSをハイライト表示する。

| 項目 | 内容 |
|------|------|
| 実装 | `emissiveIntensity` 増加（0.3 → 1.2）+ 赤いリング（`THREE.RingGeometry`） |
| リング色 | `0xff4444`（赤系） |
| 表示条件 | `isTargeted === true`（`enemy.id === playerState.targetId`） |

### データフロー

```
BattleLog (heading, target_id in TARGET_SELECTION)
  → getBattleSnapshot → UnitSnapshot.heading / UnitSnapshot.targetId
  → BattleViewer.playerState (heading, targetId を自動引き継ぎ)
  → BattleScene
      ├── MobileSuitMesh (player) : heading prop → 向き矢印
      ├── MobileSuitMesh (enemy)  : isTargeted prop → ハイライトリング
      └── TargetLine              : playerPos + targetPos → 照準線
```

### UnitSnapshot 拡張

```typescript
interface UnitSnapshot {
    pos: { x: number; y: number; z: number };
    hp: number;
    en: number;
    ammo: Record<string, number>;
    warnings: WarningType[];
    heading?: number;    // 現在の胴体向き（度数法）
    targetId?: string;   // 現在のターゲットMS ID
}
```

### 実際に使用した武器の特定（EN/弾薬消費計算）

`getBattleSnapshot`（`useBattleSnapshot.ts`）は ATTACK ログの EN/弾薬消費を計算する際
（EN は `details.en` の無い旧ログのみ。「EN ゲージ（Issue #534）」参照）、
`BattleLog.weapon_id` から `initialMs.weapons` 内の該当武器を検索して使用する。

- `log.weapon_id` が存在する場合: 一致する武器を `initialMs.weapons` から検索
- `log.weapon_id` が存在しない場合（旧バトルログとの後方互換）、または一致する武器が見つからない場合: 先頭武器（`initialMs.weapons[0]`）にフォールバック

`BattleLog` には `is_crit`（クリティカルヒット判定）も含まれる（バックエンドの `combat.py` で判定済みのbool値をそのまま保持）。

---

## EN ゲージ

導入: Issue #534

### 概要

左上オーバーレイ（`BattleOverlay`）の EN ゲージを実際の EN 残量に追従させる。
EN 不足は3Dシーン上のアイコンではなく、この EN ゲージの色と点滅で示す。

### 1. EN 残量の算出（`getBattleSnapshot`）

バックエンドは EN を消費したログの `details.en` に消費後の EN 残量を記録する（Issue #533、
[battle-log-feature.md](../battle-log-feature.md) 参照）。自機の直近の記録を基準値とし、次の記録までは経過秒から算出する。

| 状態 | EN 残量 |
|---|---|
| 通常時 | `min(max_en, 基準値 + en_recovery × 経過秒)` |
| ブースト中（`BOOST_START`〜`BOOST_END`） | `max(0, 基準値 − boost_en_cost × 経過秒)`（回復しない） |

- 基準値にするログは `ATTACK` / `MISS`（EN 武器）、`BOOST_START`、`BOOST_END`。
- `en_recovery` / `boost_en_cost` が未指定の機体はバックエンドの既定値（100 /s、5.0 /s）を使う（`utils/index.ts` の `DEFAULT_EN_RECOVERY` / `DEFAULT_BOOST_EN_COST`）。
- `details.en` の無い旧ログは、従来どおり ATTACK ログごとに `en_cost` を減算する（回復は反映しない）。
- 基準値とブースト状態は `SnapshotCache` のエントリに持つため、シークで巻き戻したときも先頭からの再計算で同じ値になる。
- 返す EN は小数を含む。表示時に `Math.round()` する。

### 2. 低残量の赤色表示

EN 比率が `EN_WARNING_THRESHOLD`（20%）未満の間、ゲージと「EN:」ラベルをシアンから赤（`bg-red-500` / `text-red-400`）にする。
色の切り替えは既存のゲージ幅と同じ `transition-all duration-300`。

### 3. EN 不足イベントでの点滅

自機の次のログの時刻を再生位置が通過したとき、EN ゲージを 2 回点滅させる（0.3s × 2）。

| ログ | 判定条件 |
|---|---|
| `WAIT` | `details.reason_code === "EN_SHORTAGE"`（EN 武器が使用不可） |
| `BOOST_END` | `details.reason_code === "EN_DEPLETED"`（EN 枯渇でブースト打ち切り） |

- 判定は `isEnShortageLog()`、通過したイベントの検出は `findLatestEnShortageEvent()`（どちらも `useBattleSnapshot.ts`）。
- `BattleOverlay` の `useEnShortageBlink` が前回の再生位置を ref に持ち、`(前回, 今回]` の区間にイベントがあれば
  ゲージ要素を Web Animations API（`element.animate()`）で点滅させる。点滅中に次のイベントが来たら前の点滅を
  `cancel()` してから再生するので、最初から 2 回点滅し直す（点滅が重ならない）。
- 点滅に React の state を使わない。レンダー中や effect 内で state を更新すると再レンダーが余分に走るため。
- 一時停止中は再生位置が変わらないため発火しない。巻き戻した場合は点滅を解除し、過去のイベントでは発火させない。
- 「最善の武器が EN 不足で選択候補から外れた」ケースは対象外。

### 4. 3Dシーンの EN 不足アイコンの廃止

`MobileSuitMesh` の ⚡「EN不足」アイコンと、`getBattleSnapshot` の `'energy'` 警告を削除した（`WarningType` からも削除）。
従来の EN 推定は減る一方だったため、一度点灯すると消えず実態と逆の情報を出していた。
弾切れ・クールダウンのアイコンは従来どおり。

### 5. Storybook

`BattleViewer/Scenario` の `EnShortage` で、連射による減少 → ブーストで枯渇（点滅）→ EN 不足の WAIT が 2 回（点滅し直し）→ 回復 を確認できる。

---

## チャプタートラック（`ChapterTrack.tsx` / `useBattleChapters.ts`）

「読むログ」ではなく「ジャンプ先」として位置づけたコンポーネント。自機・自チーム関連ログのうち、以下の**有意なイベントのみ**
を抽出する（通常の `ATTACK`/`MISS` は対象外とし、3Dシーン側の攻撃演出（射線・武器名・着弾数字）と HUD ログ行で表現する。Issue #531）。

| 種別 | 抽出条件 |
|---|---|
| `COMBO` | `action_type === "MELEE_COMBO"` かつ自機が `actor_id` |
| `CRITICAL` | `action_type === "ATTACK"` かつ `is_crit === true`、自機が `actor_id`/`target_id` のいずれか |
| `DESTROYED_SELF` | `action_type === "DESTROYED"` かつ `actor_id` が自機。ラベルは「自機が撃破された」 |
| `DESTROYED_ALLY` | `action_type === "DESTROYED"` かつ `actor_id` が僚機（Issue #676。ラベルは「僚機{名前}が撃破された」） |
| `DESTROYED_ENEMY` | `action_type === "DESTROYED"` かつ `actor_id` が僚機以外の他機で、撃破者が自機または僚機（Issue #676。ラベルは「{名前}を撃破」） |
| `DETECTION` | `action_type === "DETECTION"` かつ自機が `actor_id` |
| `DISENGAGE` | `action_type === "DISENGAGE"` かつ自機が `actor_id`（Issue #599。ラベルは「{相手}から仕切り直し」） |
| `CLASH` | `action_type === "MELEE_CLASH"` かつ自機が `actor_id`/`target_id` のいずれか（Issue #600。ラベルは「{相手}と鍔迫り合い」） |

撃破の絞り込み（Issue #676）:

- **僚機**: `enemies`（= `battle.enemies_info`、自機以外の全ユニット）のうち `team_id` が自機の `team_id` と一致するユニット。
  ソロ参加では `player_info.team_id` が null で、`enemies_info` 側はシミュレーターが自動付与した `team_id` を持つため、
  自機の `team_id` が null なら僚機なしとして扱う（null 同士を一致とみなさない）。
- **撃破者**: `DESTROYED` ログの `actor_id` は被撃破ユニット自身で撃破者を持たない。直前のログが同じ対象への
  `ATTACK`/`MELEE_COMBO` なら、その `actor_id` を撃破者とみなす。戦果画面の撃墜数と食い違わないよう、
  バックエンドの `compute_unit_kills`（`backend/app/engine/battle_digest.py`）と同じ規則にしている。
- 第三者同士の撃破と、撃破者を特定できない `DESTROYED` ログ（直前のログが攻撃でないなど）はチャプターにしない。

表示文言は `message` の自由文ではなく、`weapon_name`/`damage`/`combo_count`/`action_type` 等の構造化フィールドから
組み立てる（`computeBattleChapters()`、`frontend/src/components/BattleViewer/hooks/useBattleChapters.ts`）。

チップの表示（Issue #781）: 上にアイコンと時刻、下に短い文言を出す。色は種別（`ChapterCategory`）で分ける。

| 種別 | 色 | 短い文言（`shortLabel`） |
|---|---|---|
| 攻撃 `ATTACK` | `#4ade80` | 格闘コンボ、クリティカル、MSを撃破 |
| 被攻撃 `DAMAGED` | `#ff5555` | 被クリティカル、撃破された、僚機を喪失 |
| 発見 `DETECTION` | `#22d3ee` | MSを発見 |
| 攻防 `DUEL` | `#ffd84a` | 鍔迫り合い、仕切り直し |

- 相手の名前・武器名・ダメージはチップに出さず、読み上げ用の `aria-label` にだけ入れる（上の表の「ラベル」= `label`）。
- 隣り合う同じイベントは、最初の1件から1秒以内なら1個にまとめて「×個数」を付ける（`groupChapters()`）。
  多人数戦では開始時に数十件の発見が並ぶため。間に別のイベントが入ったらまとめない。
- アイコンは絵文字を使わず `TablerIcons.tsx` のものを使う（`TurnController.tsx` の再生・一時停止・停止も同じ）。

`currentTimestamp` に同期して該当チャプターをハイライトし自動スクロールで追従、クリックで `onSeek` を呼び出して
その時刻（まとめたときは最初の1件の時刻）へシークする（字幕トラック的な挙動）。

---

## 仕切り直し（DISENGAGE）の表示

導入: Issue #599

バックエンドが仕切り直しの開始時に記録する `DISENGAGE` ログ（[膠着検知と仕切り直し（DISENGAGE）](../battle-engine/engagement-distance.md#膠着検知と仕切り直しdisengage)）を、次の 3 か所で表示する。

| 場所 | 表示 |
|---|---|
| ログ一覧（`formatBattleLog()`、`utils/logFormatter.ts`） | 太字の紫（`border-purple-500` / `text-purple-400 font-semibold`） |
| 3D シーン（`DisengageIcon.tsx`） | 自機の DISENGAGE の時刻を通過したとき、自機の右上に戻る矢印のアイコンだけを出す（Issue #646）。下表を参照 |
| チャプタートラック | 自機の仕切り直しだけを出す（上表） |

3D シーンのアイコンの仕様（Issue #646）。何が起きたかはチャプターの「仕切り直し」で読めるので、3D シーンは合図だけにする（相手の名前はどちらにも出ない）。

| 項目 | 仕様 |
|---|---|
| 対象 | 自機のみ。敵機の仕切り直しは出さない |
| レイヤー | スクリーン投影（drei の `Html`、`transform` なし）。カメラを回しても・ズームしても、アイコンの大きさとオフセットは画面上で一定 |
| アンカー | 自機の位置から右上へ `ICON_OFFSET_X_PX` / `ICON_OFFSET_Y_PX` だけずらす。被弾時のダメージ数字（`ImpactMarker.tsx`）より機体寄りに置く |
| 寿命 | 実時間で `EFFECT_TIMING.disengageIconMs`（150ms）。CSS アニメーション `bv-disengage-icon` の `animationend` で消す |
| 表示内容 | 戻る矢印のアイコン（`IconArrowBackUp`）のみ。色は既存パレットのビーム射線の色（`#6fe6ff`） |

* 寿命を実時間で数えるのは、リプレイが 0.1 秒刻みで進むため。`getBattleSnapshot()` の時刻判定で 0.15 秒にすると、画面には 2 コマ（約 200ms）出てしまう。
* `index.tsx` が現在時刻のログ（`timestampLogs`）に自機の DISENGAGE があるかを `hasDisengageLog()` で調べ、その時刻を `BattleScene` の `playerDisengagedAt` に渡す。次のコマで `null` に戻るが、アイコンは寿命が尽きるまで出し続ける。
* 以前の「↩ 仕切り直し」の状態表示（`WarningType` の `disengage`、Issue #599）は削除した。

---

## 鍔迫り合い（MELEE_CLASH）の表示

導入: Issue #600

バックエンドが記録する `MELEE_CLASH` ログ（[鍔迫り合い（正面同士の同時格闘）](../battle-engine/engagement-distance.md#鍔迫り合い正面同士の同時格闘)）を、次の場所で表示する。
ログ 1 件に両機の武器（`weapon_name` と `details.target_weapon_name`）が入っている。

| 場所 | 表示 |
|---|---|
| 3D シーン（`useAttackEffectQueue.ts` / `ImpactMarker.tsx`） | 射線は出さない。両機の上に武器名ラベルを出し、両機の中間に火花（放射する線 10 本と輪）と「鍔迫り合い！」を出す。文字は武器名ラベルと重ならないよう火花の下に置き、ダメージ数字より長い `EFFECT_TIMING.clashTextMs` だけ残す。片方の位置が分からないときは中間の演出を出さない |
| 機体の反動（`useBattleEvents.ts` の `computeAttackingUnitIds()`） | 両機とも攻撃中として扱う |
| HUD ログ（`useHudAttackLog.ts`） | `ガンダム × ザクII  鍔迫り合い`（tone は `clash`） |
| ログ一覧（`formatBattleLog()`） | 太字の橙（`border-orange-400` / `text-orange-300 font-bold`） |
| チャプタートラック | 自機が絡む鍔迫り合い（上表） |

* 演出データは `AttackEvent` の `impact: "clash"`（`ImpactKind`）で表す。`targetWeaponName` に相手の武器名を入れる
* 色は既存パレット（`HIT_EFFECT_COLORS`）の着弾フラッシュの黄（`flashRing`、`#ffd84a`）と白（`flashCore`）を使う
* 火花と文字のアニメーションは `globals.css` の `bv-clash-spark` / `bv-clash-text`

---

## 射撃の制圧（SUPPRESSED）の表示

導入: Issue #716

作戦の戦闘でバックエンドが記録する `SUPPRESSED` / `SUPPRESSION_END` ログ（[射撃の制圧](../battle-engine/mission-and-squad.md#射撃の制圧)）を、次の場所で表示する。

| 場所 | 表示 |
|---|---|
| 3D シーン（`MobileSuitMesh.tsx` の `isSuppressed`） | 制圧中の機体の足元に点線のリングを出し、その下に「制圧」ラベルを出す。自機・敵機・友軍のすべてに出す |
| ログ一覧（`formatBattleLog()`） | 細字の橙（`border-orange-300` / `text-orange-200`）。射撃の ATTACK / MISS より目立たせない |

* 制圧中かどうかは `getBattleSnapshot()` の `isSuppressed` で決める。その機体の `SUPPRESSED` から `SUPPRESSION_END`（または `DESTROYED`）までの間が制圧中
* 色は既存パレット（`HIT_EFFECT_COLORS`）の実弾の射線の橙（`tracerBullet`、`#ffb36b`）。ラベルは友軍のラベル（機体の上）と重ならないよう足元に置く
* 制圧値の推移は描かない。ログ一覧の `SUPPRESSED` の行と、射撃の行の `details.target_suppression` で読める

---

## 敵機HPパネルの複数機対応（`BattleOverlay.tsx`）

テキストログ廃止に伴い3Dビューアが唯一の状況把握手段になったため、敵HPパネルを拡張した:

- 自機が現在攻撃対象にしている敵機（`currentTargetId`）を常に最上段に固定し `TGT` バッジを表示する
- 表示件数を `MAX_VISIBLE_ENEMIES`（2機）に制限し、超過分は「…他N機」で省略する

`currentTargetId` は自機の `ATTACK`/`MELEE_COMBO`/`MISS` ログ（`target_id` 付き）のみを `logs` から事前に
絞り込んだ `selfTargetLogs` を `currentTimestamp` 以下の範囲で逆順探索して求める。`currentTimestamp` は再生中
100msごとに変わるため、絞り込み前の全ログ（大規模バトルで十万件規模、`docs/features/battle-log-feature.md`
参照）を毎tick逆順走査すると重くなる。`selfTargetLogs` 自体は `logs` の参照が変わらない限り再計算されないため、
毎tickの逆順探索は自機の攻撃ログ数（全体よりはるかに少ない）に対してのみ行われる。

---

## 削除・整理したもの

- `frontend/src/components/history/BattleLogViewer.tsx`
- `frontend/src/hooks/useBattleLogic.ts`（自機フォーカスフィルタ。用途が `BattleLogViewer` のみだったため）
- `frontend/src/utils/logFormatter.ts` の `isProductionDebugLog()`/`formatBattleLogs()`（同上、未使用化のため削除）
- `BattleDetailModal` の `mobileSuits` prop・`useMobileSuits()` 呼び出し（`ownedMobileSuitIds` が
  `BattleLogViewer` 専用だったため、フェッチごと不要になった）

`frontend/src/utils/logFormatter.ts` の `formatBattleLog()` 本体（距離/命中率/ダメージの抽象化・スタイル判定）は
`frontend/src/components/Dashboard/DevSimulationPanel.tsx`（開発環境専用の即時シミュレーションパネル）が
引き続き利用しているため削除していない。
