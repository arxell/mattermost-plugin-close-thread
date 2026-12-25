#!/bin/bash
# usage: [MM_BASE=http://localhost:8066] e2e/mm.sh <login> <METHOD> <path> [json-body]
#   e2e/mm.sh anton GET /api/v4/plugins
#   e2e/mm.sh ilya POST /plugins/close-thread/threads/<post id>/lock
# A quick call to the Mattermost API of a local server, signed in as <login>
# with the password of dev/setup.py. The session token is kept in a temporary
# folder, per server and account.
set -euo pipefail
BASE="${MM_BASE:-http://localhost:8065}"
DIR="$(cd "$(dirname "$0")" && pwd)"
USER_="$1"; METHOD="$2"; PATH_="$3"; BODY="${4:-}"
PASSWORD="${MM_PASSWORD:-Passw0rd123!}"
KEEP="${TMPDIR:-/tmp}/close-thread-e2e"
mkdir -p "$KEEP"
TOKEN_FILE="$KEEP/token-$(printf '%s' "$BASE" | tr -c 'A-Za-z0-9.' '-').txt"
chmod 700 "$KEEP"

if [ ! -s "$TOKEN_FILE" ]; then
  curl -s -D - -o /dev/null -X POST "$BASE/api/v4/users/login" \
    -H 'Content-Type: application/json' \
    -d "{\"login_id\":\"$USER_\",\"password\":\"$PASSWORD\"}" |
    awk 'tolower($1)=="token:" {gsub("\r", ""); print $2}' > "$TOKEN_FILE"
fi
[ -s "$TOKEN_FILE" ] || { echo "could not sign in as $USER_ at $BASE — was dev/setup.py run?" >&2; exit 1; }
chmod 600 "$TOKEN_FILE"

if [ -n "$BODY" ]; then
  curl -s -w '\n[HTTP %{http_code}]\n' -X "$METHOD" "$BASE$PATH_" \
    -H "Authorization: Bearer $(cat "$TOKEN_FILE")" -H 'Content-Type: application/json' -d "$BODY"
else
  curl -s -w '\n[HTTP %{http_code}]\n' -X "$METHOD" "$BASE$PATH_" \
    -H "Authorization: Bearer $(cat "$TOKEN_FILE")"
fi
