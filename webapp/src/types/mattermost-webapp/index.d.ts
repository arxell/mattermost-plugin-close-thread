// Mattermost webapp plugin registry typings, trimmed to the methods this
// plugin actually uses (the full upstream file lives in the
// mattermost-webapp repo). The registry expects component *types*, never
// JSX elements — passing an element throws React error #130 (docs/api.md).

import type {ComponentType} from 'react';

import type {Post} from '@mattermost/types/posts';

export type UniqueIdentifier = string;

// What the host passes to every component it renders for a post.
export type PostProps = {
    post: Post;
};

export interface PluginRegistry {

    // Adds an item to the post's "Message actions" menu; `filter` decides
    // whether the item is offered, `action` runs on click. Both get the post id.
    registerPostDropdownMenuAction(
        text: string,
        action: (postId: string) => void,
        filter?: (postId: string) => boolean,
    ): UniqueIdentifier;

    // Renders a component in the header of every post; return null for the
    // posts it has nothing to show for.
    registerPostHeaderComponent(component: ComponentType<PostProps>): UniqueIdentifier;

    // Renders a component once, at the root of the web app, whatever view is
    // on screen.
    registerRootComponent(component: ComponentType): UniqueIdentifier;

    // Runs before a message leaves the client, replies included. Return
    // `error` to keep the message in the composer.
    registerMessageWillBePostedHook(
        hook: (post: Post) => {post: Post} | {error: {message: string}} | Promise<{post: Post} | {error: {message: string}}>,
    ): UniqueIdentifier;
}
