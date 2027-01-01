# 絵柄の基準

機体・人物・背景の絵柄をそろえるための基準。画像の差し替え方は [art-assets.md](art-assets.md) を参照。

絵柄は**フラットな塗り＋シアンの輪郭光**とする（Epic #888）。見本は、ガレージの画面。

## 1. 共通の決まり

| 項目 | 決まり |
|---|---|
| 塗り | 明るさを 3 段に分け、境目をぼかさない。なめらかなグラデーションや、写真のような質感を使わない |
| 輪郭線 | 暗い青緑の細い線。黒は使わない |
| 主光 | 右上の手前から、わずかに黄色い白 |
| 輪郭光 | 左奥から、シアン |
| 影 | 平らな形で落とす |
| 背景 | 青緑でまとめ、主役より暗く、彩度を低くする。警告の黄色や資材の橙は、小さい面積にとどめる |
| 文字 | 絵の中に入れない |

色と光の値は `frontend/src/components/silhouette/toon.ts` にある。機体と格納庫の背景は、同じ値で描いている。

## 2. 素材ごとの決まり

| 素材 | 決まり |
|---|---|
| 人物 | 正面を向いた上半身。背景は透明。下端で体が切れる構図にする。左側の輪郭にシアンの光を入れる |
| 機体 | 右前を向いた全身。機体の色は `suitArt.ts` の配色に合わせる |
| 背景 | 目の高さから正面を見た構図。中央の床を空け、機体や人物が立てるようにする。人や機体は描かない |

## 3. 画像生成 AI への指示

次の文に、描きたいものを足す。人物は、整備長の絵（`frontend/public/characters/chief-mechanic.svg` を PNG にしたもの）を参照画像として渡すと、そろえやすい。

```text
Flat cel-shaded illustration, three-step hard-edged shading, thin dark teal outlines,
warm white key light from the upper right front, cyan rim light from the back left,
limited color palette, no gradients, no photorealistic texture, no text, no logo.
```

- 人物に足す: `front-facing bust portrait, transparent background, cropped at the chest`
- 背景に足す: `eye-level interior view, muted teal palette, empty floor in the center, no people, no robots`
