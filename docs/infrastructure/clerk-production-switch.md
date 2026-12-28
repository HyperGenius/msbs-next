# Clerk を本番用インスタンスへ切り替える手順

本番の `https://msbs-next.liber-biz.com` を、Clerk の開発用インスタンス（`pk_test_`）から本番用インスタンス（`pk_live_`）へ切り替える（Issue #745）。

## 1. 前提

- Clerk のインスタンスを替えると、同じ人でも User ID が変わる。DB は User ID をそのまま保存しているため、切り替えと同時に DB の値も付け替える
- 引き継ぐのは、所有者が使っている1ユーザーだけ（以下「引き継ぐユーザー」）。ほかの2ユーザーは引き継がない
- 開発用インスタンスは消さない。手元の開発環境とプレビュー、元へ戻すときに使う

| 環境 | 使うインスタンス | 公開キー |
|---|---|---|
| 本番（Vercel の Production・Cloud Run） | 本番用 | `pk_live_` |
| プレビュー（Vercel の Preview） | 開発用 | `pk_test_` |
| 手元の開発環境 | 開発用 | `pk_test_` |

バックエンドの `CLERK_JWKS_URL` は1つだけなので、切り替え後はプレビューから本番 API を呼ぶと 401 になる。プレビューで確認できるのは、ログイン画面など API を使わない範囲まで。

## 2. Clerk の準備（本番に影響しない）

1. [Clerk Dashboard](https://dashboard.clerk.com) の上部で **Development** を選び、**Create production instance** を押す。開発用の設定を複製する方を選ぶ。
2. 本番ドメインを登録する。**Domains** に表示された DNS レコードを追加する。反映には最大48時間かかる。
3. Google ログインを設定する。SSO の設定は複製されない。Google Cloud で OAuth クライアントを作り、Clerk が表示するリダイレクト URI を登録し、クライアント ID とシークレットを Clerk に入れる。
4. ユーザー名・パスワード・メールコードの設定が、開発用と同じか確認する。
5. Dashboard のホームに **Deploy certificates** が出たら押す。
6. **Users** の **Create user** で、引き継ぐユーザーを同じユーザー名で作る。メールアドレスは受信できるものにする。追加認証のコードがそこへ届く。
7. 作ったユーザーの User ID（`user_...`）を控える。これが新 ID になる。
8. 開発用インスタンスにいる、引き継ぐユーザーの User ID も控える。これが旧 ID になる。

> 引き継ぐユーザーは `/sign-up` から作らない。登録の途中で新しいパイロットまで作られ、DB の付け替えが中止になる。

## 3. 切り替え

始めてから終わるまで、本番のサイトを操作しない。毎日 21:00（JST）のバッチと重ならない時間に行う。

### 3.1. DB の付け替え

1. Neon のコンソールでブランチを作り、バックアップにする。
2. 書き込まずに、対象を確認する。引き継ぐユーザーのパイロット名か、行数が妥当かを見る。

   ```bash
   cd backend
   python scripts/maintenance/migrate_user_id.py --old <旧 ID> --new <新 ID>
   ```

3. 内容を承認したら書き込む。

   ```bash
   python scripts/maintenance/migrate_user_id.py --old <旧 ID> --new <新 ID> --apply
   ```

### 3.2. バックエンド（Cloud Run）

`infra/cloud-run/environment/prod/terraform.tfvars` の2つを、本番用インスタンスの値にする。

```hcl
clerk_secret_key = "sk_live_..."
clerk_jwks_url   = "https://clerk.<登録したドメイン>/.well-known/jwks.json"
```

JWKS URL は Dashboard の **API keys** に表示される値を使う。ブラウザで開き、JSON が返ることを先に確かめる。

```bash
cd infra/cloud-run/environment/prod
terraform plan
terraform apply
```

`plan` の差分を1つずつ見てから `apply` する。Clerk に関する差分は、次の3つ。

- API（`main`）とバッチ（`msbs_batch`）の `CLERK_JWKS_URL`
- `clerk_secret_key` のシークレットの作り直し

ほかの差分があれば、`apply` の前に理由を確かめる。特にバッチのイメージが古いタグへ変わる差分は、適用すると毎晩のバッチが古いコードに戻る。

### 3.3. フロントエンド（Vercel）

1. **Settings** → **Environment Variables** で、`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` と `CLERK_SECRET_KEY` の Production の値だけを替える。Preview と Development は開発用のまま残す。
2. 本番を再デプロイする。`NEXT_PUBLIC_` の値はビルド時に埋め込まれるため、再デプロイしないと変わらない。

## 4. 確認

- [ ] 本番の画面が `pk_live_` を使っている

  ```bash
  curl -s https://msbs-next.liber-biz.com/sign-in | grep -oE 'pk_(test|live)_' | sort -u
  ```

- [ ] 引き継いだユーザーでログインでき、切り替え前の機体・戦績・チームが見える
- [ ] メールアドレスと Google でもログインできる
- [ ] 新規登録ができる（確認用のユーザーは後で消す）
- [ ] 次の 21:00 のバッチの後、引き継いだユーザーの戦績が増えている
- [ ] 手元の開発環境でログインできる

## 5. 元へ戻す手順

1. Vercel の Production の2つの値を開発用に戻し、再デプロイする。以前のデプロイへのロールバックでも、公開キーは開発用に戻る。
2. `terraform.tfvars` の2つを開発用の値に戻し、`terraform apply` する。
3. DB を逆向きに付け替える。

   ```bash
   python scripts/maintenance/migrate_user_id.py --old <新 ID> --new <旧 ID> --apply
   ```

切り替えの途中に旧 ID でログインして戦闘すると、旧 ID のパイロットが新しく作られ、手順3が「データが既にある」で中止になる。その場合は、できた行を確認してから対応を決める。

## 6. 参考

- [Deploy your Clerk app to production](https://clerk.com/docs/guides/development/deployment/production)
- [Migrate between Clerk instances](https://clerk.com/docs/guides/development/migrating/clerk-to-clerk)
