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
