# BattleViewer 仕様書

## 概要

`BattleViewer` はバトルの 3D リプレイビューアです。
バトルログを時系列に沿って再生し、モビルスーツの動きや戦闘結果をリアルタイムで可視化します。

---

## 目次

仕様は話題ごとに `battle-viewer/` のファイルに分けています。

| ファイル | 内容 |
|---|---|
| [再生とカメラ](battle-viewer/playback-and-camera.md) | 再生コントローラー、索敵による表示制御、カメラ、撃破後の閲覧制限、終了演出 |
| [戦場の描画](battle-viewer/field-rendering.md) | 障害物、森林、ミノフスキー粒子、グリッド、LOS |
| [攻撃エフェクトと通信](battle-viewer/effects.md) | 射線・武器名・着弾・HUD ログ、NPC の通信 |
| [状態と出来事の表示](battle-viewer/feedback.md) | 向きとターゲット、EN ゲージ、チャプタートラック、仕切り直し・鍔迫り合い・制圧、敵機 HP |
| [戦果とデブリーフィング](battle-viewer/result-summary.md) | 詳細モーダルのタブ、戦果サマリー、部位別命中、オペレーター |
| [機体の 3D モデル](battle-viewer/mobile-suit-models.md) | 機体と武器の形、**機体や武器を足す手順**、姿勢と動き |
| [位置と状態の計算](battle-viewer/snapshot.md) | 位置の補間と外挿、差分更新キャッシュ、メモ化 |
| [Storybook での演出の確認](battle-viewer/storybook.md) | ストーリーの一覧と、作るときの注意 |

---

## コンポーネント構成

```
BattleDetailModal
├── ModalHeader                        # 勝敗・バトル名・閉じるボタン（1行）
└── BattleReplayPanel
    ├── 「リプレイ」タブ（最初に開く）
    │   ├── BattleViewer               # 3D リプレイビューア（敵機 HP・EN ゲージ・HUD ログ）
    │   ├── ChapterTrack               # チャプタートラック（3Dビューア直下に常駐）
    │   └── TurnController             # タイムライン操作
    ├── 「戦果」タブ
    │   └── BattleSummaryPanel         # 戦果サマリー
    │       ├── 撃墜数 / EXP / CREDITS（stat card。報酬が無い /dev/sim では撃墜数だけ）
    │       ├── 戦利品
    │       ├── OperatorMessage        # オペレーターの総評（Issue #799）
    │       ├── 被攻撃回数 / 索敵成功（stat card）
    │       ├── 命中率（useWeaponAccuracySummary）
    │       └── PartHitSummaryTable
    └── 「デブリーフィング」タブ        # 所見の集計があるバトルだけ（Issue #799）
        └── DebriefingPanel            # オペレーターのひとことと、所見カード（最大3件）
```

`BattleViewer` は、ホームの再生と `/dev/sim` でも使います。

---

## 関連ファイル一覧

| ファイル | 役割 |
|---------|------|
| `frontend/src/components/history/BattleDetailModal.tsx` | モーダル全体 |
| `frontend/src/components/history/BattleReplayPanel.tsx` | リプレイ・戦果・デブリーフィングのタブ |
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
