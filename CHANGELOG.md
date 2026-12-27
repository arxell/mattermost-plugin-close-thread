# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- `golangci-lint` v2.9.0 with the linters of mattermost-plugin-wrangler runs
  over the server part in `make check-style` and in CI (`.golangci.yml`).
- CodeQL reads the server part and the web app on every push, every pull
  request and once a week; the findings are under Security → Code scanning.
- Templates for a bug report and a feature request
  (`.github/ISSUE_TEMPLATE/`), and `SECURITY.md`: how to report a
  vulnerability privately, and which versions get fixes.
- The pull request template asks for a release note: the line that goes under
  `[Unreleased]` in this file, in the same pull request.
- `make check` runs everything a pull request has to pass; `make fix` fixes
  what a machine can (ESLint, gofmt, golangci-lint); `make check-go-mod`
  fails when `go mod tidy` would change `go.mod` or `go.sum`. CI runs the
  same check: an untidy `go.mod` or `go.sum` failed nothing there.
- The `plugin-ci` and `openspec` checks are required to merge into `main`:
  the branch protection holds administrators too, and nobody merges over a
  red check.
- A test keeps the documentation in step with what it describes: the README's
  table of capabilities names the specifications there are, `e2e/README.md`
  counts the checks the two scripts make, and `AGENTS.md` names the checks
  `main` requires among the jobs of the workflows.
- `e2e/screenshots.mjs` takes the screenshots of the README on a local server,
  in a headless Chrome; the two images are of 0.2.0 on 11.11.4: the menu of an
  open thread, and a closed thread opened without its reply box.
- Two coverage badges in the README — the web app's lines and the server
  part's statements — published by CI on every push to `main`. `make coverage`
  measures both parts now; `make coverage-badge` writes what the badges are
  made of (`scripts/coverage-badge.mjs`).

### Changed

- The server `dev/` starts is one to check on, with the settings
  mattermost-plugin-wrangler starts its test server with: no first-visit
  tour, no banners, no bundled plugins, no rate limits — and a healthcheck,
  so `docker compose up --wait` waits for the server to be ready. With them
  the UI check passes on a server seeded a moment ago, and the README's
  screenshots are taken on such a server.
- The plugin supports Mattermost **11.11.x** and is checked against 11.11.4
  alone: no other version is verified against, or mentioned in the README,
  `docs/api.md`, `AGENTS.md` or the checks of `e2e/`. A newer server still takes
  the bundle; nothing promises that it works there.
- The headless Chrome and the calls to the API that the browser scripts of
  `e2e/` share live in `e2e/browser.mjs`. The port Chrome is talked to on is
  `CHROME_DEBUG_PORT`: `MM_PORT` is the server's port in `dev/docker-compose.yml`,
  and a shell with it set broke `e2e/ui-check.mjs`.

### Fixed

- `e2e/ui-check.mjs` said nothing but a stack trace when Chrome did not start,
  and screenshotted the web app while its loading screen was still up.
- The links of the 0.2.0 and 0.1.0 entries pointed at a `v0.1.0` tag that was
  never pushed.

## [0.2.0] - 2026-12-25

### Added

- Web app: a closed thread opens without its reply box. The reason — *This
  thread is closed: new replies are not accepted.* — stands in its place in the
  thread sidebar, on the Threads page and in the thread's own window, and
  takes the keyboard focus the reply box would have had, so that nothing typed
  ends up in the channel's composer. The focus returns to the reply box when
  the thread is opened.
- Changes reach `main` through pull requests only. A check in CI validates the
  specifications and refuses a pull request that changes the plugin's code
  without an OpenSpec change; `no-spec` labels one that changes no behavior.
  `CONTRIBUTING.md` describes the flow, and pull requests follow a template.
- `dev/` starts a local Mattermost of either supported version and seeds it;
  `e2e/` holds two checks to run against it, through the REST API and in a
  headless Chrome.
- The release job refuses a tag that differs from the version `plugin.json`
  declares, or that has no entry in this changelog.

### Changed

- A thread is closed or opened only by someone who can read its channel. The
  author removed from the channel, and a moderator who is not in it, get the
  answer to a post that does not exist; system admins are not held back. A
  moderator acts on any thread in a channel they can read.
- Opening a thread that is open — like closing one that is closed — changes
  nothing and answers 200 to the author and to a moderator.
- Verified with one bundle on Mattermost 11.11.4 and 12.2.1: the hooks, the
  plugin routes, the settings and the web app, the reply box lock included.
- README and `docs/api.md` describe the new behavior and the Mattermost
  internals it relies on.
- The behavior of the plugin is specified in OpenSpec format under `openspec/`
  — six capabilities, from the lock record to the reply box taken away.
- The plugin declares Mattermost 11.11.4 as its minimum version: the oldest
  it was verified on. An older server refuses it instead of running code
  nobody tried there.
- The OpenSpec CLI is pinned (2.4.2): a new release of it cannot change what
  CI accepts overnight. The GitHub Actions the workflows use move to
  checkout v7, setup-node v7, setup-go v7, upload-artifact v7 and
  download-artifact v8.
- Dependabot leaves the Mattermost SDK and the majors of the libraries the
  host provides alone.
- The build and test dependencies of the web app are updated — @babel/core
  7.29.21, webpack 5.114.4, vitest and @vitest/coverage-v8 5.1.2 — and `npm
  audit` reports seven advisories instead of twenty-one, all of them minimatch
  under the lint plugin: lint-time only, nothing of it ships in the bundle.

### Fixed

- The tests of the pull request gate failed on every CI run since they were
  added: `node --test` understands a directory from Node 26 only, and CI runs
  the Node that `webapp/.nvmrc` names. They run with a glob now.
- CI builds with Go 1.26.12, golang.org/x/net v0.64.0 and
  google.golang.org/grpc v1.83.2, on which `govulncheck` finds nothing
  reachable in the plugin's binary.
- `make dist PLATFORMS=<one platform>` packed the server binaries of platforms
  built earlier together with the requested one. Only the built platforms are
  packed now, in the directory `plugin.json` names (`server/dist`).
- The web app asks the server again whether the user is a moderator, until it
  is answered. A question lost when the page loaded used to leave a moderator
  without "Close thread" on other authors' posts until the page was reloaded.
- A build from a working tree with uncommitted changes is marked `.dirty` in
  its version when there is no tag yet.
- The format check takes gofmt from the toolchain that vets, so a gofmt
  missing from the PATH no longer passes it on an empty list. `make deploy`
  says why an upload or the enabling failed.

## [0.1.0] - 2026-12-23

### Added

- Initial release: close a thread from the post menu and open it again. The
  server part declines every reply to a closed thread, whichever client it
  comes from, and every edit of the root post that would drop the lock. The
  lock is a record in the root post's props.
- Who may do what: the author closes their own threads and reopens the ones
  they closed; moderators (system admins and the accounts listed in the
  Moderators setting, by username or user ID) close and open any thread.
- Web app: "🔒 Close thread" / "🔓 Open thread" in the post's actions menu, a
  "Discussion closed" mark in the post header, the Reply icon hidden on a
  closed thread, and a reply declined in the composer before it is sent.
- English and Russian, following the user's language.
- Go unit tests, vitest suite, `docs/api.md` with the verified Mattermost
  internals, CI (lint, types, tests, bundle) and releases on `v*` tags.

[Unreleased]: https://github.com/arxell/mattermost-plugin-close-thread/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/arxell/mattermost-plugin-close-thread/compare/6ca7605...v0.2.0
[0.1.0]: https://github.com/arxell/mattermost-plugin-close-thread/tree/6ca7605
