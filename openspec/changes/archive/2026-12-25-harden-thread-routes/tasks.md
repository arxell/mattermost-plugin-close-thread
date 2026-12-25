# Tasks

## 1. Only someone who can read the channel

- [x] 1.1 `serveSetClosed` asks the server whether the user can read the
  channel before anything else is said of the post: 404, as for an unknown
  post, otherwise (`http.go`)
- [x] 1.2 The fake plugin API answers `HasPermissionToChannel` the way the
  server does: by membership, and for a system admin in every channel
- [x] 1.3 Unit tests: the author removed from the channel, a moderator who is
  not in it, a system admin who is not in it

## 2. Asking for the state the thread is in already

- [x] 2.1 `mayChange`: the state the thread is in already is the author's and
  a moderator's to ask — 200 and nothing saved (`thread_lock.go`)
- [x] 2.2 Unit tests: opening a thread that is open, closing one that is
  closed, another member refused in both

## 3. Verify on real servers

- [x] 3.1 `e2e/api-check.py`: a private channel, its author removed, a
  moderator outside it, an admin outside it, a thread asked to be opened
  while open
- [x] 3.2 On 11.11.4 and on 12.2.1, through the REST API and in a headless
  Chrome

## 4. Documentation

- [x] 4.1 The specification of `thread-lock`
- [x] 4.2 README, `docs/api.md`, AGENTS.md, CHANGELOG, the help text of the
  Moderators setting
