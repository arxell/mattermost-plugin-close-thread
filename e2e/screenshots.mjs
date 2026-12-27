#!/usr/bin/env node
// Takes the screenshots of the README on a local Mattermost: a channel with a
// few threads is created, one thread is closed, and the web app is captured in
// a headless Chrome — the closed thread in the channel, the menu of an open
// thread, and the closed thread opened in the sidebar, without its reply box.
// The channel is removed afterwards, whether it ends well or not; the images
// stay where they were put.
//
//   MM_BASE=http://localhost:8065 node e2e/screenshots.mjs          # into docs/images
//   node e2e/screenshots.mjs shots                                   # elsewhere, to look first
//
// The browser is the admin of dev/setup.py, a moderator, and the web app speaks
// English. Needs what ui-check.mjs needs: Chrome or Chromium (CHROME_BIN when
// it is not at the usual place on macOS) and Node 22 or newer.
import {mkdirSync} from 'node:fs';

import {
    ADMIN,
    TEAM,
    api,
    closeAnnouncementBars,
    closeMenu,
    enable,
    hover,
    loadChannel,
    openActionsMenu,
    openThreadInSidebar,
    parkMouse,
    refuseRemote,
    screenshot,
    signIn,
    signInBrowser,
    sleep,
    startChrome,
    waitFor,
} from './browser.mjs';

const OUT = process.argv[2] || 'docs/images';

// The script posts and deletes on the server: a local server only.
refuseRemote('this script posts and deletes messages');

// The channel of the screenshots and what is said in it: who, what, and the
// post it answers, by its number in this list. The threads' roots follow posts
// of other authors: a post right after the same author's is shown compact,
// without the header the mark lives in (AGENTS.md, gotcha 16). The name is a
// new one every time — a deleted channel is archived and keeps its name — and
// never shows: the web app names the display name.
const CHANNEL = {name: `design-review-${Math.random().toString(16).slice(2, 6)}`, display_name: 'Design Review', type: 'O'};
const CONVERSATION = [
    ['anton', 'Release 2.4 goes out on Thursday night — the regression pass is on Wednesday.'],
    ['ilya', 'Noted. I\'ll be online for the deploy; ping me if the migration stalls.'],
    ['sasha', 'The checkout redesign is ready for review — comments welcome until Friday.'],
    ['anton', 'Thanks — I\'ll go through the payment step this afternoon.', 2],
    ['ilya', 'Onboarding: do we ship the modal wizard or the side panel? Mockups are in Figma.'],
    ['sasha', 'Side panel — the wizard blocks the workspace, and hardly anyone finishes it.', 4],
    ['anton', 'Agreed, the side panel. Closing this; the decision is in the design doc.', 4],
    ['sasha', 'Standup moved to 10:30 tomorrow.'],
];
const OPEN_THREAD = 2; // the thread whose menu shows "Close thread"
const CLOSED_THREAD = 4; // the thread that is closed, by its author

// The reason stands where the reply box was, and the form of the reply box is
// taken away.
const LOCKED = `(() => {
    const notice = document.querySelector('.close-thread-notice');
    const form = document.getElementById('reply_textbox')?.closest('form');
    return Boolean(notice && notice.getClientRects().length > 0 && form && getComputedStyle(form).display === 'none');
})()`;

// What an error of the browser console says, or nothing for any other message.
function errorText(message) {
    if (message.method === 'Runtime.exceptionThrown') {
        return message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text;
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
        return message.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ');
    }
    return '';
}

async function main() {
    mkdirSync(OUT, {recursive: true});
    const {cdp, stop} = await startChrome();

    const tokens = {};
    let channel;

    try {
        for (const username of [ADMIN, 'ilya', 'sasha']) {
            tokens[username] = (await signIn(username)).token;
        }

        const team = (await api('GET', `/api/v4/teams/name/${TEAM}`, tokens[ADMIN])).body;
        const made = await api('POST', '/api/v4/channels', tokens[ADMIN], {team_id: team.id, ...CHANNEL});
        if (made.status !== 201) {
            throw new Error(`cannot create the channel: HTTP ${made.status} ${JSON.stringify(made.body)}`);
        }
        channel = made.body;
        for (const username of ['ilya', 'sasha']) {
            const {body: user} = await api('GET', `/api/v4/users/username/${username}`, tokens[ADMIN]);
            await api('POST', `/api/v4/channels/${channel.id}/members`, tokens[ADMIN], {user_id: user.id});
        }

        const posts = [];
        for (const [username, message, answers] of CONVERSATION) {
            const posted = await api('POST', '/api/v4/posts', tokens[username], {
                channel_id: channel.id,
                message,
                root_id: answers === undefined ? '' : posts[answers].id,
            });
            if (posted.status !== 201) {
                throw new Error(`cannot post "${message}": HTTP ${posted.status}`);
            }
            posts.push(posted.body);
            await sleep(300); // the posts of a thread are ordered by the millisecond
        }

        const open = posts[OPEN_THREAD];
        const closed = posts[CLOSED_THREAD];
        const locked = await api('POST', `/plugins/close-thread/threads/${closed.id}/lock`, tokens[CONVERSATION[CLOSED_THREAD][0]]);
        if (locked.status !== 200) {
            throw new Error(`cannot close the thread: HTTP ${locked.status} ${JSON.stringify(locked.body)} — is the plugin installed?`);
        }

        const consoleErrors = [];
        cdp.on((message) => {
            const text = errorText(message);
            if (text && /close-thread/i.test(text)) {
                consoleErrors.push(text.split('\n')[0]);
            }
        });
        await enable(cdp);
        await signInBrowser(cdp, ADMIN);

        // The first visit shows the posts as unread, and says so above them:
        // the channel is opened a second time, as a reader who has been here
        // before would see it.
        await loadChannel(cdp, CHANNEL.name, closed.id, OUT);
        await sleep(2000);
        await loadChannel(cdp, CHANNEL.name, closed.id, OUT);
        await waitFor(cdp, `document.querySelector('#post_${closed.id} .close-thread-badge') !== null`, 'the mark of the closed thread');
        await closeAnnouncementBars(cdp);
        await sleep(500);

        console.log('\n--- the closed thread in the channel');
        await hover(cdp, `#post_${closed.id}`);
        await screenshot(cdp, OUT, 'closed-thread.png');
        console.log('      closed-thread.png');

        console.log('--- the menu of an open thread');
        const items = await openActionsMenu(cdp, open.id);
        if (!items.includes('🔒 Close thread')) {
            throw new Error(`the menu of the open thread offers ${JSON.stringify(items)}, not "🔒 Close thread"`);
        }
        await screenshot(cdp, OUT, 'menu-close-thread.png');
        console.log('      menu-close-thread.png');
        await closeMenu(cdp);

        console.log('--- the closed thread in the sidebar');
        await openThreadInSidebar(cdp, closed.id);
        await waitFor(cdp, LOCKED, 'the reason in place of the reply box');
        await parkMouse(cdp);
        await sleep(700);
        await screenshot(cdp, OUT, 'closed-thread-reply-box.png');
        console.log('      closed-thread-reply-box.png');

        if (consoleErrors.length) {
            console.log(`\n${consoleErrors.length} error(s) from the plugin in the browser console:`);
            consoleErrors.forEach((line) => console.log(`      ${line}`));
            process.exitCode = 1;
        }
        console.log(`\nscreenshots taken into ${OUT}`);
    } finally {
        await stop();
        if (channel) {
            const removed = await api('DELETE', `/api/v4/channels/${channel.id}`, tokens[ADMIN]);
            console.log(`      channel removed: HTTP ${removed.status}`);
        }
    }
}

main().then(
    () => process.exit(process.exitCode ?? 0),
    (error) => {
        console.error('Screenshots stopped:', error.message || error);
        process.exit(1);
    },
);
