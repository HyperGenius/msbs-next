# BattleViewer 仕様書

## 概要

`BattleViewer` はバトルヒストリー詳細モーダル内で使用される 3D リプレイビューアコンポーネントです。  
バトルログを時系列に沿って再生し、モビルスーツの動きや戦闘結果をリアルタイムで可視化します。

---

## コンポーネント構成

```
BattleDetailModal
├── BattleViewer               # 3D リプレイビューア本体
└── TurnController             # 再生コントローラー（タイムライン操作）
    └── シークバー + 再生/一時停止/停止ボタン
```

---

## TurnController

### 概要

`TurnController` は `currentTimestamp` を操作するUIコンポーネントです。  
自動再生・一時停止・停止・手動シークをサポートします。

### ファイル

`frontend/src/components/history/TurnController.tsx`

### Props

| Prop | 型 | 説明 |
|------|----|------|
| `currentTimestamp` | `number` | 現在の再生位置（秒） |
| `maxTimestamp` | `number` | 最大タイムスタンプ（秒） |
| `onTimestampChange` | `(timestamp: number) => void` | タイムスタンプ変更コールバック |

### ボタン構成

| ボタン | アイコン | 動作 |
|-------|---------|------|
| 停止 | ⏹ | 再生を停止し、`currentTimestamp` を 0 にリセット |
| 再生 / 一時停止 | ▶ / ⏸ | 自動再生の開始・一時停止をトグル |

- 再生中は ▶ を ⏸ に切り替えて表示（トグルボタン）
- 最終タイムスタンプに達したら自動停止

### 自動再生ロジック

- 実時間 **100ms ごとに `currentTimestamp` を +0.1s** 進める（1倍速）
- `useEffect` + `setInterval` で実装
- `isPlaying` ステートで再生状態を管理
- `currentTimestamp >= maxTimestamp` になったら `isPlaying = false` に自動セット

### シークバー

- 手動ドラッグによるシーク可能
- ドラッグ開始時に自動再生を一時停止

### UI レイアウト

```
[ ⏹ ] [ ▶ / ⏸ ]  [========●============]  Start  Time: 5.0s / 39.2s  End
```

- ボタンは `bg-green-900 hover:bg-green-800` スタイル
- シークバーは `accent-green-500`

---

## BattleViewer

### 概要

Three.js（`@react-three/fiber`）を使用した 3D バトルリプレイビューアです。

### ファイル

`frontend/src/components/BattleViewer/index.tsx`

### Props

| Prop | 型 | 説明 |
|------|----|------|
| `logs` | `BattleLog[]` | バトルログ配列 |
| `player` | `MobileSuit` | プレイヤー機体情報 |
| `enemies` | `MobileSuit[]` | 敵機体情報配列 |
| `obstacles` | `Obstacle[]` (optional) | フィールド障害物配列 |
| `currentTimestamp` | `number` | 現在の再生タイムスタンプ |
| `environment` | `string` | 描画プリセット（`"SPACE"` 等）。未知の値は `SPACE` として描画する |
| `theaterName` | `string \| null` (optional) | 戦域名。右上のラベルに表示する。無ければ「環境: {environment}」を表示する |
| `minovskyDensity` | `number \| null` (optional) | ミノフスキー濃度（0〜1）。右上のラベルと、画面全体のもやの濃さに使う |

### 内部フック

| フック | 役割 |
|--------|------|
| `useBattleSnapshot` | タイムスタンプに対応するスナップショット取得 |
| `useBattleEvents` | 攻撃・ダメージイベントの管理 |

### 索敵による表示制御

プレイヤーが索敵していない敵MSをビューアに表示しません。環境フラグによる切り替えは行わず、常にフィルタを適用します。

#### `getDetectedUnits` ユーティリティ関数

`frontend/src/components/BattleViewer/hooks/useBattleSnapshot.ts` に定義。

```typescript
function getDetectedUnits(
    playerId: string,
    logs: BattleLog[],
    currentTimestamp: number
): Set<string>
```

- バトルログを走査し、`action_type === "DETECTION"` かつ `actor_id === playerId` のエントリから `target_id` を収集
- 索敵は永続的（一度発見した敵MSは以降のタイムスタンプでも表示し続ける）
- 発砲の露見で見つけた敵も同じ扱いにする。露見が切れても表示を続ける（射線を失った敵と同じ）
- 戻り値: 索敵済み敵MS の ID セット（`Set<string>`）

#### フィルタ適用フロー

```
BattleViewer
  → getDetectedUnits(player.id, logs, currentTimestamp)
  → enemyStates.filter(enemy => detectedIds.has(enemy.id))
  → visibleEnemyStates を BattleScene / BattleOverlay に渡す
```

- 未索敵敵 MS は 3D シーン（機体モデル）にも HP ゲージにも表示されない

---

---

## BattleScene カメラ初期化

### 概要

モーダルオープン時（`BattleScene` マウント時）に、自機MSの初期位置を中心にカメラを自動配置する。

### 仕様

- `CameraInitializer` コンポーネント（`Canvas` の子）が `useEffect` でマウント時に1回だけ実行
- カメラ位置: `[px + 50, py + 50, pz + 50]`（自機初期 Three.js 座標からの固定オフセット）
- `OrbitControls` の target（注視点）: `[px, py, pz]`（自機初期 Three.js 座標）
- 座標変換: `scale = 0.05`、`game.x/y/z → three.x/y/z` の直接対応（`MobileSuitMesh` 等 BattleViewer 全体と統一。ゲームエンジン側は `x`/`z` が地面平面、`y` が高度（通常0）。以前は `game.z → three.y` / `game.y → three.z` と軸が入れ替わっており、障害物・機体とも本来の配置が「高さ」方向に潰れて平面的に見える不具合があった（Issue #433 で修正）

### 実装詳細

```typescript
// BattleScene.tsx 内部
const POSITION_SCALE = 0.05;

function CameraInitializer({ px, py, pz, controlsRef }) {
    const { camera } = useThree();
    useEffect(() => {
        camera.position.set(px + 50, py + 50, pz + 50);
        if (controlsRef.current) {
            controlsRef.current.target.set(px, py, pz);
            controlsRef.current.update();
        }
    }, []); // マウント時のみ実行（ユーザー操作後のカメラ位置には干渉しない）
    return null;
}
```

- `useRef` で自機MS初期位置をキャプチャするため、タイムスタンプ更新時に再計算されない
- ユーザーがカメラを操作した後はカメラ位置・target を変更しない

---

## BattleScene カメラ操作（Issue #677）

### 操作の割り当て

`OrbitControls` で次のように割り当てる。

| 入力 | 操作 |
|------|------|
| マウス左ドラッグ | 回転 |
| マウス右ドラッグ | パン |
| マウスホイール | ズーム |
| 1本指ドラッグ | 回転（`THREE.TOUCH.ROTATE`） |
| 2本指ピンチ / ドラッグ | ズーム・パン（`THREE.TOUCH.DOLLY_PAN`） |

- ズーム範囲は `minDistance={30}` 〜 `maxDistance={150}`
- ビューアのコンテナには `touch-none` を付け、ブラウザのスクロール・ピンチズームがタッチを奪わないようにしている

### タッチ操作が効かなかった不具合の修正

`touches` を数値リテラル `{ ONE: 2, TWO: 1 }` で指定していた。three.js の定数は `TOUCH = { ROTATE: 0, PAN: 1, DOLLY_PAN: 2, DOLLY_ROTATE: 3 }` のため、実際には1本指が `DOLLY_PAN`、2本指が `PAN` になっていた。`OrbitControls` は1本指で `ROTATE` / `PAN`、2本指で `DOLLY_PAN` / `DOLLY_ROTATE` しか受け付けないので、タッチ操作がすべて無視されていた（マウス操作は `touches` を使わないため影響なし）。

値の取り違えを防ぐため、`THREE.TOUCH.ROTATE` / `THREE.TOUCH.DOLLY_PAN` の定数で指定するよう修正した。

---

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

## 関連ファイル一覧

| ファイル | 役割 |
|---------|------|
| `frontend/src/components/history/BattleDetailModal.tsx` | モーダル全体 |
| `frontend/src/components/history/TurnController.tsx` | タイムライン操作コントローラー |
| `frontend/src/components/history/BattleSummaryPanel.tsx` | 戦果サマリー（Issue #521） |
| `frontend/src/components/history/DebriefingPanel.tsx` | デブリーフィング（Issue #799） |
| `frontend/src/components/BattleViewer/ui/ChapterTrack.tsx` | チャプタートラック（Issue #521） |
| `frontend/src/components/BattleViewer/index.tsx` | 3D リプレイビューア |
| `frontend/src/components/BattleViewer/scene/BattleScene.tsx` | Three.js シーン |
| `frontend/src/components/BattleViewer/scene/MobileSuitMesh.tsx` | 機体の描画（3D モデル・リング・ラベル） |
| `frontend/src/components/BattleViewer/scene/ObstacleMesh.tsx` | 障害物円柱描画 |
| `frontend/src/components/BattleViewer/scene/EnvironmentEffects.tsx` | 環境ごとの照明・霧・地面 |
| `frontend/src/components/BattleViewer/scene/ForestGroves.tsx` | 森林の障害物（木立）描画（Issue #581） |
| `frontend/src/components/BattleViewer/utils/forestLayout.ts` | 木立の木の配置計算（Issue #581） |
| `frontend/src/components/BattleViewer/ui/MinovskyHaze.tsx` | ミノフスキー粒子のもや（Issue #581） |
| `frontend/src/components/BattleViewer/scene/TracerMesh.tsx` | 射線（ビーム／実弾）描画（Issue #531） |
| `frontend/src/components/BattleViewer/scene/WeaponLabel.tsx` | 発射側の武器名ラベル（Issue #531） |
| `frontend/src/components/BattleViewer/scene/ImpactMarker.tsx` | 着弾フラッシュとダメージ数字（Issue #531） |
| `frontend/src/components/BattleViewer/scene/DisengageIcon.tsx` | 自機の仕切り直しのアイコン（Issue #646） |
| `frontend/src/components/BattleViewer/hooks/useBattleSnapshot.ts` | 状態スナップショット管理 |
| `frontend/src/components/BattleViewer/hooks/useBattleEvents.ts` | 現在タイムスタンプの攻撃演出データ生成 |
| `frontend/src/components/BattleViewer/hooks/useAttackEffectQueue.ts` | 攻撃演出のスポーン・タイミング・段積み（Issue #531） |
| `frontend/src/components/BattleViewer/hooks/useHudAttackLog.ts` | HUD の攻撃ログ行（Issue #531） |

---

## 障害物（Obstacle）の3D表示

### 概要

バトルシミュレーターが生成する障害物（`Obstacle`）をフィールド上に半透明円柱として描画します。

### `ObstacleMesh` コンポーネント

`frontend/src/components/BattleViewer/scene/ObstacleMesh.tsx`

| プロパティ | 内容 |
|-----------|------|
| 形状 | `CylinderGeometry`（上下同径の円柱） |
| 色（通常） | SPACE: `#5a4a3a` / GROUND: `#4a5a4a` |
| 色（LOS 遮断時） | `#8a3a3a`（赤みがかった色）、`opacity: 0.9` |
| 透明度（通常） | `opacity: 0.75` |
| 輪郭線（`Edges`, drei） | SPACE: `#b89b78` / GROUND: `#8fb88f`（塗りと同色相の明るいトーン）、LOS遮断時は既存パレットの `#ff4444` を流用。暗い背景色（SPACE: `#000000` 等）とのコントラストが低く視認しづらい問題への対応（Issue #431） |
| 接地影 | 障害物ベース位置に半透明円（`opacity: 0.35`）を敷いて奥行きの手がかりにする |
| スケール | `0.05`（既存 MS 座標スケールと統一） |
| Y オフセット | 円柱の底面をグリッド面（y=0）に合わせるため `y + h/2` |
| `isBlocking` prop | `true` のとき LOS 遮断障害物として強調表示 |

`BattleScene.tsx` 側では環境背景色（`getEnvironmentColor`）に合わせた `<fog>`（`near=90, far=220`）を設定し、遠景が背景色に自然に馴染むことで奥行き感を補強している。

### データフロー

バトル履歴のリプレイ（`BattleDetailModal`）:
```
BattleResult.obstacles_info (DB)
  → BattleDetailModal (obstacles_info を BattleViewer に渡す)
  → BattleViewer (obstacles prop)
  → BattleScene (obstacles prop + blockingObstacleIds)
  → ObstacleMesh (各障害物を個別描画、isBlocking で色変化)
```

ダッシュボードのライブ観戦（`page.tsx` / Tactical Monitor）:
```
POST /api/battle/simulate レスポンスの obstacles_info
  → useBattleSimulation フック（obstaclesData state）
  → page.tsx (obstaclesData を BattleViewer に渡す)
  → BattleViewer (obstacles prop)
  → BattleScene (obstacles prop + blockingObstacleIds)
  → ObstacleMesh (各障害物を個別描画、isBlocking で色変化)
```

### 注意事項

- `obstacles_info` が `null` / `undefined` の場合は何も描画しない（既存バトル履歴への後方互換性）
- バックエンドで障害物が生成されない設定（`obstacle_density: "NONE"` など）では `obstacles_info` は `null` として保存される
- `/api/battle/simulate` の `BattleResponse` にも `obstacles_info` フィールドが含まれる（バトル実行直後のライブ観戦画面で障害物を描画するために必要）
- `BattleResult` の生成箇所は `backend/main.py`（即時実行）と `backend/scripts/run_batch.py`（デイリーバトルロイヤル等のバッチ実行）の2箇所あり、`obstacles_info` の設定も両方で必要（片方だけだと `NULL` のままになる）。障害物のシリアライズ処理は `backend/app/engine/battle_utils.py` の `serialize_obstacles()` に共通化されているため、両呼び出し元はこれを呼ぶだけでよい

---

## 森林の描画とミノフスキー濃度の演出（Issue #581）

### 概要

戦域の描画プリセット（環境タイプの `viewer_preset`）が `FOREST` のリプレイを森林として描画する。
あわせて、ミノフスキー濃度に応じて画面全体に粒子のもやをかけ、右上のラベルに戦域名と濃度を表示する。
リプレイを見て、どの戦域で戦ったか、なぜ射線が通らなかったかがわかるようにするため。

### 描画プリセットの決め方

* `BattleDetailModal` が `getViewerEnvironment(battle)`（`viewer_preset` → `environment` → `"SPACE"` の順）で `environment` を渡す
* `toSupportedEnvironment()`（`utils/index.ts`）が描画を用意している値（`SPACE`/`GROUND`/`COLONY`/`UNDERWATER`/`FOREST`）以外を `SPACE` にする。未知の値や null でも表示は崩れない
* 右上のラベルは `environment` に渡された元の値を表示する（戦域名が無いバトルのみ）

### `FOREST` プリセット（`EnvironmentEffects.tsx`）

| 項目 | 内容 |
|---|---|
| 背景色・霧 | `#1f3626`（深緑）。霧を背景と同色にして地平線を馴染ませる。`near=35, far=140` |
| 照明 | 平行光源（`#e8f0d0`, 0.9）＋半球光（空 `#b8d8a8` / 地面 `#1a2a1a`, 0.5） |
| 林床 | `#2b3f24`。フィールド中心に一辺 `fieldSpan × 2` の平面を `FOREST_FLOOR_Y`（-2）に敷く。センサー範囲リング（機体の 1.8 下）より下にするため |
| グリッド | 木立が見えるよう暗くする（section `#3f7a45` / cell `#1c3322`） |

### 木立（`ForestGroves.tsx`）

`FOREST` では `ObstacleMesh` の代わりに `ForestGroves` で障害物を木立として描く。

* 木の配置は `layoutGrove()`（`utils/forestLayout.ts`）が計算する。障害物の半径の範囲に、ひまわりの種の配置（黄金角）で木を並べる
* 配置は `obstacle_id` をシードにした疑似乱数で決まる。再描画やシークのたびに木が動かない
* 木の本数は木立の面積に比例し、1 つの木立で 3〜9 本（`MIN_TREES_PER_GROVE` / `MAX_TREES_PER_GROVE`）。DENSE（最大 100 個）でも合計 900 本以下
* 幹（5 角柱）と樹冠（7 角錐）を、全木立でそれぞれ 1 つの `InstancedMesh` にまとめる。描画呼び出しは木の数によらず 2 回で、スマートフォンでも重くならない
* 木の高さは障害物の高さ（`max(height, radius × 2)`、`ObstacleMesh` と同じ）の 70〜100%
* 接地影（半透明の黒い円）で木立の範囲（LOS 判定の半径）を示す

LOS を遮っている木立の強調表示は `ObstacleMesh` に合わせる。

| 状態 | 幹・樹冠 | 輪郭 |
|---|---|---|
| 通常 | 幹 `#4a3626`、樹冠 `#2f5a2c`/`#3d6b34`/`#284d2a`（木ごとに選ぶ） | なし |
| LOS 遮断中 | `#8a3a3a` | 木立の半径に `#ff4444` のリング |

* 接地影とリングは `renderOrder = -1` にする。グリッド（y=0）は深度を書き込むため、その下にある影を先に描かないと隠れる

### ミノフスキー粒子のもや（`MinovskyHaze.tsx`）

* Canvas の上（HUD の下）に、画面全体を覆う `pointer-events: none` のレイヤーを重ねる
* 大きなノイズ（霧）と細かいノイズ（粒子）の 2 層。どちらも SVG の `feTurbulence` を data URI の背景画像にしたもので、3D パーティクルより軽い
* 不透明度は `getMinovskyHazeOpacity(density)` = `min(density, 1) × 0.55`。濃度 0 以下・null では何も描画しない
* CSS アニメーション（`bv-minovsky-drift`）で往復に漂わせる。`prefers-reduced-motion` では止める
* ノイズのタイルに継ぎ目が出ないよう、タイル内の周期数を整数にし、フィルタ領域をタイルと同じ大きさにする

### オーバーレイ（`BattleOverlay.tsx`）

右上のラベルに次を表示する。左上の HUD と重ならないよう幅を 50% に抑え、はみ出す場合は省略する。

* 1 行目: 戦域名があれば「戦域: 東南アジア密林」、無ければ「環境: {environment}」
* 2 行目: 濃度があれば「ミノフスキー濃度: 42%」（`formatMinovskyDensity()`、`utils/theater.ts`）

### Storybook

`BattleViewer/Scenario` に次のストーリーを追加した。障害物は `buildSkirmishObstacles()`（`__stories__/battleScenarioFixtures.ts`）。

| ストーリー | 内容 |
|---|---|
| `Forest` | 森林・濃度 30%。2 秒時点で LOS を ON にすると、自機とリック・ドムの間の木立が遮断表示になる |
| `HighMinovskyDensity` | 森林・濃度 90% |
| `SpaceWithoutMinovsky` | 宇宙・濃度 0%（もや無し、障害物は円柱） |
| `UnknownViewerPreset` | 未知のプリセット `VOLCANO`（SPACE として描画） |

### テスト

`frontend/tests/unit/battleViewerEnvironment.test.ts`: 描画プリセットのフォールバック、もやの不透明度、木の本数と配置（半径内に収まる・同じ ID なら同じ配置）。

---

## 背景グリッドとバトルフィールドの整列（`map_bounds`）（Issue #436）

### 背景

バトルフィールドは `backend/app/engine/simulation.py` の `BattleSimulator.map_bounds`（`(0.0, side_len)`、`side_len` はユニット数に応じて `MIN_FIELD_SIZE`〜`MAX_FIELD_SIZE`（2000〜8000）で動的算出）で表される、正の象限のみに存在する正方形。一方 `BattleScene.tsx` の `<Grid infiniteGrid>` は `position` 未指定だとThree.jsワールド原点 `(0,0,0)` を基準に描画されるうえ、`fadeDistance`（カメラからの距離でフェードする範囲）が固定値 `100` だったため、フィールドが大きい/カメラから離れているバトルではグリッドが早々にフェードアウトし、フィールドの一部にしかグリッドが重ならない見た目になっていた。

### 対応内容

1. **バックエンド**: `BattleSimulator.map_bounds`（`tuple[float, float]`、`(0.0, side_len)`）を `BattleResult.map_bounds`（`list[float] | None`、DB, `battle_results.map_bounds` カラム）と `/api/battle/simulate` の `BattleResponse.map_bounds`（`tuple[float, float] | None`）の両方に含める。`BattleResult` の生成箇所は2箇所ある（`backend/main.py` / `backend/scripts/run_batch.py`）ため、障害物情報と同様に両方に設定が必要。マイグレーション前の既存レコードは `null`（バックフィルなし、既存カラムと同じ方針）
2. **フロントエンド**: `BattleScene.tsx` が `mapBounds` prop（`[number, number] | null | undefined`）を受け取り、フィールド中心 `(min+max)/2 * POSITION_SCALE` を `<Grid position>` に設定。`fadeDistance` もフィールドの一辺長（`(max-min) * POSITION_SCALE`）に応じて動的に拡大する（最低値100は維持）。`mapBounds` が未取得（`null`/`undefined`、マイグレーション前の履歴データ等）の場合は `DEFAULT_MAP_BOUNDS = [0, 5000]`（`backend/app/engine/constants.py` の `MAP_BOUNDS` デフォルトと同値）にフォールバックする

### グリッドがカメラ周囲で途切れる問題の修正（Issue #652）

drei の `Grid` は `fadeFrom` のデフォルトが `1` で、フェードの起点が**カメラ位置**になる。`fadeDistance` がカメラ周囲の半径として働くため、カメラが自機から離れる（約87、最大150）と、フィールド内でもグリッドが画面の途中で薄くなって消えていた（FOREST・SPACE の両方で発生）。

- `<Grid fadeFrom={0}>` を指定し、フェードの起点をグリッド位置（フィールド中心）に固定する
- `fadeDistance` は `max(100, fieldSpan * 1.5)` とし、フィールドの外周・角でも線が残るようにする

### データフロー

```
BattleSimulator.map_bounds (backend/app/engine/simulation.py)
  → BattleResult.map_bounds (DB) / BattleResponse.map_bounds (即時実行レスポンス)
  → useBattleSimulation フック（mapBounds state）/ BattleResult 型（履歴データ）
  → page.tsx / BattleDetailModal.tsx (mapBounds を BattleViewer に渡す)
  → BattleViewer (mapBounds prop)
  → BattleScene (Grid の position・fadeDistance を算出)
```

---

## 攻撃エフェクト（ヒット演出）（Issue #531）

### 概要

「誰 → 誰」は射線と発射側の武器名で、「何が起きたか」は着弾地点のフラッシュと数字で伝える。
情報を発生地点ごとに分け、次の順に再生する（見た目・タイミングの基準はモックアップ `msbs_hit_effect_final_mockup.html`）。

```
射線（発射側 → 被弾側） → 発射側の武器名 → 着弾フラッシュ → 上昇する数字 → HP バーのチップ → HUD ログ
```

以前の `AttackLine`（止まって表示される線）・`ProjectileMesh`（800ms で飛ぶ弾）・`HitEffectMesh`（パーティクル）・
`BattleEventDisplay`（ユニット上方に武器名とテキストをまとめて表示）は、この方式に置き換えて削除した。

---

### 1. データフロー

```
timestampLogs（現在タイムスタンプのログ）
  └─ useBattleEvents → computeAttackEvents()
       ATTACK / MISS / MELEE_COMBO 1 件 → AttackEvent 1 件
       （発射側 ID・被弾側 ID・武器名・射線種別・結果・ダメージ）
BattleScene
  └─ useAttackEffectQueue（currentTimestamp が変わった時だけスポーン）
       spawnAttackEffects() → tracers / labels / impacts
       ├─ TracerMesh    … 射線
       ├─ WeaponLabel   … 発射側の武器名
       └─ ImpactMarker  … 着弾フラッシュ + ダメージ数字
BattleOverlay
  ├─ HpBar           … チップ表現
  └─ useHudAttackLog … 左下の HUD ログ行
```

- `AttackEvent.impact` は `hit` / `critical` / `combo` / `miss` の 4 種。
  Critical は `is_crit` または message の「クリティカルヒット」で判定する。
- 射線種別（`BEAM` / `BULLET`）は、武器 ID から引いた `Weapon.type === "BEAM"` を優先し、
  引けない場合は武器名（「ビーム」「beam」「mega particle」）で判定する。
- 射線・演出の位置は `getBattleSnapshot()` の現在位置（`playerState.pos` / 各敵の `state.pos`）を使う。
  未索敵の敵が発射側の場合は射線と武器名を出さず、被弾側の着弾演出だけを出す。
- 演出はタイムスタンプをまたいで保持するキュー（`useAttackEffectQueue`）で管理する。
  表示期間を過ぎた演出は、タイムスタンプが変わるたびに（攻撃が無い時刻でも）取り除く（上限: 射線 20 / 武器名 8 / 着弾 15）。

---

### 2. 射線（`TracerMesh`）

| 種別 | 描き方 | 時間 | 着弾演出の開始 |
|---|---|---|---|
| ビーム | 発射側から直線が伸び（約 60ms）、フェードで消える | 220ms | 150ms 後 |
| 実弾 | 長さ 2（Three.js 座標）の弾体が飛ぶ | 距離 ÷ 1.6m/ms（120〜350ms） | 弾体の到着時 |
| MISS | 目標の横上方（横 30m・上 20m）へ外し、1.2 倍先まで伸ばす | 同上 | 同上（数字のみ） |

- 始点は、手に持つ武器の銃口（格闘武器は刃先）。背中の武器、武器が分からない攻撃、銃口が相手を追い越す至近距離では、胴から出す。
- 線は drei の `Line`（Line2）で描く。線幅はピクセル単位。
- 緑のグリッドに埋もれないよう、線を重ねて描く。下から暗い縁取り（黒・不透明度 0.75）、射線の色の本体の順。
  ビームは最上段に白い芯を足す（ビーム 8px / 3.5px / 1.2px、実弾 7px / 3px）。
- `depthTest={false}` と `renderOrder` で、グリッドや障害物より手前に描く。
- 格闘コンボ（`MELEE_COMBO`）は直前の格闘 `ATTACK` と同じ射線上で起きるため、射線と武器名を重ねて出さない。
  数字は同じ組の `ATTACK` の着弾から 200ms 遅らせて出す。
- 時間の定数は `useAttackEffectQueue.ts` の `EFFECT_TIMING` にまとめている。

### 3. 武器名（`WeaponLabel`）

- 発射側の上に 再生の三角のアイコンと武器名（例: ビームライフル） を発射の瞬間から 900ms 表示し、フェードで消す（左端の帯は射線の色）。
- 被弾側には武器名を出さない。
- 同じ発射側・同じ武器の連射はラベルを積まずに出し直す。別の武器が同時に出る場合は 24px ずつ上に積む。

### 4. 着弾フラッシュとダメージ数字（`ImpactMarker`）

- **フラッシュ:** 被弾側の位置に白い芯と黄色のリングを出す（通常 160ms / Critical 240ms でリングが大きい）。MISS はフラッシュ無し。
- **数字:** 被弾側の中心から右上（右 22px・上 18px）にスポーンし、850ms かけて 20px 上昇しながらフェードする（ease-out）。
  バウンス・スケールのポップ・`💥` 絵文字は使わない。黒の 1px 縁取り（`text-shadow`）で緑のグリッドに埋もれないようにする。
- **タイミング:** フラッシュと数字は射線が届いた時刻に始まる（CSS の `animation-delay`）。
- **連続ヒット:** 表示期間が重なる同じ被弾側の数字は、空いている一番下の段（24px 刻み）に積む（押し上げ方式。合算はしない）。
- **表記:**

| 結果 | 数字 | 補足ラベル | サイズ |
|---|---|---|---|
| 通常命中 | `-150` | なし | 16px |
| Critical | `-350` | `CRITICAL` | 22px |
| 格闘コンボ | `-750` | `NHIT COMBO` | 22px |
| RESIST | `-120` | `RESIST 30%`（緑） | 16px |
| MISS | `MISS` | なし | 16px |

- Critical は攻撃側に `CRITICAL HIT!!` を出さず、被弾側の数字（サイズ・補足ラベル）と大きいフラッシュで表現する。
  被弾した機体メッシュのフラッシュ（`MobileSuitMesh` の `isFlashing`）は従来どおり。
- RESIST の判定文字列（「対ビーム装甲により」「対実弾装甲により」）は現行バックエンドの文言と一致しないため、
  本番ではまだ発火しない（Issue #529 で対応予定）。
- CSS のキーフレーム（`bv-weapon-label` / `bv-number-rise` / `bv-number-fade` / `bv-flash-ring` / `bv-flash-core`）は
  `frontend/src/app/globals.css` に定義している。フラッシュのキーフレームは 0% を透明にしており、
  `animation-delay` 中（着弾前）に `fill-mode: both` で見えてしまうのを防いでいる。

### 5. 配色

| 用途 | 色 |
|---|---|
| 与ダメージ（自機以外が被弾） | `#ffd84a` |
| 被ダメージ（自機が被弾） | `#ff5a4e` |
| MISS | `#9aa0a6` |
| 射線・武器名の帯（ビーム） | `#6fe6ff` |
| 射線・武器名の帯（実弾） | `#ffb36b` |
| フラッシュ（芯 / リング） | `#ffffff` / `#ffd84a` |
| RESIST の補足ラベル | `#4caf50`（既存） |

定数は `BattleViewer/utils/index.ts` の `HIT_EFFECT_COLORS`。`frontend/CLAUDE.md` の配色パレットにも追記している。

### 6. HP バーのチップ表現（`HpBar`）

- 本体の帯は 150ms で新しい幅に縮む。その下の白い帯（チップ）は 400ms 待ってから 500ms かけて縮むため、
  減った量が一瞬白く残る。
- 連続ヒット中は幅が変わるたびに待ち時間がやり直されるため、合計の減少量が残ってから縮む。
- シークで時刻を戻して HP が増えた場合は、本体・チップともにトランジション無しで幅を合わせる。
  前回の HP は `useRef` で持ち、`useLayoutEffect` で描画前に `style.transition` を書き換える
  （ブラウザは変更後の `transition` で幅のトランジションを判定するため）。
- 以前の `animate-pulse` による点滅は削除した（`HpBar` は `timestampLogs` 等を受け取らなくなった）。

### 7. HUD ログ行（`BattleOverlay` / `useHudAttackLog`）

- 左下に `ガンダム → ザクII (NPC)  ビームライフル  -150` の形式で、直近 5 行（`HUD_LOG_LINES`）を出す。
  結果は `-150` / `-350 CRITICAL` / `-750 (2HIT COMBO)` / `MISS`。
- 色は被ダメージ `#ff5a4e`、MISS `#9aa0a6`、それ以外は HUD 本文と同じグレー。最新行以外は半透明にする。
- 自機と索敵済みの敵が絡むログだけを出す（未索敵の敵の名前を出さない）。
- 全ログから攻撃ログ（`ATTACK` / `MELEE_COMBO` でダメージ > 0、または `MISS`）を 1 回だけ抜き出し、
  再生中は二分探索で現在時刻以前の末尾を探す。
- 行の選び方（`selectHudLogLines()`、Issue #646）: 末尾から過去へ向かって、名前の分かる行を集める。
  5 件たまるか、リプレイ時刻で 3 秒（`HUD_LOG_MAX_AGE_SECONDS`）以上前のログに着いたら止める。
  - 3 秒の間はフェードさせない。3 秒経った行は消え、攻撃が止むと HUD ログは空になる（枠も消える）。
  - リプレイ時刻で数えるので、一時停止中は行が消えない。シークしても表示が合う。
  - 名前の分からない行は件数に数えない。以前は直近 12 件（`limit * 4`）を取ってから名前で絞っていたため、
    未索敵の機体同士の交戦が多い戦闘（部屋の定員は初期値で 50 機）で、名前の分からないログ 12 件に表示中の行が
    押し出されて一瞬で消えていた（17.8 秒に出た行が 18.0 秒に消えた）。
  - 計測（engagement_bench の 6 シナリオ × 6 戦）: 1 対 1 のイベント頻度は毎秒 1.4〜1.6 件で、
    直近 3 秒に入る件数は中央値 5〜6 件。行の表示時間の中央値は 1.7 秒から 2.8 秒に延びた。
- `formatBattleLog()`（`utils/logFormatter.ts`）との共通化は見送った。`formatBattleLog()` は backend の
  message 文字列を加工する関数で、HUD ログは `actor_id` / `target_id` / `weapon_name` / `damage` から組み立てるため。

---

## NPC の通信（Issue #759）

### 概要

自機に関わる NPC のセリフを、右上の戦域ラベルの下の通信欄に出す。どの機体が話したかは、通信エフェクトで示す。

| 出すセリフ | 条件 |
|---|---|
| 自機を攻撃した敵、自機の攻撃を受けた敵 | 索敵済みの敵だけ。友軍と、ほかの機体どうしのセリフは出さない |
| 自機が撃破した敵 | 撃破した機体は `findDestroyer()`（`useBattleChapters.ts`）で推定する |

### 表示のルール（`hooks/useBattleChatter.ts`）

* 出しておく時間は 2.5秒（ゲーム内）。再生位置から毎回計算するので、シークや高速再生をしても残らない
* 同時に最大2件。同じ機体が続けて話したら新しいセリフに置き換える
* 3件以上あるときは、自機が撃破した敵のセリフを優先し、残りは新しい順に選ぶ
* 話し手は `chatter_actor_id`。記録の無い古いログでは、自機がセリフを言わないことを使い、自機の相手を話し手にする
* `MELEE_COMBO` の行は、直前の `ATTACK` と同じセリフを持つので使わない

### 通信欄（`ui/CommPanel.tsx`）

* 名前は「機体名（パイロット名）」。機体名の末尾の「 (NPC)」は外す
* 幅はビューアの半分まで。名前は1行で、長いときは機体名を先に省略する。セリフは2行までで、続きは「…」になる

### 通信エフェクト（`ui/CommEffect.tsx` / `scene/ScreenPositionReporter.tsx`）

* 最新のセリフの機体だけに、広がるリングを出す。最初の 0.6秒（ゲーム内）は、機体から通信欄へ破線も出す
* 機体が画面の外にあるときは、リングも破線も出さない
* `ScreenPositionReporter` が機体の画面上の位置を毎フレーム計算し、SVG を直接動かす（カメラは React の再描画なしに動くため）
* OS で視差効果を減らす設定にしていると、リングは広がらず止まったまま出る

テストは `frontend/tests/unit/battleChatter.test.ts`、画面は `frontend/tests/shots/battle-viewer.shots.ts`（「名前とセリフが長い」を含む）。

## EN ゲージ（Issue #534）

### 概要

左上オーバーレイ（`BattleOverlay`）の EN ゲージを実際の EN 残量に追従させる。
EN 不足は3Dシーン上のアイコンではなく、この EN ゲージの色と点滅で示す。

### 1. EN 残量の算出（`getBattleSnapshot`）

バックエンドは EN を消費したログの `details.en` に消費後の EN 残量を記録する（Issue #533、
[battle-log-feature.md](battle-log-feature.md) 参照）。自機の直近の記録を基準値とし、次の記録までは経過秒から算出する。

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

## 概要

`BattleViewer` はバトルヒストリー詳細モーダル内で使用される 3D リプレイビューアコンポーネントです。  
バトルログを時系列に沿って再生し、モビルスーツの動きや戦闘結果をリアルタイムで可視化します。

---

## コンポーネント構成

```
BattleDetailModal
├── BattleViewer               # 3D リプレイビューア本体
└── TurnController             # 再生コントローラー（タイムライン操作）
    └── シークバー + 再生/一時停止/停止ボタン
```

---

## TurnController

### 概要

`TurnController` は `currentTimestamp` を操作するUIコンポーネントです。  
自動再生・一時停止・停止・手動シークをサポートします。

### ファイル

`frontend/src/components/history/TurnController.tsx`

### Props

| Prop | 型 | 説明 |
|------|----|------|
| `currentTimestamp` | `number` | 現在の再生位置（秒） |
| `maxTimestamp` | `number` | 最大タイムスタンプ（秒） |
| `onTimestampChange` | `(timestamp: number) => void` | タイムスタンプ変更コールバック |

### ボタン構成

| ボタン | アイコン | 動作 |
|-------|---------|------|
| 停止 | ⏹ | 再生を停止し、`currentTimestamp` を 0 にリセット |
| 再生 / 一時停止 | ▶ / ⏸ | 自動再生の開始・一時停止をトグル |

- 再生中は ▶ を ⏸ に切り替えて表示（トグルボタン）
- 最終タイムスタンプに達したら自動停止

### 自動再生ロジック

- 実時間 **100ms ごとに `currentTimestamp` を +0.1s** 進める（1倍速）
- `useEffect` + `setInterval` で実装
- `isPlaying` ステートで再生状態を管理
- `currentTimestamp >= maxTimestamp` になったら `isPlaying = false` に自動セット

### シークバー

- 手動ドラッグによるシーク可能
- ドラッグ開始時に自動再生を一時停止

### UI レイアウト

```
[ ⏹ ] [ ▶ / ⏸ ]  [========●============]  Start  Time: 5.0s / 39.2s  End
```

- ボタンは `bg-green-900 hover:bg-green-800` スタイル
- シークバーは `accent-green-500`

---

## BattleViewer

### 概要

Three.js（`@react-three/fiber`）を使用した 3D バトルリプレイビューアです。

### ファイル

`frontend/src/components/BattleViewer/index.tsx`

### Props

| Prop | 型 | 説明 |
|------|----|------|
| `logs` | `BattleLog[]` | バトルログ配列 |
| `player` | `MobileSuit` | プレイヤー機体情報 |
| `enemies` | `MobileSuit[]` | 敵機体情報配列 |
| `obstacles` | `Obstacle[]` (optional) | フィールド障害物配列 |
| `currentTimestamp` | `number` | 現在の再生タイムスタンプ |
| `environment` | `string` | 描画プリセット（`"SPACE"` 等）。未知の値は `SPACE` として描画する |
| `theaterName` | `string \| null` (optional) | 戦域名。右上のラベルに表示する。無ければ「環境: {environment}」を表示する |
| `minovskyDensity` | `number \| null` (optional) | ミノフスキー濃度（0〜1）。右上のラベルと、画面全体のもやの濃さに使う |

### 内部フック

| フック | 役割 |
|--------|------|
| `useBattleSnapshot` | タイムスタンプに対応するスナップショット取得 |
| `useBattleEvents` | 攻撃・ダメージイベントの管理 |

### 索敵による表示制御

プレイヤーが索敵していない敵MSをビューアに表示しません。環境フラグによる切り替えは行わず、常にフィルタを適用します。

#### `getDetectedUnits` ユーティリティ関数

`frontend/src/components/BattleViewer/hooks/useBattleSnapshot.ts` に定義。

```typescript
function getDetectedUnits(
    playerId: string,
    logs: BattleLog[],
    currentTimestamp: number
): Set<string>
```

- バトルログを走査し、`action_type === "DETECTION"` かつ `actor_id === playerId` のエントリから `target_id` を収集
- 索敵は永続的（一度発見した敵MSは以降のタイムスタンプでも表示し続ける）
- 発砲の露見で見つけた敵も同じ扱いにする。露見が切れても表示を続ける（射線を失った敵と同じ）
- 戻り値: 索敵済み敵MS の ID セット（`Set<string>`）

#### フィルタ適用フロー

```
BattleViewer
  → getDetectedUnits(player.id, logs, currentTimestamp)
  → enemyStates.filter(enemy => detectedIds.has(enemy.id))
  → visibleEnemyStates を BattleScene / BattleOverlay に渡す
```

- 未索敵敵 MS は 3D シーン（機体モデル）にも HP ゲージにも表示されない

---

---

## BattleScene カメラ初期化

### 概要

モーダルオープン時（`BattleScene` マウント時）に、自機MSの初期位置を中心にカメラを自動配置する。

### 仕様

- `CameraInitializer` コンポーネント（`Canvas` の子）が `useEffect` でマウント時に1回だけ実行
- カメラ位置: `[px + 50, py + 50, pz + 50]`（自機初期 Three.js 座標からの固定オフセット）
- `OrbitControls` の target（注視点）: `[px, py, pz]`（自機初期 Three.js 座標）
- 座標変換: `scale = 0.05`、`game.x/y/z → three.x/y/z` の直接対応（`MobileSuitMesh` 等 BattleViewer 全体と統一。ゲームエンジン側は `x`/`z` が地面平面、`y` が高度（通常0）。以前は `game.z → three.y` / `game.y → three.z` と軸が入れ替わっており、障害物・機体とも本来の配置が「高さ」方向に潰れて平面的に見える不具合があった（Issue #433 で修正）

### 実装詳細

```typescript
// BattleScene.tsx 内部
const POSITION_SCALE = 0.05;

function CameraInitializer({ px, py, pz, controlsRef }) {
    const { camera } = useThree();
    useEffect(() => {
        camera.position.set(px + 50, py + 50, pz + 50);
        if (controlsRef.current) {
            controlsRef.current.target.set(px, py, pz);
            controlsRef.current.update();
        }
    }, []); // マウント時のみ実行（ユーザー操作後のカメラ位置には干渉しない）
    return null;
}
```

- `useRef` で自機MS初期位置をキャプチャするため、タイムスタンプ更新時に再計算されない
- ユーザーがカメラを操作した後はカメラ位置・target を変更しない

---

## 関連ファイル一覧

| ファイル | 役割 |
|---------|------|
| `frontend/src/components/history/BattleDetailModal.tsx` | モーダル全体 |
| `frontend/src/components/history/TurnController.tsx` | タイムライン操作コントローラー |
| `frontend/src/components/history/BattleSummaryPanel.tsx` | 戦果サマリー（Issue #521） |
| `frontend/src/components/history/DebriefingPanel.tsx` | デブリーフィング（Issue #799） |
| `frontend/src/components/BattleViewer/ui/ChapterTrack.tsx` | チャプタートラック（Issue #521） |
| `frontend/src/components/BattleViewer/index.tsx` | 3D リプレイビューア |
| `frontend/src/components/BattleViewer/scene/BattleScene.tsx` | Three.js シーン |
| `frontend/src/components/BattleViewer/scene/MobileSuitMesh.tsx` | 機体の描画（3D モデル・リング・ラベル） |
| `frontend/src/components/BattleViewer/scene/ObstacleMesh.tsx` | 障害物円柱描画 |
| `frontend/src/components/BattleViewer/scene/EnvironmentEffects.tsx` | 環境ごとの照明・霧・地面 |
| `frontend/src/components/BattleViewer/scene/ForestGroves.tsx` | 森林の障害物（木立）描画（Issue #581） |
| `frontend/src/components/BattleViewer/utils/forestLayout.ts` | 木立の木の配置計算（Issue #581） |
| `frontend/src/components/BattleViewer/ui/MinovskyHaze.tsx` | ミノフスキー粒子のもや（Issue #581） |
| `frontend/src/components/BattleViewer/scene/TracerMesh.tsx` | 射線（ビーム／実弾）描画（Issue #531） |
| `frontend/src/components/BattleViewer/scene/WeaponLabel.tsx` | 発射側の武器名ラベル（Issue #531） |
| `frontend/src/components/BattleViewer/scene/ImpactMarker.tsx` | 着弾フラッシュとダメージ数字（Issue #531） |
| `frontend/src/components/BattleViewer/scene/DisengageIcon.tsx` | 自機の仕切り直しのアイコン（Issue #646） |
| `frontend/src/components/BattleViewer/hooks/useBattleSnapshot.ts` | 状態スナップショット管理 |
| `frontend/src/components/BattleViewer/hooks/useBattleEvents.ts` | 現在タイムスタンプの攻撃演出データ生成 |
| `frontend/src/components/BattleViewer/hooks/useAttackEffectQueue.ts` | 攻撃演出のスポーン・タイミング・段積み（Issue #531） |
| `frontend/src/components/BattleViewer/hooks/useHudAttackLog.ts` | HUD の攻撃ログ行（Issue #531） |

---

## 障害物（Obstacle）の3D表示

### 概要

バトルシミュレーターが生成する障害物（`Obstacle`）をフィールド上に半透明円柱として描画します。

### `ObstacleMesh` コンポーネント

`frontend/src/components/BattleViewer/scene/ObstacleMesh.tsx`

| プロパティ | 内容 |
|-----------|------|
| 形状 | `CylinderGeometry`（上下同径の円柱） |
| 色（通常） | SPACE: `#5a4a3a` / GROUND: `#4a5a4a` |
| 色（LOS 遮断時） | `#8a3a3a`（赤みがかった色）、`opacity: 0.9` |
| 透明度（通常） | `opacity: 0.75` |
| 輪郭線（`Edges`, drei） | SPACE: `#b89b78` / GROUND: `#8fb88f`（塗りと同色相の明るいトーン）、LOS遮断時は既存パレットの `#ff4444` を流用。暗い背景色（SPACE: `#000000` 等）とのコントラストが低く視認しづらい問題への対応（Issue #431） |
| 接地影 | 障害物ベース位置に半透明円（`opacity: 0.35`）を敷いて奥行きの手がかりにする |
| スケール | `0.05`（既存 MS 座標スケールと統一） |
| Y オフセット | 円柱の底面をグリッド面（y=0）に合わせるため `y + h/2` |
| `isBlocking` prop | `true` のとき LOS 遮断障害物として強調表示 |

`BattleScene.tsx` 側では環境背景色（`getEnvironmentColor`）に合わせた `<fog>`（`near=90, far=220`）を設定し、遠景が背景色に自然に馴染むことで奥行き感を補強している。

### データフロー

バトル履歴のリプレイ（`BattleDetailModal`）:
```
BattleResult.obstacles_info (DB)
  → BattleDetailModal (obstacles_info を BattleViewer に渡す)
  → BattleViewer (obstacles prop)
  → BattleScene (obstacles prop + blockingObstacleIds)
  → ObstacleMesh (各障害物を個別描画、isBlocking で色変化)
```

ダッシュボードのライブ観戦（`page.tsx` / Tactical Monitor）:
```
POST /api/battle/simulate レスポンスの obstacles_info
  → useBattleSimulation フック（obstaclesData state）
  → page.tsx (obstaclesData を BattleViewer に渡す)
  → BattleViewer (obstacles prop)
  → BattleScene (obstacles prop + blockingObstacleIds)
  → ObstacleMesh (各障害物を個別描画、isBlocking で色変化)
```

### 注意事項

- `obstacles_info` が `null` / `undefined` の場合は何も描画しない（既存バトル履歴への後方互換性）
- バックエンドで障害物が生成されない設定（`obstacle_density: "NONE"` など）では `obstacles_info` は `null` として保存される
- `/api/battle/simulate` の `BattleResponse` にも `obstacles_info` フィールドが含まれる（バトル実行直後のライブ観戦画面で障害物を描画するために必要）
- `BattleResult` の生成箇所は `backend/main.py`（即時実行）と `backend/scripts/run_batch.py`（デイリーバトルロイヤル等のバッチ実行）の2箇所あり、`obstacles_info` の設定も両方で必要（片方だけだと `NULL` のままになる）。障害物のシリアライズ処理は `backend/app/engine/battle_utils.py` の `serialize_obstacles()` に共通化されているため、両呼び出し元はこれを呼ぶだけでよい

---

## LOS（Line of Sight）可視化

### 概要

自機から各索敵済み敵MSへの視線が障害物で遮断されているかを視覚的に表示します。  
デフォルト OFF で、トグルボタン（右下）で ON/OFF を切り替えられます。

### アルゴリズム

バックエンド `combat.py` の `has_los` と同じ **Ray-Sphere 交差判定** を TypeScript で再実装。

実装ファイル: `frontend/src/components/BattleViewer/utils/losUtils.ts`

LOS 計算はシミュレーション実座標（スケール前）で行う。  
BattleViewer 内の 3D 表示は `scale=0.05` で縮小されているが、  
LOS 判定には `getBattleSnapshot` から取得した実座標をそのまま使用する。

### 視線ライン表示仕様

| 状態 | 線スタイル | 色 | 透明度 |
|------|-----------|-----|--------|
| LOS あり（視線が通っている） | `LineDashedMaterial`（長い破線: dashSize=3） | 緑 `#00ff88` | 0.5 |
| LOS なし（障害物で遮断） | `LineDashedMaterial`（短い破線: dashSize=0.8） | 赤 `#ff4444` | 0.85 |

### コンポーネント構成

| ファイル | 役割 |
|---------|------|
| `utils/losUtils.ts` | `hasLos` 関数（Ray-Sphere 交差判定） |
| `index.tsx` | `showLos` ステート・`losResults` の `useMemo` 計算 |
| `scene/BattleScene.tsx` | `LosLine` コンポーネントで視線ライン描画・`blockingObstacleIds` で障害物ハイライト制御 |
| `scene/ObstacleMesh.tsx` | `isBlocking` prop で色変化 |
| `ui/BattleOverlay.tsx` | LOS トグルボタン（右下） |

### データフロー

```
BattleViewer (showLos state)
  → useMemo: hasLos() × 索敵済み敵MS数 で losResults を計算
  → BattleScene (losResults prop)
    → LosLine (各敵MSへの視線ライン描画)
    → blockingObstacleIds → ObstacleMesh (isBlocking ハイライト)
BattleOverlay
  → LOS トグルボタン (onToggleLos コールバック)
```

### パフォーマンス

- LOS 計算は `currentTimestamp` 変更時のみ再計算（`useMemo` で制御）
- `showLos` が OFF の場合は計算をスキップ（`undefined` を返す）
- 敵MS数 × 障害物数 = 最大 5 × 50 = 250 回の交差判定（1フレームで軽量）

---

## 部位別命中サマリー（Issue #504）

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

## バトルビューアへのフィードバック統一（Issue #521）

### 概要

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

### 詳細モーダルの構成（Issue #793）

- 戦域名とミノフスキー濃度は、ビューア右上のラベルにだけ出す。ヘッダーには出さない。バトルの日時も出さない。
- 「リプレイ」以外のタブを開くと再生を一時停止する。「リプレイ」に戻ると、同じ再生位置とカメラのまま止まっている。自動では再開しない。
- 「リプレイ」以外のタブの間も `BattleViewer` は外さず、透明にして `inert` で操作を止める。`display: none` では 3D の描画領域が 0 になり、
  `visibility` では自分で `visibility` を指定する `CommEffect` が残るため。
  モーダルの高さもリプレイに合わせたまま変わらず、収まらない内容はタブの中でスクロールする。
- `/dev/sim` も `BattleReplayPanel` を使うため、同じタブになる。

### デブリーフィングとオペレーター（Issue #799）

オペレーターが、出撃ビルドの所見と次の一手を伝える。所見は API の `build_findings`
（[battle-history-digest.md](battle-history-digest.md#出撃ビルドの所見issue-798)）で、種別と数値だけを持つ。セリフは画面側で作る。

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
- **オペレーターを足す:** `data/operators.ts` に定義を足し、`useOperator()` で選ぶ。セリフが足りないと型エラーになる。上半身の絵は [scene.md](scene.md) を参照
- **セリフの種類を足す:** `LINE_PLACEHOLDERS` にキーと差し込み欄を足し、`operatorReport.ts` で選ぶ
- 差し込み欄は `{distance_m}` の形で書く。決めた欄だけを使っていることは `tests/unit/operatorReport.test.ts` で確かめる
- 根拠の文はオペレーターによらず同じ
- セリフは丁寧に、断定せず提案する。負けたときも責めない。見出しに「改善」は使わない
- 見た目は Storybook の `History/DebriefingPanel` で確かめる

### チャプタートラック（`ChapterTrack.tsx` / `useBattleChapters.ts`）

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

### 仕切り直し（DISENGAGE）の表示（Issue #599）

バックエンドが仕切り直しの開始時に記録する `DISENGAGE` ログ（`battle-engine-feature.md` 32.7 節）を、次の 3 か所で表示する。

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

### 鍔迫り合い（MELEE_CLASH）の表示（Issue #600）

バックエンドが記録する `MELEE_CLASH` ログ（`battle-engine-feature.md` 33.4 節）を、次の場所で表示する。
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

### 射撃の制圧（SUPPRESSED）の表示（Issue #716）

作戦の戦闘でバックエンドが記録する `SUPPRESSED` / `SUPPRESSION_END` ログ（`battle-engine-feature.md` 40 章）を、次の場所で表示する。

| 場所 | 表示 |
|---|---|
| 3D シーン（`MobileSuitMesh.tsx` の `isSuppressed`） | 制圧中の機体の足元に点線のリングを出し、その下に「制圧」ラベルを出す。自機・敵機・友軍のすべてに出す |
| ログ一覧（`formatBattleLog()`） | 細字の橙（`border-orange-300` / `text-orange-200`）。射撃の ATTACK / MISS より目立たせない |

* 制圧中かどうかは `getBattleSnapshot()` の `isSuppressed` で決める。その機体の `SUPPRESSED` から `SUPPRESSION_END`（または `DESTROYED`）までの間が制圧中
* 色は既存パレット（`HIT_EFFECT_COLORS`）の実弾の射線の橙（`tracerBullet`、`#ffb36b`）。ラベルは友軍のラベル（機体の上）と重ならないよう足元に置く
* 制圧値の推移は描かない。ログ一覧の `SUPPRESSED` の行と、射撃の行の `details.target_suppression` で読める

### 敵機HPパネルの複数機対応（`BattleOverlay.tsx`）

テキストログ廃止に伴い3Dビューアが唯一の状況把握手段になったため、敵HPパネルを拡張した:

- 自機が現在攻撃対象にしている敵機（`currentTargetId`）を常に最上段に固定し `TGT` バッジを表示する
- 表示件数を `MAX_VISIBLE_ENEMIES`（2機）に制限し、超過分は「…他N機」で省略する

`currentTargetId` は自機の `ATTACK`/`MELEE_COMBO`/`MISS` ログ（`target_id` 付き）のみを `logs` から事前に
絞り込んだ `selfTargetLogs` を `currentTimestamp` 以下の範囲で逆順探索して求める。`currentTimestamp` は再生中
100msごとに変わるため、絞り込み前の全ログ（大規模バトルで十万件規模、`docs/features/battle-log-feature.md`
参照）を毎tick逆順走査すると重くなる。`selfTargetLogs` 自体は `logs` の参照が変わらない限り再計算されないため、
毎tickの逆順探索は自機の攻撃ログ数（全体よりはるかに少ない）に対してのみ行われる。

### 戦果サマリー（`BattleSummaryPanel.tsx`）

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

### 戦果サマリーの書き込み時集計（Issue #633）

被弾部位・武器ごとの命中率・索敵の集計は、`BattleResult` の生成時に1回だけ計算して保存する。
結果画面はログのダウンロードを待たずにサマリーを表示する（モバイル・低速回線向け）。
配信用ログから集計にしか使わない項目を削る準備でもある（Epic #631）。

#### 保存する項目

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

#### フロントエンドの表示

* `usePartHitSummary`・`useWeaponAccuracySummary`・`useDetectionSummary` は、`battle` の保存値を優先する。
  保存値が無い項目だけ、ロード済みの `logs` から計算する（既存の結果の表示は変わらない）
* `BattleReplayPanel` は3つとも保存済みなら、ログの読み込み中でも `BattleSummaryPanel` を表示する。
  1つでも無ければ、従来どおりログの到着を待つ
* 表示内容は変えていない

#### バックエンドとフロントの集計の一致

`backend/tests/fixtures/result_summary_parity.json` に、ログと期待値をまとめた。
`backend/tests/unit/test_result_summary.py` と `frontend/tests/unit/resultSummaryParity.test.ts` が同じファイルを読み、
同じ期待値になることを確かめる。どちらかの集計を変えるときは、このファイルも更新する。
フロントの CI は、このファイルの変更でも動く（`.github/workflows/frontend-ci.yaml` の paths-filter）。

### 自機撃破後の閲覧制限（Issue #651）

自機が撃破された後の敵の動きは意図的に見せない。ホームの再生と履歴リプレイの両方で、撃破後は閲覧できない。

- 自機の最初の `DESTROYED` ログの時刻（`findPlayerDestroyedAt`）に、猶予秒数（`PLAYER_DESTROYED_GRACE_S` = 3秒）を足した時刻を再生・シークの上限にする（`getPlaybackLimit`、`BattleViewer/utils/playerDestruction.ts`）。猶予は撃破演出を見せ切るためのもの。
- 上限は `TurnController` の `maxTimestamp` として渡す。再生はそこで止まり、スライダーもそれより先へ動かせない。履歴リプレイでは上限より後のチャプターを `ChapterTrack` に出さない。
- `BattleViewer` 自身も、渡された `currentTimestamp` を上限で丸める。呼び出し側が上限を渡し忘れても、撃破後は描画しない。
- 撃破時刻に達すると、自機の機体を消して `DestroyedExplosion`（`scene/`）で爆発を1回再生し、画面を少し暗くする。
- 爆発が終わる頃（`EXPLOSION_DURATION_MS`）に `BattleEndingWindow` がウィンドウを開き、「撃破されました」を表示する。2秒後に結果の表示へ切り替える（次の「終了演出」）。
- 撃破のないバトルは従来どおりログ末尾まで再生できる。ログのストリーミング中でも、撃破を見つけた時点で続きのログを待たずに上限が確定する。
- Storybook の `BattleViewer/Scenario` の `PlayerDestroyed` で確認できる（撃破は5.0秒、上限は8.0秒）。

### 終了演出（Issue #674）

再生の終わりに、バトルの種類ごとの結果・オペレーターのセリフ・獲得EXPと獲得クレジットを、1つのウィンドウ（`ui/BattleEndingWindow.tsx`）で出す。画面も少し暗くする。

| 種類 | 条件 | 結果 |
|---|---|---|
| バトルロイヤル | 自機が撃破されていない（引き分けを含む） | 生還 |
| バトルロイヤル | 自機が撃破された | 撤退 |
| 作戦（撤退支援） | `objective_status` が `SUCCESS` | 成功 |
| 作戦（撤退支援） | それ以外 | 失敗 |

- 作戦は、自機が撃破されても友軍が逃げ切れば成功になる。このため作戦の結果だけで決める。`mission_id` か `objective_status` が無いバトルは、バトルロイヤルと同じに扱う（`getObjectiveSummary()`）。
- セリフは結果と自機の生死で選ぶ（`types/operator.ts` の `ENDING_*`）。作戦のセリフは友軍の離脱に触れているので、撤退支援以外の作戦を足すときは見直す。
- 生存時は、再生位置がログの末尾に達したら出す。撃破時は撃破の時刻から始め、爆発と「撃破されました」の後に結果を出す。
- ログが揃うまで（読み込み中と、読み込みに失敗したとき）は、生存時の演出を出さない。呼び出し側が `BattleViewer` の `isLogsComplete` で伝える。既定は false。
- 巻き戻すと消え、再び達すると最初から出る。獲得量（`rewards`）が無いときは、獲得量だけを省く。
- ウィンドウではオペレーターの名前を画面に出さない（`OperatorMessage` の `compact`）。読み上げ用には残す。
- 判定は `utils/battleEnding.ts`、テストは `tests/unit/battleEnding.test.ts`。Storybook の `BattleViewer/Scenario` の `Ending*` と `PlayerDestroyed` で確認できる。

### 削除・整理したもの

- `frontend/src/components/history/BattleLogViewer.tsx`
- `frontend/src/hooks/useBattleLogic.ts`（自機フォーカスフィルタ。用途が `BattleLogViewer` のみだったため）
- `frontend/src/utils/logFormatter.ts` の `isProductionDebugLog()`/`formatBattleLogs()`（同上、未使用化のため削除）
- `BattleDetailModal` の `mobileSuits` prop・`useMobileSuits()` 呼び出し（`ownedMobileSuitIds` が
  `BattleLogViewer` 専用だったため、フェッチごと不要になった）

`frontend/src/utils/logFormatter.ts` の `formatBattleLog()` 本体（距離/命中率/ダメージの抽象化・スタイル判定）は
`frontend/src/components/Dashboard/DevSimulationPanel.tsx`（開発環境専用の即時シミュレーションパネル）が
引き続き利用しているため削除していない。

---

## 機体の 3D モデル（Issue #761）

### 概要

機体を、機種ごとの簡素な 3D モデルで表示する。形は箱と円柱を並べたデータで、画像や外部のモデルファイルは使わない。

### 形の選び方

`resolveMobileSuitModel()`（`models/index.ts`）が次の順に探す。

1. `master_mobile_suit_id`。登録が無ければ既定の形
2. ID が無い機体（自動生成の NPC・古いバトル）は、末尾の ` (NPC)` を除いた機体名
3. どちらも無ければ既定の形

練習機は元の機体、リック・ドムはドムの形を使う。

機体名でも形を選べる機体を機体マスターに足すときは、**フロントエンドを先にデプロイする**。
`master_mobile_suit_id` が付くと機体名は見なくなり、ID が `models/index.ts` に無ければ既定の形に戻るため。

### 機体を足すとき

1. `models/<機体マスターの ID>.ts` にパーツを並べ、`models/index.ts` に登録する
2. `mobileSuitModel.test.ts` と `MobileSuitModel.stories.tsx` の一覧に足す
3. Storybook の `Comparison` と、武器を外した `ComparisonUnarmed` で、22px と 35px でも他の機体と見分けられるか確かめる
4. Storybook の `Joints` で手足を振り、付け根がずれていれば `joints` を直す
5. `admin-tool/src/lib/battleModel.ts` の一覧にも ID を足す。`gear.ts` の武器名のパターンを変えたときも同じ。ずれていると admin-tool のテストが失敗する

形を作るコツ:

- 細部ではなく輪郭で見分けさせる。22px で残るのは、頭の飾り・肩・脚の太さ・盾の形である
- 色では見分けられない。機体の色は HP を表すため、明暗（`tones.ts`）だけを付ける
- 手に持つ武器を特徴にしない。装備で変わるため、武器なしでも見分けられるようにする
- 数字だけで形を決めない。LLM に作らせるときも、`FourViews` の画像を見て直す。めり込みや隙間は数字では気づきにくい
- 右の前腕は前へ構える形にする。担ぐ姿勢などにすると、他の武器を持たせたときに手と武器が離れる

座標は足元が原点、正面が +X、右手側が +Z、全高 1。機体マスターの正本は DB なので、CI では登録漏れを検出できない。
登録の無い ID は、開発中だけブラウザのコンソールに警告を出す。

### 表示

| 項目 | 仕様 |
|---|---|
| 大きさ | 高さ 4（シーン座標、80m に当たる）を基準に、画面上で 35px（ビューアの幅が 640px 未満なら 22px）より小さくならないよう拡大する（`utils/modelScale.ts`）。最初のカメラの距離では、最小の大きさの方が効く。基準の高さを変えるときは、最小の大きさも同じ割合で変える（Issue #777） |
| 機体に付くもの | 足元のリング・向き矢印・揺れ・反動の寸法は、機体の高さに対する比率で書く。機体の大きさを変えても釣り合いが保たれる |
| 位置 | ログの位置が足元になる。着弾・通信の印は、胴の高さに出す（`ModelHeightOffset.tsx`）。射線は銃口から相手の胴へ引く |
| 向き | `heading` に合わせて回す。`heading` は胴体の向きで、攻撃中は相手の方を向く。記録が無い古いログでは移動方向を使う |
| 色 | 機体全体を HP の色にする。余裕があるときは `#4caf50`。関節やバイザーは同じ色を暗くする |
| 照明 | 離れた機体にも陰影が付くよう、平行光源を 1 つ足す（FOREST は元からある） |
| 描画 | 機体と装備を 1 つのジオメトリに結合し、1 機を 1 回で描く。機種と装備が同じなら形を共有し、骨格は 1 機に 1 つ作る |

### 部位を動かす仕組み（Issue #767）

頭・胴・両腕・両脚の 6 部位に骨を 1 本ずつ割り当て、骨を回すと部位が付け根で回る（スキニング）。
部位ごとに mesh を分けると描画回数が増えて遅くなるため、形は 1 つに結合したままにしている。

- 骨の名前は `PartName`。`MobileSuitModelMesh` の子から `getObjectByName("RIGHT_ARM")` のように取り出せる
- 付け根の位置は、機体の `joints`（首・肩・股）で決める。省略すると既定の位置になる。肩と股は右側の値を書き、左側は左右反転して使う
- 頭と腕の骨は、胴の骨の子である。胴を傾けると付いてくる。脚は胴と別に回る
- 骨を mesh に足すときは `getRootBones()` を使う。全部の骨を直下に足すと、親子関係が壊れる
- 手に持つ武器・盾・肩のトゲは腕、背中の武器・腰まわりは胴と一緒に動く

50 機の再生の速さ（本番ビルドの Storybook、M1 Mac の Chromium、フレーム上限なし、各 4 回）:

| 方式 | PC 幅 | スマートフォン幅・CPU を 1/4 に制限 |
|---|---|---|
| 分ける前 | 760〜767 fps | 665〜741 fps |
| 部位ごとの mesh（不採用） | 597〜630 fps | 271〜281 fps |
| スキニング（採用） | 562〜589 fps | 401〜417 fps |

速さの測り方は `docs/setup/storybook-setup.md` の「3D の描画の速さを測る」を参照。値は測るたびにばらつき、スマートフォンの条件では 2 割以上違うこともある。
別の日の値とは比べず、変更前と変更後を同じ条件で測り直す。

### 装備中の武器と盾（Issue #764）

武器と盾の形は機体から分け、`models/gear.ts` の `GEAR` に置く。機体のファイルには素体だけを書く。
`buildLoadout()`（`models/loadout.ts`）が、装備を機体に取り付ける。

**形の選び方。** 武器名の言葉（英語・日本語）で選ぶ。分からなければ、格闘は剣、射撃はライフルにする。

| 形 | 武器名の例 |
|---|---|
| `sniperRifle` | スナイパーライフル、Sniper Rifle。`rifle` より先に探す |
| `rifle` | Beam Rifle、ビームライフル |
| `sprayGun` | Beam Spray Gun |
| `machineGun` | Zaku Machine Gun、ザクマシンガン改 |
| `bazooka` | Giant Bazooka、Hyper Bazooka |
| `saber` | Beam Saber |
| `axe` | Heat Hawk |
| `rod` | Heat Rod |

武器 ID では選ばない。自動生成の NPC は ID がランダムで、装備した武器の ID にも接尾辞が付くため。

**持つ場所。** `MobileSuit.weapons` の並び順で決まり、バトルエンジンのスロットの役割と一致する。

| 順番 | 場所 |
|---|---|
| 1 番目 | 右手 |
| 2 番目 | 左手 |
| 3・4 番目 | 背中（X 字に交差） |
| 5 番目以降 | 表示しない |

- 1 番目が両手持ち（`is_two_handed`）なら、2・3 番目を背中に付け、4 番目以降は表示しない（Issue #854）
- `missing_parts` にある腕の武器と盾は表示しない
- 戦闘中の持ち替えは表示しない。両手の武器を常に見せる
- 取り付け位置は機体の `mounts` で決める。省略すると肩の位置から決まる

**盾。** 盾の装備データはまだ無いため、機体ごとの標準の盾（`standardShield`）を必ず付ける。
左前腕の外側（ゲルググは背中）に付くので、左手の武器と同時に持てる。
盾を装備できるようにするときは、装備データの盾を優先し、無ければ標準の盾を使う。
ザクII の右肩の盾は装甲なので、機体に含める。

**武器の形を足すとき。**

1. `GEAR` に形を足す。握る位置が原点、銃口や刃先が +X。射線の始点を `muzzle` に書く
2. `WEAPON_NAME_PATTERNS` に、武器名の言葉を足す
3. `mobileSuitLoadout.test.ts` に武器名の例を足し、Storybook の `Loadouts` で持ち方を確かめる

50 機の再生の速さ（条件は上の表と同じ）は、武器を分ける前と差が無い。

| | PC 幅 | スマートフォン幅・CPU を 1/4 に制限 |
|---|---|---|
| 分ける前 | 556〜591 fps | 331〜426 fps |
| 分けた後 | 552〜584 fps | 341〜420 fps |

### 採らなかった案

| 案 | 採らなかった理由 |
|---|---|
| 2D のシルエット画像 | 向きの変化や、武器の持ち替え、部位の動きに広げにくい |
| 部位ごとに mesh を分ける | 描画回数が 6 倍になり、スマートフォンの条件で半分以下の速さになった |
| 武器を別の mesh にして骨に付ける | 描画回数が武器の数だけ増える。装備の組み合わせごとに結合して使い回す方が少ない |
| 武器 ID・`master_weapon_id` で形を選ぶ | 自動生成の NPC の武器では分からない。武器名なら、過去のバトルでも選べる |
| 盾を `Weapon` として登録する | 盾には威力や射程が無い。耐久や専用の枠を決めてから、装備データを作る |

### 姿勢と動き（Issue #765）

ログから、その時刻の姿勢を毎回計算する。経過を部品の中に持たないので、シークや巻き戻しをしても同じ姿勢になる。
古いログに無い項目は、待機または前進として扱う。バックエンドは変更していない。

1. `getBattleSnapshot()` が、速度・ブースト中か・移動した距離を返す
2. `collectUnitActions()`（`utils/unitMotion.ts`）が、機体ごとの攻撃と被弾の時刻をログから集める
3. `getUnitMotion()` が、移動のしかたと、今の姿勢に影響する攻撃・被弾を決める
4. `computePose()`（`models/pose.ts`）が、部位の角度と高さを決める
5. `MobileSuitMesh` が、毎フレーム骨を目標の角度へ近づける。再生時刻は 0.1 秒ごとに進むため、間をつなぐ

**移動。** `heading`（胴体の向き）と `velocity_snapshot` の差から、前進・横移動・後退を分ける。

| 動き | 使うとき | 姿勢 |
|---|---|---|
| 待機 | 速さが 5 m/s 未満 | 直立 |
| 歩行 | 地上・コロニー・森林 | 脚を交互に振る。機体の高さの 0.8 倍（64m）進むごとに 1 周する（最小の大きさまで拡大した機体では、足の開きより進む距離が短く見える）。後退では上体を起こす |
| 浮遊 | 宇宙・水中 | 前へ傾き、脚を後ろへ流す |
| ホバー | 地上で `isHover` の機体（ドム）と、脚を失った機体 | 浮遊より浅い傾き |
| ブースト | `BOOST_START`〜`BOOST_END` | 深く傾き、背中から噴射を出す（`scene/BoostFlame.tsx`） |
| ステップ | `STEP`〜`STEP_END`（ブーストや環境より優先） | 動く側へ上体を倒し、脚を反対側へ流す。噴射は動く向きの反対側から出す（Issue #778） |

噴射の向きは `computePose()` が返す `thrustDeg`（機体を押す向き）で決める。ブーストの背中の噴射をステップにも使う案は、
横や後ろへ動くときに噴射の向きが進む向きと食い違うため、使わなかった。

ステップは速い（約 167 m/s）ため、`getBattleSnapshot()` は `STEP` の `duration_sec` より先まで位置を進めない。
`DESTROYED` の後は、直前の速度で動かさない。

**攻撃と被弾。** 移動の姿勢に重ねる。武器の形が剣・斧・鞭なら格闘、それ以外は射撃にする。

| 動き | 姿勢 | 範囲（攻撃の時刻から） |
|---|---|---|
| 射撃 | 武器を持つ側を前へ出して構え、撃った後に跳ね上がる | -0.3〜0.9 秒 |
| 格闘・鍔迫り合い | 振りかぶって振り下ろす | -0.4〜0.7 秒 |
| 被弾 | 上体がのけぞる | 0〜0.9 秒 |

**両手持ち（Issue #854）。** 1 番目の武器が両手持ちで両腕があれば、移動の姿勢の腕を置き換える。

| 場面 | 姿勢 |
|---|---|
| 移動・待機 | 銃を体の前で斜めに抱え、左手を添える |
| 射撃 | 左肩を前へ出して半身になり、銃を正面へ向ける |
| 格闘 | 抱える姿勢をやめ、右腕で振る |

腕は曲がらないので、左手が銃に届くように、胴のひねりと腕の角度を組で決めている。変えたら `unitMotion.test.ts` の「左手が銃に届く」と、Storybook の `TwoHanded` で確かめる。
ガレージとショップの静止画には姿勢を付けていないため、左手は添えない。

- `prefers-reduced-motion` では、足踏み・振りかぶり・のけぞり・揺れ・反動を止める。傾きと構えは残す
- 小さい表示でも動きは省かない
- 射線は、構えた姿勢の銃口から出す。`getMuzzleOffset()` に姿勢を渡す。骨の親子関係を変えたら `applyArmPose()` も直す
- 肘と膝は曲がらない。22〜35px ではほとんど見えないため、骨は 6 本のままにした
- 武器の持ち替え（`WEAPON_SWITCH_START`）には、まだ動きが無い。両手の武器を常に見せている

動きは Storybook の `BattleViewer/Scenario/Motions` と `Steps`（ステップ）で確かめる。`environment` を変えると、歩行と浮遊が切り替わる。

50 機の再生の速さ（本番ビルドの `Crowd`、フレーム上限なし、各 4 回）は、動きを付ける前と差がほぼ無い。
上の表とは測った環境が違うため、値を比べない。`Crowd` にはブーストと攻撃が無いので、噴射の描画（1 機につき 1 回増える）は含まない。

| | PC 幅 | スマートフォン幅・CPU を 1/4 に制限 |
|---|---|---|
| 付ける前 | 2971〜3669 fps | 1007〜1160 fps |
| 付けた後 | 3040〜3209 fps | 1073〜1087 fps |

Storybook のシナリオは `heading` を移動方向から作るため、横の相手を撃つ場面で銃と射線がずれて見える。
エンジンが出すログでは、攻撃時の `heading` は相手の方向とほぼ一致する
（テスト用に記録した 1 戦の攻撃 121 件で、差は 99% が 6 度未満）。

### ガレージとショップでの表示（Issue #773）

機体と武器の形を、ガレージ（格納庫と機体詳細）とショップの詳細にも静止画で出す。部品は `components/silhouette/Silhouette.tsx` の
`MobileSuitSilhouette` と `WeaponSilhouette`。形と取り付け方は、ビューアと同じ `models/` を使う。

- 1 つの描画領域で描いて画像にし、使い回す（`renderSilhouette.ts`）。場所ごとに `Canvas` を置くと、WebGL コンテキストの上限（Chrome で約 16）を超えるおそれがある
- 色は機体がシアン、武器がオレンジ。ビューアと違い、HP を表さない
- three.js は、シルエットを出すときに読み込む。WebGL が使えないときは、絵だけを省く
- `models/` に機体や武器の形を足すと、ここにも出る。Storybook の `Silhouette/Catalog` にも足す

## Storybook による演出確認（Issue #528）

### 概要

BattleViewer の 3D 演出（Hit / Critical / Miss / 格闘コンボ / 弾種別の飛翔体 / 環境）を、実際にバトルを
実行せずに Storybook 上で再現・反復確認できる。`BattleViewer` 本体には手を加えず、最小限の `BattleLog` を
props で渡すだけなので、本番と同じ描画パス（`useBattleEvents` → `BattleScene`）を通る。

```bash
cd frontend
npm run storybook   # http://localhost:6006 → BattleViewer/Effects, BattleViewer/Scenario
```

### ストーリー構成

| ストーリー | 内容 |
|---|---|
| `BattleViewer/Effects/*` | 自機 1 機・敵 1 機で演出を 1 件だけ発生させ、繰り返し再生する。Controls で演出種別・攻撃側・武器・距離・ダメージ・コンボ数・環境・自動リプレイ間隔を変更できる。`RapidFire` は同時刻に 3 発命中させ、数字の段積みを確認する（Issue #531） |
| `BattleViewer/Scenario/Skirmish` | 自機 1 機・敵 2 機の約 8 秒のバトル。`BattleDetailModal` と同じく `ChapterTrack` / `TurnController` 付きで通し再生・チャプタージャンプできる |
| `BattleViewer/Effects/MeleeClash` | 鍔迫り合いの演出 1 件（Issue #600）。相手は別の格闘武器を持ち、両機の武器名が出ることを確認できる |
| `BattleViewer/Scenario/MeleeClash` | 正面からの斬り合いで鍔迫り合いになり、押し離された後に射撃へ切り替えて撃破する約 6 秒のバトル（Issue #600）。押し離しは backend と同じく 0.8 秒で減速しながら離れる |
| `BattleViewer/Scenario/Motions` | 射撃・歩行・後退・ブースト・ホバー・格闘・被弾を並べる（Issue #765） |
| `BattleViewer/Scenario/Crowd` | 50 機が動き続けるバトル。見分けやすさと描画の速さを確かめる（Issue #761） |
| `BattleViewer/MobileSuitModel/*` | 機体の 3D モデル（Issue #761）。`Turntable` は回して見る、`FourViews` は 4 方向を並べる、`Joints` は手足を付け根から振る（Issue #767）、`BattleSizes` は戦闘中の大きさ（12〜58px）で 8 方向を並べる、`Loadouts` は武器の組み合わせを変えて並べる（Issue #764）、`Comparison` は全機種を 35px と 22px で並べる、`ComparisonUnarmed` は同じ並びで武器を外す |

### ファイル

| ファイル | 役割 |
|---|---|
| `frontend/src/components/BattleViewer/BattleViewerEffects.stories.tsx` | 演出別ストーリー |
| `frontend/src/components/BattleViewer/BattleViewerScenario.stories.tsx` | シナリオ通し再生ストーリー |
| `frontend/src/components/BattleViewer/__stories__/battleLogFixtures.ts` | ログ生成ヘルパー（`attackHitLog` / `missLog` / `meleeComboLog` 等）と演出 1 件分のシナリオ生成 |
| `frontend/src/components/BattleViewer/__stories__/battleScenarioFixtures.ts` | キーフレーム補間で MOVE ログを生成し、複数演出を時系列に並べたシナリオを作る |
| `frontend/src/components/BattleViewer/__stories__/EffectReplayStage.tsx` | 演出を繰り返し発火させる再生ラッパー |
| `frontend/src/components/BattleViewer/MobileSuitModel.stories.tsx` | 機体モデルのストーリー |
| `frontend/src/components/BattleViewer/__stories__/ModelPreviewStage.tsx` | 機体モデルを並べる表示 |
| `frontend/src/components/BattleViewer/models/types.ts` | 機体モデルの型と、座標の決まり（足元が原点、正面が +X、右手側が +Z、全高 1） |
| `frontend/src/components/BattleViewer/models/{gm,gm_sniper_custom,zaku_ii,gundam,gouf,dom,gelgoog,acguy,z_gok,gyan,default}.ts` | 機体ごとのパーツ。ファイル名は機体マスターの ID |
| `frontend/src/components/BattleViewer/models/zakuFrame.ts` | ザク系で共通の頭と脚 |
| `frontend/src/components/BattleViewer/models/gear.ts` | 武器と盾の形と、武器名からの選び方 |
| `frontend/src/components/BattleViewer/models/loadout.ts` | 装備の取り付けと、銃口の位置 |
| `frontend/src/components/BattleViewer/models/joints.ts` | 部位の付け根の位置 |
| `frontend/src/components/BattleViewer/models/buildGeometry.ts` | 機体と装備を 1 つのジオメトリに結合し、部位の骨格を作る |
| `frontend/src/components/BattleViewer/scene/MobileSuitModelMesh.tsx` | 機体モデルを 1 色で描く |
| `frontend/src/components/BattleViewer/utils/unitMotion.ts` | ログの状態から、移動のしかたと攻撃・被弾の動きを決める |
| `frontend/src/components/BattleViewer/models/pose.ts` | 動きから、部位の角度を決める |
| `frontend/src/components/BattleViewer/scene/BoostFlame.tsx` | ブースト中の噴射 |

### 設計上の注意

- **ログの `message` はバックエンドの実際の文言に合わせる。** `useBattleEvents` は Critical を
  `message` 内の「クリティカルヒット」で判定するなど文字列に依存しているため、バックエンド
  （`backend/app/engine/combat.py`）と異なる文言でログを作ると、本番では出ない演出を再現してしまう。
  格闘コンボも本番同様「格闘命中の `ATTACK` → 直後に `MELEE_COMBO`」の順で生成している。
  バックエンドの文言や `COMBO_DAMAGE_MULTIPLIER` を変更した場合は `battleLogFixtures.ts` も合わせて更新する。
- **演出は `currentTimestamp` の変化で発火する。** 射線・武器名・着弾演出は `useAttackEffectQueue` の
  `useEffect([currentTimestamp])` でスポーンされるため、時刻を固定したままでは 1 回しか再生されない。
  `EffectReplayStage` は「0 秒（演出なし）→ 150ms 後に演出時刻」と往復させることで再発火させている
  （同一レンダー内で往復すると effect が発火しない）。
- **敵機は自機の `DETECTION` ログが無いと描画されない。** 射線・演出の位置は各ユニットのスナップショット位置を使うため、
  未索敵の敵が発射側だと射線と武器名が出ない。
- **Docs ページは無効化している（`tags: ["!autodocs"]`）。** Canvas を 1 ページに並べると
  ブラウザの WebGL コンテキスト数上限を超えるため。
- アニメーションが `Date.now()` / `useFrame` に依存するため、Chromatic 等のビジュアルリグレッションには使っていない。
  `npx vitest run --project storybook` による描画スモークテストの対象にはなる。

### ストーリー整備時に判明した既知の挙動

- RESIST 演出（`RESIST xx%`）は、フロントの判定文字列（「対ビーム装甲により」「対実弾装甲により」）が
  現行バックエンドのメッセージと一致しないため本番で発火しない。Issue #529 で対応予定のため、
  Effects ストーリーには RESIST を含めていない。
- 格闘コンボは、以前は同時刻の `ATTACK` ログが先にアクター側の演出枠を使うため 3D 上の「N HIT COMBO!!」が
  表示されていなかった。Issue #531 で演出枠の仕組みを廃止し、被弾側の `NHIT COMBO` 付きの数字として表示するようにした
  画面中央に「×N / NCombo XXXダメージ!!」を出していた `ComboEffect` オーバーレイは、
  被弾側の数字と情報が重複し、`animate-bounce` で跳ねるため削除した。
