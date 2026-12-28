#!/usr/bin/env bash
# 定期バトルのバッチを手元のマシンで1回実行する。
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

# launchd と systemd は、ログインシェルの PATH を引き継がない。
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

echo "=== $(date '+%Y-%m-%d %H:%M:%S %z') バッチを開始"

# 作業中のブランチのコードで、本番 DB を書き換えないため。
branch="$(git rev-parse --abbrev-ref HEAD)"
if [[ "$branch" != "main" ]]; then
  echo "ERROR: main ブランチではありません: $branch" >&2
  exit 1
fi

# 古いコードは、本番 DB の新しいスキーマと合わないことがある。
git pull --ff-only --quiet

uv run --locked --no-dev python -u scripts/run_batch.py
