import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {useStore} from 'react-redux';

import type {GlobalState} from '@mattermost/types/store';

import {useTranslation} from '../i18n';
import {getPostFromState} from '../utils/posts';
import {findOpenClosedThread, getOpenThreadId} from '../utils/threadLock';

// The reply box of a thread carries this id in every Mattermost version seen
// (docs/api.md).
export const REPLY_TEXTBOX_ID = 'reply_textbox';

// Goes on the <form> of the reply box while its thread is closed: the styles
// take the form away, and the notice takes its place next to it.
export const LOCKED_CLASS = 'close-thread-locked';

// The composer of the channel, in the web app's own terms.
const CHANNEL_COMPOSER = '#post-create, [data-testid="create-post"], #create_post';

// The views of a thread: the sidebar's, and the pane of the Threads page.
const THREAD_VIEW = '#rhsContainer, #thread-pane-container, .ThreadViewer';

type Lock = {

    // The reply box taken away.
    form: HTMLFormElement;

    // The focus belongs on the notice now: it was on the reply box, or the
    // web app meant it for the reply box it cannot see.
    takeFocus: boolean;
};

// The reply box of a thread, when there is one on screen.
const replyBox = () => document.getElementById(REPLY_TEXTBOX_ID);

// The reply box while its thread is closed, or null. The thread views are the
// web app's own: this component does not see them coming, so the DOM, the
// store and the address are watched for what is on screen. All three are
// needed: a thread view mounts after the store has changed, a thread is
// locked and opened with no DOM change, and on the Threads page the thread
// is named by the address alone.
function useLockedReplyForm(): Lock | null {
    const store = useStore<GlobalState>();
    const [lock, setLock] = useState<Lock | null>(null);

    useEffect(() => {
        let locked: HTMLFormElement | null = null;
        const seen = new WeakSet<HTMLFormElement>();

        const look = () => {
            const state = store.getState();
            const form = document.getElementById(REPLY_TEXTBOX_ID)?.closest('form') ?? null;
            const closed = Boolean(form && findOpenClosedThread(
                state,
                getOpenThreadId(state, window.location.pathname),
                (postId) => getPostFromState(state, postId),
            ));

            const focused = document.activeElement;
            const wasInside = form?.contains(focused) ?? false;
            const wasLocked = form?.classList.contains(LOCKED_CLASS) ?? false;
            const justArrived = form !== null && !seen.has(form);
            if (form) {
                seen.add(form);
            }

            // The web app gives the focus to a reply box it opens, and when
            // nothing has the focus the first key typed goes to the channel's
            // composer: either way, the notice stands in for the reply box.
            // Only as the lock engages, and only from the reply box, from
            // nowhere, or from the thread view the lock is put on: a text
            // field the user is in is left alone.
            const engaging = closed && !wasLocked;
            const inAnotherField = Boolean(focused?.closest('input, textarea, [contenteditable="true"]')) &&
                !wasInside && !focused?.closest(CHANNEL_COMPOSER);
            const inThreadView = Boolean(form && focused && form.closest(THREAD_VIEW)?.contains(focused));
            const takeFocus = Boolean(engaging && (wasInside || (!inAnotherField && (justArrived || inThreadView || focused === document.body))));

            // The form is the web app's, and so is its class attribute: the
            // class is kept here and put back should the web app write over it.
            if (form && wasLocked !== closed) {
                form.classList.toggle(LOCKED_CLASS, closed);
            }
            if (locked && locked !== form) {
                locked.classList.remove(LOCKED_CLASS);
            }

            const next = closed && form ? {form, takeFocus} : null;
            locked = next?.form ?? null;

            // The same lock is left as it is, so that the focus is asked for once.
            setLock((known) => (known && next && known.form === next.form ? known : next));
        };

        look();
        const observer = new MutationObserver(look);
        observer.observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['class']});
        const unsubscribe = store.subscribe(look);
        return () => {
            observer.disconnect();
            unsubscribe();
            locked?.classList.remove(LOCKED_CLASS);
        };
    }, [store]);

    return lock;
}

// A key typed on the notice goes nowhere: neither into a composer nor into
// the web app's shortcuts. The keys that navigate (Tab, Escape, the arrows)
// and the browser's own combinations pass.
function holdTyping(event: React.KeyboardEvent) {
    const typing = event.key.length === 1 || event.key === 'Enter' || event.key === 'Backspace' || event.key === 'Delete' || event.key === 'Process';
    if (typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        event.stopPropagation();
    }
}

// A closed thread cannot be answered, so its reply box is taken away and the
// reason stands in its place, taking the focus the reply box would have had.
// Nothing renders for an open thread.
export default function ThreadComposerLock() {
    const t = useTranslation();
    const lock = useLockedReplyForm();
    const notice = useRef<HTMLDivElement>(null);
    const hadLock = useRef(false);

    useEffect(() => {
        if (lock) {
            hadLock.current = true;
            if (lock.takeFocus) {
                notice.current?.focus({preventScroll: true});
            }
            return;
        }

        // The notice is gone, and the focus with it: handed to the reply box
        // that came back, should there be one.
        if (hadLock.current) {
            hadLock.current = false;
            if (document.activeElement === document.body) {
                replyBox()?.focus();
            }
        }
    }, [lock]);

    if (!lock || !lock.form.parentElement) {
        return null;
    }

    return createPortal(
        <div
            ref={notice}
            className='close-thread-notice'
            role='status'
            tabIndex={-1}
            onKeyDown={holdTyping}
            data-testid='close-thread-notice'
        >
            <span aria-hidden='true'>{'🔒'}</span>
            <span>{t('reply_declined')}</span>
        </div>,
        lock.form.parentElement,
    );
}
