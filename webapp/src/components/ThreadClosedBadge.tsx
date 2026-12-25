import React from 'react';

import type {Post} from '@mattermost/types/posts';

import {useTranslation} from '../i18n';
import {isThreadClosed} from '../utils/threadLock';

// The mark on the root post of a closed thread: in the channel and at the top
// of the thread. Open posts and replies get nothing.
export default function ThreadClosedBadge({post}: {post: Post}) {
    const t = useTranslation();

    if (!isThreadClosed(post)) {
        return null;
    }

    return (
        <span
            className='close-thread-badge'
            title={t('closed_badge_title')}
        >
            <span aria-hidden='true'>{'🔒'}</span>
            {t('closed_badge')}
        </span>
    );
}
