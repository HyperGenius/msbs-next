# ショップ UI 抜本改善提案

**バージョン**: 1.2.0  
**作成日**: 2026-06-01  
**最終更新**: 2026-08-15  
**ステータス**: Phase 1 + Phase 2 + Phase 3 実装済み（Issue #377）、武器カード刷新（Issue #480）  
**対象ファイル**: `frontend/src/app/shop/page.tsx`

---

## 1. 概要と目的

ショップ画面（MOBILE SUIT SHOP / WEAPON SHOP）は現状、Mobile Suits と Weapons のアイテムをグリッドで縦積み表示するだけの構成になっている。この構成では「今の所持金で何が買えるのか」が一目でわからず、購入判断のたびにスクロールしてクレジット残高を確認し直す必要がある。また、カード1枚が縦に長いため1画面に表示できるアイテム数が少なく、比較・選択の体験が著しく損なわれている。

本ドキュメントは現状の問題点を整理し、「縦にだらだら並ぶアイテムリスト」から**「今の所持金で何を買うかが一目でわかる選択画面」**への抜本的なリデザインの方向性と具体的な仕様を示す。

---

## 2. 現状の課題

### 2.1 問題点一覧

| # | カテゴリ | 問題の説明 | 影響度 |
|---|----------|-----------|--------|
| 1 | 情報設計 | 所持クレジットがページ上部に1回のみ表示され、スクロール中は消えて購入判断に使えない | 高 |
| 2 | 一覧性 | 購入可能/不可の区別が `opacity-60` のみで、視覚的なメリハリがない | 高 |
| 3 | 比較性 | カード1枚が縦に長く、モバイルでは1画面に1〜2件しか表示できない | 高 |
| 4 | 可視化 | スペックが数値とテキストの羅列のみ。ランクの視覚的表現がなく強弱が把握しにくい | 高 |
| 5 | モバイルUX | 購入ボタン（HoldSciFiButton）がカード内に埋まり、スクロールしないと到達できない | 中 |
| 6 | フィルタ | 購入可能なアイテムだけに絞り込む手段がなく、買えないアイテムがノイズになる | 中 |

### 2.2 現状のコンポーネント構造

```
shop/page.tsx（402行）
├── パイロット情報ヘッダー（credits 表示）
├── タブ: [Mobile Suits] [Weapons]
├── Mobile Suits タブ
│   └── grid-cols-1 sm:grid-cols-2 lg:grid-cols-3
│       └── SciFiCard × N（縦長カード）
│           ├── アイテム名・価格・説明文
│           ├── スペック（HP / 装甲 / 機動性）数値表示
│           ├── 搭載武器情報
│           └── HoldSciFiButton または 購入不可ボタン
└── Weapons タブ
    └── grid-cols-1 md:grid-cols-2 lg:grid-cols-3
        └── SciFiCard × N（縦長カード）
            ├── 武器名・価格・説明文
            ├── スペック（6属性）数値表示
            └── HoldSciFiButton または 購入不可ボタン
```

---

## 3. 改善方針

### 3.1 設計思想

> **「数字を確認する画面」から「ビルドを選ぶ画面」へ**

- プレイヤーが所持金の範囲内で「どれを買うか」の判断を即座に下せること
- アイテムの強弱をランクで視覚的に把握できること
- モバイルでも快適に操作できること（親指ゾームの活用、Progressive Disclosure）

### 3.2 優先度分類

| 優先度 | 内容 |
|--------|------|
| **P0 必須** | Sticky クレジットヘッダー、アフォーダビリティフィルター、不足額表示 |
| **P1 重要** | コンパクトカード + 詳細モーダル（Progressive Disclosure） |
| **P2 改善** | スペックバー（ランク色連動）、PC向け2カラムレイアウト |
| **P3 細部** | 購入後クレジット残高アニメーション、ソート機能 |

---

## 4. 各改善案の詳細仕様

### 4.1 Sticky クレジットヘッダー

スクロールしても常に画面上部に表示される、クレジット残高・タブ・フィルターの統合ヘッダー。

#### モックアップ（モバイル）

```
┌────────────────────────────────────┐
│  CREDITS  12,500 C                 │  ← 常に固定表示
│  [Mobile Suits]  [Weapons]         │  ← タブ切り替え
│  [全て]  [購入可能のみ]             │  ← フィルターチップ
└────────────────────────────────────┘
```

#### 仕様

| 項目 | 内容 |
|------|------|
| 配置 | `position: sticky; top: 0` でスクロール追従 |
| 背景 | `#0a0a0a` + `border-b border-[#00ff41]/30`（アイテムリストとの境界） |
| クレジット表示 | `usePilot()` から取得。購入後は SWR revalidate でリアルタイム更新 |
| フィルター | 「全て」「購入可能のみ」の2択チップ。状態は `filter` ステートで管理 |

---

### 4.2 コンパクトカード設計（一覧ビュー）

縦長カードを廃止し、カード高さ約80pxのコンパクトな横長カードに刷新。1画面に4〜5件表示できるようにする。

#### Mobile Suits カードモックアップ

```
┌────────────────────────────────────────────┐
│ RX-78-2 ガンダム              [購入可]      │
│ HP[A]  装甲[A]  機動[S]                    │
│ 搭載: ビームライフル（BEAM）   3,200 C  →  │
└────────────────────────────────────────────┘
```

#### Weapons カードモックアップ

```
┌────────────────────────────────────────────┐
│ ビームライフル                [購入可]      │
│ 攻撃[A]  射程[S]  命中[B]                  │
│ 遠距離 / EN消費あり           1,800 C  →  │
└────────────────────────────────────────────┘
```

#### カード仕様

| 要素 | 仕様 |
|------|------|
| 購入可能バッジ | 緑ボーダー + `購入可` ラベル（`text-[#00ff41]`） |
| 購入不可 | グレーボーダー + 不足額表示 `(-800 C)`（`text-red-400`） |
| ランクバッジ | `getRank()` / `getWeaponRank()` でランク算出、`getRankColor()` で色付け |
| タップ領域 | カード全体をクリッカブルに（詳細モーダルを開く） |
| グリッド | モバイル1列 → `md:grid-cols-2` → `lg:grid-cols-3` |

---

### 4.3 詳細モーダル（Progressive Disclosure）

カードタップで `SciFiPanel` ベースのモーダルが開き、フル仕様と購入ボタンを表示する。

#### Mobile Suits 詳細モーダルモックアップ

```
┌──────────────────────────────────────────┐
│  [×]  RX-78-2 ガンダム                   │
│  ─────────────────────────────────────  │
│  説明テキスト（description）              │
│  ─────────────────────────────────────  │
│  最大耐久  ████████░░  1800  [A]          │
│  装甲      ████████░░    85  [A]          │
│  機動性    ██████████   2.0  [S]          │
│  索敵範囲  ██████░░░░   350  [B]          │
│  ─────────────────────────────────────  │
│  搭載武器: ビームライフル                  │
│  種別: BEAM  攻撃:250[A]  射程:500[S]     │
│  命中:80%[A]  適正距離: 遠距離            │
│  ─────────────────────────────────────  │
│  所持金:  12,500 C                        │
│  価格:     3,200 C                        │
│  残高:     9,300 C  ✓                    │
│                                          │
│  [長押しで購入 (HOLD TO BUY)]            │  ← 親指ゾーン
└──────────────────────────────────────────┘
```

#### Weapons 詳細モーダルモックアップ

```
┌──────────────────────────────────────────┐
│  [×]  ビームライフル                      │
│  ─────────────────────────────────────  │
│  説明テキスト（description）              │
│  ─────────────────────────────────────  │
│  攻撃力    ████████░░   250  [A]          │
│  射程      ██████████   500  [S]          │
│  命中率    ████████░░    80  [A]          │
│  適正距離  遠距離（500m超）               │
│  減衰率    [S]  弾数: あり  EN消費: あり  │
│  ─────────────────────────────────────  │
│  所持金:   12,500 C                       │
│  価格:      1,800 C                       │
│  残高:     10,700 C  ✓                   │
│                                          │
│  [長押しで購入 (HOLD TO BUY)]            │
└──────────────────────────────────────────┘
```

#### モーダル仕様

| 項目 | 内容 |
|------|------|
| コンテナ | `SciFiPanel` + `fixed inset-0 z-50` のオーバーレイ |
| スペックバー | `SciFiProgress`（既存コンポーネント）を流用 |
| ランク表示 | `getRank()` / `getWeaponRank()` + `getRankColor()` で色付け |
| 購入ボタン | モーダル最下部（親指ゾーン）に `HoldSciFiButton` を固定配置 |
| 購入不可時 | `HoldSciFiButton` の上に「所持金不足（-800 C）」を赤表示 |
| 閉じる | 右上 `[×]` ボタン（共通の `CloseButton`。Issue #849） + オーバーレイ背景クリックで閉じる |

---

### 4.4 PC向け 2カラムレイアウト（lg 以上）

lg（1024px）以上では、左にカードリスト・右に詳細パネルを並べるサイドバイサイドレイアウトに切り替える。モーダルではなくインライン表示にすることで、PC のワイドスペースを有効活用する。

#### モックアップ

```
┌────────────────────────────────────────────────────────────────────┐
│  MOBILE SUIT SHOP                         CREDITS: 12,500 C        │
│  [Mobile Suits]  [Weapons]     [全て]  [購入可能のみ]              │
├──────────────────────────────┬─────────────────────────────────── │
│  ガンダム  HP[A] ARM[A] MOB[S]│  RX-78-2 ガンダム                  │
│  ザク      HP[B] ARM[A] MOB[B]│  ─────────────────────────────   │
│  ドム      HP[A] ARM[S] MOB[C]│  最大耐久  ████████░░  1800  [A]  │
│  ゲルググ  HP[S] ARM[A] MOB[B]│  装甲      ████████░░    85  [A]  │
│  ...                         │  機動性    ██████████   2.0  [S]  │
│                              │  ─────────────────────────────   │
│                              │  [長押しで購入 (HOLD TO BUY)]     │
└──────────────────────────────┴─────────────────────────────────── ┘
```

#### レイアウト仕様

| 項目 | 内容 |
|------|------|
| グリッド | `lg:grid lg:grid-cols-[5fr_7fr]` の2カラム |
| 左ペイン | コンパクトカードの縦スクロールリスト |
| 右ペイン | 選択中アイテムの詳細（`sticky top-[ヘッダー高]`で追従） |
| 初期状態 | リスト先頭のアイテムを選択済み状態で表示 |
| モバイル | `lg` 未満ではカードタップ → モーダル表示（4.3 の仕様に従う） |

---

## 5. コンポーネント設計案

### 5.1 ファイル構成（提案）

```
frontend/src/app/shop/
├── page.tsx                           ← 既存（リファクタリング対象）
└── _components/
    ├── ShopCreditHeader.tsx           ← 新規: Sticky クレジット + タブ + フィルター
    ├── MobileSuitCard.tsx             ← 新規: コンパクトカード（MS用）
    ├── WeaponCard.tsx                 ← 新規: コンパクトカード（武器用）
    ├── MobileSuitDetailPanel.tsx      ← 新規: 詳細表示（モーダル兼インラインパネル）
    └── WeaponDetailPanel.tsx          ← 新規: 詳細表示（モーダル兼インラインパネル）
```

### 5.2 主要Props設計

```typescript
// ShopCreditHeader
interface ShopCreditHeaderProps {
  credits: number;
  activeTab: "mobile_suits" | "weapons";
  onTabChange: (tab: "mobile_suits" | "weapons") => void;
  filter: "all" | "affordable";
  onFilterChange: (filter: "all" | "affordable") => void;
}

// MobileSuitCard（コンパクト）
interface MobileSuitCardProps {
  listing: ShopListing;
  credits: number;
  onSelect: (id: string) => void;
  isSelected?: boolean;  // PC 2カラム時の選択状態
}

// WeaponCard（コンパクト）
interface WeaponCardProps {
  listing: WeaponListing;
  credits: number;
  onSelect: (id: string) => void;
  isSelected?: boolean;
}

// MobileSuitDetailPanel
interface MobileSuitDetailPanelProps {
  listing: ShopListing;
  credits: number;
  isPurchasing: boolean;
  onPurchase: (id: string) => void;
  onClose?: () => void;  // モーダル時のみ使用（PC インラインでは不要）
  isModal?: boolean;     // true: モーダル表示 / false: インライン表示
}
```

### 5.3 再利用する既存リソース

| 既存リソース | 場所 | 用途 |
|-------------|------|------|
| `SciFiCard` | `components/ui/SciFiCard.tsx` | コンパクトカードのラッパー |
| `SciFiProgress` | `components/ui/SciFiProgress.tsx` | 詳細モーダルのスペックバー |
| `HoldSciFiButton` | `components/ui/HoldSciFiButton.tsx` | 詳細モーダルの購入ボタン |
| `SciFiPanel` | `components/ui/SciFiPanel.tsx` | モーダルコンテナ |
| `SciFiHeading` | `components/ui/SciFiHeading.tsx` | モーダルタイトル |
| `getRankColor`, `getRank`, `getWeaponRank` | `utils/rankUtils.ts` | ランク算出・色付け |
| `getOptimalRangeLabel`, `getDecayRateRank` | `utils/rankUtils.ts` | 武器詳細表示 |
| `STATUS_LABELS`, `WEAPON_LABELS` | `utils/displayUtils.ts` | ラベル文字列 |
| `useShopListings`, `useWeaponListings` | `services/api.ts` | アイテム一覧取得 |
| `usePilot` | `services/api.ts` | クレジット取得 |
| `purchaseMobileSuit`, `purchaseWeapon` | `services/api.ts` | 購入API呼び出し |

---

## 6. 既存コードへの影響範囲

| ファイル | 変更内容 | 影響度 |
|---------|---------|--------|
| `app/shop/page.tsx` | レイアウト刷新・コンポーネント分割 | 大 |
| `components/ui/SciFiProgress.tsx` | 変更なし（流用） | なし |
| `components/ui/HoldSciFiButton.tsx` | 変更なし（流用） | なし |
| `components/ui/SciFiCard.tsx` | 変更なし（流用） | なし |
| `utils/rankUtils.ts` | 変更なし（流用） | なし |
| `types/shop.ts` | 変更なし | なし |
| `services/shop.ts` | 変更なし | なし |

新規ファイルは `app/shop/_components/` 以下に追加。`page.tsx` のみ大幅に書き換え。

---

## 7. 実装優先度ロードマップ

### Phase 1 — 情報設計の即時改善（P0）

> 最小変更でユーザーの混乱を即時解消する

- [ ] Sticky クレジットヘッダーの実装（`ShopCreditHeader.tsx`）
- [ ] 「購入可能のみ」フィルターの実装
- [ ] カード内の不足額表示（`(-800 C)` をカード右下に追記）

### Phase 2 — カード & モーダル化（P1）

> Progressive Disclosure によるモバイルUX向上

- [ ] コンパクトカードへの刷新（`MobileSuitCard.tsx` / `WeaponCard.tsx`）
- [ ] 詳細モーダルの実装（`MobileSuitDetailPanel.tsx` / `WeaponDetailPanel.tsx`）
- [ ] スペックバー（`SciFiProgress` 流用）+ ランク色連動

### Phase 3 — PC向け最適化（P2）

> ワイドスクリーンでの一覧・詳細同時表示

- [ ] lg 以上での2カラムレイアウト（カードリスト + 詳細インラインパネル）

### Phase 4 — UX細部（P3）

> 操作の快適性・楽しさの向上

- [ ] 購入後クレジット残高のカウントダウンアニメーション
- [ ] アイテムソート機能（価格昇順/降順、スペック強度順）

---

## 8. 検証方法

1. `npm run dev` でdevサーバーを起動
2. ブラウザのデベロッパーツールでモバイルビュー（375px幅）に切り替え、以下を確認：
   - クレジットヘッダーがスクロール後も固定表示されるか
   - 「購入可能のみ」フィルターで高額アイテムが非表示になるか
   - コンパクトカードタップで詳細モーダルが開くか
   - モーダル最下部の HoldSciFiButton で購入が完了し、クレジットが更新されるか
3. lg幅（1024px以上）で2カラムレイアウトが正しく表示されるか確認

---

## 9. 関連ドキュメント

- [docs/features/parameter-tuning-ui-improvement.md](parameter-tuning-ui-improvement.md) — パラメータチューニングUIの改善事例（設計思想の参考）
- [docs/ui-design/ui-guidelines.md](../ui-design/ui-guidelines.md) — UIデザインガイドライン（モバイルファースト原則）
- [docs/ui-design/sf-ui-components-guide.md](../ui-design/sf-ui-components-guide.md) — SF-UI コンポーネント一覧

---

## 10. 武器購入画面のフレーバーテキスト対応（Issue #480, 2026-08-15）

### 10.1 背景

武器カード・詳細モーダルがランクバッジと数値の羅列のみで「Wikiの数値表」に近い見た目になっていた問題を解消するため、武器ごとに1〜2行のフレーバーテキスト（設定・入手時のセリフ・搭乗適性コメントなど）を表示できるようにした。

### 10.2 データモデル変更

`master_weapons` テーブルに `flavor_text: str | None`（nullable）カラムを追加（`backend/alembic/versions/y8z9a0b1c2d3_add_flavor_text_to_master_weapons.py`）。既存武器は `NULL` のまま許容し、未設定時はフロントエンドで非表示にする。`MasterWeapon` / `MasterWeaponEntry` / `MasterWeaponCreate` / `MasterWeaponUpdate`（`backend/app/models/models.py`）、`GET /api/shop/weapons` の `WeaponListingResponse`（`backend/app/routers/shop.py`）、Admin API（`backend/app/routers/admin.py`, `backend/app/services/weapon_service.py`）を通じて一貫して読み書きできる。

### 10.3 表示項目の整理

`WeaponCard.tsx`（一覧）・`WeaponDetailPanel.tsx`（詳細）の表示項目を以下の4点に整理した:

- 武器名
- ランク表記（攻撃力 `[power_rank]` / 射程 `[range_rank]` / 命中率 `[accuracy_rank]`）
- 購入クレジット数
- フレーバーテキスト（`flavor_text`。未設定時は非表示）

属性（BEAM/PHYSICAL）・適正距離・減衰率・弾数/EN消費などの補助情報、およびスペックの生数値表示（`SciFiProgress` バー）は削除した。これらは「今この武器を買う理由」を素早く伝える上でノイズになっていたため、本ドキュメントの設計思想「数字を確認する画面 → ビルドを選ぶ画面」をさらに一歩進める形で削減している。

### 10.4 購入可否の表現変更

「購入可」バッジ（購入可能な場合にのみ表示していた常時表示バッジ）を削除した。「不足額のみ赤字表示、それ以外は購入可能」という表現の方が非対称な情報量として自然なため。購入不可（所持クレジット不足）の武器は `opacity-50 grayscale cursor-not-allowed` でグレーアウトし、カードのクリック（詳細選択）も無効化した（従来は `opacity-60` のみでクリックは有効だった）。

### 10.5 影響範囲

| ファイル | 変更内容 |
|---------|---------|
| `backend/app/models/models.py` | `MasterWeapon`系モデルに `flavor_text` 追加 |
| `backend/alembic/versions/y8z9a0b1c2d3_*.py` | `master_weapons.flavor_text` カラム追加（新規マイグレーション） |
| `backend/app/core/gamedata.py` | `flavor_text` の読み書きを追加 |
| `backend/app/services/weapon_service.py` | Admin CRUD に `flavor_text` を追加 |
| `backend/app/routers/admin.py` | `_raw_weapon_to_entry` に `flavor_text` を追加 |
| `backend/app/routers/shop.py` | `WeaponListingResponse` に `flavor_text` を追加 |
| `frontend/src/types/shop.ts` | `WeaponListing.flavor_text` を追加 |
| `frontend/src/app/shop/_components/WeaponCard.tsx` | 表示項目整理、購入可バッジ削除、グレーアウト強化 |
| `frontend/src/app/shop/_components/WeaponDetailPanel.tsx` | 表示項目整理（ランクバッジのみ、生数値・スペックバー削除） |

### 10.6 詳細モーダルのスペックレーダーチャート化（Issue #480 追加対応）

ランクバッジ表示（威力/射程/命中率の3項目、S〜Eバッジ）をさらに一歩進め、`admin-tool` の `WeaponRadarChart`（バランス比較チャート）と同様の五角形レーダーチャートに置き換えた（`frontend/src/app/shop/_components/WeaponStatRadar.tsx`）。

- 軸: 威力・射程・命中率・最適射程（`optimal_range`）・減衰率の5軸
- `admin-tool` 版と異なり「全武器平均」は表示しない（購入画面は単体武器の魅力を伝える場であり、比較用途ではないため）。そのため正規化の基準も「表示中の全武器の最大値」ではなく、`frontend/src/utils/weaponChartCaps.ts` に定数として切り出した固定値を使う。威力・射程・命中率・最適射程は上限比（`WEAPON_CHART_CAPS`）、減衰率は best/worst の線形補間（`DECAY_RATE_CHART_RANGE`）で正規化する（値は同ファイル参照）
- レーダーチャートの目盛りラベル（`PolarRadiusAxis` の数値）は非表示にしている（`tick={false}`）
- 減衰率は値が小さいほど高性能なため、他の4軸と逆に正規化後の値を反転させてチャートに乗せる（`admin-tool` 版と同じ設計）
- 生のスペック数値（`power`, `range` 等）はチャート上にもツールチップにも出さない方針を踏襲

あわせて武器種別（`weapon_type`）・属性（`type`）・要求ビームジェネレータLv（`required_beam_generator_lv` が1以上の場合のみ表示）を追加した。

---

## 11. MS購入画面のフレーバーテキスト・レーダーチャート対応（Issue #483, 2026-08-16）

### 11.1 背景

10章の武器購入画面フレーバーテキスト対応（Issue #480）に続き、MS購入画面（`/shop` のMSタブ）にも同様の改善を行った。加えて、MS詳細モーダルは元々スペックバー（`SciFiProgress`）による数値表示のみだったため、10.6のレーダーチャート対応も合わせて踏襲した。

### 11.2 データモデル変更

`master_mobile_suits` テーブルに `flavor_text: str | None`（nullable）カラムを追加（`backend/alembic/versions/z9a0b1c2d3e4_add_flavor_text_to_master_mobile_suits.py`）。既存機体は `NULL` のまま許容し、未設定時はフロントエンドで非表示にする（`master_weapons.flavor_text` と同じ方針）。`MasterMobileSuit` / `MasterMobileSuitEntry` / `MasterMobileSuitCreate` / `MasterMobileSuitUpdate`（`backend/app/models/models.py`）、`GET /api/shop/listings` の `ShopListingResponse`（`backend/app/routers/shop.py`）、Admin API（`backend/app/routers/admin.py`, `backend/app/services/mobile_suit_service.py`）を通じて一貫して読み書きできる。

`ShopListingResponse` にはこれまで `name_ja` / `model_number` / `weapon_slot_count` / `beam_generator_lv` が含まれていなかった（`MasterMobileSuitEntry` 等の管理者用モデルには既に存在していたが、ショップAPI側の生データロード処理 `_load_mobile_suits_from_db`（`backend/app/core/gamedata.py`）が返す辞書に含まれていなかった）ため、これらも本Issueで併せて追加した。

### 11.3 表示項目の整理

`MobileSuitCard.tsx`（一覧）の表示項目を以下の4点に整理した（`WeaponCard.tsx` と同じレイアウト方針）:

- ラベル（`"{model_number} {name_ja}"`。`model_number`/`name_ja` が未設定の場合は英語名 `name` にフォールバックする `getMobileSuitShopLabel`（`frontend/src/utils/displayUtils.ts`）を使用）
- ランク表記（最大耐久 `[hp]` / 装甲 `[armor]` / 機動性 `[mobility]`。既存の `getRank()` をそのまま使用。Issue #604 で閾値を Garage の一覧と同じ `thresholds.json` に揃えた）
- 購入クレジット数
- フレーバーテキスト（`flavor_text`。未設定時は非表示）

従来カードの3行目にあった搭載武器プレビュー（武器名・属性・適正距離）は削除した。

### 11.4 購入詳細モーダルのレーダーチャート化

`MobileSuitDetailPanel.tsx` のスペックバー（`SciFiProgress` による最大耐久・装甲・機動性・索敵範囲の数値表示）を、`WeaponStatRadar.tsx` と同様の五角形レーダーチャート（`frontend/src/app/shop/_components/MobileSuitStatRadar.tsx`）に置き換えた。

- 軸: 最大耐久・装甲・機動性・射撃適正・格闘適正の5軸
- 正規化の基準は `frontend/src/utils/msChartCaps.ts` の固定値を使用する。最大耐久(MAX=1500)・装甲(MAX=150)・機動性(MAX=2.0)は上限比（`MS_CHART_CAPS`）で正規化する。射撃適正・格闘適正はMIN=0.5を下限とするステータスのため、単純な上限比ではなくMIN(0.5)〜MAX(1.5)の線形補間（`APTITUDE_CHART_RANGE`）で正規化する（`WeaponStatRadar.tsx` の減衰率正規化と同じ考え方）
- レーダーチャートに加えて、ビームジェネレータLv（`beam_generator_lv`）・武器スロット数（`weapon_slot_count`）を表示する
- 従来表示していた説明文（`description`）・搭載武器（MAIN WEAPON）ブロックは、フレーバーテキスト・レーダーチャートに置き換える形で削除した

### 11.5 影響範囲

| ファイル | 変更内容 |
|---------|---------|
| `backend/app/models/models.py` | `MasterMobileSuit`系モデルに `flavor_text` 追加 |
| `backend/alembic/versions/z9a0b1c2d3e4_*.py` | `master_mobile_suits.flavor_text` カラム追加（新規マイグレーション） |
| `backend/app/core/gamedata.py` | `flavor_text`/`name_ja`/`model_number`/`weapon_slot_count`/`beam_generator_lv` の読み書きを追加 |
| `backend/app/services/mobile_suit_service.py` | Admin CRUD に `flavor_text` を追加 |
| `backend/app/routers/admin.py` | `_raw_to_entry` に `flavor_text` を追加 |
| `backend/app/routers/shop.py` | `ShopListingResponse` に `name_ja`/`model_number`/`weapon_slot_count`/`beam_generator_lv`/`flavor_text` を追加 |
| `backend/scripts/seed/seed_master_data.py` | mobile_suits シード時に `flavor_text` を読み書き |
| `backend/tests/fixtures/master/mobile_suits.json` | テスト用データに6機分のフレーバーテキストを追加（当時は `backend/data/master/`） |
| `frontend/src/types/shop.ts` | `ShopListing` に `name_ja`/`model_number`/`weapon_slot_count`/`beam_generator_lv`/`flavor_text` を追加 |
| `frontend/src/utils/displayUtils.ts` | `getMobileSuitShopLabel()` を追加 |
| `frontend/src/utils/msChartCaps.ts`（新規） | レーダーチャート正規化用の固定上限・適正値レンジ |
| `frontend/src/app/shop/_components/MobileSuitStatRadar.tsx`（新規） | MS用スペックレーダーチャート |
| `frontend/src/app/shop/_components/MobileSuitCard.tsx` | 表示項目整理（ラベル/ランク/フレーバー/価格の4点） |
| `frontend/src/app/shop/_components/MobileSuitDetailPanel.tsx` | スペックバー→レーダーチャート化、ビームジェネレータLv/武器スロット数表示追加 |
| `admin-tool/src/types/admin.ts`, `admin-tool/src/components/admin/MobileSuitEditForm.tsx` | 管理画面に `flavor_text` 入力欄を追加 |

---

## 12. 設計図による購入制限と「未解放」表示（Issue #556, 2026-09-26）

### 12.1 背景

Epic #550（戦利品ドロップと設計図システム）の Sub-Issue 3。
標準配備でも設計図所持でもないアイテムを購入できないようにした。購入できないアイテムは一覧から消さず「未解放」として表示し、入手方法のヒントを出す。
API・判定ロジックの詳細は `blueprint-system.md` を参照。

### 12.2 表示仕様

| 状態 | 条件 | カード | 詳細パネル |
|---|---|---|---|
| 標準配備 | `is_standard_issue = true` | 従来どおり（バッジなし） | 従来どおり |
| 設計図所持 | `is_standard_issue = false` かつ `is_unlocked = true` | 「設計図所持」バッジ（シアン） | 「設計図所持」バッジ。購入ボタンは従来どおり |
| 未解放 | `is_unlocked = false` | 「未解放」バッジ。カードを暗く表示（`opacity-50 grayscale`） | 「未解放」バッジ。購入ボタンの代わりに「未解放 (LOCKED)」を表示し、その上に `unlock_hint` を表示 |

* 未解放のアイテムも、スペック・価格は従来どおり詳細パネルで見られる
* 詳細パネルの「未解放 (LOCKED)」の下に、図鑑（`/collection`）へのリンク「図鑑で入手先を確認する」を置く（Issue #566。`blueprint-collection.md`）
* 「購入可能のみ」の絞り込みは、所持金が足りていて、かつ解放済みのアイテムだけを表示する（`isPurchasable()`）。該当なしのときは「現在購入できるアイテムはありません」と表示する
* 全アイテムが標準配備の状態では、表示・挙動は従来と変わらない

### 12.3 影響範囲

| ファイル | 変更内容 |
|---------|---------|
| `backend/app/services/blueprint_service.py` | `get_unlock_states()`・`UnlockState`・`DEFAULT_UNLOCK_HINT` を追加 |
| `backend/app/routers/shop.py` | 一覧レスポンスに `is_standard_issue`/`is_unlocked`/`unlock_hint` を追加。機体購入に設計図チェックを追加。`GET /api/shop/weapons` を認証必須に変更 |
| `backend/app/services/weapon_service.py` | `purchase_weapon()` に設計図チェックを追加 |
| `frontend/src/types/shop.ts` | `BlueprintUnlockState` を追加し、`ShopListing`/`WeaponListing` に継承させる |
| `frontend/src/services/shop.ts` | `useWeaponListings()` を認証付きの取得（`useAuthFetcher`/`authKey`）に変更 |
| `frontend/src/app/shop/utils.ts`（新規） | `getBlueprintBadgeKind()`・`isPurchasable()` |
| `frontend/src/app/shop/_components/BlueprintBadge.tsx`（新規） | 「未解放」「設計図所持」バッジ |
| `frontend/src/app/shop/_components/MobileSuitCard.tsx`, `WeaponCard.tsx` | バッジと未解放時の表示 |
| `frontend/src/app/shop/_components/MobileSuitDetailPanel.tsx`, `WeaponDetailPanel.tsx` | バッジ、未解放時の購入ボタン無効化と `unlock_hint` 表示 |
| `frontend/src/app/shop/page.tsx` | 「購入可能のみ」の絞り込みに `is_unlocked` を追加 |

---

## 13. 未解放表示に足りない技術Lvを出す（Issue #569, 2026-09-27）

Epic #550 の Sub-Issue 8（技術断片と技術Lv）。設計図に必要な技術Lvを設定したアイテムは、設計図と技術Lvがそろったときだけ購入できる。
API・判定ロジックの詳細は `blueprint-system.md` の「技術断片と技術Lv（Issue #569）」を参照。

* 詳細パネルの「未解放 (LOCKED)」の上に、足りない条件を1行ずつ表示する（`UnlockRequirements`、`src/app/shop/_components/UnlockRequirements.tsx`）
  * 設計図が未所持: `unlock_hint`（入手ヒント）を緑で表示する
  * 技術Lvが足りない: `missing_tech_requirements` を「サイコミュ技術 Lv2 が必要（現在 Lv1）」の形でアンバーで表示する（`formatMissingTech()`、`src/utils/technology.ts`）
  * 両方足りなければ両方を表示する
* 設計図を所持していても技術Lvが足りないアイテムは `is_unlocked = false` のため、バッジは「未解放」になる。「設計図所持」バッジは購入できるようになってから付く
* 図鑑へのリンクの文言を「設計図図鑑で入手先を確認する」から「図鑑で入手先を確認する」に変更した。図鑑の技術タブで技術断片の入手先も確認できるため

---

## 14. 詳細にシルエットを表示する（Issue #773, 2026-12-29）

* 機体と武器の詳細に、シルエットをレーダーチャートと横並びで出す。機体には初期装備の武器を持たせる。未解放・所持金不足の商品にも出す
* 価格の欄（`PriceSummary.tsx`）は「価格」と「購入後の残高」の2行にした。所持金は一覧の上に出ているため省いた
* **スマートフォンのモーダルは、390×664 でスクロールせずに購入ボタンまで見えるようにする。** iPhone の Safari で、ツールバーが出ている状態のおおよその大きさ。未解放の商品も含む。項目を足すときは、`npm run shots` の「スマートフォン（ツールバーあり）」で確かめる
* モーダルの高さの上限は、画面の高さから上下の余白を引いた値にした（以前は `85vh`）。これより低い画面では、今までどおりスクロールする
* レーダーチャートの軸の名前は `RadarAxisLabel.tsx` で描く。幅が狭いと文字が切れるため、内側へ寄せる

描き方は [ガレージとショップでの表示](battle-viewer/mobile-suit-models.md#ガレージとショップでの表示)を参照。
