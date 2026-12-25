# Design

## Context

`serveSetClosed` reads the post with `API.GetPost`, which answers whatever the
caller's rights are: the plugin API checks nothing, the plugin is trusted. Who
the user is to the post was the only question asked.

Mattermost decides the right to read a channel with
`API.HasPermissionToChannel(userID, channelID, PermissionReadChannel)`: a
member of the channel has it, a system admin has it in every channel, nobody
else does.

## Goals / Non-Goals

**Goals:**

- Nobody changes a thread they cannot see.
- No more is said about a thread in a channel the caller cannot read than
  about a post that does not exist.
- A direct call of the API is refused where the web app offers nothing.

**Non-Goals:**

- Letting a moderator act in a channel they are not in. A moderator who is to
  moderate a private channel is added to it; an admin can do that.
- The hooks: `MessageWillBePosted` and `MessageWillBeUpdated` run for posts
  the server admits on the user's own right.

## Decisions

1. **The right to read is asked of the server, not inferred.** Channel
   membership, the system admin role, guests and read-only roles are the
   server's to decide; `HasPermissionToChannel` is its answer.
2. **404, not 403.** A user who cannot read the channel learns nothing about
   its posts: not whether the ID exists, not whether it is a root post, not
   who closed it. The answer and its words are those of an unknown post.
3. **The check comes before every other.** Before "not the root post of a
   thread", before the lookup of the user: nothing about the thread is said to
   someone who cannot see it.
4. **System admins are not special-cased.** The server grants them
   `read_channel` in every channel, and the plugin asks no second question.
5. **Asking for the state the thread is in is the author's and a moderator's
   to ask.** `lock` on a closed thread already answered 200 to them; `unlock`
   on an open thread answers the same now. Anyone else is refused as before:
   a member who is neither gets 403, the thread open or closed.
6. **One function decides.** `mayChange` holds the three cases — the state
   asked for is there already, closing, opening — next to `canClose` and
   `canOpen`.

## Alternatives considered

- **Ask nothing, trust the web app.** The menu is offered only on posts the
  user can read — but the routes take an ID, and a direct call reached any
  thread. Rejected: in this plugin the server's side is the guarantee.
- **Look the membership up in the plugin** (`GetChannelMember`). Rejected: it
  would restate a rule of the server — roles, guests, the system admin — and
  lose step with it; `HasPermissionToChannel` is the rule.
- **A special case for system admins in the plugin.** Rejected: the server
  grants them `read_channel` everywhere already; a second rule would be one
  more to keep true.
- **403 with a reason of its own.** Rejected: it would say that the post
  exists, and — after the next check — whether it is a root post. The answer
  to an unknown post says nothing.
- **Refuse `unlock` on an open thread with 409 or 422.** Rejected: `lock` on a
  closed thread already answers 200 and changes nothing; a client that asks
  twice in a row is not wrong the second time.

## Risks / Trade-offs

- **One more call to the server per request.** Lock and unlock are rare; the
  cost of `HasPermissionToChannel` is not felt.
- **A moderator loses a reach they had.** A listed moderator could close a
  thread in any channel by its ID; now they must be able to read the channel.
  The web app never offered it, and the help text says so.
- **404 can puzzle an author removed from a channel.** They are told what the
  server tells them everywhere else: the post is not there for them.
