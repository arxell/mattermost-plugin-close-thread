# closed-thread-reply-box Specification

## Purpose

Takes the reply box away from a closed thread in the web app and puts the
reason in its place, so that nothing can be typed into a closed thread and
nothing typed ends up in the channel.

## Requirements

### Requirement: A closed thread has no reply box

While a closed thread is on screen — in the sidebar of the channel, on the
Threads page or in a window of its own — the web app part SHALL take its reply
box away, leaving no editor to type a reply into. The composer of the channel
SHALL NOT be touched.

#### Scenario: Opened in the sidebar

- **WHEN** a reader opens a closed thread in the sidebar of the channel
- **THEN** the reply box is not displayed, no other editor stands in its place,
  and the composer of the channel is as it was

#### Scenario: Opened on the Threads page

- **WHEN** the Threads page shows a closed thread, opened by a link as well as
  picked in the list
- **THEN** the reply box is not displayed

#### Scenario: Opened in a window of its own

- **WHEN** a closed thread is open in a window of its own
- **THEN** the reply box is not displayed

#### Scenario: The reply box mounts after the thread is on screen

- **WHEN** the reply box of a closed thread appears in the page after the thread
  has become the one on screen
- **THEN** it is taken away as soon as it appears

#### Scenario: An open thread keeps its reply box

- **WHEN** the thread on screen is not closed
- **THEN** its reply box is displayed as usual and nothing is rendered for it

#### Scenario: Closed while on screen

- **WHEN** the thread on screen is closed, from the menu of its root post in
  the thread view or by someone else
- **THEN** the reply box is taken away without the page being reloaded

#### Scenario: Opened while on screen

- **WHEN** the closed thread on screen is opened
- **THEN** the reply box is back without the page being reloaded, and a reply
  can be sent

#### Scenario: The thread view goes away

- **WHEN** the view of the closed thread is closed
- **THEN** nothing of the lock is left in the page

### Requirement: The reason stands in the place of the reply box

Where the reply box of a closed thread was, the web app part SHALL show the
explanation of the closed thread — the words the server uses — in the user's
language.

#### Scenario: The explanation is shown

- **WHEN** a closed thread is on screen
- **THEN** "This thread is closed: new replies are not accepted." stands in the
  place of the reply box

#### Scenario: A Russian-speaking user

- **WHEN** the locale of the user is Russian
- **THEN** the explanation stands there in Russian

### Requirement: Nothing typed reaches a closed thread or the channel

The explanation SHALL take the keyboard focus the reply box would have had and
SHALL hold the keys that type, so that nothing typed ends in the thread or in
the composer of the channel. The keys that navigate — Tab, Escape, the arrows
— and the browser's own combinations SHALL pass. A text field the user is in
SHALL be left alone, and the focus SHALL go back to the reply box when the
thread is opened.

#### Scenario: The explanation takes the focus

- **WHEN** a closed thread is opened in the sidebar and the web app would have
  given the focus to its reply box
- **THEN** the explanation has the focus instead

#### Scenario: Typing goes nowhere

- **WHEN** the user types a reply and presses Enter while a closed thread is on
  screen
- **THEN** nothing is stored in the thread, nothing is posted in the channel,
  and no composer holds the text

#### Scenario: The keys that navigate pass

- **WHEN** Tab, Escape or an arrow key is pressed while the explanation has the
  focus
- **THEN** the key reaches the web app as usual

#### Scenario: A text field the user is in is left alone

- **WHEN** the focus is in a text field of the page, other than the composer of
  the channel, as the thread on screen becomes closed
- **THEN** the focus stays in that field

#### Scenario: The focus goes back

- **WHEN** the thread on screen is opened while the explanation has the focus
- **THEN** the reply box gets the focus
