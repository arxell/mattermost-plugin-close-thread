# localized-messages Specification

## Purpose

Makes everything the plugin says to a user follow that user's Mattermost
language: English, and Russian.

## Requirements

### Requirement: Every message exists in English and Russian

The menu items, the mark and the explanation of a closed thread SHALL exist in
English and Russian alike. The language SHALL follow the Mattermost locale of
the user, and a locale the plugin has no words for SHALL fall back to English.

#### Scenario: An English-speaking user

- **WHEN** the web app of a user whose locale is English shows the plugin's
  items and messages
- **THEN** they read "🔒 Close thread", "🔓 Open thread", "Discussion closed" and
  "This thread is closed: new replies are not accepted."

#### Scenario: A Russian-speaking user

- **WHEN** the web app of a user whose locale is Russian shows them
- **THEN** they read "🔒 Закрыть обсуждение", "🔓 Открыть обсуждение" and
  "Обсуждение в этом треде закрыто: новые ответы не принимаются."

#### Scenario: A locale the plugin has no words for

- **WHEN** the user's locale is neither English nor Russian
- **THEN** the messages are shown in English

#### Scenario: No user loaded yet

- **WHEN** the web app shows a message before the current user is known
- **THEN** it is shown in the server's default client locale

### Requirement: The server's messages follow the language of the sender

The explanation the server part hands back SHALL be in the Mattermost locale of
the user whose request is declined.

#### Scenario: A declined reply

- **WHEN** a Russian-speaking user's reply to a closed thread is declined
- **THEN** the message reads "Post rejected by plugin. Обсуждение в этом треде
  закрыто: новые ответы не принимаются."

#### Scenario: A declined edit

- **WHEN** a Russian-speaking user's edit of a closed thread's root post is
  declined
- **THEN** the message is the Russian one that points to the "Open thread"
  action
