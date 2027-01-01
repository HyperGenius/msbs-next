# 場面の共通部品とトップページ

**ステータス**: 実装済み（Issue #828・#829、Epic #826）

「場所の背景・人物の一言・操作」を共通の型にした部品と、それを使ったトップページ（出撃前のブリーフィング）の仕様。ガレージは [garage-hangar.md](garage-hangar.md) を参照。

## 1. 場面（`components/scene/Scene.tsx`）

| props | 置く場所 | トップページでの中身 |
|---|---|---|
| `placeIds` | 背景 | 戦域 ID、環境 ID |
| `placeInfo` | 左上 | 戦域名・環境・ミノフスキー濃度（`TheaterStatus`） |
| `corner` | 右上 | ヘルプ |
| `speaker` | 中央の左 | `useOperator()` の値 |
| `aside` | 人物の横 | 残り時間と開始時刻（`CountdownTimer`） |
| `message` | セリフの枠 | 状態に合うセリフ |
| `children` | 下（PC は右下） | 出撃先と出撃ボタン |
| `subject` | 人物の奥 | なし（ガレージでは機体） |
| `isCompact` | — | なし（ガレージの武器の一覧で使う） |

- 画面の高さいっぱいに広げるため、`main` の直下に置く。別の要素で包むと、スマートフォンで高さが足りなくなる
- 高さが足りない画面では、人物と主役の絵を縮める。390×664 で出撃ボタンまで収まる
- セリフは1画面に1つ。かぎ括弧は `Scene` が付ける
- 人物の役割と名前は、読み上げ用にだけ出す
- `isCompact` は一覧を広く使う場面。人物とセリフを1行に縮める。スマートフォンでは高さを固定するので、一覧は `children` の中でスクロールさせる
- `Scene` は重なりの順番を中に閉じる。画面を覆うモーダルを中に描くと下部ナビに隠れるので、`Scene` の外に置くか、`createPortal` で `body` の直下に描く

## 2. 背景

`components/scene/backdrops.ts` の `BACKDROPS` に登録する。`placeIds` の先頭から順に探し、どれも無ければ共通の絵（`DefaultBackdrop`）にする。

| 登録 | 絵 |
|---|---|
| `SPACE` | 星空と小惑星 |
| `HANGAR` | 格納庫（ガレージ） |
| （共通） | 艦内のブリーフィングルーム |

- **絵を足す:** 部品を1つ作り、`BACKDROPS` に「戦域 ID・環境 ID・場所の ID」のどれかで1件足す。使う側のコードは変えない
- **管理画面で戦域を足しただけのとき:** 環境の絵か、共通の絵になる
- **動き:** `globals.css` の `scene-twinkle`・`scene-drift` を使う。動きを減らす設定（`prefers-reduced-motion`）では動かない

## 3. 人物

話す人物は `types/character.ts` の `Character` で表し、役割ごとに定義とセリフを分ける。

| 人物 | 定義 | セリフの種類 | 使う画面 |
|---|---|---|---|
| オペレーター | `data/operators.ts` | `types/operator.ts` の `LINE_PLACEHOLDERS` | トップページ、戦果 |
| 整備長 | `data/mechanics.ts` | `types/mechanic.ts` の `MECHANIC_LINE_PLACEHOLDERS` | ガレージ |

絵は定義の `portrait` に、`public/` に置いた画像のパスと元の大きさを書く。無ければオペレーターの仮の絵を出す。整備長の今の絵（`public/characters/chief-mechanic.svg`）も仮のもの。

```ts
portrait: { src: "/operators/mina.webp", width: 720, height: 820 },
```

下端をセリフの枠に合わせ、縦横比を保って収める。背景は透明にする。

## 4. トップページの状態

`utils/sortieBriefing.ts` の `getSortieState()` が状態を決め、`createSortieMessage()` がセリフを作る。文は `data/operators.ts` の `SORTIE_*` にある。

| 状態 | セリフ | 操作 |
|---|---|---|
| 出撃先を選ぶ | 戦域のヒントと、選んだ出撃先の目的 | 出撃先、出撃 |
| エントリー済み | 機体の準備が済んだこと。作戦なら作戦名も伝える。地形適正が C・D なら、そのランクも伝える | 出撃を取りやめる。機体名を押すとランクが出る |
| 集計中（開始時刻を過ぎた） | 結果をまとめていること | 上の2つと同じ |
| 確認中 | エントリーと機体を取得していること | なし |
| 機体がない | 出撃できない理由 | ショップへ |
| 機体を取得できない | 通信に失敗したこと | もう一度読み込む |
| 未ログイン | ログインが必要なこと | ログイン |

- 「出撃」を押すと、機体を選ぶモーダルが開く（[sortie-suit-selection.md](sortie-suit-selection.md)）
- 戦域やヒントが無ければ、戦域には触れず、出撃先の目的だけを伝える
- ヒントは「〜が有利」のように途中で終わる前提で、「と見ています」でつなぐ。管理画面でもこの形で書く

## 5. テスト

- `tests/unit/sceneBackdrops.test.ts`: 背景を探す順
- `tests/unit/sortieBriefing.test.ts`: 状態とセリフ
- Storybook `Scene/Scene`: 共通の背景、宇宙、主役のある場面、一覧の場面、絵を差し替えたオペレーター
- 撮影: `npm run shots -- after <Issue番号> dashboard`
