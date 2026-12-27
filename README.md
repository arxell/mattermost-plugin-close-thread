# Close Thread — Mattermost Plugin

<div align="center">

[![CI](https://github.com/arxell/mattermost-plugin-close-thread/actions/workflows/ci.yml/badge.svg)](https://github.com/arxell/mattermost-plugin-close-thread/actions/workflows/ci.yml)
[![Download Latest Release](https://img.shields.io/badge/Download-Latest%20Release-blue)](https://github.com/arxell/mattermost-plugin-close-thread/releases/latest)
[![webapp coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Farxell%2Fmattermost-plugin-close-thread%2Fcoverage-badge%2Fcoverage-webapp.json)](https://github.com/arxell/mattermost-plugin-close-thread/actions/workflows/ci.yml)
[![server coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Farxell%2Fmattermost-plugin-close-thread%2Fcoverage-badge%2Fcoverage-server.json)](https://github.com/arxell/mattermost-plugin-close-thread/actions/workflows/ci.yml)

**Close the discussion in a thread. The server declines new replies, whichever client they come from.**

</div>

People often lose track and start several threads on the same subject in different channels. The problem can be solved in more than one way; this plugin offers one of them: close such threads, with no way to post into them, so that people discuss the problem in one place.

## Features

- **Close from the post menu** — hover a post, open its "Message actions" menu and pick **🔒 Close thread**. The thread then carries a **🔒 Discussion closed** mark in the post header and loses its Reply icon.
- **Enforced by the server** — a reply to a closed thread is declined with an explanation, whether it comes from the web app, the mobile app, a bot or a raw REST call. The author is no exception.
- **Nothing to type into** — in the web app a closed thread opens without its reply box. The reason stands in its place — in the sidebar, on the Threads page and in the thread's own window — and holds the keyboard focus, so no keystroke can stray into the channel's composer.
- **Open again** — **🔓 Open thread**. The author reopens the thread they closed; a moderator's closure is lifted only by a moderator. The reply box is back at once.
- **Moderators** — listed in the plugin settings by username or user ID; system admins are always moderators.
- **Survives editing** — editing the root post cannot drop the mark: the server declines such an edit.
- **Localized** — English / русский, following the user's Mattermost language.

![A closed thread in the channel](docs/images/closed-thread.png)

*The first thread is closed: marked in the header, without the Reply icon.*

![The post's actions menu with Close thread](docs/images/menu-close-thread.png)

*Hover a post and open its actions menu: **Close thread** for an open thread,
**Open thread** for one you may reopen.*

![A closed thread opened in the sidebar, without its reply box](docs/images/closed-thread-reply-box.png)

*A closed thread opened in the sidebar: no reply box — the reason stands in its
place.*

## Who can do what

| | Author of the post | Moderator | Everyone else |
|---|---|---|---|
| Close a thread | own threads | any thread | — |
| Open a closed thread | the one they closed | any | — |
| Reply to a closed thread | — | — | — |
| Edit or delete existing replies | as usual | as usual | as usual |

A thread closed by a moderator stays closed for its author: only a moderator opens it. A moderator acts on any thread in a channel they can read; system admins, who can read every channel, in any channel of the server. Nobody changes a thread in a channel they cannot read: an author removed from the channel, or a moderator who is not in it, gets the answer to a post that does not exist.

## Requirements

- Mattermost **11.11.x** — the line the plugin is built and checked against,
  verified on **11.11.4**, which `min_server_version` in `plugin.json` names: an
  older server refuses the bundle rather than running code nobody tried there.
  A newer server takes it too, but no other version was exercised. Both route
  prefixes Mattermost has used for plugins are supported (see docs/api.md).
- The web app part needs a browser with CSS `:has()` (Chrome 105+, Firefox 121+,
  Safari 15.4+) to hide the Reply icon of a closed thread. Older browsers keep the
  icon; the reply is still declined on sending.

## Installation

### System Console

1. Download the latest `close-thread-<version>.tar.gz` from the [releases page](https://github.com/arxell/mattermost-plugin-close-thread/releases).
2. Open **System Console → Plugins → Plugin Management** and set **Enable Plugins** and **Enable Uploads** to `true`.
3. Click **Upload**, select the downloaded bundle.
4. Enable **Close Thread**.

### mmctl

```bash
mmctl plugin upload close-thread-<version>.tar.gz
mmctl plugin enable close-thread
```

Hard-refresh the web client afterwards (**Ctrl+F5**).

## Configuration

**System Console → Plugins → Close Thread → Moderators**: usernames or user IDs
that may close and open any thread in a channel they can read, separated by
commas, semicolons, spaces or new lines. System admins are moderators whatever
the list says. A moderator who is to moderate a private channel is added to it.

The list takes effect on the server as soon as it is saved. Clients ask for the
status when the page loads — and again, whenever a post's menu is opened, until
the server answers — so a user who was just added to the list needs to reload
the web app.

## How it works

- The lock is a record in the **props of the root post**: `thread_locked`,
  `thread_locked_by` (the ID of who closed it) and `thread_locked_at`. It travels
  with the post to every client.
- The **server** part declines every reply to a closed root post and every edit of
  the root post that would drop or change the record. Opening the thread is the
  plugin's own route, which checks who is asking.
- The **web app** part adds the menu items and the mark, hides the Reply icon,
  takes the reply box away from a closed thread while the thread is on screen,
  and declines a reply before it leaves the client — for a client that has not
  got the lock yet — with the same words the server uses.

Details and the Mattermost internals this relies on: [docs/api.md](docs/api.md).

## Development

Prerequisites: Node.js (version from `webapp/.nvmrc`, currently 24) and Go
(version from `go.mod`).

```bash
make check         # all of it: what a pull request has to pass
make check-style   # ESLint + TypeScript + go vet + gofmt + golangci-lint
make fix           # what a machine can fix: ESLint, gofmt, golangci-lint
make test          # Go unit tests + vitest + the tests of the pull request gate
make check-spec    # the specifications validate, and the pull request gate passes
make coverage        # the server part's statements (Go) and the web app's lines (vitest, v8)
make coverage-badge  # what make coverage measured, as the two coverage badges above
make dist            # build the plugin bundle (dist/*.tar.gz, four platforms)
make deploy          # upload + enable the bundle on $MM_SERVICESETTINGS_SITEURL
```

CI measures the coverage on every push to `main` and publishes the two badges
from its `coverage-badge` branch: `coverage-webapp.json` and
`coverage-server.json`, written by `scripts/coverage-badge.mjs`.

Changes reach `main` through pull requests only, and a pull request that
changes what the plugin does carries an OpenSpec change — a check in CI
refuses it otherwise. [CONTRIBUTING.md](CONTRIBUTING.md) has the flow start
to finish, [dev/](dev/) starts a local Mattermost 11.11.4 and [e2e/](e2e/)
holds the checks to run against it.

A bundle carries four server binaries and weighs about 55 MB; for a quick local
build take the one platform you need:

```bash
make dist PLATFORMS=linux-amd64
```

`webapp/src/manifest.ts` is generated from `plugin.json` and git tags —
`make apply` regenerates it and is already a dependency of every make target
above, so never edit the file by hand (and never commit it; it is gitignored).
Working inside `webapp/` directly (`npm run lint`, `npm run check-types`,
`npm test`, `npm run build`, …) requires running `node scripts/sync-manifest.mjs`
once after a fresh checkout.

Working agreements and the list of Mattermost gotchas that cost us bugs are in
[AGENTS.md](AGENTS.md).

### Specification (OpenSpec)

What the plugin must do is written down in [`openspec/`](openspec/) in the
[OpenSpec](https://github.com/Fission-AI/OpenSpec) format — requirements with
scenarios, one specification per capability:

| Capability | What it covers |
| --- | --- |
| `thread-lock` | The lock record in the root post, who closes and opens a thread and in which channel, what a closed thread declines |
| `moderators` | Who counts as a moderator |
| `post-menu-actions` | The "Close thread" / "Open thread" items |
| `closed-thread-mark` | The mark on a closed thread and the hidden Reply icon |
| `closed-thread-reply-box` | No reply box in a closed thread, the reason in its place, nothing typed reaching the channel |
| `localized-messages` | English and Russian |

A change to behavior starts as a *change* rather than an edit to a
specification:

```bash
npx -y @fission-ai/openspec@latest show thread-lock                 # read a specification
npx -y @fission-ai/openspec@latest new change <name>               # proposal, design, tasks, spec delta
npx -y @fission-ai/openspec@latest validate <name> --strict
npx -y @fission-ai/openspec@latest archive <name> -y               # folds the delta into openspec/specs/
```

Finished changes are kept in `openspec/changes/archive/` with the proposal and
the design decisions that led to them.

A pull request that changes the plugin's code has to touch `openspec/` too:
`make check-spec` says so locally, and the `openspec` check in CI refuses the
pull request otherwise. A pull request that changes no behavior is labeled
`no-spec`.

## Release process

1. Make sure `plugin.json` `version` matches the release you are about to
   tag, and the CHANGELOG entry is in place. The release job refuses a tag
   that differs from the version `plugin.json` declares, or that has no
   `## [X.Y.Z]` entry in the CHANGELOG.
2. `git tag vX.Y.Z && git push origin vX.Y.Z` — tags are created only on
   explicit request, never automatically.
3. CI builds the bundle and creates a GitHub release with the tarball
   attached. The bundle version comes from the git tag
   (`webapp/scripts/sync-manifest.mjs`).

## Limitations

- **Only new replies are declined.** Existing replies can still be edited and
  deleted in a closed thread.
- **Other clients learn on sending.** The mark, the hidden Reply icon and the
  missing reply box exist in the web app only; in the mobile app a reply to a
  closed thread is typed as usual and declined when sent, with the same
  explanation.
- **Compacted posts carry no mark.** Mattermost shows consecutive posts of one
  author as compact rows without a header, and plugins add nothing to those. A
  closed thread in such a row keeps its Reply icon in the channel until a post
  of another author separates them. The thread is closed all the same: opened,
  it has no reply box, and a reply from any client is declined on sending.
- **Only Mattermost 11.11.4 was exercised.** The plugin supports the 11.11
  line and declares 11.11.4 as its minimum: an older server refuses it rather
  than running code nobody tried there, and a newer one is neither checked nor
  promised to work.
- **A refused choice is silent on screen.** When the server declines "Close
  thread" or "Open thread" — the right was revoked, the server failed — the
  thread stays as it was and the error is in the browser console only.
- **The rich text editor was not exercised.** The reply box taken away from a
  closed thread was tried with the plain text editor only. With the rich text
  editor on, the server still declines a reply to a closed thread, but the
  reply box may stay on screen and the explanation come on sending.
- **A plugin that is not running protects nothing.** With the plugin disabled
  the server accepts replies to a closed thread and the web app shows neither
  the mark nor the menu; the lock record stays in the root post, and the thread
  is closed again once the plugin is enabled.

## Security

Found a vulnerability? Please report it privately: [SECURITY.md](SECURITY.md)
says how, and which versions get fixes. [CodeQL](https://github.com/arxell/mattermost-plugin-close-thread/security/code-scanning)
reads the server part and the web app on every change.

## License

This plugin is a derivative work:

- Build tooling, lint and test setup, scripts and documentation layout:
  [arxell/mattermost-plugin-best-reply](https://github.com/arxell/mattermost-plugin-best-reply) — MIT

See [NOTICE](NOTICE) for details. Licensed under the MIT License — see [LICENSE](LICENSE).
