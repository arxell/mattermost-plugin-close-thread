# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
