# End-to-end checks

Two checks run the plugin against a real Mattermost, the way `AGENTS.md`
asks before a change is called done. Both create what they need and remove it
afterwards — whether they end well or not — and both refuse a server that is
not local: they post, delete and change the Moderators setting.

```bash
MM_BASE=http://localhost:8066 MM_CHANNEL=<channel id> MM_DEMO=<post id> \
    python3 e2e/api-check.py     # through the REST API: 64 checks
MM_BASE=http://localhost:8066 MM_CHANNEL=<channel id> MM_DEMO=<post id> \
    node e2e/ui-check.mjs shots  # in a headless Chrome, with real key events: 32 checks
```

`dev/setup.py` prints the values; `e2e/install.sh` puts a bundle on the
server. Run the API check first: it leaves `MM_DEMO` closed, as the UI check
expects.

**Known limit.** The UI check passes on servers that have been in use for a
while. On a server seeded a moment ago it failed to find the plugin's items in
the menu of a post, although the web app loads the plugin and the API check
passes; the cause is not understood yet — the first-visit tour of the web app
is waved away, and it is not that. Until it is, open the channel once as the
admin in a browser of your own before running the UI check on a fresh server.

## What they check

`api-check.py` — who is a moderator; the author closes the thread and nobody
can answer it, the author included; the lock survives edits that drop it and
lets edits through that keep it; the author reopens the thread they closed; a
moderator from the settings closes and opens other authors' threads; routes
that are not a thread root or do not exist; messages in the user's language;
requests through a browser session with and without the CSRF token; a thread
in a private channel, where a member of another channel, a moderator who is
not in it and the author removed from it all get the answer to an unknown post
and a system admin passes; opening a thread that is open and closing one that
is closed, which change nothing.

`ui-check.mjs` — the badge and the hidden Reply icon of a closed thread; the
menu items offered per state; closing from the menu and the badge appearing
without a reload; the reply box taken away in the sidebar, on the Threads page
and in the thread's own window, the reason in its place and holding the
focus; text typed with real key events reaching neither the thread nor the
channel; the reply box back and a reply sent after reopening; a moderator
whose first question was lost; no error from the plugin in the browser
console. The screenshots land in the directory given as the argument.

## What they need

- Node 22 or newer (a global `WebSocket` and `fetch`) and Python 3, standard
  library only.
- Chrome or Chromium for the UI check; `CHROME_BIN` when it is not at the
  usual place on macOS.
- The accounts of `dev/setup.py` — `anton` (the system admin), `ilya` — with
  their password; `MM_ADMIN`, `MM_OTHER` and `MM_PASSWORD` to change them.
- `MM_PORT` gives the UI check its own debugging port (9333 by default); a
  different one for each check running at a time.

`e2e/mm.sh` is a quick way to call the API of the local server by hand.
