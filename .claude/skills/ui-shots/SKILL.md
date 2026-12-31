---
name: ui-shots
description: 画面の変更前後をダミーデータで撮影し、Before/After で見せる。画面を変える Issue に着手する前（変更前の撮影と、Artifact での画面構成の相談）、画面を変える実装を終えて PR を作る前（変更後）、画面のスクリーンショットを頼まれたとき、主要ページを一覧して改善点を探すときに使う。
---

# 画面の変更前後を撮って見せる

撮影で確かめるのは、Issue の意図が画面に反映されているかだけ。API はダミーなので、報告では「ダミーデータで確認」と書く。
使い方の詳細は `docs/features/ui-shots.md`。コマンドは `frontend/` で実行する。

Artifact に公開するには、このセッションが保存先を読める必要がある。`Cannot attach` で断られたら、
`/add-dir ~/Pictures/msbs-next-shots` の実行をユーザーに頼む。画像を別の場所へ写して公開しない。

## 主要ページを見渡す

`npm run shots -- all` で、全画面の通常表示を `~/Pictures/msbs-next-shots/overview/` に撮る。Issue番号は要らない。
改善点を探すときに使い、変更前後の比較には下の `before` / `after` を使う。

## 着手前: 画面構成を決める

1. `frontend/tests/shots/<画面>.shots.ts` を確かめる。無ければ `battle-viewer.shots.ts` を手本に作る。
   今回の変更が見える状態が無ければ `states` に足す
2. 画面のコードを変える前に撮る: `npm run shots -- before <Issue番号> <画面...>`
3. 出力されたパスの画像を自分で開き、意図した状態が写っているか確かめる
4. Before/After の案のページを `~/Pictures/msbs-next-shots/<Issue番号>/proposal.html` に書く
   - Before は撮った画像をそのまま使う
   - After は同じ画像の上に、変える部分だけを HTML で重ねる。文字・色・余白は実際の Tailwind のクラスの値に合わせる
   - 案が複数あれば、案ごとに After を並べ、違いと推奨を短く書く。PC とスマートフォンの両方を見せる
   - After が実装ではなく案であることを、ページに書く
5. claude-artifacts の `publish_files` で、`proposal.html` を `index.html` として、使う画像と一緒に公開する
6. どの案にするかをユーザーに確認する。決まるまで画面のコードを変えない。決まった内容は Issue に残す

## 実装後: PR を作る前

1. 撮る: `npm run shots -- after <Issue番号> <画面...>`
2. 画像を自分で開き、決めた案と Issue の要件に突き合わせる。「はみ出し」が出たら必ず見る。崩れは直して撮り直す
3. `~/Pictures/msbs-next-shots/<Issue番号>/index.html` と `before/`・`after/` の PNG を、同じ相対パスで Artifact に公開する。
   着手前の案とは別の Artifact にする
4. 何がどう変わったかを短く伝え、確かめてほしい状態と画面の幅を挙げる

## してはいけないこと

- 実在のユーザーのデータをシナリオに書かない
- 撮影のために DB へダミーデータを入れない。使い捨ての撮影スクリプトを書かない
