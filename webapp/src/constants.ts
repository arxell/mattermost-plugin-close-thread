import manifest from './manifest';

// Props of the root post that keep a thread closed. The server side owns
// them; the web app only reads them (docs/api.md).
export const CLOSED_PROP = 'thread_locked';
export const CLOSED_BY_PROP = 'thread_locked_by';

// The prefixes Mattermost has mounted plugin routes under. Current servers
// answer /plugins/<id> only; the /api/v4 prefix is kept for older ones. Which
// one the server answers is learned from GET /me (see api.ts).
export const ROUTE_PREFIXES = [`/plugins/${manifest.id}`, `/api/v4/plugins/${manifest.id}`];

// Mattermost's own client sends this header on every request; older servers
// take it as proof that the call is the app's own.
export const HEADER_REQUESTED_WITH = 'X-Requested-With';

// ...and this one, with the session's token, on every request that changes
// something: with strict CSRF enforcement on, a POST without it is anonymous.
export const HEADER_CSRF_TOKEN = 'X-CSRF-Token';

// The cookie the token is read from, the way the core client does it.
export const CSRF_COOKIE = 'MMCSRF';
