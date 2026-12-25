import type {Post} from '@mattermost/types/posts';

import {CLOSED_BY_PROP, CLOSED_PROP} from '../constants';

const CLOSED_VALUE = 'true';

export function isThreadClosed(post?: Post): boolean {
    return post?.props?.[CLOSED_PROP] === CLOSED_VALUE;
}

// The props server side prefixes system messages with.
const SYSTEM_MESSAGE_TYPE_PREFIX = 'system_';

// A thread lives under its root post: not under a reply, a deleted post or a
// system message.
export function isThreadRoot(post?: Post): post is Post {
    return Boolean(post && post.root_id === '' && post.delete_at === 0 && !post.type.startsWith(SYSTEM_MESSAGE_TYPE_PREFIX));
}

export type ThreadPermissions = {

    // "Close thread" is offered.
    close: boolean;

    // "Open thread" is offered.
    open: boolean;
};

const NO_PERMISSIONS: ThreadPermissions = {close: false, open: false};

// Who is offered what, the same rules the server applies:
//   close: the author of the post, or a moderator;
//   open:  a moderator, or the author when they closed the thread themselves.
export function getThreadPermissions(
    post: Post | undefined,
    currentUserId: string | undefined,
    moderator: boolean,
): ThreadPermissions {
    if (!isThreadRoot(post)) {
        return NO_PERMISSIONS;
    }

    const isAuthor = post.user_id === currentUserId;
    const closedBy = post.props[CLOSED_BY_PROP];

    return {
        close: !isThreadClosed(post) && (isAuthor || moderator),
        open: isThreadClosed(post) && (moderator || (isAuthor && closedBy === currentUserId)),
    };
}

// The root post of the closed thread the message would answer, or undefined
// for a new post in a channel and for a thread still open.
export function findClosedRoot(
    post: Pick<Post, 'root_id'>,
    getPost: (postId: string) => Post | undefined,
): Post | undefined {
    if (!post.root_id) {
        return undefined;
    }

    const root = getPost(post.root_id);
    return isThreadClosed(root) ? root : undefined;
}

// How the web app keeps the thread that is on screen. Both slices are
// webapp-internal, and every field is optional: a changed shape leaves the
// reply box as it was, and the server still declines the reply (docs/api.md).
export type OpenThreadState = {
    views?: {
        rhs?: {isSidebarOpen?: boolean; selectedPostId?: string};
        threads?: {selectedThreadIdInTeam?: Record<string, string | null | undefined>};
    };
    entities?: {teams?: {currentTeamId?: string}};
};

// How the web app names an open thread in the address of the page: the
// Threads page as /<team name>/threads/<post id>, the thread's own window
// as /_popout/thread/<team name>/<post id>.
const THREADS_PAGE = /\/threads\/([^/?#]+)/;
const THREAD_WINDOW = /\/_popout\/thread\/[^/]+\/([^/?#]+)/;

// The post the thread is open at, or an empty string when none is: in the
// right-hand sidebar, which knows it; else by the address of the page, which
// is all the Threads page has when it was opened by a link (a thread picked
// in its list is remembered too, per team). `address` is the page's location.
export function getOpenThreadId(state: OpenThreadState, address = ''): string {
    const rhs = state.views?.rhs;
    if (rhs?.isSidebarOpen && rhs.selectedPostId) {
        return rhs.selectedPostId;
    }

    const teamId = state.entities?.teams?.currentTeamId;
    const remembered = teamId && state.views?.threads?.selectedThreadIdInTeam?.[teamId];
    return THREADS_PAGE.exec(address)?.[1] || THREAD_WINDOW.exec(address)?.[1] || remembered || '';
}

// The root post of the closed thread `postId` belongs to, for a post the
// thread is open at: its root or one of its replies. Undefined for a thread
// still open and for an unknown post.
export function findOpenClosedThread(
    state: OpenThreadState | undefined,
    postId: string,
    getPost: (postId: string) => Post | undefined,
): Post | undefined {
    const post = postId ? getPost(postId) : undefined;
    const root = post?.root_id ? getPost(post.root_id) : post;

    return isThreadClosed(root) ? root : undefined;
}
