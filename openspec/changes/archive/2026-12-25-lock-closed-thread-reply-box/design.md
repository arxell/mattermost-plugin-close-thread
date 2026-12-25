# Design

## Context

Mattermost offers no way for a plugin to disable the composer of a thread. What
it has is a root component (`registerRootComponent`), which renders in every
view of a thread — the sidebar, the Threads page, the thread's own window — on
11.11.4 and 12.2.1 alike.

- The reply box is the same in both versions: `textarea#reply_textbox` inside a
  `<form>` inside `div.post-create__container`. The `class` of that form is the
  web app's own; for a reply box it is always `undefined`, which React never
  writes over.
- What names the thread on screen differs by view. The sidebar knows it
  (`views.rhs`). The Threads page, opened by a link, knows it only by its
  address (`/<team>/threads/<post id>`): the selection it keeps per team stays
  empty, and the store has no router slice. The thread's own window names it in
  its address too (`/_popout/thread/<team>/<post id>`).
- The focus: the web app gives it to a reply box it opens, and when no editable
  has it, the first key typed goes to the composer of the channel.

## Goals / Non-Goals

**Goals:**

- Nothing can be typed into a closed thread, in every view of a thread.
- Nothing typed ends in the channel by accident.
- The reply box follows the thread at once, in both directions, with no page
  reload: a thread closed or opened under the reader's eyes.
- The server's decline stays the guarantee: if the web app's internals change
  and the lock stops engaging, the thread is still closed.

**Non-Goals:**

- Other clients. The mobile app types a reply as usual and is declined on
  sending.
- The mark on posts Mattermost draws compact, which have no header.
- The rich text editor, which was not exercised.

## Decisions

1. **The form is taken away, not made read-only.** A hidden form cannot be
   focused, whatever editor it holds. A read-only reply box would keep the box
   on screen, depend on the editor being a plain textarea, and still hand Enter
   to the web app's handlers.
2. **A root component watches the DOM, the store and the address.** None of the
   three is enough alone: a thread view mounts after the store has changed; a
   thread is closed and opened with no DOM change; on the Threads page the
   thread is named by the address alone. One idempotent `look()` runs on every
   DOM change and every store change and keeps the class on the form, putting
   it back should the web app write over it. A walk up React's fiber tree to
   the composer's `rootId` was rejected: it rests on React's internals, and
   still needs the same triggers.
3. **The explanation takes the focus and holds the typing keys.** Leaving the
   focus alone was tried first and rejected on evidence: with the box hidden,
   real key events landed in the composer of the channel, and Enter posted to
   the channel. The explanation is focusable, takes the focus as the lock
   engages, and stops the keys that type — letters, Space, Enter, Backspace,
   Delete — while Tab, Escape, the arrows and the browser's combinations pass.
4. **When to take the focus: only as the lock engages**, and only from the reply
   box, from nowhere, or from the thread view the lock is put on. A text field
   the user is in is left alone, so a thread closed by someone else does not
   pull the keyboard out from under a message being written.
5. **The focus goes back to the reply box on unlock**, when the explanation held
   it: the reader was there to answer.
6. **The explanation is a portal into the reply box's container**, so it stands
   exactly where the box was, in every view.

## Risks / Trade-offs

- **Undocumented internals.** The id of the reply box, the form above it, the
  slices of the store and the formats of the addresses can change between
  Mattermost versions. A change leaves the reply box as the web app makes it:
  the client-side decline and the server's decline still stand. `docs/api.md`
  records each fact with how it was verified, to be re-verified when the
  target version changes.
- **A global listener.** `look()` runs on every DOM change and every store
  change for as long as the web app is open. It stops at one `getElementById`
  when no thread is on screen; it is still code that runs all the time.
- **Compacted posts keep their reply icon.** A closed thread drawn compact in
  the channel looks open until it is opened.
- **The focus moves by itself** to the explanation where the web app would have
  moved it to the reply box. Screen readers get the reason read out; keyboard
  users see the focus ring on it.
- **Web app's class on the form.** React manages that attribute; the lock
  depends on it being left alone for a reply box, and puts the class back
  otherwise.
