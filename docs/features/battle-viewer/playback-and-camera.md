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

## BattleScene カメラ操作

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

### タッチ操作が効かなかった不具合の修正

`touches` を数値リテラル `{ ONE: 2, TWO: 1 }` で指定していた。three.js の定数は `TOUCH = { ROTATE: 0, PAN: 1, DOLLY_PAN: 2, DOLLY_ROTATE: 3 }` のため、実際には1本指が `DOLLY_PAN`、2本指が `PAN` になっていた。`OrbitControls` は1本指で `ROTATE` / `PAN`、2本指で `DOLLY_PAN` / `DOLLY_ROTATE` しか受け付けないので、タッチ操作がすべて無視されていた（マウス操作は `touches` を使わないため影響なし）。

値の取り違えを防ぐため、`THREE.TOUCH.ROTATE` / `THREE.TOUCH.DOLLY_PAN` の定数で指定するよう修正した。

---

## 自機撃破後の閲覧制限

導入: Issue #651

自機が撃破された後の敵の動きは意図的に見せない。ホームの再生と履歴リプレイの両方で、撃破後は閲覧できない。

- 自機の最初の `DESTROYED` ログの時刻（`findPlayerDestroyedAt`）に、猶予秒数（`PLAYER_DESTROYED_GRACE_S` = 3秒）を足した時刻を再生・シークの上限にする（`getPlaybackLimit`、`BattleViewer/utils/playerDestruction.ts`）。猶予は撃破演出を見せ切るためのもの。
- 上限は `TurnController` の `maxTimestamp` として渡す。再生はそこで止まり、スライダーもそれより先へ動かせない。履歴リプレイでは上限より後のチャプターを `ChapterTrack` に出さない。
- `BattleViewer` 自身も、渡された `currentTimestamp` を上限で丸める。呼び出し側が上限を渡し忘れても、撃破後は描画しない。
- 撃破時刻に達すると、自機の機体を消して `DestroyedExplosion`（`scene/`）で爆発を1回再生し、画面を少し暗くする。
- 爆発が終わる頃（`EXPLOSION_DURATION_MS`）に `BattleEndingWindow` がウィンドウを開き、「撃破されました」を表示する。2秒後に結果の表示へ切り替える（[終了演出](#終了演出)）。
- 撃破のないバトルは従来どおりログ末尾まで再生できる。ログのストリーミング中でも、撃破を見つけた時点で続きのログを待たずに上限が確定する。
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
