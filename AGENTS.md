# AGENTS.md — working on Close Thread

Guide for humans and AI agents working in this repository. Keep this file in
English. When you change behavior that is documented here, update the file in
the same commit.

## Layout

- `server/` — the Go server part: `plugin.go` (hooks), `thread_lock.go` (the
  lock record and who may change it), `http.go` (the plugin routes),
  `configuration.go` (the Moderators setting), and tests next to each.
- `webapp/src/index.tsx` — plugin entry: registers the menu items, the badge and
  the `messageWillBePosted` hook.
- `webapp/src/api.ts` — calls to the server part (route prefix, CSRF).
- `webapp/src/utils/threadLock.ts` — pure helpers: is a post a closed thread
  root, what is offered to whom.
- `webapp/src/components/` — the badge on a closed thread, ErrorBoundary.
- `webapp/src/i18n/` — English / Russian strings.
- `docs/api.md` — verified semantics of the Mattermost internals we depend on.
  Read it before touching the hooks, the routes or the post DOM.

## Dev loop

```bash
make check-style   # ESLint + tsc + go vet + gofmt (depends on apply)
make test          # Go tests + vitest (depends on apply)
make coverage      # vitest with v8 coverage
make dist          # webapp + server binaries + dist/close-thread-<version>.tar.gz
make dist PLATFORMS=linux-amd64   # one platform, for a local server
```

`make apply` regenerates `webapp/src/manifest.ts` from `plugin.json` and is a
dependency of every target above. Only when invoking npm scripts directly inside
`webapp/` run `node scripts/sync-manifest.mjs` first — tsc/vitest/webpack fail
on the missing generated file otherwise. Outside a git checkout (and on an
untagged one) the manifest version falls back to `plugin.json`.

`make watch` rebuilds the web app on change, and `make deploy` uploads and
enables the bundle on `$MM_SERVICESETTINGS_SITEURL` (default
http://localhost:8065) using `$MM_ADMIN_TOKEN`.

## Testing against a real server

The unit tests cannot stand in for a server: two of the three bugs found in
0.1.0 passed every unit test (see gotchas 1 and 2). Before calling a change
done, install the bundle on a local server and check through the REST API that:

- a reply to a closed thread is declined with HTTP 400 and the explanation;
- an ordinary edit of any post still works — **every** edit, in any thread;
- the plugin's own lock and unlock routes answer 200 and change the props;
- a user who is not a moderator gets 403 on someone else's thread;
- in the web app: the badge, the menu items, and a reply typed into a closed
  thread (the composer shows the explanation, nothing is stored).

## Publishing

- CI runs the same make targets locally (`check-style`/`test`/`dist`) in an
  explicit workflow. The reusable `mattermost/actions-workflows` plugin-ci
  workflow is not used: it would be a second, untested way to build, and this
  repository needs both Go and Node set up exactly as the Makefile expects.
- Releases are tag-driven only: `git tag vX.Y.Z` (with `plugin.json` version
  bumped to match) triggers the release job — never create releases or tags
  manually without an explicit request. The bundle version comes from the git
  tag via `sync-manifest.mjs`.
- One server binary serves Mattermost 11.x and 12.x: both run the plugin over
  `hashicorp/go-plugin` v1.8.0. The module is built against the SDK 11.11 uses
  (`server/public` v0.4.4); bump it only for a reason and re-test on both.

## Critical gotchas (learned the hard way)

1. **`MessageWillBeUpdated` must return the post.** The server takes a `nil`
   post for a rejection even when the reason is empty, and stops there — while
   this returned `nil, ""` the plugin refused **every edit of every post** on
   the server (and its own `UpdatePost` that saves the lock). Same code in
   11.11.4 and 12.2.1 (`app/guarded_hooks.go`). `MessageWillBePosted` is the
   other way round: `nil` passes, and returning the post passes too, so both
   hooks return the post they were given.
2. **Plugin routes live at `/plugins/<plugin id>/…`, not under `/api/v4`.** On
   12.2.1 the old `/api/v4/plugins/<id>/…` prefix gets the router's 404. The
   web app finds the prefix with `GET /me` on its first call (the plugin answers
   `/me` in every case, so a 404 can only be the router's) and remembers it.
3. **A POST from the web app needs the CSRF token.** With a session cookie, a
   request without `X-CSRF-Token` is treated as anonymous (the plugin sees no
   `Mattermost-User-Id` and answers 401) once the server enforces CSRF
   strictly; `X-Requested-With` only passes while that is off. The token is read
   from the `MMCSRF` cookie, the way the core client does it.
4. **The plugin's own `UpdatePost` runs its own `MessageWillBeUpdated`.** The
   unlock marks the thread in `Plugin.opening` for the duration of the call, or
   the hook refuses the very update that removes the lock.
5. **`PUT /api/v4/posts/{id}/patch` with `props` replaces all props.** A
   diagnostic "no-op" patch with `{"props": {}}` silently removed a lock once.
   Never send props in a patch unless you mean to set all of them.
6. **Props numbers change Go type on the way back.** `thread_locked_at` is
   `int64` when written and `float64` after a round trip; compare by decimal
   value (`propValue`), never with `fmt.Sprint`.
7. **Only the string `"true"` counts as closed.** `isClosed` checks the type
   too: a boolean `true` or a missing value is an open thread.
8. **`Post.Clone()` copies the props map by reference.** Build a new map
   (`copyWithProps`) before changing props of a post that came from the store.
9. **Plugin menu items are not in the "⋯" menu.** The web app renders
   `registerPostDropdownMenuAction` items under the hover-only "Message actions"
   button of a post (id `…_actions_button_<post id>`), below the emoji bar.
10. **Never pass JSX elements to the plugin registry** — component types only,
    or React error #130 unmounts the whole Mattermost app. Guarded by
    `index.test.ts`.
11. **macOS tar writes pax archives that Mattermost's extractor rejects.**
    The Makefile bundles with `COPYFILE_DISABLE=1 tar --format=ustar`.
    Do not "simplify" that line.
12. **The settings schema key for help text is `help_text`.** A `help` key is
    ignored without an error and the field shows no help.

## User decisions that must not be violated

- The author **cannot** reply in their own closed thread: the server declines
  everyone's reply.
- Moderators can close **other people's** threads. A moderator is a system
  admin or an account named in the Moderators setting.
- A closure made by a moderator is lifted only by a moderator; the author of the
  post reopens only the thread they closed themselves.
- The lock is stored in the props of the root post (`thread_locked`,
  `thread_locked_by`, `thread_locked_at`), not in the plugin's KV store.
- An ordinary edit of the root post cannot remove the lock.
- Closing stops new replies only: existing replies stay editable.

## Code conventions

- `PluginRegistry` typings live in `webapp/src/types/mattermost-webapp/
  index.d.ts` (trimmed to the methods this plugin uses) — import the type
  from there, do not redeclare it in `index.tsx`.
- Redux state reads use `GlobalState` from `@mattermost/types`; no umbrella
  casts beyond the test stores.
- Magic values (route prefixes, header names, prop names) are named constants
  in `webapp/src/constants.ts` with a one-line "why".
- Strings shown to a user exist in English and Russian alike; a test checks
  the dictionaries for symmetry.
- Every registered component is wrapped in ErrorBoundary so a plugin render
  crash degrades to nothing instead of taking down the channel.
- Server tests use a fake plugin API that behaves like the server where it
  matters: no post back from `MessageWillBeUpdated` means rejection, and posts
  make a round trip through JSON. Keep the fake honest — a fake that is kinder
  than the server hides bugs (gotcha 1).

## Toolchain decisions

- `@mattermost/eslint-plugin` is pinned to `1.1.0-0` (a prerelease): the
  registry only publishes `1.0.0` and `1.1.0-0`, and `1.1.0-0` is the version
  the unified config `plugin:@mattermost/react` is built for. Only
  `header/header` is turned off; everything else stays as the plugin sets it.
- `webapp/src/manifest.ts` is generated by `webapp/scripts/sync-manifest.mjs`
  (run via `make apply`) from `plugin.json` + `git describe --tags --dirty`.
  It is gitignored — do not edit or commit it. `plugin.json.version` stays the
  release-declared version and must match the `v*` tag at release time.
- The server binary is built with `-trimpath` and `CGO_ENABLED=0`, one per
  platform listed in `plugin.json` (`server.executables`).

## Credits

Build tooling, lint and test setup, scripts and documentation layout come from
arxell/mattermost-plugin-best-reply (MIT). See NOTICE.
