# ログイン画面のデザイン統一

**バージョン**: 1.0.0
**作成日**: 2026-12-13
**ステータス**: 実装済み（Issue #731）
**対象ファイル**: `frontend/src/app/sign-in/[[...sign-in]]/page.tsx`, `frontend/src/app/sign-in/[[...sign-in]]/_hooks/useSignInFlow.ts`, `frontend/src/app/sso-callback/page.tsx`, `frontend/src/middleware.ts`

---

## 1. 概要と目的

`/sign-in` は Clerk 標準の `<SignIn />` を使っており、白いカードや「Secured by Clerk」「Development mode」のフッターが表示され、ゲーム全体の世界観と不統一だった。

`appearance.elements` の className での上書きは、Tailwind v4 のユーティリティが `@layer` 内にあり Clerk の CSS-in-JS（layer 外）に詳細度で負けるため、ほぼ効いていなかった。

## 2. 方針

`/sign-up` と同じく、`useSignIn` + `SciFiPanel` / `SciFiInput` / `SciFiButton` による自前実装にした。Clerk の DOM に依存せず、フッターも表示されない。

## 3. 仕様

| 項目 | 内容 |
|---|---|
| パスワードログイン | `signIn.create({ identifier, password })` → `setActive` → 戻り先へ遷移 |
| Google ログイン | `authenticateWithRedirect({ strategy: "oauth_google" })`、`/sso-callback` 経由で戻り先へ |
| 追加認証 | `needs_second_factor` 等ではメールコードを送信し、`verify` フェーズでコード入力 |
| エラー表示 | Clerk のエラーメッセージを `ErrorBanner` に表示 |
| ログイン済み | 戻り先へ `replace` |
| 戻り先 | ミドルウェアが付ける `redirect_url` のページ。無い場合と別サイトの URL は `/`（`utils/signInRedirect.ts`） |

`/sso-callback` は未ログイン状態でアクセスされるため、`middleware.ts` の公開ルートに追加している。

## 4. スコープ外

* パスワード忘れ（パスワード再設定）の導線
* `/sign-up` 側の Google 登録

## 5. 運用メモ

* 本番の Clerk ダッシュボードで Google ソーシャル接続が有効であることを確認すること（Development と Production は別インスタンス）。
* Clerk のインスタンスを替えると User ID が変わり、DB の付け替えが要る。手順は `docs/infrastructure/clerk-production-switch.md` を参照。
