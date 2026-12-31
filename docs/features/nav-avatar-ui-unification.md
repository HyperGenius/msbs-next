# ナビゲーションとアカウントの表示

**ステータス**: 実装済み（Issue #406、#827）

全ページに出るナビの仕様。スマートフォンは下部ナビだけ、PC は上部の1行のナビだけを出す。

## 1. 画面の幅ごとの表示

| 幅 | 出すもの | 部品 |
|---|---|---|
| `md` 未満（スマートフォン） | アイコンだけの下部ナビ。ヘッダーは出さない | `BottomNav.tsx` |
| `md` 以上（タブレット・PC） | アイコンと文字のナビ、レベル・SP・クレジット、アカウントを1行に並べる | `Header.tsx` |

ゲーム名は常には出さない。起動画面（`SystemBootScreen.tsx`）とログイン画面に `GameTitle.tsx` で出す。

## 2. 行き先

一覧は `components/navItems.ts` にまとめ、PC とスマートフォンで共用する。行き先を足すときは、このファイルだけを直す。

| 行き先 | アイコン | スマートフォン | PC |
|---|---|---|---|
| 出撃（`/`） | `IconCatapult`（自作） | 下部ナビ | ナビ |
| ガレージ（`/garage`） | `IconMobileSuitHead`（自作） | 下部ナビ | ナビ |
| ショップ（`/shop`） | `IconBox` | 下部ナビ | ナビ |
| 戦績（`/history`） | `IconBattleRecord`（自作） | 下部ナビ | ナビ |
| チーム（`/team`） | `IconUsers` | メニュー | ナビ |
| 図鑑（`/collection`） | `IconFileCertificate` | メニュー | ナビ |
| パイロット（`/pilot`） | `IconUser` | メニュー | レベル・SP・クレジットの表示を押す |
| アカウント／ログイン | `IconUser` | メニュー | 右端 |

- 剣・カート・家・レンチのアイコンは、世界観に合わないので使わない
- Tabler に合うものが無いアイコンは `components/icons/OriginalIcons.tsx` に自作する

## 3. 下部ナビ（スマートフォン）

- 高さ 58px、アイコン 27px。高さを変えるときは `layout.tsx` のスペーサーも合わせる（`layout-bottomnav-spacing.md`）
- 文字は出さない。行き先の名前は `aria-label` で伝える
- 今いるページは、色・下線・薄い背景で示し、`aria-current="page"` を付ける。`/garage/engineering` のような下の階層も含める
- メニューの中のページにいるときは、メニューのボタンを同じ見た目にする
- メニューは、外側を押すか Esc で閉じる。中の項目はアイコンと文字の両方を出す

## 4. アカウント

Clerk の `UserButton` を使う。押すと、アカウントの管理とログアウトのメニューが開く。

| 部品（`Avatar.tsx`） | 使う場所 | 見た目 |
|---|---|---|
| `Avatar` | PC の右端 | 緑の輪郭の円。画像が未設定なら `IconUser` を重ねる |
| `AccountMenuButton` | スマートフォンのメニュー | アイコンと「アカウント」の1行。`UserButton` のトリガーを透明にして行全体に広げている |

- 見た目は `appearance.elements` に CSS のオブジェクトを渡して変える。クラス名では Clerk のスタイルに負ける
- トリガーの読み上げ用の名前は、`layout.tsx` の `ClerkProvider` の `localization` で「アカウント」にしている
- 未ログインのときは、代わりに「ログイン」（`/sign-in`）を出す

## 5. 開発用のリセット

`[SYS_RESET]` は、トップページの開発用パネル（`DevSimulationPanel.tsx`）にある。開発環境だけに出る。

## 6. 既知の制約

- Clerk にログインする E2E の仕組みが無い。撮影と Storybook の `UserButton` はモックなので、ログアウトの動作は実際にログインして確かめる
