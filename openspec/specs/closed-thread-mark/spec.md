# closed-thread-mark Specification

## Purpose

Shows in the channel that a thread is closed: a mark next to the author of its
root post, and no reply icon inviting an answer.

## Requirements

### Requirement: A closed thread carries a mark

The web app part SHALL show "🔒 Discussion closed" in the header of the root
post of a closed thread, in the channel and in the thread view, with the
explanation of the closed thread on hover. An open thread SHALL carry no mark.

#### Scenario: A closed thread

- **WHEN** the channel shows the root post of a closed thread
- **THEN** its header carries "🔒 Discussion closed", and hovering the mark
  shows "The discussion in this thread is closed: new replies are not accepted."

#### Scenario: An open thread

- **WHEN** the channel shows the root post of a thread that is not closed
- **THEN** its header carries no mark

#### Scenario: Closed and opened while the page is open

- **WHEN** the thread is closed or opened while its post is on screen
- **THEN** the mark appears or disappears without the page being reloaded

#### Scenario: A post drawn compact

- **WHEN** the root post of a closed thread follows a post of the same author,
  so that Mattermost draws it compact, without a header
- **THEN** no mark is shown for it; the thread is closed all the same

### Requirement: A closed thread shows no reply icon

The reply icon in the toolbar of a closed thread's root post SHALL NOT be shown;
the thread stays readable through its reply count. Opening the thread SHALL
bring the icon back.

#### Scenario: A closed thread

- **WHEN** the toolbar of a closed thread's root post is shown
- **THEN** it holds no reply icon

#### Scenario: The thread is opened

- **WHEN** the thread is opened while its post is on screen
- **THEN** the reply icon is back

#### Scenario: A browser without `:has()`

- **WHEN** the web app runs in a browser whose CSS has no `:has()`
- **THEN** the reply icon stays visible; a reply is still declined when sent
