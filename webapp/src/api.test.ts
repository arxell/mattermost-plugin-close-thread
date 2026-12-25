// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {HEADER_CSRF_TOKEN, HEADER_REQUESTED_WITH, ROUTE_PREFIXES} from './constants';

const fetchMock = vi.fn();
const [CURRENT, LEGACY] = ROUTE_PREFIXES;

function respond(body: unknown, status = 200) {
    return {ok: status < 400, status, json: async () => body};
}

// Answers /me with the given status and everything else with 200.
function meAnsweredWith(status: number) {
    fetchMock.mockImplementation(async (url: string) => {
        return String(url).endsWith('/me') ? respond({moderator: false}, status) : respond({});
    });
}

function callsTo(suffix: string) {
    return fetchMock.mock.calls.filter(([url]) => String(url).endsWith(suffix)) as Array<[string, RequestInit]>;
}

function clearCookies() {
    document.cookie.split(';').forEach((cookie) => {
        document.cookie = `${cookie.trim().split('=')[0]}=; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    });
}

// The route and the moderator flag are module state: every test starts fresh.
async function importApi() {
    vi.resetModules();
    return import('./api');
}

beforeEach(() => {
    clearCookies();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('route prefix', () => {
    it('is /plugins/<id> on the first call, which is GET /me', async () => {
        meAnsweredWith(200);
        const api = await importApi();

        await api.setThreadClosed('root', true);

        expect(fetchMock.mock.calls[0][0]).toBe(`${CURRENT}/me`);
        expect(callsTo('/threads/root/lock')[0][0]).toBe(`${CURRENT}/threads/root/lock`);
    });

    it('is asked once', async () => {
        meAnsweredWith(200);
        const api = await importApi();

        await api.loadModeratorStatus();
        await api.setThreadClosed('root', true);
        await api.setThreadClosed('root', false);

        expect(callsTo('/me')).toHaveLength(1);
        expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it('falls back to /api/v4/plugins/<id> when the server declines the first prefix', async () => {
        meAnsweredWith(404);
        fetchMock.mockImplementation(async (url: string) => {
            if (String(url).startsWith(CURRENT)) {
                return respond({id: 'api.context.404.app_error'}, 404);
            }
            return String(url).endsWith('/me') ? respond({moderator: true}) : respond({});
        });
        const api = await importApi();

        await api.loadModeratorStatus();
        await api.setThreadClosed('root', true);

        expect(api.isModerator()).toBe(true);
        expect(callsTo('/me').map(([url]) => url)).toEqual([`${CURRENT}/me`, `${LEGACY}/me`]);
        expect(callsTo('/threads/root/lock')[0][0]).toBe(`${LEGACY}/threads/root/lock`);
    });

    it('reports the server\'s 404 when it mounts the plugin under neither prefix', async () => {
        // No route of the plugin exists: the server's router answers every call.
        fetchMock.mockResolvedValue(respond({}, 404));
        const api = await importApi();

        await expect(api.loadModeratorStatus()).rejects.toThrow('HTTP 404');
        await expect(api.setThreadClosed('root', true)).rejects.toThrow('HTTP 404');

        expect(callsTo('/me').map(([url]) => url)).toEqual([`${CURRENT}/me`, `${LEGACY}/me`]);
        expect(callsTo('/threads/root/lock')[0][0]).toBe(`${LEGACY}/threads/root/lock`);
    });

    it('asks again when the server could not be reached the first time', async () => {
        fetchMock.mockRejectedValue(new Error('offline'));
        const api = await importApi();

        await expect(api.loadModeratorStatus()).rejects.toThrow('offline');

        meAnsweredWith(200);
        await expect(api.loadModeratorStatus()).resolves.toBeUndefined();
    });
});

describe('request headers', () => {
    it('go with the session and the header of the Mattermost client', async () => {
        meAnsweredWith(200);
        const api = await importApi();

        await api.setThreadClosed('root', true);

        const [, init] = callsTo('/threads/root/lock')[0];
        expect(init.method).toBe('POST');
        expect(init.credentials).toBe('same-origin');
        expect(init.headers).toEqual({[HEADER_REQUESTED_WITH]: 'XMLHttpRequest'});
    });

    it('carry the session\'s CSRF token on a POST', async () => {
        document.cookie = 'other=1';
        document.cookie = 'MMCSRF=t0ken';
        meAnsweredWith(200);
        const api = await importApi();

        await api.setThreadClosed('root', true);

        expect(callsTo('/threads/root/lock')[0][1].headers).toEqual({
            [HEADER_REQUESTED_WITH]: 'XMLHttpRequest',
            [HEADER_CSRF_TOKEN]: 't0ken',
        });
    });

    it('leave the token out of a GET', async () => {
        document.cookie = 'MMCSRF=t0ken';
        meAnsweredWith(200);
        const api = await importApi();

        await api.loadModeratorStatus();

        expect(callsTo('/me')[0][1].headers).toEqual({[HEADER_REQUESTED_WITH]: 'XMLHttpRequest'});
    });
});

describe('setThreadClosed', () => {
    it('closes the thread with a POST to the plugin route', async () => {
        fetchMock.mockImplementation(async (url: string) => {
            return String(url).endsWith('/me') ? respond({moderator: false}) : respond({post_id: 'root', closed: true});
        });
        const api = await importApi();

        await expect(api.setThreadClosed('root', true)).resolves.toEqual({post_id: 'root', closed: true});

        expect(callsTo('/threads/root/lock')[0][0]).toBe(`${CURRENT}/threads/root/lock`);
    });

    it('opens the thread the same way', async () => {
        meAnsweredWith(200);
        const api = await importApi();

        await api.setThreadClosed('root', false);

        expect(callsTo('/threads/root/unlock')[0][0]).toBe(`${CURRENT}/threads/root/unlock`);
    });

    it('rejects when the server refuses', async () => {
        fetchMock.mockImplementation(async (url: string) => {
            return String(url).endsWith('/me') ? respond({moderator: false}) : respond(null, 403);
        });
        const api = await importApi();

        await expect(api.setThreadClosed('root', true)).rejects.toThrow('HTTP 403');
    });
});

describe('moderator status', () => {
    it('is false until the server has answered', async () => {
        const api = await importApi();
        expect(api.isModerator()).toBe(false);
        expect(api.moderatorStatusKnown()).toBe(false);
    });

    it('follows the server', async () => {
        fetchMock.mockImplementation(async (url: string) => {
            return String(url).endsWith('/me') ? respond({moderator: true}) : respond({});
        });
        const api = await importApi();

        await api.loadModeratorStatus();

        expect(callsTo('/me')[0][0]).toBe(`${CURRENT}/me`);
        expect(api.isModerator()).toBe(true);
        expect(api.moderatorStatusKnown()).toBe(true);
    });

    it('is asked once while the answer stands', async () => {
        meAnsweredWith(200);
        const api = await importApi();

        await api.loadModeratorStatus();
        await api.loadModeratorStatus();

        expect(callsTo('/me')).toHaveLength(1);
    });

    it('stays false when the server cannot be asked', async () => {
        fetchMock.mockRejectedValue(new Error('offline'));
        const api = await importApi();

        await expect(api.loadModeratorStatus()).rejects.toThrow('offline');
        expect(api.isModerator()).toBe(false);
        expect(api.moderatorStatusKnown()).toBe(false);
    });

    it('stays false when the server answers with an error', async () => {
        meAnsweredWith(500);
        const api = await importApi();

        await expect(api.loadModeratorStatus()).rejects.toThrow('HTTP 500');
        expect(api.isModerator()).toBe(false);
        expect(api.moderatorStatusKnown()).toBe(false);
    });

    it('is asked again after the server could not be reached', async () => {
        fetchMock.mockRejectedValueOnce(new Error('offline'));
        const api = await importApi();

        await expect(api.loadModeratorStatus()).rejects.toThrow('offline');

        fetchMock.mockResolvedValue(respond({moderator: true}));
        await api.loadModeratorStatus();

        expect(api.isModerator()).toBe(true);
        expect(api.moderatorStatusKnown()).toBe(true);
    });

    it('is asked again, on the prefix it knows, after an error status', async () => {
        fetchMock.mockResolvedValueOnce(respond({}, 500));
        const api = await importApi();

        await expect(api.loadModeratorStatus()).rejects.toThrow('HTTP 500');

        fetchMock.mockResolvedValue(respond({moderator: true}));
        await api.loadModeratorStatus();

        expect(callsTo('/me').map(([url]) => url)).toEqual([`${CURRENT}/me`, `${CURRENT}/me`]);
        expect(api.isModerator()).toBe(true);
    });

    it('sends one question however many ask while it is in flight', async () => {
        let answer: (value: unknown) => void = () => undefined;
        fetchMock.mockReturnValue(new Promise((resolve) => {
            answer = resolve;
        }));
        const api = await importApi();

        const first = api.loadModeratorStatus();
        const second = api.loadModeratorStatus();
        answer({ok: true, status: 200, json: async () => ({moderator: true})});

        await expect(Promise.all([first, second])).resolves.toHaveLength(2);
        expect(callsTo('/me')).toHaveLength(1);
    });
});
