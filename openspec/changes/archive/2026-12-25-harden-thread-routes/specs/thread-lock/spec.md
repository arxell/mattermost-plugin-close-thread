# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
