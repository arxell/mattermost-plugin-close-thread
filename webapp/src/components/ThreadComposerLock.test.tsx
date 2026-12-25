// @vitest-environment jsdom
import React from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {act} from 'react-dom/test-utils';
import {Provider} from 'react-redux';
import {createStore} from 'redux';
import {afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';

import type {Post} from '@mattermost/types/posts';
import type {GlobalState} from '@mattermost/types/store';

import ThreadComposerLock, {LOCKED_CLASS} from './ThreadComposerLock';

import {CLOSED_BY_PROP, CLOSED_PROP} from '../constants';

let container: HTMLDivElement;
let root: Root;

// The reply box as the web app renders it: the form inside the container of
// the thread view, the textbox inside the form (docs/api.md).
const REPLY_BOX = '<div class="post-create__container" data-testid="comment-create">' +
    '<form><div class="AdvancedTextEditor"><textarea id="reply_textbox"></textarea></div></form></div>';

function makeThread(id: string, closed: boolean): Post {
    return {
        id,
        channel_id: 'channel',
        user_id: 'author',
        root_id: '',
        message: 'message',
        props: closed ? {[CLOSED_PROP]: 'true', [CLOSED_BY_PROP]: 'author'} : {},
        delete_at: 0,
        type: '',
    } as Post;
}

// A store whose open thread can be changed under a mounted component. Like
// the real one, every change produces a new state object.
function makeStore(thread: {id: string; isSidebarOpen: boolean}, posts: Post[], locale = 'en') {
    const base = {
        entities: {
            general: {config: {}},
            posts: {posts: Object.fromEntries(posts.map((post) => [post.id, post]))},
            users: {profiles: {me: {locale}}, currentUserId: 'me'},
            teams: {currentTeamId: 'team'},
        },
        views: {rhs: {selectedPostId: thread.id, isSidebarOpen: thread.isSidebarOpen}, threads: {selectedThreadIdInTeam: {}}},
    };
    let state = base as unknown as GlobalState;
    const store = createStore(() => state);

    const select = (threadId: string, isSidebarOpen: boolean) => {
        state = {...base, views: {rhs: {selectedPostId: threadId, isSidebarOpen}, threads: {}}} as unknown as GlobalState;
        store.dispatch({type: 'tick'});
    };

    return {
        store,
        open: (threadId: string) => select(threadId, true),
        shut: () => select('', false),
    };
}

async function render(store: ReturnType<typeof makeStore>['store']) {
    await act(async () => {
        root.render(
            <Provider store={store}>
                <ThreadComposerLock/>
            </Provider>,
        );
    });

    // The DOM watcher reports in a microtask.
    await act(async () => {});
}

const replyForm = () => document.querySelector('form');
const notice = () => document.querySelector('.close-thread-notice');

beforeAll(() => {
    (globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT: boolean}).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
});

beforeEach(() => {
    document.body.insertAdjacentHTML('beforeend', REPLY_BOX);
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
    document.querySelectorAll('.post-create__container').forEach((element) => element.remove());
});

describe('ThreadComposerLock', () => {
    it('takes the reply box of a closed thread away and puts the reason in its place', async () => {
        const {store} = makeStore({id: 'closed', isSidebarOpen: true}, [makeThread('closed', true)]);
        await render(store);

        expect(replyForm()?.classList.contains(LOCKED_CLASS)).toBe(true);
        expect(notice()?.textContent).toContain('This thread is closed: new replies are not accepted.');
        expect(notice()?.parentElement).toBe(document.querySelector('.post-create__container'));
    });

    it('says it in the user\'s language', async () => {
        const {store} = makeStore({id: 'closed', isSidebarOpen: true}, [makeThread('closed', true)], 'ru');
        await render(store);

        expect(notice()?.textContent).toContain('Обсуждение в этом треде закрыто: новые ответы не принимаются.');
    });

    it('leaves the reply box of an open thread alone', async () => {
        const {store} = makeStore({id: 'open', isSidebarOpen: true}, [makeThread('open', false)]);
        await render(store);

        expect(replyForm()?.classList.contains(LOCKED_CLASS)).toBe(false);
        expect(notice()).toBeNull();
    });

    it('finds the reply box that mounts after the thread is on screen', async () => {
        document.querySelector('.post-create__container')?.remove();
        const {store} = makeStore({id: 'closed', isSidebarOpen: true}, [makeThread('closed', true)]);
        await render(store);

        expect(notice()).toBeNull();

        await act(async () => {
            document.body.insertAdjacentHTML('beforeend', REPLY_BOX);
        });
        await act(async () => {});

        expect(replyForm()?.classList.contains(LOCKED_CLASS)).toBe(true);
        expect(notice()).not.toBeNull();
    });

    it('puts the class back when the web app writes over the form class', async () => {
        const {store} = makeStore({id: 'closed', isSidebarOpen: true}, [makeThread('closed', true)]);
        await render(store);

        await act(async () => {
            replyForm()?.setAttribute('class', '');
        });
        await act(async () => {});

        expect(replyForm()?.classList.contains(LOCKED_CLASS)).toBe(true);
    });

    it('gives the reply box back when the thread is opened', async () => {
        const {store, open} = makeStore({id: 'closed', isSidebarOpen: true}, [makeThread('closed', true), makeThread('open', false)]);
        await render(store);
        const form = replyForm();

        await act(async () => {
            open('open');
        });

        expect(form?.classList.contains(LOCKED_CLASS)).toBe(false);
        expect(notice()).toBeNull();
    });

    it('leaves nothing behind when the thread view goes away', async () => {
        const {store, shut} = makeStore({id: 'closed', isSidebarOpen: true}, [makeThread('closed', true)]);
        await render(store);
        const form = replyForm();

        await act(async () => {
            document.querySelector('.post-create__container')?.remove();
            shut();
        });

        expect(form?.classList.contains(LOCKED_CLASS)).toBe(false);
        expect(document.querySelector('.close-thread-notice')).toBeNull();
    });
});
