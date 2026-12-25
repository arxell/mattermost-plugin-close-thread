# Proposal

## Why

The web app asked the server once, when the page loaded, whether the user is a
moderator. A question lost on the way — the page loaded over a flaky
connection, or the server answered with an error — left a moderator without
"Close thread" on other authors' posts until the page was reloaded, and
nothing on screen said why.

The review also found the Moderators setting described more narrowly than the
plugin reads it: commas, semicolons, spaces and new lines all separate names.

## What Changes

- The web app asks again, each time the menu of a post is opened, until the
  server has answered whether the user is a moderator. One question is in
  flight at a time.
- The specification of the separators matches the code. No code changes for
  it.
- In the same pull request, outside this change: `plugin.json` declares
  Mattermost 11.11.4 as the minimum — the oldest version the plugin was
  verified on; a build from a working tree with uncommitted changes is marked
  `.dirty` in its version; the vitest configuration file is `.mts`, which
  silences a warning of the loader.

## Capabilities

### Modified Capabilities

- `moderators`: the web app asks again until the server has answered

## Impact

- Web app: `src/api.ts`, `src/index.tsx`.
- Server part: none.
- Verified on Mattermost 11.11.4 and 12.2.1, through the REST API and in a
  headless Chrome with the first question blocked.
