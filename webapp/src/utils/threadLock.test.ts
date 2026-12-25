import {describe, expect, it} from 'vitest';

import type {Post} from '@mattermost/types/posts';

import {findClosedRoot, findOpenClosedThread, getOpenThreadId, getThreadPermissions, isThreadClosed, isThreadRoot} from './threadLock';

import {CLOSED_BY_PROP, CLOSED_PROP} from '../constants';

function makePost(overrides: Partial<Post> = {}): Post {
    return {
        id: 'root',
        channel_id: 'channel',
        user_id: 'author',
        root_id: '',
        message: 'message',
        props: {},
        delete_at: 0,
        type: '',
        ...overrides,
    } as Post;
}

function closedPost(closedBy = 'author'): Post {
    return makePost({props: {[CLOSED_PROP]: 'true', [CLOSED_BY_PROP]: closedBy}});
}

describe('isThreadClosed', () => {
    it('is true only for the flag set to "true"', () => {
        expect(isThreadClosed(closedPost())).toBe(true);
        expect(isThreadClosed(makePost())).toBe(false);
        expect(isThreadClosed(makePost({props: {[CLOSED_PROP]: 'false'}}))).toBe(false);
        expect(isThreadClosed(makePost({props: {[CLOSED_PROP]: true}}))).toBe(false);
        expect(isThreadClosed(undefined)).toBe(false);
    });
});

describe('isThreadRoot', () => {
    it('is the root post of a thread', () => {
        expect(isThreadRoot(makePost())).toBe(true);
    });

    it('is not a reply, a deleted post or a system message', () => {
        expect(isThreadRoot(makePost({root_id: 'another'}))).toBe(false);
        expect(isThreadRoot(makePost({delete_at: 1}))).toBe(false);
        expect(isThreadRoot(makePost({type: 'system_add_to_channel'}))).toBe(false);
        expect(isThreadRoot(undefined)).toBe(false);
    });
});

describe('getThreadPermissions', () => {
    it('lets the author close their thread and open the one they closed', () => {
        expect(getThreadPermissions(makePost(), 'author', false)).toEqual({close: true, open: false});
        expect(getThreadPermissions(closedPost(), 'author', false)).toEqual({close: false, open: true});
    });

    it('keeps a moderator\'s closure out of the author\'s hands', () => {
        expect(getThreadPermissions(closedPost('moderator'), 'author', false)).toEqual({close: false, open: false});
    });

    it('lets a moderator close and open any thread', () => {
        expect(getThreadPermissions(makePost(), 'someone', true)).toEqual({close: true, open: false});
        expect(getThreadPermissions(closedPost('moderator'), 'someone', true)).toEqual({close: false, open: true});
    });

    it('offers nothing to other members', () => {
        expect(getThreadPermissions(makePost(), 'someone', false)).toEqual({close: false, open: false});
        expect(getThreadPermissions(closedPost(), 'someone', false)).toEqual({close: false, open: false});
    });

    it('offers nothing until the user is known', () => {
        expect(getThreadPermissions(makePost(), undefined, false)).toEqual({close: false, open: false});
    });

    it('offers nothing for what is not a thread root', () => {
        expect(getThreadPermissions(makePost({root_id: 'another'}), 'author', false)).toEqual({close: false, open: false});
        expect(getThreadPermissions(undefined, 'author', true)).toEqual({close: false, open: false});
    });
});

describe('findClosedRoot', () => {
    const posts: Record<string, Post> = {
        closed: closedPost(),
        open: makePost({id: 'open'}),
    };
    const getPost = (postId: string) => posts[postId];

    it('is the root of the closed thread being answered', () => {
        expect(findClosedRoot({root_id: 'closed'}, getPost)).toBe(posts.closed);
    });

    it('is nothing for an open thread, an unknown one and a channel post', () => {
        expect(findClosedRoot({root_id: 'open'}, getPost)).toBeUndefined();
        expect(findClosedRoot({root_id: 'missing'}, getPost)).toBeUndefined();
        expect(findClosedRoot({root_id: ''}, getPost)).toBeUndefined();
    });
});

describe('the thread on screen', () => {
    const closed = closedPost();
    const posts: Record<string, Post> = {
        closed,
        answer: makePost({id: 'answer', root_id: 'closed'}),
        open: makePost({id: 'open'}),
    };
    const getPost = (postId: string) => posts[postId];

    const inSidebar = (selectedPostId: string) => ({views: {rhs: {isSidebarOpen: true, selectedPostId}}});
    const onThreadsPage = (threadId: string | null) => (
        {views: {threads: {selectedThreadIdInTeam: {team: threadId, elsewhere: 'closed'}}}, entities: {teams: {currentTeamId: 'team'}}}
    );

    it('is the post selected in the right-hand sidebar', () => {
        expect(getOpenThreadId(inSidebar('closed'))).toBe('closed');
        expect(getOpenThreadId(inSidebar('answer'))).toBe('answer');
    });

    it('is the thread selected on the Threads page, for the current team', () => {
        expect(getOpenThreadId(onThreadsPage('open'))).toBe('open');
        expect(getOpenThreadId(onThreadsPage(null))).toBe('');
    });

    it('is none while the sidebar is shut, whatever it still remembers', () => {
        expect(getOpenThreadId({views: {rhs: {isSidebarOpen: false, selectedPostId: 'closed'}}})).toBe('');
    });

    describe('findOpenClosedThread', () => {
        it('is the closed thread the sidebar is at, whether at its root or at a reply', () => {
            expect(findOpenClosedThread(inSidebar('closed'), getPost)).toBe(closed);
            expect(findOpenClosedThread(inSidebar('answer'), getPost)).toBe(closed);
        });

        it('is nothing for an open thread, a missing post and an empty screen', () => {
            expect(findOpenClosedThread(inSidebar('open'), getPost)).toBeUndefined();
            expect(findOpenClosedThread(inSidebar('missing'), getPost)).toBeUndefined();
            expect(findOpenClosedThread({}, getPost)).toBeUndefined();
        });

        it('asks nothing of the webapp-internal shape', () => {
            expect(findOpenClosedThread(undefined, getPost)).toBeUndefined();
            expect(findOpenClosedThread({views: {}}, getPost)).toBeUndefined();
            expect(findOpenClosedThread({views: {rhs: {}, threads: {}}, entities: {}}, getPost)).toBeUndefined();
        });
    });
});
