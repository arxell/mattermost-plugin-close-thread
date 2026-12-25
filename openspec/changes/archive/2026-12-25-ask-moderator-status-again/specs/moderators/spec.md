# Spec Delta

## MODIFIED Requirements

### Requirement: The Moderators setting lists moderators by username or user ID

The setting SHALL accept usernames and user IDs, separated by commas, semicolons,
spaces or new lines. A username SHALL match regardless of case.

#### Scenario: A listed username

- **WHEN** the setting names a user by username
- **THEN** that user is a moderator and a user who is not named is not

#### Scenario: A listed user ID

- **WHEN** the setting names a user by ID
- **THEN** that user is a moderator

#### Scenario: Regardless of case and spacing

- **WHEN** the setting names a user as `ILYA` or with spaces around the name
- **THEN** the user is a moderator just the same

### Requirement: The web app is told who is a moderator

The plugin SHALL tell the web app whether the current user is a moderator. The
web app part SHALL ask when the page loads, and SHALL ask again each time the
menu of a post is opened until the server has answered: a question that was
lost or answered with an error is no answer.

#### Scenario: A moderator asks

- **WHEN** a moderator's web app asks whether the user is a moderator
- **THEN** the plugin answers 200 with `{"moderator": true}`

#### Scenario: Someone who is not a moderator asks

- **WHEN** the web app of a user who is neither a system admin nor listed asks
- **THEN** the plugin answers 200 with `{"moderator": false}`

#### Scenario: Asked without a session

- **WHEN** the question is asked with no credentials
- **THEN** the plugin answers 401

#### Scenario: Before the server has answered

- **WHEN** the menu of a post is opened before the server has said whether the
  user is a moderator
- **THEN** the user is treated as no moderator

#### Scenario: The question was lost

- **WHEN** the question asked when the page loads never reaches the server, or
  the server answers it with an error
- **THEN** it is asked again the next time the menu of a post is opened, and a
  moderator is offered what a moderator gets as soon as the server answers,
  with no page being reloaded

#### Scenario: A user added to the list

- **WHEN** a user is added to the setting while their web app is open
- **THEN** they are a moderator for the server at once, and their web app offers
  them what a moderator gets after it is reloaded
