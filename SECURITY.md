# Security policy

## Supported versions

Close Thread supports Mattermost **11.11.x** and is verified on 11.11.4.
Security fixes are made in the latest release only.

| Version | Supported |
| --- | --- |
| latest release | ✅ |
| older releases | ❌ |

## Reporting a vulnerability

Please do not open a public issue about a security problem. Use GitHub's
private reporting instead: the **Security** tab of the repository →
**Report a vulnerability**. If it is not there, say so in an issue with no
details, and a way to write to you privately will be found.

A report that names the plugin version, the Mattermost version and the steps
to see the problem is answered first.

## What counts here

The plugin declines posts and edits on the server, and its routes take the ID
of a post from any logged-in user. A security problem is anything that lets a
user:

- close or open a thread in a channel they cannot read;
- open a thread a moderator closed, without being a moderator;
- remove or change the lock of a closed thread by editing the post;
- make the server refuse an edit or a post that it should accept.
