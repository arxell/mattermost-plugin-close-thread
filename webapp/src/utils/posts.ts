import type {Post} from '@mattermost/types/posts';
import type {GlobalState} from '@mattermost/types/store';

// The locale the user sees the webapp in; falls back to the server default
// when the current user is not loaded yet.
export function getCurrentUserLocale(state: GlobalState): string {
    const currentUserId = state.entities.users.currentUserId;
    const currentUser = currentUserId ? state.entities.users.profiles[currentUserId] : undefined;

    return currentUser?.locale ||
        state.entities.general.config.DefaultClientLocale ||
        'en';
}

export function getPostFromState(state: GlobalState, postId: string): Post | undefined {
    return state.entities.posts.posts[postId];
}

export function getCurrentUserId(state: GlobalState): string | undefined {
    return state.entities.users.currentUserId;
}
