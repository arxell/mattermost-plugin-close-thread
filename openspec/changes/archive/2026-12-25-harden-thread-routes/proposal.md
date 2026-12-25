# Proposal

## Why

The plugin's routes looked at the post and at who the user is to it — its
author, a moderator — and never at whether the user can read the channel the
thread is in. The author of a thread in a private channel, removed from it,
could still close and open it by its ID. So could a moderator listed in the
settings, in any private channel of the server — other people's direct
messages included — though they cannot even see the thread. The web app never
offers the items there, so only a direct call of the API reached it.

The review also found `unlock` answering 403, "only the author or a moderator
can do that", to the author of a thread that is not closed, where `lock` on a
closed thread answers 200 and changes nothing.

## What Changes

- The lock and unlock routes answer "not found" — as for a post that does not
  exist — to a user who cannot read the channel the thread is in: the author
  removed from the channel, a moderator who is not in it. System admins, who
  can read every channel, are not held back.
- Asking for the state a thread is in already — to open a thread that is not
  closed, to close one that is — changes nothing and answers 200 for the
  author and for a moderator; anyone else is refused as before.
- The help text of the Moderators setting and the README say that a moderator
  acts on any thread in a channel they can read.

## Out of Scope

- Letting a moderator act in a channel they are not in: one who is to
  moderate a private channel is added to it.
- The hooks: `MessageWillBePosted` and `MessageWillBeUpdated` run for posts
  the server admits on the user's own right.
- The web app: it offers the items on posts the user can read already.

## Capabilities

### Modified Capabilities

- `thread-lock`: who may reach a thread at all, and what asking for the state
  the thread is in already answers

## Impact

- Server part: `http.go` (`serveSetClosed`), `thread_lock.go` (`mayChange`).
- Web app: none — the menu is offered only on posts the user can read.
- `plugin.json`: the help text of the Moderators setting.
- Verified on Mattermost 11.11.4 and 12.2.1 through the REST API
  (`e2e/api-check.py`, 64 checks) and in a headless Chrome (`e2e/ui-check.mjs`,
  32 checks), both on both versions.
