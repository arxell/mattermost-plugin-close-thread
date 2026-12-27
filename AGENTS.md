# AGENTS.md — working on Close Thread

Guide for humans and AI agents working in this repository. Keep this file in
English. When you change behavior that is documented here, update the file in
the same commit.

## Pull requests

`main` takes changes through pull requests only: its branch protection rule
declines a direct push, from an administrator too. Never commit to `main`.
Work on a branch, open a pull request, and let a human merge it.

- **`plugin-ci` and `openspec` are required to merge into `main`.** The
  branch protection holds administrators too: nobody merges over a red
  check. CodeQL reports, and is not required. A job renamed leaves its old
  name required, and every pull request waiting for it: change the
  protection in the same breath as the name.
- **A change to what the plugin does carries an OpenSpec change.** Code is
  `server/*.go`, `webapp/src/**` and `plugin.json`; the pull request must
  touch `openspec/changes/` or `openspec/specs/`, or the `openspec` check
  refuses it. `make check-spec` runs that gate locally against `origin/main`
  (`BASE_REF=origin/<branch>` when the branch is stacked on another).
- **`no-spec`** labels a pull request that changes no behavior: a refactor, a
  test, documentation, tooling, a dependency (Dependabot's pull requests carry
  it), or a fix that brings the code in line with the specification. Do not
  reach for the label to dodge the specification.
- **Fill in the pull request template**: the name of the change, and what was
  verified where. A reviewer reads it first.
- **Archive the change in the same pull request** once its tasks are done and
  the work was tried on a real server: `openspec archive <name> -y`.

CONTRIBUTING.md has the whole flow, start to finish.

## Layout

- `server/` — the Go server part: `plugin.go` (hooks), `thread_lock.go` (the
  lock record and who may change it), `http.go` (the plugin routes),
  `configuration.go` (the Moderators setting), and tests next to each.
- `webapp/src/index.tsx` — plugin entry: registers the menu items, the badge,
  the reply box lock (a root component) and the `messageWillBePosted` hook.
- `webapp/src/api.ts` — calls to the server part (route prefix, CSRF).
- `webapp/src/utils/threadLock.ts` — pure helpers: is a post a closed thread
  root, what is offered to whom, which thread is on screen.
- `webapp/src/components/` — `ThreadClosedBadge` (the mark on a closed thread),
  `ThreadComposerLock` (takes the reply box away and puts the reason in its
  place), ErrorBoundary.
- `webapp/src/i18n/` — English / Russian strings.
- `docs/api.md` — verified semantics of the Mattermost internals we depend on.
  Read it before touching the hooks, the routes or the post DOM.
- `openspec/` — what the plugin must do, as specifications in OpenSpec format:
  one per capability under `specs/`, a change in progress under `changes/`,
  finished ones under `changes/archive/` (see "Specification (OpenSpec)").
- `scripts/check-openspec.mjs` — the gate of a pull request, with its tests.
- `scripts/coverage-badge.mjs` — the two coverage badges of the README, with
  its tests.
- `scripts/docs-in-step.test.mjs` — the README's table of capabilities, the
  counts of `e2e/README.md` and the checks `main` requires, checked against
  what there is: the jobs of the workflows.
- `dev/` — a local Mattermost 11.11.4 (`docker-compose.yml`), the version the
  plugin supports, and the script that seeds it (`setup.py`).
- `e2e/` — the two checks against a real server, the headless Chrome they
  share (`browser.mjs`), the script that takes the screenshots of the README
  (`screenshots.mjs`), and what they need (README). Take the screenshots again
  when what the plugin shows changes.
- `.github/` — `ci.yml` (the Go modules, style, tests, bundle, the coverage
  badges), `codeql-analysis.yml` (code scanning), `openspec.yml` (the gate),
  the pull request template, the issue templates, `SECURITY.md`, Dependabot.
- `.golangci.yml` — the linters `make check-style` runs over the server part.

## Dev loop

```bash
make check         # all of it: what a pull request has to pass
make check-style   # ESLint + tsc + go vet + gofmt + golangci-lint (depends on apply)
make fix           # what a machine can fix: ESLint, gofmt, golangci-lint
make test          # Go tests + vitest + the gate's tests (depends on apply)
make check-spec    # the specifications validate + the pull request gate
make check-go-mod  # go.mod and go.sum as `go mod tidy` leaves them
make coverage       # Go with a profile + vitest with v8 coverage
make coverage-badge # what coverage measured, as the two badges of the README
make dist          # webapp + server binaries + dist/close-thread-<version>.tar.gz
make dist PLATFORMS=linux-amd64   # one platform, for a local server
```

`make apply` regenerates `webapp/src/manifest.ts` from `plugin.json` and is a
dependency of every target above. Only when invoking npm scripts directly inside
`webapp/` run `node scripts/sync-manifest.mjs` first — tsc/vitest/webpack fail
on the missing generated file otherwise. Outside a git checkout the manifest
version falls back to `plugin.json`; in a checkout that has no tag yet it
carries the short hash of HEAD as build metadata (`0.1.0+6ca7605`), with
`.dirty` added while the tree has uncommitted changes; the bundle is named
after it — take the newest `dist/*.tar.gz`, not a fixed name.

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
- a user who cannot read the channel — removed from it, or a moderator who
  was never in it — gets 404 on the lock and unlock routes, word for word the
  answer to a post that does not exist;
- in the web app: the badge, the menu items, and a closed thread opened in the
  sidebar, on the Threads page and in its own window — no reply box, the reason
  in its place and holding the focus, and text typed with real key events
  ending neither in the thread nor in the channel; an open thread untouched; a
  reply sent again after the thread is opened.
- after enabling: `GET /api/v4/plugins` lists the plugin among `active`, and
  the server log has no `Unable to activate plugin` — enabling answers `OK`
  whatever happened (gotcha 13).
- in the browser console, an exception from `mattermost-ai` about no valid
  account for the username `ai` is not ours: that plugin looks its bot up when
  a page starts, and a local server has none. It is not installed on a stack
  started with the `dev/docker-compose.yml` of today.

The checklist above is what `e2e/` runs for you: `e2e/api-check.py` through the
REST API and `e2e/ui-check.mjs` in a headless Chrome with real key events.
Start the server from `dev/` — Mattermost 11.11.4 at http://localhost:8065,
which every script below takes as its default — seed it, install the bundle,
and run both checks before calling a change done:

```bash
docker compose -p mm-1114 -f dev/docker-compose.yml up -d --wait   # a server to check on
python3 dev/setup.py                                      # prints MM_CHANNEL and MM_DEMO
e2e/install.sh http://localhost:8065 dist/<bundle>.tar.gz   # bash e2e/install.sh … when not executable
MM_CHANNEL=<id> MM_DEMO=<id> python3 e2e/api-check.py
MM_CHANNEL=<id> MM_DEMO=<id> node e2e/ui-check.mjs shots
```

Another port: `MM_PORT` starts the server on it (`dev/docker-compose.yml`) and
`MM_BASE` (or `--base`) points the scripts at it.

The server is one to check on: its settings turn the first-visit tour, the
banners and the bundled plugins off, so that nothing stands between the web
app and a check (`dev/docker-compose.yml`, after mattermost-plugin-wrangler's
test server). A stack started before that was set keeps what it installed.

The checks refuse a server that is not local: they post, delete and change the
Moderators setting. What they cannot see is in the gotchas below.

## Specification (OpenSpec)

`openspec/specs/<capability>/spec.md` says what the plugin must do —
requirements with `SHALL`/`MUST` and scenarios — and is the source of truth
next to this file. `openspec/config.yaml` holds the context every change is
written against; read it before starting one.

A change to behavior starts as a change, not as an edit to a specification:

```bash
npx -y @fission-ai/openspec@latest list --specs          # what is specified
npx -y @fission-ai/openspec@latest show <capability>     # read one
npx -y @fission-ai/openspec@latest new change <name>     # proposal, design, tasks, spec delta
npx -y @fission-ai/openspec@latest validate <name> --strict
npx -y @fission-ai/openspec@latest archive <name> -y     # folds the delta into specs/
```

- The npm package is `@fission-ai/openspec` (2.4.2 at the time of writing);
  plain `openspec` on npm is an empty placeholder. There is no root
  `package.json`, hence `npx`. The gate runs the CLI pinned (`OPENSPEC` in
  the Makefile; CI through `make spec-validate`), so that a new release of
  the CLI cannot change what a pull request needs overnight. The interactive
  commands above may take `@latest`; bump the pin on purpose.
- A new capability's delta needs a `## Purpose`; requirements use the whole
  words `SHALL` or `MUST`; scenarios are `#### Scenario:` with `- **WHEN**` /
  `- **THEN**`.
- State behavior a user can observe, not the code that delivers it, and write
  the artifacts in English like the rest of the repository.
- Archive only after the tasks are checked off **and** the change has been
  verified on a real server (see above): `tasks.md` is the record that it was.
- Keep the README, the CHANGELOG and this file in step with the specification:
  a behavior documented in one place and not the other is a bug.

## Publishing

- CI runs the same make targets locally (`check-go-mod`, `check-style`, `test`,
  `dist`) in an explicit workflow. The reusable `mattermost/actions-workflows`
  plugin-ci workflow is not used: it would be a second, untested way to build,
  and this repository needs both Go and Node set up exactly as the Makefile
  expects.
- Releases are tag-driven only: `git tag vX.Y.Z` (with `plugin.json` version
  bumped to match) triggers the release job — never create releases or tags
  manually without an explicit request. The bundle version comes from the git
  tag via `sync-manifest.mjs`. The release job refuses a tag that differs
  from the version `plugin.json` declares, or that has no entry in the
  CHANGELOG.
- Mattermost 11.11 runs the plugin over `hashicorp/go-plugin` v1.8.0. The
  module is built against the SDK 11.11 uses (`server/public` v0.4.4); bump it
  only for a reason, and try the bundle on a real server again when you do.
- Two coverage badges in the README — the server part's statements and the web
  app's lines — are published by CI on every push to `main`: `make
  coverage-badge` measures (`make coverage`) and writes `coverage-server.json`
  and `coverage-webapp.json` (`scripts/coverage-badge.mjs`), and the workflow
  pushes them to the `coverage-badge` branch, rewritten on every run. Both
  files, and `server/coverage.out`, are gitignored on `main`. A test that
  lowers the figures changes the badges on the next push: say why in the pull
  request.

- CodeQL reads the server part and the web app on every push, every pull
  request and once a week (`.github/workflows/codeql-analysis.yml`); the
  findings are under Security → Code scanning, errors only.

## Pull requests and commits

- The subject of a commit is one line; the reasons go into the body.
- No `Co-Authored-By` trailer naming an agent.
- A pull request fills in its template, the release note included: the block
  is the line that goes under `[Unreleased]` in the CHANGELOG in the same pull
  request, or `NONE`.
- A security problem is not an issue: `SECURITY.md` says where it goes.

## Critical gotchas (learned the hard way)

1. **`MessageWillBeUpdated` must return the post.** The server takes a `nil`
   post for a rejection even when the reason is empty, and stops there — while
   this returned `nil, ""` the plugin refused **every edit of every post** on
   the server (and its own `UpdatePost` that saves the lock). Read at v11.11.4
   (`app/guarded_hooks.go`). `MessageWillBePosted` is the
   other way round: `nil` passes, and returning the post passes too, so both
   hooks return the post they were given.
2. **Plugin routes live at `/plugins/<plugin id>/…`, not under `/api/v4`.** On
   11.11.4 the old `/api/v4/plugins/<id>/…` prefix gets the
   router's 404. The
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
   button of a post (id `…_button_<post id>` on 11.11.4), below the emoji bar;
   they arrive a moment after the web app's own items.
10. **Never pass JSX elements to the plugin registry** — component types only,
    or React error #130 unmounts the whole Mattermost app. Guarded by
    `index.test.ts`.
11. **macOS tar writes pax archives that Mattermost's extractor rejects.**
    The Makefile bundles with `COPYFILE_DISABLE=1 tar --format=ustar`.
    Do not "simplify" that line.
12. **The settings schema key for help text is `help_text`.** A `help` key is
    ignored without an error and the field shows no help.
13. **The server binary must sit in `server/dist/`.** `plugin.json` names
    `server/dist/<binary>` and the server looks nowhere else. A bundle with the
    binary elsewhere is uploaded (201) and enabling answers `OK`; the plugin
    just never runs, its routes answer 404 and the only trace is
    `Unable to activate plugin … no such file or directory` in the server log.
    The Makefile packs the platforms it built into that directory — and only
    those, whatever else lies in `server/dist`.
14. **A hidden reply box invites typing into the channel.** When no editable
    has the focus, the web app sends the first key typed to the channel's
    composer. Hiding the reply box of a closed thread alone turned "I cannot
    answer" into "I posted in the channel by accident". The reason rendered in
    its place takes the focus the reply box would have had and holds the typing
    keys (`holdTyping`); Tab, Escape, the arrows and the browser's combinations
    pass, and the focus goes back to the reply box when the thread is opened.
15. **The Threads page names its thread in the address, not in the store.**
    Opened by a link, it leaves `views.threads.selectedThreadIdInTeam` empty
    and the store has no `router` slice: read `location.pathname`
    (`/<team>/threads/<post id>`, and `/_popout/thread/<team>/<post id>` for
    the thread's own window). The address is re-read on every DOM and store
    change in `ThreadComposerLock`, because the reply box element survives a
    switch to another thread.
16. **A test thread that follows its own author's post has no badge — and that
    is not a bug.** Consecutive posts of one author are drawn compact, without
    the header the badge lives in. In a browser test, put a post of another
    author before the thread under test.
17. **`GET /api/v4/posts/<id>/thread` returns `posts` as a map on 11.11.4,
    not as an array.** `posts.length` is `undefined` there: count with
    `Object.keys(posts).length`, or a check passes vacuously comparing
    `undefined` with `undefined`.
18. **CI runs the Node that `webapp/.nvmrc` names, not the one on the
    developer's machine.** A directory given to `node --test` is understood from
    Node 26 only: `node --test scripts/` passed on a developer's Node 26 and
    failed every CI run on Node 24 with `Cannot find module` — and a pull
    request with that red `ci` was merged. The gate's tests are run with a
    glob; run the checks under the version of `.nvmrc` before calling a change
    done, and read the checks of a pull request before merging it.
19. **The plugin API is trusted and checks nothing.** `API.GetPost` hands out
    any post of the server, whatever the rights of the user on whose behalf
    the plugin asks. A route that takes a post ID from a user asks for the
    right to read the channel itself
    (`API.HasPermissionToChannel(…, model.PermissionReadChannel)`): without
    it, the author removed from a private channel — and a listed moderator, in
    any private channel of the server — closed threads they cannot see. The
    answer is true for a member of the channel and for a system admin in every
    channel, and for nobody else (tried on 11.11.4, `e2e/api-check.py`).
20. **golangci-lint is built and run with the toolchain `go.mod` names.** Built
    with a newer Go, it cannot read the standard library it analyzes
    (`export data version 4 is greater than maximum supported version 2`) —
    over stray Go files under `webapp/node_modules/`, when it is given
    `./...` from the root. `make install-go-tools` and the Makefile set
    `GOTOOLCHAIN` to the `go` directive; the tool is run over `./server/...`.

## User decisions that must not be violated

- The plugin supports Mattermost **11.11.x** and was verified on 11.11.4; no
  other version is claimed, checked or documented (decided 2026-12-27).
- The author **cannot** reply in their own closed thread: the server declines
  everyone's reply.
- Moderators can close **other people's** threads. A moderator is a system
  admin or an account named in the Moderators setting.
- A closure made by a moderator is lifted only by a moderator; the author of the
  post reopens only the thread they closed themselves.
- Only someone who can read the channel the thread is in closes or opens it.
  The author removed from the channel and a moderator who is not in it get the
  answer to a post that does not exist; system admins, who read every channel,
  are not held back.
- The lock is stored in the props of the root post (`thread_locked`,
  `thread_locked_by`, `thread_locked_at`), not in the plugin's KV store.
- An ordinary edit of the root post cannot remove the lock.
- Closing stops new replies only: existing replies stay editable.
- In the web app a closed thread has **no reply box**: the reason stands in its
  place and nothing can be typed into the thread — and nothing typed may end
  up in the channel.
- The server's decline is the guarantee; the reply box lock and the
  `messageWillBePosted` hook are conveniences on top of it, and must never be
  the only thing standing between a reply and a closed thread.

## Code conventions

- `PluginRegistry` typings live in `webapp/src/types/mattermost-webapp/
  index.d.ts` (trimmed to the methods this plugin uses) — import the type
  from there, do not redeclare it in `index.tsx`.
- Redux state reads use `GlobalState` from `@mattermost/types`; no umbrella
  casts beyond the test stores. The web app's own slices the plugin peeks at
  (`views.rhs`, `views.threads`) are typed narrowly, every field optional, in
  `threadLock.ts` (`OpenThreadState`) so that a changed shape changes nothing.
- DOM that belongs to the web app — the class of the reply form — is touched
  from one place only, the `look()` of `ThreadComposerLock`, which is
  idempotent and re-run on every DOM and store change. React does not know
  about such a class and can write over it; never rely on it being there.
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
- A bug fix carries a test that fails without the fix and goes through the
  production wiring — a route, a hook, a registration — not only through the
  helper that changed. Ask of a test first: if it fails, is it a real bug?
  A test of the order of validations or of which error comes first is none.
- A number or a name written into a document is read back from what it
  describes by a test where it can be: `scripts/docs-in-step.test.mjs` keeps
  the README's table of capabilities and the counts of `e2e/README.md` in step.

## Toolchain decisions

- `@mattermost/eslint-plugin` is pinned to `1.1.0-0` (a prerelease): the
  registry only publishes `1.0.0` and `1.1.0-0`, and `1.1.0-0` is the version
  the unified config `plugin:@mattermost/react` is built for. Only
  `header/header` is turned off; everything else stays as the plugin sets it.
- `webapp/src/manifest.ts` is generated by `webapp/scripts/sync-manifest.mjs`
  (run via `make apply`) from `plugin.json` + `git describe --tags --dirty`.
  It is gitignored — do not edit or commit it. `plugin.json.version` stays the
  release-declared version and must match the `v*` tag at release time.
- The vitest configuration is `vitest.config.mts`: the package is CommonJS, and
  Vite's native config loader warns about ESM syntax in a `.ts` config and
  plans to refuse it. Keep the `.mts` name.
- The `go` directive of `go.mod` is the toolchain CI builds with (`setup-go`
  reads it): keep it on the current patch release of its line. Go 1.26.7
  carried twelve vulnerabilities `govulncheck` found reachable; 1.26.12 none.
  `engines.node` of the web app says what jsdom and vitest require, and
  `webapp/.nvmrc` is the Node CI and the checks run on.
- `golangci-lint` v2.9.0 runs the linters of mattermost-plugin-wrangler
  (`.golangci.yml`), with the exclusions this code needs. One finding is left
  on purpose: the local `configuration` in `OnConfigurationChange` is named
  after its type, and renaming it edits a file the OpenSpec gate watches — a
  change for a pull request labeled `no-spec`.
- Dependabot leaves the Mattermost SDK and the majors of the libraries the
  host provides alone (`.github/dependabot.yml`). What `npm audit` still
  reports comes with `@mattermost/eslint-plugin`, which depends on
  `typescript-eslint` 7 and its `minimatch`: lint-time only, and gone when
  Mattermost publishes a plugin built for `typescript-eslint` 8.
- The server binary is built with `-trimpath` and `CGO_ENABLED=0`, one per
  platform listed in `plugin.json` (`server.executables`).
- Verified on Mattermost 11.11.4, the only version the plugin supports.
  Supporting another one is a change of its own: re-verify `docs/api.md`
  against it and run both checks of `e2e/` on it before a word about it
  appears anywhere.

## Credits

Build tooling, lint and test setup, scripts and documentation layout come from
arxell/mattermost-plugin-best-reply (MIT). See NOTICE.
