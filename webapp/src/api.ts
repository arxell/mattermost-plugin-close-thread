import {CSRF_COOKIE, HEADER_CSRF_TOKEN, HEADER_REQUESTED_WITH, ROUTE_PREFIXES} from './constants';

// Routes of the server part (docs/api.md).
export type ThreadState = {
    post_id: string;
    closed: boolean;
};

type MeResponse = {
    moderator: boolean;
};

type Route = {
    prefix: string;
    me: Response;
};

const ME_ROUTE = '/me';
const HTTP_NOT_FOUND = 404;

// The CSRF token of the browser session, read as the core client reads it.
function csrfToken(): string {
    const wanted = `${CSRF_COOKIE}=`;
    const entry = document.cookie.
        split(';').
        map((cookie) => cookie.trim()).
        find((cookie) => cookie.startsWith(wanted));

    return entry ? entry.slice(wanted.length) : '';
}

function requestHeaders(method: string): Record<string, string> {
    const headers: Record<string, string> = {[HEADER_REQUESTED_WITH]: 'XMLHttpRequest'};

    // A GET changes nothing and needs no token.
    if (method !== 'GET') {
        const token = csrfToken();
        if (token) {
            headers[HEADER_CSRF_TOKEN] = token;
        }
    }

    return headers;
}

function send(url: string, init: RequestInit = {}): Promise<Response> {
    return fetch(url, {
        ...init,
        credentials: 'same-origin',
        headers: requestHeaders(init.method ?? 'GET'),
    });
}

// The first call is GET /me, which also tells which prefix the server mounts:
// the plugin answers /me in every case, with a session or without, so a 404
// can only be the server's router declining the prefix. Its answer serves
// every later call.
let route: Promise<Route> | null = null;

function findRoute(): Promise<Route> {
    if (!route) {
        route = askPrefix(0).catch((error: unknown) => {
            // Not the server's answer but a failure to reach it: ask again next time.
            route = null;
            throw error;
        });
    }

    return route;
}

async function askPrefix(index: number): Promise<Route> {
    const prefix = ROUTE_PREFIXES[index];
    const me = await send(`${prefix}${ME_ROUTE}`);

    if (me.status !== HTTP_NOT_FOUND || index === ROUTE_PREFIXES.length - 1) {
        return {prefix, me};
    }

    return askPrefix(index + 1);
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const {prefix} = await findRoute();
    const response = await send(`${prefix}${path}`, init);

    if (!response.ok) {
        throw new Error(`${path}: HTTP ${response.status}`);
    }

    return response.json() as Promise<T>;
}

// Closes or opens the thread under the root post. The server checks who may
// do that, saves the record and tells every client with the post update.
export function setThreadClosed(rootId: string, closed: boolean): Promise<ThreadState> {
    return call<ThreadState>(`/threads/${rootId}/${closed ? 'lock' : 'unlock'}`, {method: 'POST'});
}

// Whether the user is a moderator: allowed to close and open any thread.
// Known once the server has answered; false until then and if it never does,
// so an author keeps working on their own threads either way.
let moderator = false;

export function isModerator(): boolean {
    return moderator;
}

export async function loadModeratorStatus(): Promise<void> {
    const {prefix, me} = await findRoute();

    if (!me.ok) {
        throw new Error(`${prefix}${ME_ROUTE}: HTTP ${me.status}`);
    }

    moderator = ((await me.json()) as MeResponse).moderator === true;
}
