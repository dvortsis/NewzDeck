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


def run_search(provider, query='', **filters):
    client = fx.Client(S, provider)
    status, data = client.post('/api/group-search/start', {'provider_id': 'p', 'group': client.group, 'query': query, 'filters': filters})
    check(status == 200, data)
    job = data['search']
    deadline = time.time() + 60
    while job['status'] in ('queued', 'scanning') and time.time() < deadline:
        time.sleep(0.03)
        job = client.post('/api/group-search/status', {'id': job['id']})[1]['search']
    results = client.post('/api/group-search/results', {'id': job['id'], 'page': 1, 'page_size': 500})[1]
    return job, results['articles']


def mixed_row(number):
    """One 100 MB archive in 140 parts, one 2 MB archive in 3 parts, and small pictures."""
    if 1001 <= number <= 1140:
        return fx.header_row(number, f'"big.part01.rar" yEnc ({number - 1000}/140)')
    if 1201 <= number <= 1203:
        size = 739000 if number < 1203 else 90000
        return fx.header_row(number, f'"small.rar" yEnc ({number - 1200}/3)', size=size)
    return fx.header_row(number, f'"IMG_{number:06d}.jpg" yEnc (1/1)', size=400000)


@test
def f1_archive_search_filter_works():
    job, found = run_search(fx.FakeProvider(high=2000, row=mixed_row), kind='archives')
    check(job['status'] == 'completed', job)
    check({a['media']['filename'] for a in found} == {'big.part01.rar', 'small.rar'}, [a['subject'] for a in found])


@test
def f2_size_filter_uses_the_whole_post():
    provider = fx.FakeProvider(high=2000, row=mixed_row)
    job, found = run_search(provider, min_bytes=10_000_000)
    check([a['segment_count'] for a in found] == [140], [(a['subject'], a['segment_count']) for a in found])
    check(job['match_posts'] == 1, job['match_posts'])
    job, found = run_search(provider, query='rar', max_bytes=10_000_000)
    check([a['segment_count'] for a in found] == [3], [(a['subject'], a['segment_count']) for a in found])
    job, found = run_search(provider, min_bytes=300_000, max_bytes=500_000)
    check(len(found) == 500 and all(a['bytes'] == 400000 for a in found), len(found))
    job, found = run_search(provider, query='rar', min_bytes=1_000_000, max_bytes=5_000_000)
    check([a['segment_count'] for a in found] == [3], [(a['subject'], a['segment_count']) for a in found])


@test
def f3_search_stops_at_the_date_limit():
    old, new = 'Tue, 01 Jan 2019 12:00:00 +0000', fx.recent_date()
    provider = fx.FakeProvider(high=400_000, row=lambda n: fx.header_row(n, date=new if n > 380_000 or n % 997 == 0 else old))
    job, found = run_search(provider, kind='images', age_days=30)
    check(job['status'] == 'completed', job)
    check(job['reached_date_limit'], job)
    check(job['scanned_headers'] < 120_000, f"scanned {job['scanned_headers']:,}")
    check(job['match_headers'] >= 20_000, job['match_headers'])


@test
def f3_search_matches_are_capped():
    S.GroupSearchManager.MAX_MATCH_HEADERS, before = 9000, S.GroupSearchManager.MAX_MATCH_HEADERS
    try:
        job, found = run_search(fx.FakeProvider(high=400_000), kind='images')
    finally:
        S.GroupSearchManager.MAX_MATCH_HEADERS = before
    check(job['status'] == 'completed' and job['reached_match_limit'], job)
    check(9000 <= job['match_headers'] <= 9000 + 4 * 8000, job['match_headers'])
    check(len(found) == 500, len(found))
    check(not S.GROUP_SEARCH_MANAGER.jobs[job['id']]['matches'], 'kept both the raw and grouped copies')


@test
def f3_old_searches_are_released():
    manager = S.GroupSearchManager()
    for number in range(3):
        manager.jobs[str(number)] = {'id': str(number), 'status': 'completed', 'last_used': time.time() - (4000 if number == 0 else number),
                                     'match_headers': 150_000, 'completed_at': time.time()}
    manager._prune()
    check('0' not in manager.jobs, 'an idle search was kept')
    check('1' in manager.jobs and '2' not in manager.jobs, list(manager.jobs))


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
