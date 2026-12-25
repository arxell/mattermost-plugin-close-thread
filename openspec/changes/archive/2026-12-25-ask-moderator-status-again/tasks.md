# Tasks

## 1. The web app asks again

- [x] 1.1 `loadModeratorStatus` can be asked again: a lost or declined question
  is no answer, and one question is in flight at a time (`api.ts`)
- [x] 1.2 The menu's filter asks again while nobody has answered (`index.tsx`)
- [x] 1.3 Unit tests: asked once while the answer stands; asked again after a
  lost question and after an error status; the menu offers a moderator their
  item after a later answer

## 2. Verify on real servers

- [x] 2.1 On 11.11.4: through the REST API 47 of 47; in a headless Chrome with
  the first question blocked, "Close thread" is offered on another author's
  post once the server answers a later question — 32 of 32
- [x] 2.2 On 12.2.1: the same, 47 of 47 and 32 of 32

## 3. Documentation

- [x] 3.1 The specification of `moderators`: the separators as the code reads
  them
- [x] 3.2 README, `docs/api.md`, CHANGELOG
