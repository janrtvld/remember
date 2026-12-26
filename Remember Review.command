#!/bin/zsh -l
set -eu
cd -- "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

url=http://127.0.0.1:4317
if curl --noproxy '*' -fsS --max-time 2 "$url/" 2>/dev/null | grep -q '<title>Remember · Day review</title>'; then
  exec open "$url/"
fi

exec pnpm review --open
