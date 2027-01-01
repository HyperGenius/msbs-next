# 戦場の描画

[BattleViewer 仕様書の目次](../battle-viewer-feature.md)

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

## 森林の描画とミノフスキー濃度の演出

導入: Issue #581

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

## 背景グリッドとバトルフィールドの整列（`map_bounds`）

導入: Issue #436

### 背景

バトルフィールドは `backend/app/engine/simulation.py` の `BattleSimulator.map_bounds`（`(0.0, side_len)`、`side_len` はユニット数に応じて `MIN_FIELD_SIZE`〜`MAX_FIELD_SIZE`（2000〜8000）で動的算出）で表される、正の象限のみに存在する正方形。一方 `BattleScene.tsx` の `<Grid infiniteGrid>` は `position` 未指定だとThree.jsワールド原点 `(0,0,0)` を基準に描画されるうえ、`fadeDistance`（カメラからの距離でフェードする範囲）が固定値 `100` だったため、フィールドが大きい/カメラから離れているバトルではグリッドが早々にフェードアウトし、フィールドの一部にしかグリッドが重ならない見た目になっていた。

### 対応内容

1. **バックエンド**: `BattleSimulator.map_bounds`（`tuple[float, float]`、`(0.0, side_len)`）を `BattleResult.map_bounds`（`list[float] | None`、DB, `battle_results.map_bounds` カラム）と `/api/battle/simulate` の `BattleResponse.map_bounds`（`tuple[float, float] | None`）の両方に含める。`BattleResult` の生成箇所は2箇所ある（`backend/main.py` / `backend/scripts/run_batch.py`）ため、障害物情報と同様に両方に設定が必要。マイグレーション前の既存レコードは `null`（バックフィルなし、既存カラムと同じ方針）
2. **フロントエンド**: `BattleScene.tsx` が `mapBounds` prop（`[number, number] | null | undefined`）を受け取り、フィールド中心 `(min+max)/2 * POSITION_SCALE` を `<Grid position>` に設定。`fadeDistance` もフィールドの一辺長（`(max-min) * POSITION_SCALE`）に応じて動的に拡大する（最低値100は維持）。`mapBounds` が未取得（`null`/`undefined`、マイグレーション前の履歴データ等）の場合は `DEFAULT_MAP_BOUNDS = [0, 5000]`（`backend/app/engine/constants.py` の `MAP_BOUNDS` デフォルトと同値）にフォールバックする

### グリッドがカメラ周囲で途切れる問題の修正

導入: Issue #652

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
