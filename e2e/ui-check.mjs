#!/usr/bin/env node
// Drives an isolated headless Chrome against a local server and checks what
// the plugin looks like in the web app: the mark, the menu items, and the
// reply box a closed thread has none of. Types with real key events.
//
//   MM_BASE=http://localhost:8065 MM_CHANNEL=<channel id> MM_DEMO=<post id> node e2e/ui-check.mjs shots
//
// MM_CHANNEL is the channel the check works in ("dev" of dev/setup.py). MM_DEMO
// is the root post of a thread closed beforehand (e2e/api-check.py leaves one
// closed); the argument is the directory the screenshots go to.
// Needs Chrome or Chromium (CHROME_BIN when it is not at the usual place on
// macOS) and Node 22 or newer.
import {mkdirSync} from 'node:fs';

import {
    ADMIN,
    BASE,
    CHANNEL_NAME,
    TEAM,
    api,
    clickMenuItem,
    closeMenu,
    enable,
    evaluate,
    hover,
    loadChannel,
    openActionsMenu,
    openThreadInSidebar,
    refuseRemote,
    requireEnv,
    screenshot,
    signIn,
    signInBrowser,
    sleep,
    startChrome,
    waitFor,
} from './browser.mjs';

const CHANNEL_ID = process.env.MM_CHANNEL || '';
const DEMO = process.env.MM_DEMO || '';
const OTHER = process.env.MM_OTHER || 'ilya';
const OUT = process.argv[2] || 'shots';

const CLOSED_EN = 'This thread is closed: new replies are not accepted.';

// The check posts and deletes messages: a local server only.
refuseRemote('this check posts and deletes messages');
requireEnv('MM_CHANNEL', 'MM_DEMO');

const results = [];
function check(name, ok, detail = '') {
    results.push(ok);
    console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail !== '' ? '   ' + JSON.stringify(detail).slice(0, 400) : ''));
}

// What the root post looks like in the channel: the badge and the reply icon
// of its toolbar. Hover first: the toolbar exists only while the post is.
async function lookAt(cdp, postId) {
    await hover(cdp, `#post_${postId}`);
    return evaluate(cdp, `(() => {
        const post = document.querySelector('#post_${postId}');
        if (!post) { return null; }
        const badge = post.querySelector('.close-thread-badge');
        const reply = post.querySelector('button[id$="_commentIcon_${postId}"]') || post.querySelector('button[aria-label="reply" i]');
        return {
            badge: badge ? badge.textContent.trim() : null,
            badgeTitle: badge ? badge.title : null,
            replyDisplay: reply ? getComputedStyle(reply).display : 'missing',
        };
    })()`);
}

// The reply box of the thread on screen, and whether the plugin locked it.
const REPLY_STATE = `(() => {
    const box = document.getElementById('reply_textbox');
    const form = box ? box.closest('form') : null;
    const notice = document.querySelector('.close-thread-notice');
    const shown = (el) => !!el && el.getClientRects().length > 0;
    const channel = '#post-create, [data-testid="create-post"], #create_post';
    const editors = [...document.querySelectorAll('[contenteditable="true"], [role="textbox"], textarea')]
        .filter((el) => !el.closest(channel) && shown(el));
    const view = window.store?.getState?.()?.views?.rhs;
    return {
        box: !!box,
        locked: form ? form.classList.contains('close-thread-locked') : null,
        formDisplay: form ? getComputedStyle(form).display : null,
        lockedForms: document.querySelectorAll('form.close-thread-locked').length,
        notice: notice ? notice.textContent.trim() : null,
        noticeShown: shown(notice),
        noticeHome: notice ? (notice.parentElement?.getAttribute('data-testid') || notice.parentElement?.className) : null,
        editorsOutsideChannel: editors.map((el) => el.id || el.tagName),
        sidebar: view ? {open: view.isSidebarOpen, selectedPostId: view.selectedPostId} : null,
    };
})()`;

function isLocked(state) {
    return state.box && state.locked === true && state.formDisplay === 'none' && state.lockedForms === 1 &&
        state.notice?.endsWith(CLOSED_EN) && state.noticeShown && state.editorsOutsideChannel.length === 0;
}

function isFree(state) {
    return state.box && state.locked === false && state.formDisplay !== 'none' && state.notice === null && state.lockedForms === 0 &&
        state.editorsOutsideChannel.length > 0;
}

// Polls the reply box until the predicate holds; returns what it saw.
async function waitForReply(cdp, predicate, label, timeout = 20000) {
    const started = Date.now();
    let last = null;
    while (Date.now() - started < timeout) {
        last = await evaluate(cdp, REPLY_STATE);
        if (predicate(last)) {
            return last;
        }
        await sleep(250);
    }
    throw new Error(`timeout waiting for ${label}: ${JSON.stringify(last)}`);
}

// Types as a keyboard would, into whatever has the focus, and presses Enter.
async function pressKeys(cdp, text) {
    for (const ch of text) {
        await cdp.send('Input.dispatchKeyEvent', {type: 'keyDown', key: ch, text: ch, unmodifiedText: ch});
        await cdp.send('Input.dispatchKeyEvent', {type: 'keyUp', key: ch});
    }
    await cdp.send('Input.dispatchKeyEvent', {type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', unmodifiedText: '\r', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13});
    await cdp.send('Input.dispatchKeyEvent', {type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13});
}

// What is typed on screen after an attempt to answer: where the focus is, and
// what the two composers hold.
const TYPED_STATE = `({
    focusOnReason: document.activeElement === document.querySelector('.close-thread-notice'),
    reply: document.getElementById('reply_textbox')?.value ?? null,
    channel: document.getElementById('post_textbox')?.value ?? null,
    error: document.querySelector('.has-error')?.textContent ?? null,
})`;

async function typeReply(cdp, text) {
    await evaluate(cdp, `(() => {
        const form = document.getElementById('reply_textbox')?.closest('form');
        const editors = form ? [...form.querySelectorAll('[contenteditable="true"], textarea')] : [];
        (editors[editors.length - 1] || document.getElementById('reply_textbox'))?.focus();
    })()`);
    await cdp.send('Input.insertText', {text});
    await sleep(300);
    await cdp.send('Input.dispatchKeyEvent', {type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', unmodifiedText: '\r', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13});
    await cdp.send('Input.dispatchKeyEvent', {type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13});
}

// How many posts the channel has shown since the hour began.
async function channelPostCount(token) {
    const {order} = (await api('GET', `/api/v4/channels/${CHANNEL_ID}/posts?since=${Date.now() - 60 * 60 * 1000}&per_page=200`, token)).body;
    return order.length;
}

// The thread's posts as the server counts them. `posts` is a map on 11.11.4
// (AGENTS.md, gotcha 17): its keys are counted, never a `length`.
const repliesStored = async (token, threadId) => {
    const {posts} = (await api('GET', `/api/v4/posts/${threadId}/thread`, token)).body;
    return Object.keys(posts).length;
};

async function main() {
    mkdirSync(OUT, {recursive: true});
    const {cdp, stop} = await startChrome();

    // What the run creates, removed whether it ends well or not.
    let token;
    let otherToken;
    let fresh;
    let spacer;

    try {
        const consoleErrors = [];
        let meAsked = 0;
        let meAnswered = 0;
        const isMe = (url) => /\/close-thread\/me$/.test(url);
        cdp.on((message) => {
            if (message.method === 'Runtime.exceptionThrown') {
                consoleErrors.push('exception: ' + (message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text).split('\n')[0]);
            }
            if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
                consoleErrors.push('console.error: ' + message.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ').slice(0, 200));
            }
            if (message.method === 'Network.requestWillBeSent' && isMe(message.params.request.url)) {
                meAsked++;
            }
            if (message.method === 'Network.responseReceived') {
                const {url, status} = message.params.response;
                if (isMe(url) && status === 200) {
                    meAnswered++;
                }
                if (url.includes('/plugins/close-thread/') || status >= 400) {
                    console.log(`      ${status} ${url.replace(BASE, '')}`);
                }
            }
        });

        await enable(cdp);

        // Sign in as the admin (a moderator) and hand the browser the session
        // the way the login page would.
        const session = await signInBrowser(cdp, ADMIN);
        token = session.token;
        const me = session.me;

        // A thread of the admin's to close from the menu. It follows a message
        // of another author's: a post right after the same author's is shown
        // compact, without the header the badge lives in.
        otherToken = (await signIn(OTHER)).token;
        spacer = (await api('POST', '/api/v4/posts', otherToken, {channel_id: CHANNEL_ID, message: 'close-thread check: spacer'})).body;
        fresh = (await api('POST', '/api/v4/posts', token, {channel_id: CHANNEL_ID, message: 'close-thread check: from the web app'})).body;
        await api('POST', '/api/v4/posts', token, {channel_id: CHANNEL_ID, root_id: fresh.id, message: 'a reply made while the thread was open'});

        // The question "is the user a moderator?" is lost when the page loads.
        // The plugin has to ask again: a moderator would see nothing on other
        // authors' posts until the page were reloaded.
        await cdp.send('Network.setBlockedURLs', {urls: ['*/plugins/close-thread/me']});
        await loadChannel(cdp, CHANNEL_NAME, DEMO, OUT);
        await cdp.send('Network.setBlockedURLs', {urls: []});
        await sleep(500);

        console.log('\n--- a moderator whose first question was lost');
        check('the question was asked and lost', meAsked >= 1 && meAnswered === 0, {meAsked, meAnswered});

        // 11.11.4 draws the menu that triggered the question before the answer
        // arrives: nothing is offered in it yet. Opened at most twice.
        let items = [];
        for (let opening = 0; opening < 2 && items.length === 0; opening++) {
            items = await openActionsMenu(cdp, spacer.id);
            await closeMenu(cdp);
        }
        check('the question is asked again, and "Close thread" is offered on another author\'s post without a reload',
            meAsked >= 3 && meAnswered >= 1 && items.length === 1 && items[0] === '🔒 Close thread', {items, meAsked, meAnswered});

        console.log('\n--- the thread closed earlier');
        let look = await lookAt(cdp, DEMO);
        check('the closed thread carries the badge', /^🔒\s*Discussion closed$/.test(look?.badge ?? ''), look);
        check('its reply icon is hidden', look?.replyDisplay === 'none', look);
        check('the badge explains itself on hover', look?.badgeTitle === 'The discussion in this thread is closed: new replies are not accepted.', look);
        await hover(cdp, `#post_${DEMO}`);
        await screenshot(cdp, OUT, '01-closed-thread.png');

        items = await openActionsMenu(cdp, DEMO);
        check('its menu offers to open the thread', items.length === 1 && items[0] === '🔓 Open thread', items);
        await screenshot(cdp, OUT, '02-menu-open-thread.png');
        await closeMenu(cdp);

        const idle = await evaluate(cdp, REPLY_STATE);
        check('nothing is locked while no thread is open', idle.lockedForms === 0 && idle.notice === null && idle.box === false, idle);

        console.log('\n--- an open thread, closed from the menu');
        look = await lookAt(cdp, fresh.id);
        check('an open thread has no badge and shows the reply icon', look?.badge === null && look?.replyDisplay !== 'none' && look?.replyDisplay !== 'missing', look);

        items = await openActionsMenu(cdp, fresh.id);
        check('its menu offers to close the thread', items.length === 1 && items[0] === '🔒 Close thread', items);
        await screenshot(cdp, OUT, '03-menu-close-thread.png');
        await clickMenuItem(cdp, '/Close thread/');

        try {
            await waitFor(cdp, `document.querySelector('#post_${fresh.id} .close-thread-badge') !== null`, 'the badge after closing', 8000);
        } catch (error) {
            console.log('      diagnostics:', await evaluate(cdp, `(() => {
                const post = document.getElementById('post_' + ${JSON.stringify(fresh.id)});
                const known = window.store?.getState?.()?.entities?.posts?.posts?.[${JSON.stringify(fresh.id)}];
                const header = post?.querySelector('.post-header, [class*="postHeader"], .post__header');
                return {
                    storedProps: known?.props,
                    badgesOnPage: document.querySelectorAll('.close-thread-badge').length,
                    headerHtml: header ? header.outerHTML.slice(0, 900) : null,
                    postClasses: post?.className,
                };
            })()`));
            await screenshot(cdp, OUT, '00-diag-badge.png');
            throw error;
        }
        look = await lookAt(cdp, fresh.id);
        check('the badge appears without reloading', /^🔒\s*Discussion closed$/.test(look.badge ?? ''), look);
        check('and the reply icon is gone', look.replyDisplay === 'none', look);
        await hover(cdp, `#post_${fresh.id}`);
        await screenshot(cdp, OUT, '04-closed-from-menu.png');

        const stored = (await api('GET', `/api/v4/posts/${fresh.id}`, token)).body.props;
        check('the server has the record', stored.thread_locked === 'true' && stored.thread_locked_by === me.id, stored);

        console.log('\n--- the closed thread in the sidebar: no reply box to type into');
        await openThreadInSidebar(cdp, fresh.id);
        await waitForReply(cdp, (state) => state.box, 'the thread view');
        const locked = await waitForReply(cdp, isLocked, 'the locked reply box');
        check('the reply box is taken away', locked.locked === true && locked.formDisplay === 'none', locked);
        check('and the reason stands in its place', locked.noticeShown && locked.notice === '🔒' + CLOSED_EN && locked.noticeHome === 'comment-create', locked);
        check('no other editor is left to type in', locked.editorsOutsideChannel.length === 0, locked.editorsOutsideChannel);
        check('the channel composer is untouched', locked.lockedForms === 1, locked.lockedForms);
        await sleep(500);
        await screenshot(cdp, OUT, '05-closed-thread-sidebar.png');

        const repliesBefore = await repliesStored(token, fresh.id);
        const channelBefore = await channelPostCount(token);
        const beforeTyping = await evaluate(cdp, TYPED_STATE);
        check('the reason holds the focus the reply box would have had', beforeTyping.focusOnReason && beforeTyping.channel === '', beforeTyping);

        // Just typed, as a user would, without clicking anywhere.
        await pressKeys(cdp, 'a reply nobody should see');
        await sleep(1500);
        const afterTyping = await evaluate(cdp, TYPED_STATE);
        check('typing reaches no reply box', afterTyping.reply === '' && afterTyping.error === null, afterTyping);
        const channelAfter = await channelPostCount(token);
        check('...nor the channel composer, and nothing is posted there', afterTyping.channel === '' && channelAfter === channelBefore, {channelBefore, channelAfter, channel: afterTyping.channel});
        const repliesAfterTyping = await repliesStored(token, fresh.id);
        check('nothing was stored', Number.isInteger(repliesBefore) && repliesAfterTyping === repliesBefore, {repliesBefore, repliesAfterTyping});

        console.log('\n--- opened again from the sidebar menu');
        items = await openActionsMenu(cdp, fresh.id, `#rhsPost_${fresh.id}`);
        check('the root post in the sidebar offers to open it too', items.length === 1 && items[0] === '🔓 Open thread', items);
        await clickMenuItem(cdp, '/Open thread/');
        const freed = await waitForReply(cdp, isFree, 'the reply box back after opening');
        check('the reply box is back without reloading', isFree(freed), freed);

        await typeReply(cdp, 'a reply after reopening');
        let repliesAfter = repliesBefore;
        for (let tick = 0; tick < 20 && repliesAfter === repliesBefore; tick++) {
            await sleep(300);
            repliesAfter = await repliesStored(token, fresh.id);
        }
        check('a reply can be sent again', repliesAfter === repliesBefore + 1, {repliesBefore, repliesAfter});

        items = await openActionsMenu(cdp, fresh.id, `#rhsPost_${fresh.id}`);
        check('closed again from the sidebar: the menu offers it', items.length === 1 && items[0] === '🔒 Close thread', items);
        await clickMenuItem(cdp, '/Close thread/');
        const relocked = await waitForReply(cdp, isLocked, 'the reply box locked again');
        check('the reply box is taken away again', isLocked(relocked), relocked);

        console.log('\n--- the closed thread on the Threads page');
        await cdp.send('Page.navigate', {url: `${BASE}/${TEAM}/threads/${fresh.id}`});
        await waitForReply(cdp, (state) => state.box, 'the thread on the Threads page');
        const onThreads = await waitForReply(cdp, isLocked, 'the locked reply box on the Threads page');
        check('the reply box is taken away there as well', onThreads.locked === true && onThreads.formDisplay === 'none', onThreads);
        check('with the reason in its place', onThreads.noticeShown && onThreads.notice === '🔒' + CLOSED_EN && onThreads.editorsOutsideChannel.length === 0, onThreads);
        check('holding the focus there as well', (await evaluate(cdp, TYPED_STATE)).focusOnReason);
        await pressKeys(cdp, 'typed on the Threads page');
        await sleep(1000);
        const typedHere = await evaluate(cdp, TYPED_STATE);
        check('typing reaches no box there either', typedHere.reply === '' && typedHere.channel === null && typedHere.focusOnReason, typedHere);
        await sleep(500);
        await screenshot(cdp, OUT, '06-closed-thread-threads-page.png');

        console.log('\n--- the closed thread in a window of its own');
        await cdp.send('Page.navigate', {url: `${BASE}/_popout/thread/${TEAM}/${fresh.id}`});
        await waitForReply(cdp, (state) => state.box, 'the thread in its window');
        const inWindow = await waitForReply(cdp, isLocked, 'the locked reply box in the window');
        check('the reply box is taken away there as well', inWindow.locked === true && inWindow.formDisplay === 'none' && inWindow.noticeShown, inWindow);
        check('holding the focus', (await evaluate(cdp, TYPED_STATE)).focusOnReason);
        await sleep(500);
        await screenshot(cdp, OUT, '07-closed-thread-window.png');

        console.log('\n--- browser console during the session');
        const pluginErrors = consoleErrors.filter((line) => /close-thread/i.test(line));
        check('no error from the plugin in the console', pluginErrors.length === 0, pluginErrors);
        console.log('      other console errors:', consoleErrors.length ? consoleErrors : 'none');

        const failed = results.filter((ok) => !ok).length;
        console.log(`\n${results.length - failed} passed, ${failed} failed`);
        process.exitCode = failed ? 1 : 0;
    } finally {
        await stop();
        if (fresh) {
            await api('DELETE', `/api/v4/posts/${fresh.id}`, token);
        }
        if (spacer) {
            await api('DELETE', `/api/v4/posts/${spacer.id}`, otherToken);
        }
    }
}

// Chrome is stopped in main()'s finally, before the promise settles.
main().then(
    () => process.exit(process.exitCode ?? 0),
    (error) => {
        console.error('UI check stopped:', error.message || error);
        process.exit(1);
    },
);
