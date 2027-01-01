# Storybook での演出の確認

[BattleViewer 仕様書の目次](../battle-viewer-feature.md)

## Storybook による演出確認

導入: Issue #528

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
