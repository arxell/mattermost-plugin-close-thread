# Mattermost internals this plugin relies on

This file is the source of truth for the Mattermost behaviors Close Thread
depends on, documented and undocumented alike. Each entry says how it was
verified: **read** in the sources at a tag, or **tried** against a running
server (Mattermost 11.11.4 and 12.2.1, Enterprise Edition in Docker; web app
in a headless Chrome). **Re-verify this file when bumping the target server
version** — the undocumented parts can change without notice.

## Plugin routes

**Tried on 11.11.4 and 12.2.1; read at both tags.**

- The server mounts a plugin's `ServeHTTP` at `/plugins/<plugin id>/…`. The
  handler gets the path without that prefix (`/me`,
  `/threads/<id>/lock`).
- `/api/v4/plugins/<plugin id>/…` — the prefix of older servers and of most
  plugin code copied around — gets the API router's 404 on both
  (`api.context.404.app_error`, JSON). At v11.11.4, `api4/plugin.go`
  (`InitPlugin`) registers no catch-all under `/api/v4/plugins` either. The
  web app therefore tries `/plugins/<id>` first and falls back to the
  `/api/v4` prefix (webapp/src/api.ts).
- `GET /api/v4/plugins` lists plugins as `{"active": […], "inactive": […]}`.
  Upload: `POST /api/v4/plugins` (multipart `plugin`, `force=true`). Enable and
  disable: `POST /api/v4/plugins/<id>/enable`, `…/disable`.
- A bundle is accepted, and enabling answers `{"status":"OK"}`, even when the
  plugin cannot start: the failure is only in the server log
  (`Unable to activate plugin …`). Check `GET /api/v4/plugins` for the plugin
  among `active`. The executable is looked up where `plugin.json` names it —
  `server/dist/<binary>` — so a bundle with the binary elsewhere is uploaded
  and never activates.
- The web app asks `GET /me` once when the page loads and again, each time the
  menu of a post is opened, until the server has answered; one question is in
  flight at a time (`webapp/src/api.ts`). When the menu is drawn in relation to
  that answer differs: 11.11.4 draws the menu that triggered the question
  before the answer arrives, 12.2.1 after it. Tried on both with the first
  request blocked by the browser.

### Who is asking (`server/channels/app/plugin_requests.go`)

**Read at v12.2.1; tried on 11.11.4 and 12.2.1.**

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

### The plugin API is trusted

**Tried on 11.11.4 and 12.2.1 (`e2e/api-check.py`).**

- `API.GetPost` answers for any post of the server. It asks nothing of the
  rights of the user on whose behalf the plugin calls: a plugin is trusted
  code, and the checks a REST route makes are not made here.
- `API.HasPermissionToChannel(userID, channelID, model.PermissionReadChannel)`
  is the server's own answer to who may read a channel: true for a member of
  the channel and for a system admin in every channel, false for anyone else —
  the author of a post removed from its private channel included, and a
  moderator of this plugin who is not in it.

## Server hooks

**Read at v12.2.1 and v11.11.4 (`server/channels/app/guarded_hooks.go`); tried on both.**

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

**Tried on 11.11.4 and 12.2.1.**

- `PUT /api/v4/posts/{id}/patch` with a `props` field replaces **all** props of
  the post; without `props` the props stay. Both forms run
  `MessageWillBeUpdated`.
- `PUT /api/v4/posts/{id}` (the whole post) runs the same hook.
- An update made by one client reaches the others over the websocket: the post
  changes in their store with no plugin involvement.
- An update that changes only the props leaves `edit_at` as it was: closing or
  opening a thread does not show its root post as edited (`edit_at` stays 0).
- The "patch" endpoints of the REST API take the PUT method, not PATCH:
  `PUT /api/v4/config/patch`, `PUT /api/v4/users/{id}/patch`.

## Plugin settings

**Tried on 11.11.4 and 12.2.1.**

- Settings from the `settings_schema` are stored in
  `PluginSettings.Plugins.<plugin id>.<Key>` of the config; a change saved
  through `PUT /api/v4/config/patch` reaches the plugin at once as
  `OnConfigurationChange`. There is no `/api/v4/plugins/<id>/config` route.
- `LoadPluginConfiguration` fills a struct by the **lower-cased** setting keys:
  the field for `Moderators` is tagged `json:"moderators"`.
- In the schema, the help text of a setting is `help_text`; `help` is ignored.

## Web app plugin registry

**Tried on the web app of 11.11.4 and 12.2.1 in a browser; registry sources read at both tags.**

| Registry call | What happens |
|---|---|
| `registerPostDropdownMenuAction(text, action, filter)` | The item appears under the post's **"Message actions"** button, not in the "⋯" menu. That button exists only while the post is hovered; its `id` ends in `_actions_button_<post id>` on 12.2.1, and in `_button_<post id>` on 11.11.4 (which has the other one too). On 11.11.4 the plugin's items come in a moment after the web app's own. `filter(postId)` is consulted every time the menu opens. `text` is fixed at registration. |
| `registerPostHeaderComponent(Component)` | Renders inside the post header next to the author's name, in the channel and in the thread sidebar alike. Props: `{post, theme, webSocketClient}`. Must be a component type, never an element. **Not rendered for compacted posts** — see below. |
| `registerRootComponent(Component)` | Renders at the root of the channel view, in every view of a thread too: the sidebar, the Threads page, the thread's own window. No props. Must be a component type. |
| `registerMessageWillBePostedHook(hook)` | Returning `{error: {message}}` keeps the draft in the composer and shows the message in the composer's error line (`.has-error`); the post is not sent. |

- The reply icon of a post is the button whose `id` ends in
  `_commentIcon_<post id>` (localized `aria-label`). The plugin hides it with
  CSS: `.post:has(.close-thread-badge) button[aria-label='reply' i]` and the
  same for `button[id*='_commentIcon_']` (`webapp/src/styles/close_thread.scss`),
  which needs a browser with `:has()`.
- A post in the center channel is `#post_<post id>`, the root post of a thread
  in its views `#rhsPost_<post id>`; the toolbar of a post is rendered only
  while the post is hovered.
- **Compacted posts.** A post that follows a post of the same author is drawn
  compact, without the header, and `Pluggable` for `PostHeader` is not rendered
  at all (`post_component.tsx`: `showPostHeaderBadge = showTimestamp &&
  (!isConsecutivePost || compactDisplay)`). A closed thread in such a row
  carries neither the mark nor the hidden reply icon until a post of another
  author separates them.

## The reply box of a thread

**Read at v11.11.4 and v12.2.1 (identical in both); tried on both.**

- The reply box is `textarea#reply_textbox` inside a `<form>` inside
  `div.post-create__container[data-testid=comment-create]`, in every view of a
  thread: the sidebar (`.ThreadViewer`), the Threads page
  (`#thread-pane-container`) and the thread's own window. The channel's own
  composer is a different form (`#create_post`).
- The `class` of that `<form>` belongs to the web app:
  `className={(!rootId && !fullWidthTextBox) ? 'center' : undefined}`, which is
  always `undefined` for a reply box — React never writes over it, but the
  plugin keeps its class on the form and puts it back if that changes
  (`ThreadComposerLock.tsx`).
- **What names the thread on screen:**
  - In the sidebar: `state.views.rhs` — `isSidebarOpen` and `selectedPostId`,
    the root post or a reply of the thread.
  - On the Threads page: the address alone when the page was opened by a link,
    `/<team name>/threads/<post id>`. `views.threads.selectedThreadIdInTeam`
    stays empty then: `global_threads.tsx` dispatches `setSelectedThreadId`
    with the thread it has in the store, which it may not have yet, and never
    again. The store has no `router` slice.
  - In the thread's own window: the address
    `/_popout/thread/<team name>/<post id>` (`popout_controller.tsx`). The
    window also dispatches `selectPost`, so the sidebar slice names it too.
- **The focus.** The web app gives the focus to a reply box it opens. When no
  editable has the focus, the first key typed goes to the channel's composer
  instead (a global `keydown` handling; stopping propagation in a focused
  element prevents it). A reply box merely hidden would thus invite typing into the
  channel: the reason the plugin renders in its place takes the focus and holds
  the typing keys (letters, Space, Enter, Backspace, Delete) while letting Tab,
  Escape, the arrows and the browser's combinations through.
- `GET /api/v4/posts/<id>/thread` returns `posts` as an array on 12.2.1 and as
  a map on 11.11.4.

## Odds and ends for browser tests

**Tried on 11.11.4 and 12.2.1.**

- The web app's routes take names, not ids:
  `/<team name>/channels/<channel name>`, `/<team name>/pl/<post id>`,
  `/<team name>/threads/<post id>`, `/_popout/thread/<team name>/<post id>`.
- A thread opens in the sidebar the way a reader opens it: through the
  "N replies" control under the post.
- The web app exposes its store as `window.store`.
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
