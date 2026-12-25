#!/usr/bin/env python3
"""End-to-end checks of the close-thread plugin against a real server, through its REST API.

Creates its own threads in the channel, checks what the server does and what
the plugin routes answer, and removes what it created — whether it ends well
or not.

    MM_BASE=http://localhost:8066 MM_CHANNEL=<channel id> MM_DEMO=<post id> python3 e2e/api-check.py

MM_CHANNEL is the channel the threads go to ("dev" of dev/setup.py). MM_DEMO is
the root post of a thread the setup left open: this check closes it, opens it
and closes it again, and leaves it closed — which e2e/ui-check.mjs expects.

dev/setup.py prints both values. The accounts and their password are those of
dev/setup.py (MM_ADMIN, MM_OTHER, MM_PASSWORD to change them).
"""
import http.cookiejar
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid

BASE = os.environ.get('MM_BASE', 'http://localhost:8065').rstrip('/')
CHANNEL = os.environ.get('MM_CHANNEL', '')
PLUGIN = 'close-thread'
# The thread the setup left in the channel.
DEMO = os.environ.get('MM_DEMO', '')
PASSWORD = os.environ.get('MM_PASSWORD', 'Passw0rd123!')
ADMIN = os.environ.get('MM_ADMIN', 'anton')
OTHERS = ('ilya', 'sasha')

P = f'/plugins/{PLUGIN}'  # where the server mounts plugin routes; confirmed below
LEGACY = f'/api/v4/plugins/{PLUGIN}'
CLOSED_EN = 'This thread is closed: new replies are not accepted.'
LOCKED_EN = 'This thread is closed. To open it, use the "Open thread" action in the post menu.'


def refuse_dangerous_target():
    """The checks post, delete and change the Moderators setting: a local server only."""
    host = urllib.parse.urlsplit(BASE).hostname
    if host not in ('localhost', '127.0.0.1', '::1') and os.environ.get('E2E_ALLOW_ANY_HOST') != '1':
        sys.exit(f'refusing to run against {BASE}: these checks post, delete and change the '
                 'Moderators setting, so they are for a local server only (E2E_ALLOW_ANY_HOST=1 to insist)')
    for name in ('MM_CHANNEL', 'MM_DEMO'):
        if not os.environ.get(name):
            sys.exit(f'set {name}: dev/setup.py prints it')


def call(method, path, token=None, body=None, headers=None):
    hdrs = dict(headers or {})
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        hdrs['Content-Type'] = 'application/json'
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=hdrs)
    if token:
        req.add_header('Authorization', 'Bearer ' + token)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            text = resp.read().decode()
            return resp.status, (json.loads(text) if text else None)
    except urllib.error.HTTPError as err:
        text = err.read().decode()
        try:
            return err.code, json.loads(text)
        except ValueError:
            return err.code, text


def login(username):
    req = urllib.request.Request(
        BASE + '/api/v4/users/login',
        data=json.dumps({'login_id': username, 'password': PASSWORD}).encode(),
        method='POST',
        headers={'Content-Type': 'application/json'},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.headers['Token'], json.loads(resp.read())
    except urllib.error.HTTPError as err:
        sys.exit(f'cannot sign in as {username}: HTTP {err.code} — was dev/setup.py run for {BASE}?')


results = []


def check(name, ok, detail=''):
    results.append(ok)
    line = ('PASS  ' if ok else 'FAIL  ') + name
    if detail != '':
        line += '   ' + str(detail)
    print(line)


def main():
    global P
    refuse_dangerous_target()

    admin_t, admin = login(ADMIN)
    ilya_t, ilya = login(OTHERS[0])
    sasha_t, sasha = login(OTHERS[1])
    ilya_id, sasha_id = ilya['id'], sasha['id']
    created = []
    created_channels = []

    def me(token):
        return call('GET', P + '/me', token)

    def new_root(token, message, channel=CHANNEL):
        status, body = call('POST', '/api/v4/posts', token, {'channel_id': channel, 'message': message})
        assert status == 201, (status, body)
        created.append(body['id'])
        return body['id']

    def reply(token, root_id, message='test reply'):
        return call('POST', '/api/v4/posts', token, {'channel_id': CHANNEL, 'root_id': root_id, 'message': message})

    def lock(token, post_id):
        return call('POST', P + f'/threads/{post_id}/lock', token)

    def unlock(token, post_id):
        return call('POST', P + f'/threads/{post_id}/unlock', token)

    def props(post_id):
        return call('GET', '/api/v4/posts/' + post_id, admin_t)[1]['props']

    def set_moderators(value):
        return call('PUT', '/api/v4/config/patch', admin_t, {'PluginSettings': {'Plugins': {PLUGIN: {'Moderators': value}}}})

    original_moderators = None

    try:
        for prefix in (P, LEGACY):
            if call('GET', prefix + '/me', admin_t)[0] != 404:
                P = prefix
                break
        print(f'plugin routes answer at {P}')

        print('\n--- who is a moderator (settings empty)')
        _, original = call('GET', '/api/v4/config', admin_t)
        original_moderators = original['PluginSettings'].get('Plugins', {}).get(PLUGIN, {}).get('Moderators', '')
        print('Moderators setting before the run:', repr(original_moderators))
        set_moderators('')
        check('admin is a moderator', me(admin_t) == (200, {'moderator': True}), me(admin_t))
        check('plain user is not', me(sasha_t) == (200, {'moderator': False}), me(sasha_t))
        check('plugin route without a session is 401', call('POST', P + f'/threads/{DEMO}/lock')[0] == 401)

        print('\n--- the author closes the thread')
        root = new_root(ilya_t, 'close-thread check: author closes')
        status, first = reply(sasha_t, root)
        check('a reply to an open thread is accepted', status == 201, status)

        status, body = lock(sasha_t, root)
        check('another member cannot close it: 403', status == 403, (status, body))

        status, body = lock(ilya_t, root)
        check('the author closes it: 200', (status, body) == (200, {'post_id': root, 'closed': True}), (status, body))
        record = props(root)
        check('the lock is recorded in the root post props',
              record.get('thread_locked') == 'true' and record.get('thread_locked_by') == ilya_id and isinstance(record.get('thread_locked_at'), int),
              record)
        status, body = lock(ilya_t, root)
        check('closing a thread that is closed changes nothing: 200, the record as it was',
              (status, body) == (200, {'post_id': root, 'closed': True}) and props(root) == record, (status, props(root)))

        status, body = reply(sasha_t, root)
        check('a member\'s reply is declined: 400', status == 400 and body.get('message') == 'Post rejected by plugin. ' + CLOSED_EN, (status, body))
        status, body = reply(ilya_t, root)
        check('the author\'s own reply is declined too: 400', status == 400 and CLOSED_EN in body.get('message', ''), (status, body))
        status, body = reply(admin_t, root)
        check('an admin\'s reply is declined as well: 400', status == 400, (status, body))
        stored = call('GET', f'/api/v4/posts/{root}/thread', admin_t)[1]
        check('no reply was stored', stored['order'].count(first['id']) == 1 and len(stored['posts']) == 2)

        status, body = unlock(sasha_t, root)
        check('another member cannot open it: 403', status == 403, (status, body))
        status, body = lock(sasha_t, root)
        check('nor close it again: 403', status == 403, (status, body))

        print('\n--- the lock survives editing')
        status, body = call('PUT', f'/api/v4/posts/{root}', ilya_t, {'id': root, 'channel_id': CHANNEL, 'message': 'edited, lock dropped', 'props': {'attachments': None}})
        check('an edit that drops the lock is declined: 400', status == 400 and LOCKED_EN in body.get('message', ''), (status, body))
        status, body = call('PUT', f'/api/v4/posts/{root}/patch', ilya_t, {'props': {}})
        check('a PATCH with empty props is declined: 400', status == 400, (status, body))
        check('the lock is still there', props(root).get('thread_locked') == 'true', props(root))

        kept = dict(record)
        status, body = call('PUT', f'/api/v4/posts/{root}/patch', ilya_t, {'message': 'edited, lock kept'})
        check('an edit that leaves props alone goes through: 200', status == 200 and body['props'].get('thread_locked') == 'true', (status, body))
        status, body = call('PUT', f'/api/v4/posts/{root}', ilya_t, {'id': root, 'channel_id': CHANNEL, 'message': 'edited once more', 'props': kept})
        check('an edit that carries the lock goes through: 200', status == 200 and body['props'] == kept, (status, body))

        status, body = call('PUT', f'/api/v4/posts/{first["id"]}', sasha_t, {'id': first['id'], 'channel_id': CHANNEL, 'message': 'reply edited in a closed thread'})
        check('an existing reply can still be edited: 200', status == 200, (status, body))

        print('\n--- the author opens the thread')
        status, body = unlock(ilya_t, root)
        check('the author opens the thread they closed: 200', (status, body) == (200, {'post_id': root, 'closed': False}), (status, body))
        check('the record is gone, other props stay', not any(k in props(root) for k in ('thread_locked', 'thread_locked_by', 'thread_locked_at')), props(root))
        status, body = reply(sasha_t, root, 'after reopening')
        check('replies are accepted again: 201', status == 201, (status, body))
        status, body = unlock(ilya_t, root)
        check('opening a thread that is open changes nothing: 200', (status, body) == (200, {'post_id': root, 'closed': False}), (status, body))
        status, body = unlock(sasha_t, root)
        check('...and another member is refused on it as on a closed one: 403', status == 403, (status, body))

        print('\n--- a moderator from the settings')
        set_moderators(sasha['username'])
        check('a listed username becomes a moderator at once', me(sasha_t) == (200, {'moderator': True}), me(sasha_t))
        check('and nobody else does', me(ilya_t) == (200, {'moderator': False}), me(ilya_t))

        foreign = new_root(ilya_t, 'close-thread check: moderator closes')
        status, body = lock(sasha_t, foreign)
        check('the moderator closes another author\'s thread: 200', (status, body) == (200, {'post_id': foreign, 'closed': True}), (status, body))
        check('the record names the moderator', props(foreign).get('thread_locked_by') == sasha_id, props(foreign))
        status, body = reply(ilya_t, foreign)
        check('the author\'s reply is declined: 400', status == 400, (status, body))
        status, body = unlock(ilya_t, foreign)
        check('the author cannot open the moderator\'s closure: 403', status == 403, (status, body))
        check('...and it stays closed', props(foreign).get('thread_locked') == 'true', props(foreign))
        status, body = unlock(admin_t, foreign)
        check('an admin can open it: 200', (status, body) == (200, {'post_id': foreign, 'closed': False}), (status, body))
        lock(sasha_t, foreign)
        status, body = unlock(sasha_t, foreign)
        check('the moderator opens it: 200', (status, body) == (200, {'post_id': foreign, 'closed': False}), (status, body))

        set_moderators(f'  {ilya["username"].upper()} ,\n{sasha["username"]}')
        check('listed by username regardless of case', (me(ilya_t), me(sasha_t)) == ((200, {'moderator': True}), (200, {'moderator': True})), (me(ilya_t), me(sasha_t)))
        set_moderators(sasha_id)
        check('listed by user ID', me(sasha_t) == (200, {'moderator': True}) and me(ilya_t) == (200, {'moderator': False}), (me(sasha_t), me(ilya_t)))
        set_moderators('')

        print('\n--- not a thread root, unknown post, language')
        status, body = lock(ilya_t, first['id'])
        check('a reply is not a thread root: 400', status == 400, (status, body))
        status, body = lock(ilya_t, 'aaaaaaaaaaaaaaaaaaaaaaaaaa')
        check('an unknown post: 404', status == 404, (status, body))
        status, body = call('POST', P + '/threads/12/lock', ilya_t)
        check('a malformed id is not routed: 404', status == 404, (status, body))
        status, body = call('GET', P + '/nothing-here', ilya_t)
        check('an unknown route: 404', status == 404, (status, body))

        status, body = call('PUT', f'/api/v4/users/{ilya_id}/patch', admin_t, {'locale': 'ru'})
        check('locale set for the check', status == 200, (status, body))
        try:
            lock(ilya_t, root)  # root is open again: close it as its author
            status, body = reply(ilya_t, root)
            check('the decline is in the user\'s language',
                  status == 400 and body.get('message') == 'Post rejected by plugin. Обсуждение в этом треде закрыто: новые ответы не принимаются.', (status, body))
            status, body = call('PUT', f'/api/v4/posts/{root}/patch', ilya_t, {'props': {}})
            check('the edit decline too',
                  status == 400 and 'Этот тред закрыт.' in body.get('message', ''), (status, body))
        finally:
            call('PUT', f'/api/v4/users/{ilya_id}/patch', admin_t, {'locale': ilya['locale'] or 'en'})

        print('\n--- a channel the caller cannot read')
        # A private channel ilya creates: of the three only ilya is in it.
        team = call('GET', '/api/v4/channels/' + CHANNEL, admin_t)[1]
        status, private = call('POST', '/api/v4/channels', ilya_t,
                               {'team_id': team['team_id'], 'name': 'close-thread-check-' + uuid.uuid4().hex[:8],
                                'display_name': 'Close Thread check (private)', 'type': 'P'})
        assert status == 201, (status, private)
        private_id = private['id']
        created_channels.append(private_id)
        secret = new_root(ilya_t, 'close-thread check: a private channel', private_id)
        created.remove(secret)  # the channel goes with its posts, in the cleanup
        status, body = lock(ilya_t, secret)
        check('the author closes a thread there: 200', (status, body) == (200, {'post_id': secret, 'closed': True}), (status, body))
        status, body = call('POST', f'/api/v4/channels/{private_id}/members', ilya_t, {'user_id': sasha_id})
        check('sasha is added to the channel for the check', status == 201, (status, body))
        status, body = lock(sasha_t, secret)
        check('a member who is neither the author nor a moderator: 403', status == 403, (status, body))
        status, body = unlock(sasha_t, secret)
        check('...and cannot open it either: 403', status == 403, (status, body))

        call('DELETE', f'/api/v4/channels/{private_id}/members/{sasha_id}', ilya_t)
        unknown = lock(sasha_t, 'aaaaaaaaaaaaaaaaaaaaaaaaaa')
        check('a member of another channel gets the answer to an unknown post: 404', lock(sasha_t, secret) == unknown == (404, 'post not found\n'), (lock(sasha_t, secret), unknown))
        set_moderators(sasha['username'])
        status, body = lock(sasha_t, secret)
        check('a moderator who is not in the channel gets the same 404', (status, body) == unknown, (status, body))
        check('...and the thread is as it was', props(secret).get('thread_locked_by') == ilya_id, props(secret))
        set_moderators('')

        status, body = unlock(admin_t, secret)
        check('a system admin who is not in the channel opens it: 200', (status, body) == (200, {'post_id': secret, 'closed': False}), (status, body))
        status, body = lock(admin_t, secret)
        check('...and closes it', (status, body) == (200, {'post_id': secret, 'closed': True}) and props(secret).get('thread_locked_by') == admin['id'], (status, props(secret)))

        status, _ = call('DELETE', f'/api/v4/channels/{private_id}/members/{ilya_id}', ilya_t)
        check('the author leaves the channel', status == 200, status)
        status, body = unlock(ilya_t, secret)
        check('the author, out of the channel, gets the same 404', (status, body) == unknown, (status, body))
        status, body = lock(ilya_t, secret)
        check('...and cannot close it either: 404', (status, body) == unknown, (status, body))
        check('...the thread is as it was', props(secret).get('thread_locked_by') == admin['id'], props(secret))

        print('\n--- the thread left by the setup')
        status, body = lock(admin_t, DEMO)
        check('the admin closes it: 200', (status, body) == (200, {'post_id': DEMO, 'closed': True}), (status, body))
        status, body = reply(sasha_t, DEMO)
        check('a reply to the closed thread is declined: 400', status == 400, (status, body))
        status, body = unlock(admin_t, DEMO)
        check('an admin can open it', status == 200, (status, body))
        status, body = lock(admin_t, DEMO)
        check('and close it again, now with the new record', status == 200 and props(DEMO).get('thread_locked_by') == admin['id'], (status, props(DEMO)))

        print('\n--- requests through a browser session (cookie)')
        jar = http.cookiejar.CookieJar()
        opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
        req = urllib.request.Request(BASE + '/api/v4/users/login', data=json.dumps({'login_id': OTHERS[0], 'password': PASSWORD}).encode(), method='POST', headers={'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest'})
        with opener.open(req) as resp:
            resp.read()
        print('      cookies set at login:', sorted(c.name for c in jar))
        csrf = next((c.value for c in jar if c.name == 'MMCSRF'), '')

        def session_call(method, path, headers=None):
            req = urllib.request.Request(BASE + path, data=(b'' if method == 'POST' else None), method=method, headers=headers or {})
            try:
                with opener.open(req) as resp:
                    return resp.status, resp.read().decode()
            except urllib.error.HTTPError as err:
                return err.code, err.read().decode()

        check('GET /me with the session cookie', session_call('GET', P + '/me') == (200, '{"moderator":false}\n'), session_call('GET', P + '/me'))
        # root is closed by its author here (the language section), and the session is ilya's.
        status, body = session_call('POST', P + f'/threads/{root}/unlock')
        check('a POST without a CSRF token is anonymous: 401, thread still closed', status == 401 and props(root).get('thread_locked') == 'true', (status, body, props(root)))
        status, body = session_call('POST', P + f'/threads/{root}/unlock', {'X-Requested-With': 'XMLHttpRequest'})
        check('...with X-Requested-With (older servers\' way) it goes through while strict CSRF is off: 200', (status, body) == (200, '{"post_id":"' + root + '","closed":false}\n'), (status, body))
        status, body = session_call('POST', P + f'/threads/{root}/lock', {'X-CSRF-Token': csrf})
        check('...with the CSRF token of the session it goes through: 200', status == 200 and props(root).get('thread_locked') == 'true', (status, body, props(root)))

        print('\n--- the prefix older servers used')
        status, body = call('GET', LEGACY + '/me', sasha_t)
        print(f'      {LEGACY}/me -> {status} {str(body)[:90]}')

        failed = results.count(False)
        print(f'\n{len(results) - failed} passed, {failed} failed')
        return 1 if failed else 0
    finally:
        print('\n--- cleanup')
        for post_id in created:
            status, _ = call('DELETE', '/api/v4/posts/' + post_id, ilya_t)
            print('      deleted', post_id, status)
        for channel_id in created_channels:
            status, _ = call('DELETE', '/api/v4/channels/' + channel_id, admin_t)
            print('      deleted channel', channel_id, status)
        if original_moderators is not None:
            set_moderators(original_moderators)


if __name__ == '__main__':
    sys.exit(main())
