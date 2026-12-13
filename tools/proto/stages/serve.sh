#!/bin/zsh
# Serve the worktree root for the stage browser: ./serve.sh  -> http://localhost:8371/tools/proto/stages/view/?area=B
ROOT=${0:A:h:h:h:h}; PORT=${PORT:-8371}
if lsof -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then echo "already serving on $PORT"; exit 0; fi
cd $ROOT && exec python3 -m http.server $PORT --bind 127.0.0.1
