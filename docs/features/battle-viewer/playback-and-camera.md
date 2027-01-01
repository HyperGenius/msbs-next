# 再生とカメラ

[BattleViewer 仕様書の目次](../battle-viewer-feature.md)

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
| `isStreaming` | `boolean` (optional) | ログを読み込み中か |
| `isHidden` | `boolean` (optional) | リプレイの画面が隠れているか |
| `onTimestampChange` | `(timestamp: number) => void` | タイムスタンプ変更コールバック |

### ボタン構成

| ボタン | アイコン | 動作 |
|-------|---------|------|
| 停止 | ⏹ | 再生を停止し、`currentTimestamp` を 0 にリセット |
| 再生 / 一時停止 | ▶ / ⏸ | 自動再生の開始・一時停止をトグル |

- 再生中は ▶ を ⏸ に切り替えて表示（トグルボタン）
- 最終タイムスタンプに達したら自動停止

### 自動再生ロジック

- 実時間と同じ速さで、`currentTimestamp` を 0.1 秒ずつ進める。速度の切り替えは無い（#871）
- `requestAnimationFrame` で、フレーム間の経過時間を積算し、0.1 秒分たまるごとに進める。1 フレームが遅れても、次のフレームでまとめて追いつく。
  `setInterval` は遅れを取り戻さず、負荷が高いと実時間からずれていくため使わない（Issue #467）
- `maxTimestamp` に着いたら止める。ログの読み込み中（`isStreaming`）は止めず、続きが届くのを待って再開する（Issue #494）
- リプレイ以外のタブを開いたとき（`isHidden`）は一時停止し、戻っても自動では再開しない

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
| `useBattleSnapshot` | タイムスタンプに対応するスナップショット取得（[位置と状態の計算](snapshot.md)） |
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

## カメラの初期位置

開いたときに、自機の最初の位置を中心にカメラを置く。`CameraInitializer`（`BattleScene.tsx`）が、マウントしたときに 1 回だけ行う。

| 項目 | 値（Three.js の座標） |
|---|---|
| カメラの位置 | `[px + 50, py + 50, pz + 50]` |
| 注視点（`OrbitControls` の `target`） | `[px, py, pz]` |

- **座標の変換:** ゲームの座標に 0.05 を掛け、x・y・z をそのまま対応させる。`x` と `z` が地面、`y` が高さ。軸を入れ替えると、障害物と機体の配置が高さの方向に潰れる（Issue #433）
- **ログを待つ:** ログを読み込むまでは `BattleViewer` をマウントせず、同じ大きさの「ビューアを準備中...」を出す（`BattleReplayPanel`）。ログが無い状態では自機の位置が確定せず、カメラが自機のいない場所に固定されてしまうため（Issue #425）
- ユーザーがカメラを動かした後は、位置も注視点も変えない。例外は、次のチャプタージャンプだけ

---

## カメラの操作

導入: Issue #677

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

- `touches` は、数値ではなく `THREE.TOUCH` の定数で指定する。`OrbitControls` は、1 本指で `ROTATE` / `PAN`、2 本指で `DOLLY_PAN` / `DOLLY_ROTATE` しか受け付けず、数値を取り違えるとタッチ操作がすべて無視される

### チャプタージャンプでの再センタリング

導入: Issue #524

チャプターを押して移動したときだけ、注視点を自機の位置へ動かす。自動再生とシークバーでは動かさない。

- 時刻の変化だけでは、チャプターかシークバーかを区別できない。`BattleReplayPanel` の `handleChapterSeek` が `recenterToken` を増やし、`CameraRecenterer` がその変化を見て動かす
- 変えるのは注視点だけ。カメラの位置を変えず、ユーザーが選んだズームと角度をできるだけ保つ

---

## 自機撃破後の閲覧制限

導入: Issue #651

自機が撃破された後の敵の動きは意図的に見せない。ホームの再生と履歴リプレイの両方で、撃破後は閲覧できない。

- 自機の最初の `DESTROYED` ログの時刻（`findPlayerDestroyedAt`）に、猶予秒数（`PLAYER_DESTROYED_GRACE_S` = 3秒）を足した時刻を再生・シークの上限にする（`getPlaybackLimit`、`BattleViewer/utils/playerDestruction.ts`）。猶予は撃破演出を見せ切るためのもの。
- 上限は `TurnController` の `maxTimestamp` として渡す。再生はそこで止まり、スライダーもそれより先へ動かせない。履歴リプレイでは上限より後のチャプターを `ChapterTrack` に出さない。
- `BattleViewer` 自身も、渡された `currentTimestamp` を上限で丸める。呼び出し側が上限を渡し忘れても、撃破後は描画しない。
- 撃破時刻に達すると、自機の機体を消して `DestroyedExplosion`（`scene/`）で爆発を1回再生し、画面を少し暗くする。
- 爆発が終わる頃（`EXPLOSION_DURATION_MS`）に `BattleEndingWindow` がウィンドウを開き、「撃破されました」を表示する。2秒後に結果の表示へ切り替える（[終了演出](#終了演出)）。
- 撃破のないバトルは、ログ末尾まで再生できる。ログのストリーミング中でも、撃破を見つけた時点で続きのログを待たずに上限が確定する。
- Storybook の `BattleViewer/Scenario` の `PlayerDestroyed` で確認できる（撃破は5.0秒、上限は8.0秒）。

---

## 終了演出

導入: Issue #674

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
