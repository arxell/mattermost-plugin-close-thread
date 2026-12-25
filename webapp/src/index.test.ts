// @vitest-environment jsdom
import {beforeEach, describe, expect, it, vi} from 'vitest';

import type {Post} from '@mattermost/types/posts';
import type {GlobalState} from '@mattermost/types/store';

import {CLOSED_BY_PROP, CLOSED_PROP} from './constants';
import manifest from './manifest';

const registerPluginMock = vi.fn();
const fetchMock = vi.fn();

type Registry = {
    registerPostDropdownMenuAction: ReturnType<typeof vi.fn>;
    registerPostHeaderComponent: ReturnType<typeof vi.fn>;
    registerRootComponent: ReturnType<typeof vi.fn>;
    registerMessageWillBePostedHook: ReturnType<typeof vi.fn>;
};

type MenuItem = {text: string; action: (postId: string) => void; filter?: (postId: string) => boolean};

function makeRegistry(): Registry {
    return {
        registerPostDropdownMenuAction: vi.fn(),
        registerPostHeaderComponent: vi.fn(),
        registerRootComponent: vi.fn(),
        registerMessageWillBePostedHook: vi.fn(),
    };
}

function makePost(overrides: Partial<Post> = {}): Post {
    return {
        id: 'own',
        channel_id: 'channel',
        user_id: 'me',
        root_id: '',
        message: 'message',
        props: {},
        delete_at: 0,
        type: '',
        ...overrides,
    } as Post;
}

function makeStore(posts: Post[], locale = 'en') {
    const state = {
        entities: {
            general: {config: {DefaultClientLocale: 'en'}},
            posts: {posts: Object.fromEntries(posts.map((post) => [post.id, post]))},
            users: {profiles: {me: {locale}}, currentUserId: 'me'},
        },
    } as unknown as GlobalState;

    return {getState: () => state, dispatch: vi.fn()};
}

const ownOpen = makePost();
const ownClosed = makePost({id: 'own-closed', props: {[CLOSED_PROP]: 'true', [CLOSED_BY_PROP]: 'me'}});
const foreignPost = makePost({id: 'foreign', user_id: 'someone'});

async function importPlugin(store = makeStore([ownOpen, ownClosed, foreignPost])) {
    vi.resetModules();
    vi.stubGlobal('fetch', fetchMock);
    (window as unknown as Record<string, unknown>).registerPlugin = registerPluginMock;

    // Every import registers the plugin anew: the count starts from zero here.
    registerPluginMock.mockClear();

    await import('./index');

    expect(registerPluginMock).toHaveBeenCalledTimes(1);

    const [pluginId, plugin] = registerPluginMock.mock.calls[0] as [string, {initialize: (registry: Registry, store: unknown) => void}];
    expect(pluginId).toBe(manifest.id);

    const registry = makeRegistry();
    plugin.initialize(registry, store);

    const items = registry.registerPostDropdownMenuAction.mock.calls.map(([text, action, filter]) => ({text, action, filter}) as MenuItem);
    const [headerComponent] = registry.registerPostHeaderComponent.mock.calls[0] as [(props: {post: Post}) => JSX.Element | null];
    const [rootComponent] = registry.registerRootComponent.mock.calls[0] as [() => JSX.Element | null];
    const [hook] = registry.registerMessageWillBePostedHook.mock.calls[0] as [(post: Post) => {post: Post} | {error: {message: string}}];

    return {items, headerComponent, rootComponent, hook};
}

describe('plugin registration contract', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        fetchMock.mockResolvedValue({ok: true, status: 200, json: async () => ({moderator: false})});
    });

    it('registers the composer lock at the root, as a component type too', async () => {
        const {rootComponent} = await importPlugin();

        // A JSX element is an object; a component is a function (docs/api.md).
        expect(typeof rootComponent).toBe('function');
    });

    it('registers the header component as a component type, not an element', async () => {
        const {headerComponent} = await importPlugin();

        // A JSX element is an object; a component is a function (docs/api.md).
        expect(typeof headerComponent).toBe('function');
        expect(headerComponent({post: ownClosed})).not.toBeNull();
    });

    it('labels the menu items in the user\'s language', async () => {
        const english = await importPlugin();
        expect(english.items.map((item) => item.text)).toEqual(['🔒 Close thread', '🔓 Open thread']);

        const russian = await importPlugin(makeStore([ownOpen], 'ru'));
        expect(russian.items.map((item) => item.text)).toEqual(['🔒 Закрыть обсуждение', '🔓 Открыть обсуждение']);
    });

    it('sends each action to its plugin route', async () => {
        fetchMock.mockResolvedValue({ok: true, status: 200, json: async () => ({})});
        const {items} = await importPlugin();

        items[0].action('own');
        items[1].action('own-closed');

        await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));

        expect(fetchMock.mock.calls[1][0]).toBe(`/plugins/${manifest.id}/threads/own/lock`);
        expect(fetchMock.mock.calls[2][0]).toBe(`/plugins/${manifest.id}/threads/own-closed/unlock`);
    });

    it('keeps going when an action fails', async () => {
        fetchMock.mockResolvedValue({ok: false, status: 500, json: async () => ({})});
        const {items} = await importPlugin();
        const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

        expect(() => items[0].action('own')).not.toThrow();
        await vi.waitFor(() => expect(logged).toHaveBeenCalledTimes(1));
        expect(String(logged.mock.calls[0][1])).toContain('HTTP 500');

        logged.mockRestore();
    });
});

describe('menu items offered', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        fetchMock.mockResolvedValue({ok: true, status: 200, json: async () => ({moderator: false})});
    });

    it('offer the author "Close thread" on their open thread and "Open thread" on the one they closed', async () => {
        const [closeItem, openItem] = (await importPlugin()).items;

        expect(closeItem.filter?.('own')).toBe(true);
        expect(closeItem.filter?.('own-closed')).toBe(false);
        expect(openItem.filter?.('own-closed')).toBe(true);
        expect(openItem.filter?.('own')).toBe(false);
    });

    it('offer nothing on another author\'s thread', async () => {
        const [closeItem, openItem] = (await importPlugin()).items;

        expect(closeItem.filter?.('foreign')).toBe(false);
        expect(openItem.filter?.('foreign')).toBe(false);
    });

    it('offer nothing on replies, deleted posts and unknown posts', async () => {
        const store = makeStore([makePost({id: 'reply', root_id: 'own'}), makePost({id: 'deleted', delete_at: 1})]);
        const [closeItem, openItem] = (await importPlugin(store)).items;

        for (const postId of ['reply', 'deleted', 'missing']) {
            expect(closeItem.filter?.(postId), postId).toBe(false);
            expect(openItem.filter?.(postId), postId).toBe(false);
        }
    });

    it('offer a moderator both on another author\'s thread, not the author\'s own closure', async () => {
        fetchMock.mockResolvedValue({ok: true, status: 200, json: async () => ({moderator: true})});
        const [closeItem, openItem] = (await importPlugin()).items;

        // Until the server has answered, the user is nobody's moderator.
        expect(closeItem.filter?.('foreign')).toBe(false);

        await vi.waitFor(() => expect(closeItem.filter?.('foreign')).toBe(true));
        expect(openItem.filter?.('own-closed')).toBe(true);
    });

    it('offer a moderator their items once the server answers a later question', async () => {
        // The question asked when the page loads is lost on the way.
        fetchMock.mockRejectedValueOnce(new Error('offline'));
        fetchMock.mockResolvedValue({ok: true, status: 200, json: async () => ({moderator: true})});
        const [closeItem] = (await importPlugin()).items;

        // The menu opens on another author's thread while nobody has answered:
        // nothing is offered, and the question goes out again.
        expect(closeItem.filter?.('foreign')).toBe(false);

        await vi.waitFor(() => expect(closeItem.filter?.('foreign')).toBe(true));
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
});

describe('messageWillBePosted', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        fetchMock.mockResolvedValue({ok: true, status: 200, json: async () => ({moderator: false})});
    });

    it('declines a reply to a closed thread with an explanation', async () => {
        const {hook} = await importPlugin();

        expect(hook(makePost({id: 'draft', root_id: 'own-closed'}))).toEqual({
            error: {message: 'This thread is closed: new replies are not accepted.'},
        });
    });

    it('declines it in the user\'s language', async () => {
        const {hook} = await importPlugin(makeStore([ownClosed], 'ru'));

        expect(hook(makePost({root_id: 'own-closed'}))).toEqual({
            error: {message: 'Обсуждение в этом треде закрыто: новые ответы не принимаются.'},
        });
    });

    it('lets every other message through untouched', async () => {
        const {hook} = await importPlugin();

        const channelPost = makePost({id: 'draft'});
        const reply = makePost({id: 'draft', root_id: 'own'});
        const orphan = makePost({id: 'draft', root_id: 'missing'});

        expect(hook(channelPost)).toEqual({post: channelPost});
        expect(hook(reply)).toEqual({post: reply});
        expect(hook(orphan)).toEqual({post: orphan});
    });
});
