# Close Thread — Mattermost Plugin

<div align="center">

[![CI](https://github.com/arxell/mattermost-plugin-close-thread/actions/workflows/ci.yml/badge.svg)](https://github.com/arxell/mattermost-plugin-close-thread/actions/workflows/ci.yml)
[![Download Latest Release](https://img.shields.io/badge/Download-Latest%20Release-blue)](https://github.com/arxell/mattermost-plugin-close-thread/releases/latest)

**Close the discussion in a thread. The server declines new replies, whichever client they come from.**

</div>

## Features

- **Close from the post menu** — hover a post, open its "Message actions" menu and pick **🔒 Close thread**. The thread then carries a **🔒 Discussion closed** mark in the post header and loses its Reply icon.
- **Enforced by the server** — a reply to a closed thread is declined with an explanation, whether it comes from the web app, the mobile app, a bot or a raw REST call. The author is no exception.
- **Open again** — **🔓 Open thread**. The author reopens the thread they closed; a moderator's closure is lifted only by a moderator.
- **Moderators** — listed in the plugin settings by username or user ID; system admins are always moderators.
- **Survives editing** — editing the root post cannot drop the mark: the server declines such an edit.
- **Localized** — English / русский, following the user's Mattermost language.

![A closed thread in the channel](docs/images/closed-thread.png)

*The first thread is closed: marked in the header, without the Reply icon.*

![The post's actions menu with Close thread](docs/images/menu-close-thread.png)

*Hover a post and open its actions menu: **Close thread** for an open thread,
**Open thread** for one you may reopen.*

## Who can do what

| | Author of the post | Moderator | Everyone else |
|---|---|---|---|
| Close a thread | own threads | any thread | — |
| Open a closed thread | the one they closed | any | — |
| Reply to a closed thread | — | — | — |
| Edit or delete existing replies | as usual | as usual | as usual |

A thread closed by a moderator stays closed for its author: only a moderator opens it.

## Requirements

- Mattermost **9.0+** (declared in `plugin.json`). Verified on **12.2.1**; the
  hooks behave the same in the 11.11.4 sources, and both route prefixes that
  Mattermost has used for plugins are supported (see docs/api.md).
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
that may close and open any thread, separated by commas or new lines. System
admins are moderators whatever the list says.

The list takes effect on the server as soon as it is saved. Clients ask for the
status when the page loads, so a user who was just added to the list needs to
reload the web app.

## How it works

- The lock is a record in the **props of the root post**: `thread_locked`,
  `thread_locked_by` (the ID of who closed it) and `thread_locked_at`. It travels
  with the post to every client.
- The **server** part declines every reply to a closed root post and every edit of
  the root post that would drop or change the record. Opening the thread is the
  plugin's own route, which checks who is asking.
- The **web app** part adds the menu items and the mark, and declines a reply
  before it leaves the client, with the same words the server uses.

Details and the Mattermost internals this relies on: [docs/api.md](docs/api.md).

## Development

Prerequisites: Node.js (version from `webapp/.nvmrc`, currently 24) and Go
(version from `go.mod`).

```bash
make check-style   # ESLint + TypeScript type check + go vet + gofmt
make test          # Go unit tests + vitest
make coverage      # vitest with v8 coverage report
make dist          # build the plugin bundle (dist/*.tar.gz, four platforms)
make deploy        # upload + enable the bundle on $MM_SERVICESETTINGS_SITEURL
```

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

## Release process

1. Make sure `plugin.json` `version` matches the release you are about to
   tag, and the CHANGELOG entry is in place.
2. `git tag vX.Y.Z && git push origin vX.Y.Z` — tags are created only on
   explicit request, never automatically.
3. CI builds the bundle and creates a GitHub release with the tarball
   attached. The bundle version comes from the git tag
   (`webapp/scripts/sync-manifest.mjs`).

## Limitations

- **Only new replies are declined.** Existing replies can still be edited and
  deleted in a closed thread.
- **Other clients learn on sending.** The mark and the hidden Reply icon exist in
  the web app only; in the mobile app a reply to a closed thread is typed as usual
  and declined when sent, with the same explanation.
- **The thread composer stays open** in the web app's thread sidebar; the
  explanation appears under the composer on sending.

  ![A reply declined in the thread sidebar](docs/images/reply-declined.png)
- **Verified on 12.2.1 only.** The plugin declares Mattermost 9.0+ and is built
  with the SDK of 11.11; other versions were not exercised.

## License

This plugin is a derivative work:

- Build tooling, lint and test setup, scripts and documentation layout:
  [arxell/mattermost-plugin-best-reply](https://github.com/arxell/mattermost-plugin-best-reply) — MIT

See [NOTICE](NOTICE) for details. Licensed under the MIT License — see [LICENSE](LICENSE).
