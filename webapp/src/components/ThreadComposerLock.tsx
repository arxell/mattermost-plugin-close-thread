import React, {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {useSelector} from 'react-redux';

import type {GlobalState} from '@mattermost/types/store';

import {useTranslation} from '../i18n';
import {getPostFromState} from '../utils/posts';
import {findOpenClosedThread} from '../utils/threadLock';

// The reply box of a thread carries this id in every Mattermost version seen
// (docs/api.md).
export const REPLY_TEXTBOX_ID = 'reply_textbox';

// Goes on the <form> of the reply box while the thread is closed: the styles
// take the form away, and the notice takes its place next to it.
export const LOCKED_CLASS = 'close-thread-locked';

// The <form> of the thread's reply box while `lock` holds, null otherwise.
// The form comes and goes with the thread view, which mounts after this
// component has rendered, so the DOM is watched for it.
function useReplyForm(lock: boolean): HTMLFormElement | null {
    const [form, setForm] = useState<HTMLFormElement | null>(null);

    useEffect(() => {
        if (!lock) {
            setForm(null);
            return undefined;
        }

        // The form is the web app's, and so is its class attribute: the class
        // is kept here and put back should the web app ever write over it.
        const find = () => {
            const current = document.getElementById(REPLY_TEXTBOX_ID)?.closest('form') ?? null;
            if (current && !current.classList.contains(LOCKED_CLASS)) {
                current.classList.add(LOCKED_CLASS);
            }
            setForm((known) => (known === current ? known : current));
        };

        find();

        const observer = new MutationObserver(find);
        observer.observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['class']});
        return () => observer.disconnect();
    }, [lock]);

    // The class goes with the form: the thread was opened, or its view is gone.
    useEffect(() => {
        if (!form) {
            return undefined;
        }
        return () => {
            form.classList.remove(LOCKED_CLASS);
        };
    }, [form]);

    return lock ? form : null;
}

// A closed thread cannot be answered, so its reply box is taken away and the
// reason stands in its place. Nothing renders for an open thread.
export default function ThreadComposerLock() {
    const t = useTranslation();
    const closed = useSelector((state: GlobalState) => (
        Boolean(findOpenClosedThread(state, (postId) => getPostFromState(state, postId)))
    ));
    const form = useReplyForm(closed);

    if (!form?.parentElement) {
        return null;
    }

    return createPortal(
        <div
            className='close-thread-notice'
            role='status'
            data-testid='close-thread-notice'
        >
            <span aria-hidden='true'>{'🔒'}</span>
            <span>{t('reply_declined')}</span>
        </div>,
        form.parentElement,
    );
}
