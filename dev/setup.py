#!/usr/bin/env python3
"""Prepares a fresh local Mattermost for the end-to-end checks.

Creates the first user — who becomes the system admin — two more accounts, a
team, a channel and two threads, and prints what the checks need to know:

    python3 dev/setup.py --base http://localhost:8066

Run it once, right after `docker compose up -d` (dev/docker-compose.yml). It
can be run again: what exists already is left as it is.

The password is fixed on purpose: these are the accounts of a local server
with nothing behind them, and e2e/ signs in with it.
"""
import argparse
import json
import sys
import time
import urllib.error
import urllib.request

PASSWORD = 'Passw0rd123!'
ADMIN, OTHERS = 'anton', ('ilya', 'sasha')  # the first user becomes the system admin
TEAM = {'name': 'local', 'display_name': 'My Team', 'type': 'O'}
CHANNEL = {'name': 'dev', 'display_name': 'Dev', 'type': 'O'}

# Two threads of three authors: the first is the thread the checks start from.
THREADS = (
    (
        (ADMIN, 'Коллеги, смотрим релиз — что там нового?'),
        ('ilya', 'Появилась кнопка Quote selection: выделяешь текст в сообщении и цитируешь его.'),
        ('sasha', 'А в Recent Mentions добавили фильтры по каналам и датам.'),
        ('ilya', 'Ещё переработали просмотр логов в System Console.'),
    ),
    (
        ('ilya', 'Поднял локальный стенд, можно пробовать.'),
        (ADMIN, 'Отлично, зайду вечером.'),
    ),
)


def call(base, method, path, token=None, body=None):
    """The server's answer: status, headers and the decoded body."""
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(base + path, data=data, method=method, headers={'Content-Type': 'application/json'})
    if token:
        req.add_header('Authorization', 'Bearer ' + token)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, resp.headers, read(resp)
    except urllib.error.HTTPError as err:
        return err.code, err.headers, read(err)


def read(resp):
    text = resp.read().decode()
    return json.loads(text) if text else None


def login(base, username):
    status, headers, _ = call(base, 'POST', '/api/v4/users/login', body={'login_id': username, 'password': PASSWORD})
    return headers.get('Token') if status == 200 else None


def ensure_user(base, username, creator=None):
    """The account with the password of this setup, created when missing.

    The first user is created by anyone — the server is open until it has one.
    Every user after that is created by the admin: the server closes signups
    with the first account (`api.user.create_user.no_open_server`).
    """
    token = login(base, username)
    if token:
        return token

    status, _, body = call(base, 'POST', '/api/v4/users', creator, body={
        'email': f'{username}@example.com', 'username': username, 'password': PASSWORD})
    if status not in (200, 201):
        sys.exit(f'cannot create {username}: HTTP {status} {body}')

    return login(base, username)


def ensure_team(base, token):
    status, _, team = call(base, 'GET', f"/api/v4/teams/name/{TEAM['name']}", token)
    if status == 200:
        return team

    status, _, team = call(base, 'POST', '/api/v4/teams', token, TEAM)
    if status not in (200, 201):
        sys.exit(f"cannot create the team: HTTP {status} {team}")
    return team


def ensure_membership(base, token, path, member):
    # 201 joins, 400 or 409 says the member is in already.
    status, _, body = call(base, 'POST', path, token, member)
    if status not in (201, 400, 409):
        sys.exit(f'cannot add a member ({path}): HTTP {status} {body}')


def ensure_channel(base, admin, team_id):
    status, _, channel = call(base, 'GET', f"/api/v4/teams/{team_id}/channels/name/{CHANNEL['name']}", admin)
    if status != 200:
        status, _, channel = call(base, 'POST', '/api/v4/channels', admin, {'team_id': team_id, **CHANNEL})
        if status not in (200, 201):
            sys.exit(f"cannot create the channel: HTTP {status} {channel}")
    return channel


def messages_in(base, token, channel_id):
    _, _, data = call(base, 'GET', f'/api/v4/channels/{channel_id}/posts?per_page=200', token)
    return {post['message'] for post in (data or {}).get('posts', {}).values()}


def post(base, token, channel_id, root_id, message):
    status, _, body = call(base, 'POST', '/api/v4/posts', token,
                           {'channel_id': channel_id, 'message': message, 'root_id': root_id})
    if status != 201:
        sys.exit(f'cannot post: HTTP {status} {body}')
    time.sleep(0.3)  # the posts of a thread are ordered by the millisecond
    return body['id']


def wait_for_server(base):
    deadline = time.time() + 180
    while time.time() < deadline:
        try:
            if call(base, 'GET', '/api/v4/system/ping')[0] == 200:
                return
        except (urllib.error.URLError, OSError):
            pass  # still starting
        time.sleep(2)
    sys.exit(f'{base} did not answer in three minutes — is the stack up?')


def main():
    parser = argparse.ArgumentParser(description='Seeds a local Mattermost for the end-to-end checks.')
    parser.add_argument('--base', default='http://localhost:8065', help='the server to prepare')
    args = parser.parse_args()
    base = args.base.rstrip('/')

    wait_for_server(base)

    tokens = {ADMIN: ensure_user(base, ADMIN)}
    for username in OTHERS:
        tokens[username] = ensure_user(base, username, tokens[ADMIN])

    admin = tokens[ADMIN]
    team = ensure_team(base, admin)
    for username, token in tokens.items():
        user_id = call(base, 'GET', '/api/v4/users/me', token)[2]['id']
        ensure_membership(base, admin, f"/api/v4/teams/{team['id']}/members", {'team_id': team['id'], 'user_id': user_id})

    channel = ensure_channel(base, admin, team['id'])
    for username, token in tokens.items():
        user_id = call(base, 'GET', '/api/v4/users/me', token)[2]['id']
        ensure_membership(base, admin, f"/api/v4/channels/{channel['id']}/members",
                          {'team_id': team['id'], 'channel_id': channel['id'], 'user_id': user_id})

    # Marks the setup wizard as done, so the admin lands straight in the app.
    call(base, 'POST', '/api/v4/system/onboarding/complete', admin, {'organization': 'Local', 'install_plugins': []})

    known = messages_in(base, admin, channel['id'])
    demo = None
    for messages in THREADS:
        if messages[0][1] in known:
            continue
        root_id = post(base, tokens[messages[0][0]], channel['id'], '', messages[0][1])
        for author, text in messages[1:]:
            post(base, tokens[author], channel['id'], root_id, text)
        if demo is None:
            demo = root_id

    if demo is None:
        # The thread was left by an earlier run: found by its root's message.
        _, _, data = call(base, 'GET', f"/api/v4/channels/{channel['id']}/posts?per_page=200", admin)
        demo = next(p['id'] for p in data['posts'].values() if p['message'] == THREADS[0][0][1])

    print(f'Ready at {base}')
    print(f"  accounts: {ADMIN} (system admin), {', '.join(OTHERS)} — password {PASSWORD}")
    print(f"  team \"{TEAM['name']}\": {team['id']}; channel \"{CHANNEL['name']}\": {channel['id']}")
    print(f'  the thread the checks start from: {demo} (open; e2e/api-check.py closes it)')
    print('For the end-to-end checks:')
    print(f'  export MM_BASE={base} MM_CHANNEL={channel["id"]} MM_DEMO={demo}')


if __name__ == '__main__':
    main()
