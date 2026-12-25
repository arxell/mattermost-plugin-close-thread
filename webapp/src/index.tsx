import React from 'react';
import type {Store} from 'redux';

import type {Post} from '@mattermost/types/posts';
import type {GlobalState} from '@mattermost/types/store';

import {isModerator, loadModeratorStatus, moderatorStatusKnown, setThreadClosed} from './api';
import ErrorBoundary from './components/ErrorBoundary';
import ThreadClosedBadge from './components/ThreadClosedBadge';
import ThreadComposerLock from './components/ThreadComposerLock';
import {translate} from './i18n';
import manifest from './manifest';
import './styles/close_thread.scss';
import type {PluginRegistry} from './types/mattermost-webapp';
import {getCurrentUserLocale, getCurrentUserId, getPostFromState} from './utils/posts';
import {findClosedRoot, getThreadPermissions} from './utils/threadLock';

// A generic cannot be spread in JSX, so the element is built by hand with
// the signature createElement actually has.
const createElement = React.createElement as <Props>(type: React.ComponentType<Props>, props: Props) => React.ReactElement;

// The registry expects component types, not elements (passing JSX here throws
// React #130 and unmounts the whole app); the component is additionally
// wrapped so a render crash degrades instead of propagating to Mattermost.
function wrapWithErrorBoundary<ComponentProps>(Component: React.ComponentType<ComponentProps>): React.ComponentType<ComponentProps> {
    const Wrapped: React.FC<ComponentProps> = (props) => (
        <ErrorBoundary>
            {createElement(Component, props)}
        </ErrorBoundary>
    );
    return Wrapped;
}

export default class Plugin {
    public initialize(registry: PluginRegistry, store: Store<GlobalState>): void {
        // Strings handed to the registry are resolved once, at registration
        // time: a menu item cannot change its language afterwards.
        const locale = getCurrentUserLocale(store.getState());

        const permission = (postId: string) => {
            const state = store.getState();

            // A question the server has not answered — it failed when the
            // page loaded — is asked again, so that a moderator is not left
            // without their items until the page is reloaded.
            if (!moderatorStatusKnown()) {
                loadModeratorStatus().catch(() => undefined);
            }

            return getThreadPermissions(getPostFromState(state, postId), getCurrentUserId(state), isModerator());
        };

        // A failure (the server is unreachable, the right was just revoked)
        // leaves the thread as it was; the client learns the real state with
        // the post anyway.
        const setClosed = (postId: string, closed: boolean) => {
            setThreadClosed(postId, closed).catch((error: unknown) => {
                // eslint-disable-next-line no-console
                console.error('close-thread: could not change the thread', error);
            });
        };

        // Two items because an item's text is fixed at registration: each is
        // offered only in the state it changes.
        registry.registerPostDropdownMenuAction(
            translate(locale, 'close_action'),
            (postId) => setClosed(postId, true),
            (postId) => permission(postId).close,
        );
        registry.registerPostDropdownMenuAction(
            translate(locale, 'open_action'),
            (postId) => setClosed(postId, false),
            (postId) => permission(postId).open,
        );

        // The mark on the closed thread's root post.
        registry.registerPostHeaderComponent(wrapWithErrorBoundary(ThreadClosedBadge));

        // A closed thread has no reply box to type into: the form goes, and
        // the reason stands in its place. Watching the views, not the posts:
        // the root post with the mark may be scrolled out of a long thread.
        registry.registerRootComponent(wrapWithErrorBoundary(ThreadComposerLock));

        // A reply typed in the web app is declined before it leaves the
        // client, with the same words the server uses; the server declines
        // everything else (other clients, the API).
        registry.registerMessageWillBePostedHook((post: Post) => {
            const root = findClosedRoot(post, (rootId) => getPostFromState(store.getState(), rootId));
            return root ? {error: {message: translate(locale, 'reply_declined')}} : {post};
        });

        // Whether "Close thread" is offered on other authors' posts too.
        loadModeratorStatus().catch(() => undefined);
    }
}

declare global {
    interface Window {
        registerPlugin: (pluginId: string, plugin: Plugin) => void;
    }
}

window.registerPlugin(manifest.id, new Plugin());
