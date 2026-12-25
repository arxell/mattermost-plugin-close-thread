# Design

## Context

The web app learns the prefix of the plugin routes and whether the user is a
moderator from one request, `GET /me`, sent when the page loads. Its answer
serves every later call. A `Response` body can be read once, and the discovery
of the prefix starts over only when the server could not be reached at all.

Whether an item is offered is decided by the filter the web app calls every
time the menu of a post opens. Until the server has answered, the user is
nobody's moderator.

## Goals / Non-Goals

**Goals:**

- A question that was lost or declined costs no one their items beyond the
  moment it takes to ask again.
- No polling: nothing asks the server on a timer.
- No storm: however many ask, one question is in flight.

**Non-Goals:**

- Telling the user why a request failed. A choice of a menu item that the
  server declines is a separate matter.
- Learning of a change of the Moderators setting while the page is open: the
  web app asks again only while nobody has answered.

## Decisions

1. **The menu's filter asks again.** It already runs every time a menu opens
   and already knows whether the user is a moderator; asking there bounds the
   requests by what the user does. A timer would poll for as long as the
   server is down.
2. **A question that was not answered is no answer.** A rejected promise or an
   error status leaves the status unknown (`status = null`), so the next
   opening asks again. A question in flight is shared: the web app calls the
   filter for each of its two items.
3. **The answer that found the prefix is read once.** The first question
   reuses it; the questions after it go to the prefix already known, without
   probing the other prefix again.

## Risks / Trade-offs

- **A server that never answers is asked once per opening of a menu.** At most
  one request while a menu is open, and only for as long as it stays
  unanswered.
- **The menu that triggered the question may be drawn before the answer.** On
  11.11.4 it is; on 12.2.1 it is drawn after it. The item is there the next
  time the menu opens, with no page being reloaded.
