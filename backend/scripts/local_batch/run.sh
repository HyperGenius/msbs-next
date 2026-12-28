#!/usr/bin/env bash
# 定期バトルのバッチを手元のマシンで1回実行する。
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

# launchd と systemd は、ログインシェルの PATH を引き継がない。
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

RETRY_INTERVAL_SEC=15
MAX_ATTEMPTS=20

# 名前解決や接続の一時的な失敗に備え、成功するまで繰り返す。
retry() {
  local attempt
  for ((attempt = 1; attempt <= MAX_ATTEMPTS; attempt++)); do
    if "$@"; then
      return 0
    fi
    echo "失敗しました ($attempt/$MAX_ATTEMPTS): $1 $2" >&2
    if ((attempt < MAX_ATTEMPTS)); then
      sleep "$RETRY_INTERVAL_SEC"
    fi
  done
  return 1
}

echo "=== $(date '+%Y-%m-%d %H:%M:%S %z') バッチを開始"

# 作業中のブランチのコードで、本番 DB を書き換えないため。
branch="$(git rev-parse --abbrev-ref HEAD)"
if [[ "$branch" != "main" ]]; then
  echo "ERROR: main ブランチではありません: $branch" >&2
  exit 1
fi

# 古いコードは、本番 DB の新しいスキーマと合わないことがある。
retry git pull --ff-only --quiet

# 依存のインストールと DB への接続を、バトルを処理する前に済ませる。
# 処理の途中で失敗したバトルは次の実行に回るため、ここでは繰り返さない。
retry uv run --locked --no-dev python -c \
  'from app.db import engine; engine.connect().close()'

uv run --locked --no-dev python -u scripts/run_batch.py
