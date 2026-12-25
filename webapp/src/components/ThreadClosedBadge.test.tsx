// @vitest-environment jsdom
import React from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {act} from 'react-dom/test-utils';
import {Provider} from 'react-redux';
import {createStore} from 'redux';
import {afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';

import type {Post} from '@mattermost/types/posts';
import type {GlobalState} from '@mattermost/types/store';

import ThreadClosedBadge from './ThreadClosedBadge';

import {CLOSED_BY_PROP, CLOSED_PROP} from '../constants';

let container: HTMLDivElement;
let root: Root;

function makePost(props: Record<string, unknown>): Post {
    return {id: 'root', user_id: 'author', root_id: '', message: 'message', props} as Post;
}

function render(post: Post, locale = 'en') {
    const state = {
        entities: {
            general: {config: {}},
            users: {profiles: {me: {locale}}, currentUserId: 'me'},
        },
    } as unknown as GlobalState;

    const store = createStore(() => state);

    act(() => {
        root.render(
            <Provider store={store}>
                <ThreadClosedBadge post={post}/>
            </Provider>,
        );
    });
}

beforeAll(() => {
    (globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT: boolean}).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
});

beforeEach(() => {
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
});

describe('ThreadClosedBadge', () => {
    it('marks the root post of a closed thread', () => {
        render(makePost({[CLOSED_PROP]: 'true', [CLOSED_BY_PROP]: 'author'}));

        const badge = container.querySelector('.close-thread-badge');
        expect(badge?.textContent).toContain('Discussion closed');
        expect(badge?.getAttribute('title')).toBe('The discussion in this thread is closed: new replies are not accepted.');
    });

    it('follows the user\'s language', () => {
        render(makePost({[CLOSED_PROP]: 'true'}), 'ru');

        expect(container.querySelector('.close-thread-badge')?.textContent).toContain('Обсуждение закрыто');
    });

    it('shows nothing for an open post', () => {
        render(makePost({}));

        expect(container.querySelector('.close-thread-badge')).toBeNull();
    });
});
