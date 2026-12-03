#!/usr/bin/env python3
"""Newsgroups stability checks. Each test names the review item it protects."""
import io
import sys
import threading
import time

import newsgroups_fixture as fx

S, ROOT = fx.load_server()
TESTS = []


def test(func):
    TESTS.append(func)
    return func


def check(value, detail=''):
    if not value:
        raise AssertionError(detail)


def session(number, group='alt.x', stop=False):
    token = f'ownerowner.{number}'
    S.register_browse_session('p', group, token, stop=stop)
    return S.browse_session_cancel_check('p', group, token)


@test
def t1_cancel_check_does_not_wait_for_the_lock():
    cancel = session(1)
    started, done = threading.Event(), threading.Event()

    def hold():
        with S._BROWSE_SESSION_LOCK:
            started.set()
            done.wait(5)

    threading.Thread(target=hold, daemon=True).start()
    started.wait(5)
    finished = threading.Event()
    threading.Thread(target=lambda: (cancel(), finished.set()), daemon=True).start()
    ok = finished.wait(1)
    done.set()
    check(ok, 'a live request waited for the shared lock')


@test
def t1_cancel_check_still_stops_old_work():
    old, calls = session(2), []
    old.on_cancel = lambda: calls.append(1)
    old()
    newer = session(3, group='alt.y')
    newer()
    for dead in (old,):
        try:
            dead()
        except S.BrowseSessionCancelled:
            pass
        else:
            raise AssertionError('work for the old group kept going')
    check(calls == [1], f'cancel callback ran {len(calls)} times')
    newer.preempt()
    try:
        newer()
    except S.BrowseSessionCancelled:
        pass
    else:
        raise AssertionError('preempted work kept going')
    session(4)
    stopped = S.browse_session_cancel_check('p', 'alt.x', 'ownerowner.4')
    session(5, stop=True)
    try:
        stopped()
    except S.BrowseSessionCancelled:
        pass
    else:
        raise AssertionError('Stop did not cancel')


@test
def s4_dropped_connection_is_replaced_silently():
    provider = fx.FakeProvider()
    client = fx.Client(S, provider)
    check(client.page(1)[0] == 200, 'first page failed')
    provider.drop_all()
    status, data = client.page(2)
    check(status == 200, f'page after a drop returned {status}: {data.get("error")}')
    # Some providers say goodbye with a 400 line before closing.
    provider.log.clear()
    provider.goodbye = True
    status, data = client.page(3)
    check(status == 200, f'page after a 400 goodbye returned {status}: {data.get("error")}')
    check(provider.log.count('CONNECT') == 1, f'reconnected {provider.log.count("CONNECT")} times')


@test
def s4_reused_connection_does_not_repeat_group():
    provider = fx.FakeProvider()
    client = fx.Client(S, provider)
    client.page(1)
    provider.log.clear()
    client.page(2)
    check(provider.log == ['GROUP', 'OVER'], provider.log)


@test
def s4_error_codes_say_whether_to_retry():
    provider = fx.FakeProvider()
    client = fx.Client(S, provider)
    provider.password_ok = False
    status, data = client.page(1)
    check(status == 400 and data.get('code') == 'authentication', (status, data))
    check(provider.log.count('CONNECT') == 1, 'a wrong password was tried again')
    provider.password_ok = True
    provider.drop_next = 50
    status, data = client.page(2)
    check(status == 503 and data.get('code') == 'connection', (status, data))
    check('local' not in data['error'], data['error'])
    check(provider.log.count('CONNECT') <= 3, 'kept reconnecting')
    provider.drop_next = 0
    check(client.page(3)[0] == 200, 'did not recover')
    status, data = client.post('/api/articles', {'provider_id': 'p', 'group': ''})
    check(status == 400, (status, data))


@test
def d7_over_is_not_retried_when_missing():
    provider = fx.FakeProvider(over=False)
    client = fx.Client(S, provider)
    client.page(1)
    provider.log.clear()
    client.page(2)
    check(provider.log == ['GROUP', 'XOVER'], provider.log)


@test
def d2_encryption_settings_are_shared():
    check(S._shared_ssl_context() is S._shared_ssl_context(), 'built twice')


def main():
    wanted = sys.argv[1] if len(sys.argv) > 1 else ''
    failed = 0
    for item in TESTS:
        if wanted not in item.__name__:
            continue
        started = time.perf_counter()
        try:
            item()
            print(f'PASS {item.__name__} ({(time.perf_counter() - started) * 1000:.0f} ms)', flush=True)
        except Exception as exc:
            failed += 1
            print(f'FAIL {item.__name__}: {type(exc).__name__}: {exc}', flush=True)
    fx.finish(ROOT, 1 if failed else 0)


main()
