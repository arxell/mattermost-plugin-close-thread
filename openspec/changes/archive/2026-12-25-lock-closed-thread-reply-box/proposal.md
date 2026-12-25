# Proposal

## Why

A closed thread in the web app still offered its reply box. A reply was typed
in full, and only on sending did the composer show that the thread is closed.
The request was to make typing impossible in the first place, with the reason in
plain sight.

Hiding the reply box alone does not do: Mattermost gives the focus to a reply
box it opens, and when no editable has the focus it sends the first key typed to
the composer of the channel. With the reply box merely hidden, an attempt to
answer a closed thread turned into a message posted to the channel by accident.
The thread has to have nothing to type into, and what is typed has to go
nowhere.

## What Changes

- A closed thread on screen has no reply box in the web app: in the sidebar of
  the channel, on the Threads page and in the thread's own window. The
  explanation of the closed thread stands in its place.
- The explanation takes the keyboard focus the reply box would have had and
  holds the keys that type, so nothing typed ends in the thread or in the
  channel. The focus goes back to the reply box when the thread is opened.
- The thread on screen is found by the sidebar's state, by the address of the
  page and by the selection remembered per team, in that order.
- The server part is not touched: its decline of new replies remains the
  guarantee, and the web app's own decline before sending remains for a draft
  written where the reply box is not taken away.

Out of scope: other clients (the mobile app types a reply as usual and is
declined on sending); the mark on posts Mattermost draws compact; the rich text
editor, which was not exercised.

## Capabilities

### New Capabilities

- `closed-thread-reply-box`: the reply box of a closed thread taken away in the
  web app, the reason in its place, and nothing typed reaching the thread or
  the channel

### Modified Capabilities

None. The server part, the menu items and the mark are as they were.

## Impact

- Web app: `src/components/ThreadComposerLock.tsx` (new, registered as a root
  component in `src/index.tsx`), `src/utils/threadLock.ts` (which thread is on
  screen), `src/styles/close_thread.scss` (the form taken away, the reason).
- Server part: none.
- Verified with one bundle on Mattermost 11.11.4, the production version, and
  on 12.2.1: through the REST API and in a headless Chrome with real key events.
- Documentation: README, `docs/api.md` (the reply box, the addresses of the
  thread views, the focus), AGENTS.md.
