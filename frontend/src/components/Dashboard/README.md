# Dashboard Components

このディレクトリには、ゲームサイクル体験を向上させるためのダッシュボードコンポーネントが含まれています。

## Components

### EntryDashboard.tsx
トップページのブリーフィング画面。状態に合うセリフと操作を出す。
仕様は `docs/features/scene.md` を参照。`CountdownTimer`・`TheaterStatus`・`MissionSelector`・`SortieHelp` は、この中で使う。

### BattleResultModal.tsx
バトル結果を表示するモーダルコンポーネント。

**機能:**
- WIN/LOSE/DRAW の結果に応じた視覚的演出
- 獲得経験値とクレジットのカウントアップアニメーション
- レベルアップ時の特別表示
- フェードインアニメーション

**Props:**
- `winLoss: "WIN" | "LOSE" | "DRAW"` - バトル結果
- `rewards: BattleRewards | null` - 報酬情報
- `onClose: () => void` - モーダルを閉じる時のハンドラ

## Usage

```tsx
import BattleResultModal from "@/components/Dashboard/BattleResultModal";

// BattleResultModal
<BattleResultModal
  winLoss="WIN"
  rewards={rewardsData}
  onClose={() => console.log("Close")}
/>
```

## API Integration

これらのコンポーネントは以下のAPIエンドポイントと連携します:

- `GET /api/entries/status` - エントリー状況の取得
- `GET /api/entries/count` - 参加者数の取得（10秒ごとに自動更新）
- `POST /api/entries` - エントリーの作成
- `DELETE /api/entries` - エントリーのキャンセル
