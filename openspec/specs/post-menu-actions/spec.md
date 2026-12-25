# post-menu-actions Specification

## Purpose

Offers closing and opening a thread from the menu of its root post, to those
who may, and keeps what is on screen in step with the server.

## Requirements

### Requirement: The menu of a thread's root post offers closing or opening it

The web app part SHALL add two items to the actions menu of a post: "🔒 Close
thread" and "🔓 Open thread". Each SHALL be offered only for the root post of a
thread in the state it changes: closing for an open thread, opening for a closed
one.

#### Scenario: The author's open thread

- **WHEN** the author opens the actions menu of their open thread's root post
- **THEN** the menu offers "🔒 Close thread" and does not offer "🔓 Open thread"

#### Scenario: The author's closed thread

- **WHEN** the author opens the actions menu of the thread they closed
- **THEN** the menu offers "🔓 Open thread" and does not offer "🔒 Close thread"

#### Scenario: Not on a reply

- **WHEN** the actions menu is opened on a reply, on a deleted post or on a post
  that is not loaded
- **THEN** neither item is offered

### Requirement: The items follow who may act

The web app part SHALL offer an item only to a user the server would let do it:
closing to the author of the thread and to moderators, opening to moderators
and to the author when they closed the thread themselves.

#### Scenario: Another author's thread

- **WHEN** a member who is not a moderator opens the menu of another author's
  thread
- **THEN** neither item is offered, open or closed

#### Scenario: A thread a moderator closed

- **WHEN** the author opens the menu of their thread that a moderator closed
- **THEN** "🔓 Open thread" is not offered to them

#### Scenario: A moderator on another author's thread

- **WHEN** a moderator opens the menu of another author's open thread, and then
  of a closed one
- **THEN** the first offers "🔒 Close thread" and the second "🔓 Open thread"

### Requirement: Choosing an item changes the thread at once

Choosing an item SHALL ask the server to close or open the thread, and what is
on screen SHALL follow the thread as the server now has it, with no page being
reloaded.

#### Scenario: Closing

- **WHEN** the author chooses "🔒 Close thread" on their open thread
- **THEN** the server holds the record of the closed thread and the thread shows
  the mark of a closed thread

#### Scenario: Opening

- **WHEN** the author chooses "🔓 Open thread" on the thread they closed
- **THEN** the record is gone from the server and the mark is gone

#### Scenario: From the menu inside the thread view

- **WHEN** the menu is opened on the root post inside the view of the thread
- **THEN** it offers the same items as the post in the channel, and choosing one
  changes the thread the same way

#### Scenario: The server does not answer

- **WHEN** the server answers a choice with an error
- **THEN** the thread is left as it was and nothing else happens on screen
