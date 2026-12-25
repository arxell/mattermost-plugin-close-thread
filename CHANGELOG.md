# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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

### Changed

- Verified with one bundle on Mattermost 11.11.4 and 12.2.1: the hooks, the
  plugin routes, the settings and the web app, the reply box lock included.
- README and `docs/api.md` describe the new behavior and the Mattermost
  internals it relies on.
- The behavior of the plugin is specified in OpenSpec format under `openspec/`
  — six capabilities, from the lock record to the reply box taken away.
- The plugin declares Mattermost 11.11.4 as its minimum version: the oldest
  it was verified on. An older server refuses it instead of running code
  nobody tried there.

### Fixed

- `make dist PLATFORMS=<one platform>` packed the server binaries of platforms
  built earlier together with the requested one. Only the built platforms are
  packed now, in the directory `plugin.json` names (`server/dist`).
- The web app asks the server again whether the user is a moderator, until it
  is answered. A question lost when the page loaded used to leave a moderator
  without "Close thread" on other authors' posts until the page was reloaded.
- A build from a working tree with uncommitted changes is marked `.dirty` in
  its version when there is no tag yet.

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

[Unreleased]: https://github.com/arxell/mattermost-plugin-close-thread/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/arxell/mattermost-plugin-close-thread/releases/tag/v0.1.0
