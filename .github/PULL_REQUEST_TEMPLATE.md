## What changes

<!-- One or two sentences a reviewer reads first. Link the issue, if there is one. -->

## Release note

<!-- One line, past tense, for a user: it is what goes under [Unreleased] in
     CHANGELOG.md, in this pull request. NONE when nothing changes for a user. -->
```release-note
```

## OpenSpec

<!-- A change to what the plugin does (server/*.go, webapp/src/**, plugin.json)
     comes with an OpenSpec change; the `openspec` check refuses the pull
     request otherwise. See CONTRIBUTING.md. -->

- [ ] This pull request carries an OpenSpec change under `openspec/changes/`
      or updates `openspec/specs/` — change: `<name>`
- [ ] Its tasks are checked off, and it is archived (`openspec archive <name> -y`)
      or left active on purpose
- [ ] `make check-spec` passes

Or, when nothing of what the plugin does changes:

- [ ] Labeled `no-spec` — a refactor, a test, documentation, tooling, a dependency

## Verified

- [ ] `make check` passes — style, tests, the Go modules in step, the gate
- [ ] Checked on a real Mattermost where the change touches the hooks, the
      routes or the post DOM — on 11.11.4 (`dev/` starts one; `e2e/`
      holds the checks; AGENTS.md says what else to look at)
- [ ] README, `docs/api.md` and the CHANGELOG say what changed, where a user
      would notice it
- [ ] Where the look of the plugin changed, the screenshots of the README are
      taken again (`node e2e/screenshots.mjs`)
