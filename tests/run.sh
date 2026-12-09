#!/usr/bin/env bash
# Testes no navegador, sem janela. Precisa de python3 e Chrome/Chromium (CHROME=...).
set -u
cd "$(dirname "$0")/.."
CHROME="${CHROME:-$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)}"
[ -n "$CHROME" ] || { echo "Chrome/Chromium not found" >&2; exit 2; }
PORT="${PORT:-8793}"
python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
sleep 1
DOM=$("$CHROME" --headless=new --disable-gpu --virtual-time-budget=60000 --dump-dom "http://localhost:$PORT/tests/" 2>/dev/null)
echo "$DOM" | sed -n '/<pre id="results">/,/<\/pre>/p' | sed 's/<[^>]*>//g'
SUMMARY=$(echo "$DOM" | grep -o 'id="summary">[^<]*' | sed 's/.*>//')
echo "$SUMMARY"
PASSED=${SUMMARY%%/*}; TOTAL=${SUMMARY#*/}; TOTAL=${TOTAL%% *}
[ "$PASSED" = "$TOTAL" ] && [ "$PASSED" -gt 0 ]
