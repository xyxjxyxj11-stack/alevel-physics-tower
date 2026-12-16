#!/bin/zsh
set -e
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
  echo "需要 Node.js。也可以直接用公开试玩链接的同屏模式。"
  read -r
  exit 1
fi
exec node scripts/classroom.mjs --lan
