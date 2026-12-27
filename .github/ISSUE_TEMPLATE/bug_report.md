---
name: Bug report
about: Something does not work as expected — a thread that stays open, an edit refused, the menu or the mark missing.
title: ''
labels: bug
assignees: ''
---

**Environment**

- Mattermost Server version:
- Plugin version (System Console → Plugins → Close Thread):
- Client: web browser (which one, which version) / desktop app / mobile app:
- Rich text editor on or off (Account Settings → Advanced):
- The Moderators setting: empty, or are you listed?
- Is **Close Thread** among the active plugins in System Console → Plugins?

**What happened**

What you expected, and what happened instead.

**Steps to reproduce**

1. Open the thread '…'
2. Pick '…' in the menu of the post
3. …

**What the server said**

The exact words, where there were any: "This thread is closed: …", "Post rejected by plugin. …".

**Details that help**

- Who closed the thread — its author or a moderator — and who tried to reply or to open it.
- Whether the thread is in a private channel, and whether that person is still a member of it.
- The server log around the moment. `Unable to activate plugin` is the only trace of a bundle that never started.
- Errors in the browser console (F12 → Console).

**Screenshots**

If applicable, add screenshots.
