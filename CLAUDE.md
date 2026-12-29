# CLAUDE.md — このプロジェクトでの作業ガイドライン

このファイルは、Claude Code がこのリポジトリで作業する際の規約・構造・判断基準を記述します。

---

## プロジェクト概要

MSBS（Mobile Suit Battle Simulator）は Next.js (App Router) + FastAPI で構成されたオンライン対戦ゲームです。
詳細なシステム設計は `Agent.md` および `docs/` を参照してください。

作業するディレクトリの `CLAUDE.md` も読むこと。規約と、間違えやすい点を書いてある。

| ファイル | 範囲 |
|---|---|
| `frontend/CLAUDE.md` | ゲーム画面、バトルビューア |
| `backend/CLAUDE.md` | API、バトルエンジン、マスターデータ |
| `admin-tool/CLAUDE.md` | 管理画面 |

## 階層をまたぐ作業

- **機体や武器を足すとき:** マスターデータ（DB）に加えて、バトルビューアの 3D の形（`frontend/src/components/BattleViewer/models/`）も確認すること。
  形が無くても表示はできるが、既定の形になる。手順は `docs/features/battle-viewer-feature.md` の「機体の 3D モデル」を参照

## コードコメントのルール

コメントを書く前に `docs/setup/comment-style-guide.md` を参照すること。

## Git ワークフロー

### Issueの起票ルール
- Issueは必ず `.github/ISSUE_TEMPLATE/` ディレクトリにあるテンプレートを参照してから起票すること

### Issueの作業ルール
- Issueに着手する前に必ずブランチを作成すること
- ブランチ命名規則: `feature/issue-{番号}-{概要}` または `fix/issue-{番号}-{概要}`
- 画面を変える Issue は、着手前に変更前を `/ui-shots` で撮り、Before/After の案を Artifact で見せて、画面構成を決めてから実装すること（`docs/features/ui-shots.md`）

### Pull Requestのルール
- 作業が完了したらプルリクエストを作成すること
- プルリクエストを作成したら必ず `docs/features` ディレクトリ内の該当ドキュメントを更新すること
- PR作成後、GitHub Copilotのレビューが自動で付く。指摘内容は以下で確認できる（`gh pr view` の `body`/`comments` にはインラインコメントは含まれない）:
  ```bash
  gh pr view <PR番号> --json comments -q '.comments[] | .author.login + "\n" + .body'          # 全体レビューサマリー
  gh api repos/<owner>/<repo>/pulls/<PR番号>/comments -q '.[] | .path + ":" + (.line|tostring) + "\n" + .body'  # 行単位のインラインコメント
  ```
  指摘に対応した際は、対応内容を要約したコミットメッセージで新規コミットし、`git push` で同じブランチに追加する（force-pushや履歴書き換えは行わない）
