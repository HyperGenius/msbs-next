# 人物・機体・背景の差し替え

画像の差し替え方の正本。絵柄の決まりは [art-direction.md](art-direction.md) を参照。

## 1. どこを変えるか

| 差し替えるもの | 素材の置き場所 | 登録 |
|---|---|---|
| 人物 | `frontend/public/characters/` | `frontend/src/data/operators.ts`・`mechanics.ts` の `portrait` |
| 機体 | `frontend/public/suits/`（画像にする場合） | `frontend/src/components/silhouette/suitArt.ts` の `SUIT_ART` |
| 背景 | `frontend/public/backdrops/` | `frontend/src/components/scene/backdrops.ts` の `BACKDROPS` |

画面の部品は変えない。登録には、画像のパス（`public` は書かない）と、画像の元の幅・高さを書く。

## 2. 画像の条件

モバイル回線で使うので、スマートフォンの1画面で読む画像を合計 200 KB 以内に抑える。遅めの 4G（約 1.6 Mbps）で約1秒にあたる。

| 素材 | 形式 | 大きさの目安 | 容量の目標 | 容量の上限 | 透明な背景 |
|---|---|---|---|---|---|
| 人物 | WebP、SVG | 528×600 | 40 KB | 60 KB | 必要 |
| 機体 | WebP | 768×768 | 50 KB | 80 KB | 必要 |
| 背景（スマートフォン） | WebP | 780×1572 | 60 KB | 100 KB | 不要 |
| 背景（PC） | WebP | 1800×1050 | 120 KB | 250 KB | 不要 |

- 上限は素材1つの値。全部を上限まで使うと合計 200 KB を超えるので、目標に近づける
- 背景は、表示の2倍の大きさで足りる。暗くして主役の後ろに置くため、3倍にしても差が見えにくい
- 上限を超えたら、`quality` を 75 まで下げる。それでも超えるなら、細かい模様を減らす

寸法・容量・透明な背景は `tests/unit/artAssets.test.ts` が確かめる。人物の定義を新しく作ったら、このテストの一覧にも足す。

PNG を WebP にするには、`frontend/` で次を実行する。

```bash
node -e 'require("sharp")("元の画像.png").resize({ width: 528 }).webp({ quality: 86 }).toFile("public/characters/mina.webp").then(console.log)'
```

表示された `width` と `height` を登録に書く。

## 3. 人物

`portrait` に書く。無ければ、オペレーターの仮の絵になる。

```ts
portrait: { src: "/characters/mina.webp", width: 528, height: 600 },
```

- 下端をセリフの枠に合わせ、縦横比を保って収める。余白は切り落としておく
- 武器の一覧では 56×58px まで縮む。顔が小さくなりすぎない構図にする

## 4. 機体

機体マスターの ID ごとに登録する。上にあるものほど優先する。

| 登録する項目 | 使うとき | 装備中の武器 |
|---|---|---|
| `image` | 完成した1枚絵を使う | **反映されない** |
| `parts` | 細部まで作った形を使う（手本は `gundamDetail.ts`） | 反映される |
| `palette` だけ | 色だけを決め、バトルビューアと同じ形を使う | 反映される |

```ts
gm: {
  palette: { ...FEDERATION, main: "#e3e9e4", sub: "#c8402f", accent: "#c8402f" },
  image: { src: "/suits/gm.webp", width: 768, height: 768 }, // 画像にする場合だけ
},
```

- **`image` は慎重に使う。** 武装を替えても絵が変わらず、失った部位も表示されない。一覧でも同じ画像を読むので、`image` の機体が10機並ぶと最大 800 KB になる。増やすときは、先に一覧用の小さい画像を分ける
- `palette` は必須。登録の無い機体は、灰色の既定の配色になる
- 武器と盾の細部は `GEAR_ART` に足す。握る位置と向きは `BattleViewer/models/gear.ts` に合わせる
- ガレージ、ショップの機体の詳細、出撃する機体の選択に反映される。バトルビューアの機体は変わらない

## 5. 背景

場所の ID（戦域 ID・環境 ID・`HANGAR` など）ごとに登録する。探す順は [scene.md](../features/scene.md#2-背景) を参照。

```ts
HANGAR: {
  pc: { src: "/backdrops/hangar-pc.webp", width: 1800, height: 1050 },
  phone: { src: "/backdrops/hangar-phone.webp", width: 780, height: 1572 },
},
```

- `phone` は、画面の幅が 768px 未満のときに使う。省くと `pc` の中央を切り出す
- 画像の下端を画面の下端に合わせ、はみ出した上と左右を切る。大事なものを端に置かない
- 文字が読めるよう、画面の側で上下を暗くする。画像を先に暗くしなくてよい
- 画像でなく、絵を描く React の部品も登録できる（`SpaceBackdrop`）

### 格納庫を作り直す

今の格納庫は 3D の形から描いている。`tools/art/hangar.ts` を直し、`frontend/` で実行すると、2枚とも上書きする。

```bash
npm run art:hangar
```

`toon.ts` の色や光を変えたときも、機体とそろえるために実行する。

## 6. 確かめ方

### 替えた直後: Storybook

ログインもバックエンドも要らない。`frontend/` で `npm run storybook` を実行し、http://localhost:6006 を開く。

| 替えたもの | 開くストーリー |
|---|---|
| オペレーター | `Scene/Scene` の `Default`、縮小表示は `OperatorCompact` |
| 整備長 | `Scene/Garage` の `Pc`・`Phone`、縮小表示は `Scene/Scene` の `Compact` |
| 機体 | `Scene/Garage`（下の Controls の `masterId` で選ぶ）、全機体は `Silhouette/Catalog` |
| 格納庫の背景 | `Scene/Garage` の `Pc`・`Phone` |
| ほかの背景 | `Scene/Scene` の `Default`（共通）・`Space`（宇宙）。足した背景は、Controls の `placeIds` に ID を入れる |

`Scene/Garage` は位置と絵柄を見るためのもので、ボタンや機体の一覧は無い。

### PR を作る前: テストと撮影

`frontend/` で実行する。

```bash
npx vitest run --project unit tests/unit/artAssets.test.ts
npm run shots -- before <Issue番号> garage   # 差し替える前に実行する
npm run shots -- after <Issue番号> garage    # 差し替えた後に実行する
```

同じファイル名で上書きすると、ブラウザに前の画像が残ることがある。手元では、キャッシュを無視して再読み込みする（Mac の Chrome は Cmd+Shift+R）。本番に出すときは、ファイル名を変えて登録も直す。
