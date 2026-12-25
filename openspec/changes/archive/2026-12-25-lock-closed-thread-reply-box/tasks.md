# Tasks

## 1. Find the thread on screen

- [x] 1.1 Tell the thread on screen from the sidebar's state, else from the
  address of the page, else from the selection remembered per team
  (`getOpenThreadId`), with unit tests
- [x] 1.2 Match the address of the thread's own window as well
- [x] 1.3 Resolve the closed root from a post the thread is open at, a root or
  a reply (`findOpenClosedThread`), with unit tests

## 2. Take the reply box away

- [x] 2.1 Root component `ThreadComposerLock`, registered as a component type
  and wrapped in an error boundary
- [x] 2.2 One idempotent `look()` for every DOM and store change, keeping the
  class on the reply form; the styles take the form away
- [x] 2.3 The explanation as a portal into the container of the reply box, in
  the user's language
- [x] 2.4 Unit tests in jsdom: the box taken away, the explanation, an open
  thread untouched, a box that mounts late, a class written over, the box given
  back, a view that goes away

## 3. Keep typing out of the channel

- [x] 3.1 The explanation takes the focus as the lock engages and holds the
  keys that type (`holdTyping`)
- [x] 3.2 The focus goes back to the reply box when the thread is opened
- [x] 3.3 Unit tests: the focus taken from the channel's composer, from the
  thread view and from nowhere; a text field left alone; keys held and keys
  passed

## 4. Verify on real servers

- [x] 4.1 Through the REST API on 11.11.4, the production version: 47 checks
  of 47
- [x] 4.2 In a headless Chrome on 11.11.4 with real key events — the sidebar,
  the Threads page, the thread's own window: 30 checks of 30
- [x] 4.3 The same two suites on 12.2.1: 47 of 47 and 30 of 30
- [x] 4.4 Pack the bundle right: only the platforms built, into the directory
  `plugin.json` names

## 5. Documentation

- [x] 5.1 README: the feature, the screenshots, the limitations
- [x] 5.2 `docs/api.md`: the reply box, the addresses of the thread views, the
  focus, compacted posts
- [x] 5.3 AGENTS.md: the layout and the gotchas learned
- [x] 5.4 CHANGELOG
