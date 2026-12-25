# thread-lock Specification

## Purpose

Keeps a discussion thread closed once its author or a moderator closes it: what
the lock is, who may close or open a thread, and how new replies and the edits
that would undo it are declined.

## Requirements

### Requirement: The lock is a record in the root post

Closing a thread SHALL write `thread_locked` (the string `true`),
`thread_locked_by` (the ID of who closed it) and `thread_locked_at`
(milliseconds) into the props of the thread's root post, and nothing else SHALL
store the lock. Opening the thread SHALL remove exactly these three props and
leave every other prop as it was.

#### Scenario: Closing records who and when

- **WHEN** the author closes their thread
- **THEN** the root post carries `thread_locked` equal to `true`,
  `thread_locked_by` equal to the author's ID and `thread_locked_at` with the
  time of closing

#### Scenario: Opening keeps the other props

- **WHEN** a closed thread that has other props is opened
- **THEN** the three lock props are gone and the other props are as they were

#### Scenario: Only the string "true" means closed

- **WHEN** the props of a post hold `thread_locked` as a boolean, as the string
  `false`, or do not hold it at all
- **THEN** the thread is treated as open

### Requirement: Only the root post of a thread is closed or opened

The plugin SHALL close and open a thread by its root post only. A reply, a
deleted post or a system message SHALL NOT be closed or opened.

#### Scenario: A reply is not a thread root

- **WHEN** a user asks to close a reply of a thread
- **THEN** the request is refused with "not the root post of a thread"

#### Scenario: An unknown post

- **WHEN** a user asks to close a post that does not exist
- **THEN** the request is answered as not found

#### Scenario: A malformed post ID

- **WHEN** the lock or the unlock route is called with an ID that is not a post
  ID
- **THEN** the route is not matched and the server answers 404

### Requirement: The author closes their own thread, a moderator any thread

The plugin SHALL let the author of a thread close it and SHALL let a moderator
close any thread. Nobody else SHALL be able to close a thread. Asking to close
a thread that is closed already SHALL change nothing — not the record of the
closure — and SHALL answer 200 to the author and to a moderator.

#### Scenario: The author closes the thread

- **WHEN** the author asks to close their open thread
- **THEN** the thread is closed and the plugin answers 200 with the ID of the
  root post and `closed: true`

#### Scenario: A moderator closes another author's thread

- **WHEN** a moderator asks to close a thread of another author
- **THEN** the thread is closed and the record names the moderator as the one
  who closed it

#### Scenario: Another member cannot close a thread

- **WHEN** a member who is neither the author nor a moderator asks to close a
  thread
- **THEN** the request is refused with 403 "only the author or a moderator can
  do that" and the thread is as it was

#### Scenario: Closing a thread that is closed

- **WHEN** the author or a moderator asks to close a thread that is closed
  already
- **THEN** the plugin answers 200 with a true `closed`, nothing is saved and
  the record still names who closed the thread

### Requirement: A closed thread is opened by a moderator, or by the author who closed it

The plugin SHALL let a moderator open any closed thread and SHALL let the author
open their thread only when they closed it themselves. The author SHALL NOT be
able to open a thread that a moderator closed. Asking to open a thread that is
not closed SHALL change nothing and SHALL answer 200 with a false `closed` to
the author and to a moderator; anyone else SHALL be refused with 403.

#### Scenario: The author opens the thread they closed

- **WHEN** the author asks to open the thread they closed
- **THEN** the thread is open again and the plugin answers 200 with a false
  `closed`

#### Scenario: The author cannot open a moderator's closure

- **WHEN** the author asks to open their thread that a moderator closed
- **THEN** the request is refused with 403 and the thread stays closed

#### Scenario: A moderator opens a thread someone else closed

- **WHEN** a moderator asks to open a thread closed by someone else
- **THEN** the thread is open again

#### Scenario: Another member cannot open a thread

- **WHEN** a member who is not a moderator asks to open a thread they did not
  close
- **THEN** the request is refused with 403 and the thread stays closed

#### Scenario: Opening a thread that is open

- **WHEN** the author of a thread that is not closed, or a moderator, asks to
  open it
- **THEN** the plugin answers 200 with a false `closed` and nothing is saved

#### Scenario: Another member on a thread that is open

- **WHEN** a member who is neither the author nor a moderator asks to open a
  thread that is not closed
- **THEN** the request is refused with 403

### Requirement: A closed thread accepts no new reply from anyone

The server part SHALL decline every new reply to a closed thread, whoever sends
it and whatever client it comes from, with the explanation of the closed
thread. The author of the thread and system admins SHALL NOT be excepted.

#### Scenario: A member's reply

- **WHEN** a member creates a reply to a closed thread
- **THEN** the server answers 400 with "Post rejected by plugin. " followed by
  the explanation of the closed thread

#### Scenario: The author's own reply

- **WHEN** the author of the thread creates a reply to it after closing it
- **THEN** the reply is declined the same way

#### Scenario: A system admin's reply

- **WHEN** a system admin creates a reply to a closed thread
- **THEN** the reply is declined the same way

#### Scenario: Nothing of a declined reply is stored

- **WHEN** a reply to a closed thread is declined
- **THEN** the thread holds exactly the posts it held before

#### Scenario: A reply to an open thread

- **WHEN** a reply to a thread that is not closed, or a post that is not a
  reply, is created
- **THEN** the server part lets it through untouched

### Requirement: Closing stops new replies only

The replies a thread had when it was closed SHALL stay editable and deletable as
before.

#### Scenario: An existing reply is edited

- **WHEN** the author of a reply edits it in a closed thread
- **THEN** the edit goes through

#### Scenario: Replies are accepted again

- **WHEN** a closed thread is opened
- **THEN** a new reply to it is accepted

### Requirement: The lock survives editing

The server part SHALL decline every edit of a closed thread's root post whose
props do not carry the very record the post has: present, with the same author
of the closure and the same time. Every edit that leaves the record as it is
SHALL go through.

#### Scenario: An edit that drops the lock

- **WHEN** the root post of a closed thread is edited with props that lack the
  record
- **THEN** the edit is declined with 400 and the message pointing to the "Open
  thread" action

#### Scenario: An edit that changes the record

- **WHEN** the root post of a closed thread is edited with a record whose
  author of the closure or time differs from the stored one
- **THEN** the edit is declined the same way and the record is unchanged

#### Scenario: An edit that leaves the props alone

- **WHEN** the root post of a closed thread is edited without touching its
  props
- **THEN** the edit goes through and the record is still there

#### Scenario: An edit that carries the record unchanged

- **WHEN** the root post of a closed thread is edited with its props as they
  are
- **THEN** the edit goes through

#### Scenario: An ordinary edit of any other post

- **WHEN** a post of a thread that is not closed is edited, or a reply is
  edited
- **THEN** the edit goes through: the server part hands the post back to the
  server

### Requirement: Only an identified user closes or opens a thread

The plugin's routes SHALL answer 401 to a request that carries no identified
user. Who the user is SHALL be decided by the server, never by the request.

#### Scenario: A request without credentials

- **WHEN** the lock route is called with no credentials
- **THEN** the plugin answers 401 and the thread is unchanged

#### Scenario: A browser session without a CSRF token

- **WHEN** a browser session calls the lock route without the CSRF token
- **THEN** the server hands the request over as anonymous, the plugin answers
  401 and the thread is unchanged

#### Scenario: A browser session with its CSRF token

- **WHEN** a browser session calls the lock route with the CSRF token of the
  session
- **THEN** the thread is closed as if the token of the session had been sent

### Requirement: The web app stops a reply it can still accept

For a reply to a closed thread that the web app still lets a user send — a
draft written where the reply box is not taken away — the web app part SHALL
stop the reply before it leaves the client and show the same explanation the
server uses.

#### Scenario: A draft sent to a closed thread

- **WHEN** a reply to a closed thread is submitted from the web app
- **THEN** it is not sent, the draft stays in the composer and the explanation
  of the closed thread is shown under it

### Requirement: A thread is closed or opened only by someone who can read its channel

The plugin SHALL answer a lock or unlock request as not found — as a request
for a post that does not exist — when the user cannot read the channel the
thread is in, whoever they are to the thread: its author, or a moderator. The
thread SHALL be unchanged. A system admin, who can read every channel, SHALL
NOT be held back. A user who can read the channel and is neither the author
nor a moderator SHALL be refused with 403 as before.

#### Scenario: The author, removed from the channel

- **WHEN** the author of a thread in a private channel is removed from the
  channel and asks to close the thread, or to open the one they closed
- **THEN** the request is answered as not found and the thread is as it was

#### Scenario: A moderator who is not in the channel

- **WHEN** a moderator listed in the setting, who is not a member of the
  private channel a thread is in, asks to close the thread
- **THEN** the request is answered as not found and the thread is unchanged

#### Scenario: A system admin who is not in the channel

- **WHEN** a system admin who is not a member of the channel asks to close a
  thread in it
- **THEN** the thread is closed, as it would be in a channel they are in

#### Scenario: A member who may do nothing

- **WHEN** a member of the channel who is neither the author nor a moderator
  asks to close the thread
- **THEN** the request is refused with 403 "only the author or a moderator can
  do that"
