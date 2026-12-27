# Contributing

## The rules

- **`main` changes through pull requests only.** Work on a branch, open a pull
  request, and merge it once the checks pass and a review says so. The branch
  protection rule on `main` declines a direct push — for administrators too —
  and holds a merge back until `plugin-ci` and `openspec` are green.
- **A pull request that changes what the plugin does carries an OpenSpec
  change.** The `openspec` check refuses it otherwise. A pull request that
  changes no behavior is labeled `no-spec`.
- **Tried on a real Mattermost before it is called done.** The unit tests
  cannot stand in for a server — two of the bugs found in 0.1.0 passed every
  unit test ([AGENTS.md](AGENTS.md), "Testing against a real server").
- **A pull request carries its release note.** The `release-note` block of the
  template is the line that goes under `[Unreleased]` in the CHANGELOG, in the
  same pull request — or `NONE`, when nothing changes for a user.
- **A security problem is not an issue.** [SECURITY.md](SECURITY.md) says where
  it goes.

## Set up

Node.js (the version in `webapp/.nvmrc`) and Go (the version in `go.mod`),
then:

```bash
make check         # all of it: what a pull request has to pass
make check-style   # ESLint + TypeScript + go vet + gofmt + golangci-lint
make fix           # what a machine can fix: ESLint, gofmt, golangci-lint
make test          # Go + vitest + the tests of the pull request gate
make check-spec    # the specifications validate, and the gate passes
make dist          # dist/close-thread-<version>.tar.gz
```

## A change, start to finish

1. **Branch.** `git switch -c <kind>/<name> main`.

2. **Say what will change.** `npx -y @fission-ai/openspec@latest new change
   <name>` creates `openspec/changes/<name>/`. Fill it in: `proposal.md` (why,
   what changes, what is out of scope), `design.md` (the decisions and the
   alternatives turned down), `tasks.md`, and the delta under
   `specs/<capability>/spec.md` — what a user will be able to observe, as
   scenarios. A capability nobody has specified yet gets a `## Purpose` in its
   delta. `openspec/config.yaml` holds the context every change is written
   against.

3. **Build it**, ticking the tasks off as they are done.

4. **Check it.** `make check-style`, `make test`, `make check-spec` — and a
   real Mattermost 11.11.4: [dev/](dev/) starts one, [e2e/](e2e/) holds the
   two checks.

5. **Archive the change** once its tasks are done and it was tried on a
   server: `npx -y @fission-ai/openspec@latest archive <name> -y` folds the
   delta into `openspec/specs/`. The archive and the code land in the same
   pull request.

6. **Open the pull request.** The template asks for the name of the change,
   a release note and what was verified. The checks `plugin-ci`, `openspec`
   and `CodeQL` have to pass; the first two are required to merge.

7. **Keep the words in step.** README, `docs/api.md` and the CHANGELOG say
   what changed where a user would notice it. Where a test can read a document
   back from what it describes, one does: the README's table of capabilities,
   the counts of `e2e/README.md` and the checks `main` requires are checked by
   `scripts/docs-in-step.test.mjs`.

A specification says what the plugin must do; the code is how. Write the
requirements so that they survive a rewrite — no function names, no file
names — and keep them in English, like the rest of the repository.

### Stacked pull requests

A pull request based on another one is checked against that branch, not
against `main`: `BASE_REF=origin/<branch> make check-spec`. In CI the gate
reads the base from the pull request itself.

## When no OpenSpec change is needed

Label the pull request **`no-spec`** — for a refactor, a test, documentation,
tooling, a dependency, or a fix that brings the code in line with what the
specification already says. The label is there for every reviewer to see, and
the gate runs again as soon as it is removed.

What the gate looks at ([scripts/check-openspec.mjs](scripts/check-openspec.mjs)):

| Path | Needs an OpenSpec change |
| --- | --- |
| `server/*.go` (not `_test.go`), `webapp/src/**` (not `*.test.*`), `plugin.json` | yes |
| `openspec/changes/**`, `openspec/specs/**` | is one |
| Everything else: tests, documentation, `scripts/`, `.github/`, `dev/`, `e2e/`, dependencies | no |

`.github/dependabot.yml` asks for the label on Dependabot's pull requests.
Dependabot applies only a label that exists in the repository: create `no-spec`
once (Issues → Labels), or the pull requests go without it.

## Trying it on a real server

One stack of the official image, Mattermost 11.11.4
([dev/docker-compose.yml](dev/docker-compose.yml)):

```bash
docker compose -p mm-1114 -f dev/docker-compose.yml up -d --wait   # at http://localhost:8065
python3 dev/setup.py                                             # three accounts, a team, a channel
```

The server is one to check on: no first-visit tour, no banners and no bundled
plugins stand between the web app and a check.

Then install the bundle and run the checks — `dev/setup.py` prints the values:

```bash
make dist PLATFORMS=linux-amd64          # the server runs on linux/amd64
bash e2e/install.sh http://localhost:8065 dist/<bundle>.tar.gz
MM_CHANNEL=<channel id> MM_DEMO=<post id> python3 e2e/api-check.py    # through the REST API
MM_CHANNEL=<channel id> MM_DEMO=<post id> node e2e/ui-check.mjs shots  # in a headless Chrome, with real key events
```

[e2e/README.md](e2e/README.md) says what the two checks cover and what they
need, and how the screenshots of the README are taken afresh. What the checks
cannot see is listed in `AGENTS.md`.

## Releases

Tags are created only on explicit request, never automatically; the version
bump and the CHANGELOG entry travel in a pull request like everything else,
and the release job refuses a tag without them.
See [README](README.md), "Release process".
