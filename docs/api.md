# Mattermost internals this plugin relies on

This file is the source of truth for the Mattermost behaviors Close Thread
depends on, documented and undocumented alike. Each entry says how it was
verified: **read** in the server sources at a tag, or **tried** against a
running server (Mattermost 12.2.1, Enterprise Edition in Docker; web app in a
headless Chrome). **Re-verify this file when bumping the target server
version** — the undocumented parts can change without notice.

## Plugin routes

**Tried on 12.2.1; read at v12.2.1 and v11.11.4.**

- The server mounts a plugin's `ServeHTTP` at `/plugins/<plugin id>/…`. The
  handler gets the path without that prefix (`/me`,
  `/threads/<id>/lock`).
- `/api/v4/plugins/<plugin id>/…` — the prefix of older servers and of most
  plugin code copied around — gets the API router's 404 on 12.2.1
  (`api.context.404.app_error`, JSON). At v11.11.4, `api4/plugin.go`
  (`InitPlugin`) registers no catch-all under `/api/v4/plugins` either. The
  web app therefore tries `/plugins/<id>` first and falls back to the
  `/api/v4` prefix (webapp/src/api.ts).
- `GET /api/v4/plugins` lists plugins as `{"active": […], "inactive": […]}`.
  Upload: `POST /api/v4/plugins` (multipart `plugin`, `force=true`). Enable and
  disable: `POST /api/v4/plugins/<id>/enable`, `…/disable`.

### Who is asking (`server/channels/app/plugin_requests.go`)

**Read at v12.2.1; tried on 12.2.1.**

- Without a token the request goes to the plugin unchanged — no "session
  required" stands on the way. The plugin must refuse by itself; this one
  answers 401 when the header `Mattermost-User-Id` is missing.
- With a valid session the server **deletes** the incoming `Mattermost-User-Id`
  header and sets it itself, and only for a request that passed CSRF. The
  header cannot be forged.
- **CSRF** applies to cookie sessions on everything but GET: the token goes in
  `X-CSRF-Token` (or a `csrf` form field). `X-Requested-With: XMLHttpRequest`
  is a deprecated fallback that passes only while
  `ServiceSettings.ExperimentalStrictCSRFEnforcement` is `false` (the default).
  A request that fails CSRF is not answered with 403 — it is handed to the
  plugin as anonymous, and the plugin's 401 is what the caller sees.
- The core web client reads the token from the `MMCSRF` cookie
  (`webapp/platform/client/src/client4.ts`, `getCSRFFromCookie`) and sends it
  on every non-GET request. The plugin does the same.
- A login through `POST /api/v4/users/login` sets the session cookies
  (`MMAUTHTOKEN`, `MMUSERID`, `MMCSRF`) only when the request carries
  `X-Requested-With`; otherwise the token comes in the `Token` header alone.

## Server hooks

**Read at v12.2.1 and v11.11.4 (`server/channels/app/guarded_hooks.go`); tried on 12.2.1.**

| Hook | To pass the post along | To reject |
|---|---|---|
| `MessageWillBePosted` | return `nil, ""` — or the post itself | `nil, "<reason>"` |
| `MessageWillBeUpdated` | **return the post**, `""` — `nil` is a rejection even with an empty reason | `nil, "<reason>"` |

- A rejection reaches the client as HTTP 400 whose `id` and `message` are
  `Post rejected by plugin. <reason>`. With an empty reason that is
  `Post rejected by plugin. ` — and nothing in the server log says which plugin
  did it.
- Both hooks receive `post.ForPlugin()`: a clone with `Metadata` cleared.
  Returning that clone as the new post is what the server expects.
- `MessageWillBeUpdated` runs for every update of every post, including the
  plugin's own `API.UpdatePost`. `MessageWillBePosted` runs for every post
  created through `CreatePost` (burn-on-read posts excepted).
- The reason is shown to the user as is. The plugin picks the wording by the
  user's `locale`.

## Post editing

**Tried on 12.2.1.**

- `PUT /api/v4/posts/{id}/patch` with a `props` field replaces **all** props of
  the post; without `props` the props stay. Both forms run
  `MessageWillBeUpdated`.
- `PUT /api/v4/posts/{id}` (the whole post) runs the same hook.
- An update made by one client reaches the others over the websocket: the post
  changes in their store with no plugin involvement.
- The "patch" endpoints of the REST API take the PUT method, not PATCH:
  `PUT /api/v4/config/patch`, `PUT /api/v4/users/{id}/patch`.

## Plugin settings

**Tried on 12.2.1.**

- Settings from the `settings_schema` are stored in
  `PluginSettings.Plugins.<plugin id>.<Key>` of the config; a change saved
  through `PUT /api/v4/config/patch` reaches the plugin at once as
  `OnConfigurationChange`. There is no `/api/v4/plugins/<id>/config` route.
- `LoadPluginConfiguration` fills a struct by the **lower-cased** setting keys:
  the field for `Moderators` is tagged `json:"moderators"`.
- In the schema, the help text of a setting is `help_text`; `help` is ignored.

## Web app plugin registry

**Tried on the web app of 12.2.1 in a browser; registry sources read at 11.11.4 and 12.2.1.**

| Registry call | What happens |
|---|---|
| `registerPostDropdownMenuAction(text, action, filter)` | The item appears under the post's **"Message actions"** button, not in the "⋯" menu. That button (`id` ending in `_actions_button_<post id>`) exists only while the post is hovered. `filter(postId)` is consulted every time the menu opens. `text` is fixed at registration. |
| `registerPostHeaderComponent(Component)` | Renders inside the post header next to the author's name, in the channel and in the thread sidebar alike. Props: `{post, theme, webSocketClient}`. Must be a component type, never an element. |
| `registerMessageWillBePostedHook(hook)` | Returning `{error: {message}}` keeps the draft in the composer and shows the message in the composer's error line (`.has-error`); the post is not sent. |

- The reply icon of a post is the button whose `id` ends in
  `_commentIcon_<post id>` (localized `aria-label`). The plugin hides it with
  CSS: `.post:has(.close-thread-badge) button[id*='_commentIcon_']`, which
  needs a browser with `:has()`.
- A post in the center channel is `#post_<post id>`; its toolbar is rendered
  only while the post is hovered.

## Odds and ends for browser tests

**Tried on 12.2.1.**

- The web app's routes take names, not ids:
  `/<team name>/channels/<channel name>`, `/<team name>/pl/<post id>`.
- A browser profile the server has not seen is shown a landing page first
  ("Where would you like to view this?"); **View in Browser** continues to the
  web app.

## The record this plugin writes

Props of the root post:

| Prop | Content |
|---|---|
| `thread_locked` | the string `"true"` while the thread is closed |
| `thread_locked_by` | ID of who closed the thread |
| `thread_locked_at` | milliseconds |

Opening the thread removes all three; the other props stay.
