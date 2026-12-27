// The headless Chrome the browser scripts of e2e/ drive — ui-check.mjs, the
// check of the web app, and screenshots.mjs, which takes the images of the
// README — and the calls to the REST API of the local server they share.
//
// The scripts post and delete with the accounts of dev/setup.py: a server that
// is not local is refused (refuseRemote).
import {spawn} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// The server, and the accounts of dev/setup.py.
export const BASE = (process.env.MM_BASE || 'http://localhost:8065').replace(/\/$/, '');
export const HOST = new URL(BASE).hostname;
export const PASSWORD = process.env.MM_PASSWORD || 'Passw0rd123!';
export const ADMIN = process.env.MM_ADMIN || 'anton';

// The team and the channel the web app's routes name (the routes take names,
// not ids: docs/api.md).
export const TEAM = process.env.MM_TEAM || 'local';
export const CHANNEL_NAME = process.env.MM_CHANNEL_NAME || 'dev';

// Chrome, and the port its debugging protocol is reached on — another one for
// each script running at a time. (Not MM_PORT: that is the server's port in
// dev/docker-compose.yml.)
export const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const DEBUG_PORT = Number(process.env.CHROME_DEBUG_PORT || 9333);

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The scripts post and delete on the server: a local server only.
export function refuseRemote(what) {
    if (!['localhost', '127.0.0.1', '::1'].includes(HOST) && process.env.E2E_ALLOW_ANY_HOST !== '1') {
        console.error(`refusing to run against ${BASE}: ${what}, so this is for a local server only (E2E_ALLOW_ANY_HOST=1 to insist)`);
        process.exit(2);
    }
}

// The values dev/setup.py prints, without which a script cannot run.
export function requireEnv(...names) {
    for (const name of names) {
        if (!process.env[name]) {
            console.error(`set ${name}: dev/setup.py prints it`);
            process.exit(2);
        }
    }
}

export async function api(method, path, token, body) {
    const res = await fetch(BASE + path, {
        method,
        headers: {'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', Authorization: `Bearer ${token}`},
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return {status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null};
}

// Signs in the way the login page does: the session cookies come with the
// answer. `csrf` is undefined when the server sets none.
export async function signIn(username) {
    const res = await fetch(BASE + '/api/v4/users/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest'},
        body: JSON.stringify({login_id: username, password: PASSWORD}),
    });
    if (!res.ok) {
        throw new Error(`cannot sign in as ${username}: HTTP ${res.status} — was dev/setup.py run for ${BASE}?`);
    }
    return {
        token: res.headers.get('token'),
        csrf: /MMCSRF=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1],
    };
}

// Starts Chrome on a profile of its own — nothing of the developer's browser
// is touched, and nothing is left afterwards — and connects to its debugging
// protocol. The events of the page arrive through `cdp.on(listener)`; enable
// the domains first (enable). `stop()` ends the browser and removes the
// profile, and is what a script calls when it is done, well or not.
export async function startChrome() {
    const profile = mkdtempSync(join(tmpdir(), 'close-thread-'));
    const chrome = spawn(CHROME, [
        '--headless=new',
        `--remote-debugging-port=${DEBUG_PORT}`,
        `--user-data-dir=${profile}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--window-size=1400,1000',
        'about:blank',
    ], {stdio: 'ignore'});

    let notStarted;
    chrome.on('error', (error) => {
        notStarted = error;
    });

    let page;
    for (let attempt = 0; attempt < 40 && !page && !notStarted; attempt++) {
        try {
            const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
            page = targets.find((target) => target.type === 'page');
        } catch {
            // Not listening yet.
        }
        if (!page) {
            await sleep(250);
        }
    }

    const stop = async () => {
        chrome.kill('SIGTERM');

        // The temporary profile goes with the browser that used it.
        await sleep(300);
        try {
            rmSync(profile, {recursive: true, force: true});
        } catch {
            // A file Chrome still holds; the temporary folder is the OS's to clean.
        }
    };

    if (notStarted) {
        await stop();
        throw new Error(`cannot start Chrome at ${CHROME}: ${notStarted.message} — set CHROME_BIN`);
    }
    if (!page) {
        await stop();
        throw new Error(`Chrome did not answer on port ${DEBUG_PORT} in ten seconds — is another script using it? CHROME_DEBUG_PORT picks another port`);
    }

    const cdp = new CDP(new WebSocket(page.webSocketDebuggerUrl));
    try {
        await new Promise((resolve, reject) => {
            cdp.ws.addEventListener('open', resolve, {once: true});
            cdp.ws.addEventListener('error', () => reject(new Error('the debugging socket of Chrome did not open')), {once: true});
        });
    } catch (error) {
        await stop();
        throw error;
    }

    return {cdp, stop};
}

export async function enable(cdp) {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
}

// Signs the browser in as `username`: the session cookies are set the way the
// login page would set them.
export async function signInBrowser(cdp, username) {
    const session = await signIn(username);
    const me = (await api('GET', '/api/v4/users/me', session.token)).body;
    await cdp.send('Network.setCookie', {name: 'MMAUTHTOKEN', value: session.token, domain: HOST, path: '/', httpOnly: true});
    await cdp.send('Network.setCookie', {name: 'MMUSERID', value: me.id, domain: HOST, path: '/'});
    await cdp.send('Network.setCookie', {name: 'MMCSRF', value: session.csrf, domain: HOST, path: '/'});

    return {token: session.token, me};
}

export class CDP {
    constructor(ws) {
        this.ws = ws;
        this.id = 0;
        this.pending = new Map();
        this.listeners = [];
        ws.addEventListener('message', (event) => {
            const message = JSON.parse(event.data);
            if (message.id) {
                const waiter = this.pending.get(message.id);
                this.pending.delete(message.id);
                if (message.error) {
                    waiter.reject(new Error(message.error.message));
                } else {
                    waiter.resolve(message.result);
                }
            } else {
                this.listeners.forEach((listener) => listener(message));
            }
        });
    }

    send(method, params = {}) {
        const id = ++this.id;
        return new Promise((resolve, reject) => {
            this.pending.set(id, {resolve, reject});
            this.ws.send(JSON.stringify({id, method, params}));
        });
    }

    on(listener) {
        this.listeners.push(listener);
    }
}

export async function evaluate(cdp, expression) {
    const {result, exceptionDetails} = await cdp.send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
    if (exceptionDetails) {
        throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    }
    return result.value;
}

export async function waitFor(cdp, expression, label, timeout = 20000) {
    const started = Date.now();
    let lastError;
    while (Date.now() - started < timeout) {
        try {
            const value = await evaluate(cdp, expression);
            if (value) {
                return value;
            }
        } catch (error) {
            lastError = error;
        }
        await sleep(250);
    }
    throw new Error(`timeout waiting for ${label}${lastError ? ` (${lastError.message})` : ''}`);
}

export async function screenshot(cdp, directory, name) {
    const {data} = await cdp.send('Page.captureScreenshot', {format: 'png'});
    writeFileSync(join(directory, name), Buffer.from(data, 'base64'));
}

// Hovering is what shows the post toolbar in the web app.
export async function hover(cdp, selector) {
    const rect = await evaluate(cdp, `(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) { return null; }
        el.scrollIntoView({block: 'center'});
        const r = el.getBoundingClientRect();
        return {x: r.left + r.width / 2, y: r.top + r.height / 2};
    })()`);
    if (!rect) {
        throw new Error(`no element ${selector} to hover`);
    }
    await cdp.send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: Math.round(rect.x), y: Math.round(rect.y)});
    await sleep(300);
}

// Opens the channel in the web app, until the post `postId` is on screen and
// the web app has settled. A browser the server has not seen before is shown a
// landing page first ("View in Browser"), asked whether to open the desktop
// app, and an account new to the server gets the "Welcome to Mattermost" tour,
// which dims the channel: all are waved away. When the posts do not come, what
// the page shows is written down, with `00-diag.png` in `directory`, and the
// error is thrown on.
export async function loadChannel(cdp, channelName, postId, directory) {
    await cdp.send('Page.navigate', {url: `${BASE}/${TEAM}/channels/${channelName}`});
    try {
        await waitFor(cdp, `(() => {
            const button = [...document.querySelectorAll('button, a')].find((el) => /^(View in Browser|No thanks, I'll figure it out myself)$/i.test(el.textContent.trim()));
            if (button) { button.click(); }
            return document.querySelector('#post_${postId}') && !document.querySelector('[role="dialog"]') ? 'app' : null;
        })()`, 'the channel posts', 30000);

        // The posts are drawn under the loading screen while it fades out.
        await waitFor(cdp, `(() => {
            const screen = document.getElementById('initialPageLoadingScreen');
            return !screen || getComputedStyle(screen).opacity === '0' || screen.getBoundingClientRect().height === 0 ? 'settled' : null;
        })()`, 'the web app to settle');
    } catch (error) {
        await screenshot(cdp, directory, '00-diag.png');
        console.log('      diagnostics:', await evaluate(cdp, `({
            url: location.href,
            posts: [...document.querySelectorAll('[id^="post_"]')].map((el) => el.id).slice(0, 12)],
            modals: [...document.querySelectorAll('[role="dialog"]')].map((el) => el.innerText.slice(0, 200)),
            bodyText: document.body.innerText.slice(0, 400),
        })`));
        throw error;
    }
}

// Closes the banners of the web app at the top of the page — Preview Mode, a
// request to show notifications — the way their × does.
export async function closeAnnouncementBars(cdp) {
    for (let bar = 0; bar < 5; bar++) {
        const closed = await evaluate(cdp, `(() => {
            const close = document.querySelector('.announcement-bar__close');
            if (!close) { return false; }
            close.click();
            return true;
        })()`);
        if (!closed) {
            return;
        }
        await sleep(400);
    }
}

// Moves the mouse off the posts: no toolbar of a hovered post in the picture.
export async function parkMouse(cdp, x = 1100, y = 400) {
    await cdp.send('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
    await sleep(400);
}

// Opens the "Message actions" menu of a post and returns what it offers that
// has to do with a thread. The post is looked up in `container`: the channel,
// or the sidebar's thread. The button is `<prefix>_button_<postId>` on 11.11.4;
// the plugin's items come in a moment after the web app's own, so the list is
// read once it has stopped changing. The menu stays open.
export async function openActionsMenu(cdp, postId, container = `#post_${postId}`) {
    const button = `button[id$="_button_${postId}"]`;
    const read = `[...new Set([...document.querySelectorAll('[role="menuitem"], [role="menu"] button, [role="menu"] a, .dropdown-menu li')]
        .map((el) => el.textContent.trim().replace(/\\s+/g, ' ')).filter((text) => /thread|discussion|тред|обсуждение/i.test(text)))]`;
    await hover(cdp, container);
    await waitFor(cdp, `!!document.querySelector(${JSON.stringify(container)})?.querySelector(${JSON.stringify(button)})`,
        `actions button of ${postId} in ${container}`);
    await evaluate(cdp, `document.querySelector(${JSON.stringify(container)}).querySelector(${JSON.stringify(button)}).click()`);
    await waitFor(cdp, read, 'the menu');
    let items = [];
    for (let tick = 0; tick < 20; tick++) {
        await sleep(250);
        const next = await evaluate(cdp, read);
        if (next.length === items.length && next.every((item, index) => item === items[index])) {
            return next;
        }
        items = next;
    }
    return items;
}

export async function clickMenuItem(cdp, pattern) {
    const point = await evaluate(cdp, `(() => {
        const el = [...document.querySelectorAll('[role="menuitem"], [role="menu"] button, [role="menu"] a')]
            .find((item) => ${pattern}.test(item.textContent));
        if (!el) { throw new Error('no menu item ' + ${pattern}); }
        const r = el.getBoundingClientRect();
        return {x: r.left + r.width / 2, y: r.top + r.height / 2};
    })()`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await cdp.send('Input.dispatchMouseEvent', {type, x: Math.round(point.x), y: Math.round(point.y), button: 'left', clickCount: 1});
        await sleep(80);
    }
}

export async function closeMenu(cdp) {
    await cdp.send('Input.dispatchKeyEvent', {type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});
    await cdp.send('Input.dispatchKeyEvent', {type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});
    await sleep(300);
}

// The thread opens in the sidebar the way it does for a reader: through the
// reply count under the post.
export async function openThreadInSidebar(cdp, postId) {
    await hover(cdp, `#post_${postId}`);
    await evaluate(cdp, `(() => {
        const link = [...document.querySelectorAll('#post_${postId} a, #post_${postId} button, #post_${postId} [role="button"]')]
            .find((el) => /^\\d+ repl(?:y|ies)$/i.test(el.textContent.trim()));
        if (!link) { throw new Error('no reply-count link under the post'); }
        link.click();
    })()`);
}
