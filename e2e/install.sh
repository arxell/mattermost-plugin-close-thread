#!/bin/bash
# usage: e2e/install.sh <server-base-url> <bundle.tar.gz>
#   e2e/install.sh http://localhost:8066 dist/close-thread-<version>.tar.gz
# Uploads the bundle to a local server as the admin of dev/setup.py, enables
# the plugin, and makes sure it actually started: enabling answers OK whatever
# happened, and a plugin that failed to start shows only in the server log
# (AGENTS.md, gotcha 13).
set -euo pipefail
BASE="${1:?the server, for example http://localhost:8066}"
BUNDLE="${2:?the bundle to install}"
PLUGIN_ID="$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["id"])' "$(dirname "$0")/../plugin.json")"
ADMIN="${MM_ADMIN:-anton}"
PASSWORD="${MM_PASSWORD:-Passw0rd123!}"

TOKEN="$(curl -s -D - -o /dev/null -X POST "$BASE/api/v4/users/login" \
  -H 'Content-Type: application/json' \
  -d "{\"login_id\":\"$ADMIN\",\"password\":\"$PASSWORD\"}" |
  awk 'tolower($1)=="token:" {gsub("\r", ""); print $2}')"
[ -n "$TOKEN" ] || { echo "could not sign in as $ADMIN at $BASE — was dev/setup.py run?" >&2; exit 1; }

echo "--- upload $(basename "$BUNDLE") ($(stat -f %z "$BUNDLE" 2>/dev/null || stat -c %s "$BUNDLE") bytes)"
STATUS="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/v4/plugins" \
  -H "Authorization: Bearer $TOKEN" -F "plugin=@$BUNDLE" -F force=true)"
echo "HTTP $STATUS"
[ "$STATUS" = "200" ] || [ "$STATUS" = "201" ] || { echo "the server did not take the bundle" >&2; exit 1; }

echo "--- enable"
curl -s -o /dev/null -w 'HTTP %{http_code}\n' -X POST "$BASE/api/v4/plugins/$PLUGIN_ID/enable" \
  -H "Authorization: Bearer $TOKEN"

echo "--- is it running?"
for _ in $(seq 1 30); do
  ACTIVE="$(curl -s "$BASE/api/v4/plugins" -H "Authorization: Bearer $TOKEN" |
    python3 -I -c 'import json,sys; print(",".join(p["id"] for p in json.load(sys.stdin).get("active", [])))' 2>/dev/null || true)"
  if [[ ",$ACTIVE," == *",$PLUGIN_ID,"* ]]; then
    echo "yes: $PLUGIN_ID is among the active plugins ($ACTIVE)"
    exit 0
  fi
  sleep 1
done

echo "no: $PLUGIN_ID was uploaded and enabled but never started." >&2
echo "    Look for 'Unable to activate plugin' in the server log; a bundle whose" >&2
echo "    binaries are not in server/dist/ is taken and never runs (AGENTS.md, gotcha 13)." >&2
exit 1
