#!/usr/bin/env python3
"""Newsgroups stability checks. Each test names the review item it protects."""
import contextlib
import http.client
import io
import json
import os
import socket
import struct
import subprocess
import tempfile
import sys
import threading
import time
import zipfile
import zlib
from unittest import TestCase
from concurrent.futures import Future, ThreadPoolExecutor, as_completed
from pathlib import Path
from unittest.mock import patch

import newsgroups_fixture as fx

S, ROOT = fx.load_server()
TESTS = []
REAL_GET_PROVIDERS = S.get_providers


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


def run_search(provider, query='', *, group='', connections=20, **filters):
    client = fx.Client(S, provider, group=group, connections=connections)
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
def f3_incremental_grouping_matches_full_and_is_fast():
    manager = S.GroupSearchManager()

    def item(n, part=0, total=0, poster='p', filename='file.rar'):
        return {'article': n, 'message_id': f'<{n}@x>', 'from': poster, 'bytes': 100,
                'subject': f'{filename} yEnc ({part}/{total})' if part else str(n),
                'media': {'filename': filename} if filename else None,
                'multipart': {'part': part, 'total': total} if part else None}

    waves = [[item(100), item(99, 1, 2), item(94, 1, 3), item(88, 1, 32, 'a', '')],
             [item(101, 1, 1), item(98, 2, 2), item(93, 2, 3, filename='')],
             [item(92, 3, 3), *[item(88-i, i+1, 32, str(i), '') for i in range(1, 8)]]]
    # Three unique filenames switch a signature to opaque; repeats switch it back.
    waves.extend([[item(200+i, 1, 4, filename=f'{i}.rar') for i in range(3)],
                  [item(210+i, 2, 4, filename=f'{i}.rar') for i in range(3)]])
    for sizes in [(0, 0), (150, 500)]:
        filters = dict(zip(('min_bytes', 'max_bytes'), sizes))
        job = manager.jobs['j'] = manager._new_job('j', 'p', 'g', '', filters)
        for wave in waves:
            job['matches'].extend(wave)
            expected = [post for post in S.group_articles(job['matches']) if S._post_fits_size(post, *sizes)]
            check(manager.results('j', 1, 500)['articles'] == expected, 'wave changed full grouping semantics')

    job = manager.jobs['j'] = manager._new_job('j', 'p', 'g', '', {})
    job['matches'] = [item(n) for n in range(1, 20_001)] + [item(20_001, 1, 2), item(20_002, 1, 2, filename='other.rar')]
    manager.results('j', 1, 25)
    job['matches'].extend(item(n) for n in range(20_003, 20_202))
    job['matches'].append(item(20_202, 2, 2))
    with patch.object(S, 'group_articles', wraps=S.group_articles) as group:
        start = time.perf_counter()
        page = manager.results('j', 1, 25)
        elapsed = time.perf_counter() - start
        manager.results('j', 2, 25)
        check([len(args.args[0]) for args in group.call_args_list] == [199, 2], 'regrouped unchanged headers')
    start = time.perf_counter()
    full = S.group_articles(job['matches'])
    baseline = time.perf_counter() - start
    check(page['articles'] == full[:25] and elapsed < 0.15 and elapsed < baseline / 5, (elapsed, baseline))
    print(f'  200 new headers: {elapsed*1000:.1f} ms incremental, {baseline*1000:.1f} ms full')


def exercise_search_resume(restart):
    provider = fx.FakeProvider(high=30_000, row=lambda n: fx.header_row(n) if n % 100 == 0 else None)
    client = fx.Client(S, provider, connections=52)
    manager = S.GROUP_SEARCH_MANAGER
    release = threading.Event()
    requested = []
    respond = provider._command

    def pause(out, command, arrived):
        if command.startswith('OVER '):
            interval = list(map(int, command.split()[1].split('-')))
            requested.append(interval)
            # Finish the middle lane first, leaving a hole on either side.
            if interval != [20_001, 25_000] and not release.wait(10):
                raise AssertionError('test did not release blocked lane')
        return respond(out, command, arrived)

    def post(action, **data):
        status, reply = client.post('/api/group-search/' + action, data)
        check(status == 200, reply)
        return reply['search']

    def wait_for(predicate):
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline:
            job = post('status', id=jid)
            if predicate(job):
                return job
            time.sleep(0.01)
        raise AssertionError(job)

    criteria = {'provider_id': 'p', 'group': client.group}
    with patch.object(provider, '_command', pause):
        try:
            jid = post('start', **criteria, query='IMG_')['id']
            wait_for(lambda j: j['scanned_headers'] == 5000)
            post('cancel', id=jid)
            cancelled = wait_for(lambda j: j['status'] == 'cancelled')
        finally:
            release.set()
        check(cancelled['can_resume'] and cancelled['remaining_headers'] == 25_000, cancelled)
        check(manager.jobs[jid]['completed_ranges'] == [[20_001, 25_000]])
        records = json.loads(manager.checkpoint_path.read_text())
        saved = next(r for r in records if r['id'] == jid)
        check(saved['completed_ranges'] == [[20_001, 25_000]] and len(saved['matches']) == 50)
        if restart:
            manager.jobs.clear()
        check(post('resumable', **criteria)['id'] == jid)
        requested.clear()
        post('resume', id=jid)
        done = wait_for(lambda j: j['status'] == 'completed')
    check(done['scanned_headers'] == 30_000 and not done['can_resume'] and not done['remaining_headers'], done)
    remaining = set(range(1, 20_001)) | set(range(25_001, 30_001))
    scanned = [n for lo, hi in requested for n in range(lo, hi+1)]
    check(len(scanned) == len(remaining) and set(scanned) == remaining, requested)
    status, results = client.post('/api/group-search/results', {'id': jid, 'page_size': 500})
    expected = range(1, 30_001)
    check(status == 200 and [r['article'] for r in results['articles']] == sorted((n for n in expected if n % 100 == 0), reverse=True))
    check(not any(r['id'] == jid for r in json.loads(manager.checkpoint_path.read_text())))


@test
def f3_search_cancel_and_resume_scans_only_remaining_ranges():
    exercise_search_resume(False)


@test
def f3_search_resume_survives_restart_from_disk_checkpoint():
    exercise_search_resume(True)


@test
def f3_search_survives_mid_scan_and_initial_connection_drops():
    provider = fx.FakeProvider(high=16_000, row=lambda n: fx.header_row(n) if n % 101 == 0 else None)
    respond = provider._command
    initial_drop = True
    failed_range = None
    range_drops = 0

    def interrupt(out, command, arrived):
        nonlocal initial_drop, failed_range, range_drops
        with provider.lock:
            if initial_drop and command.startswith('GROUP '):
                initial_drop = False
                return False
            if command.startswith('OVER '):
                low, high = map(int, command.split()[1].split('-'))
                if failed_range is None and high - low + 1 == 2000:
                    failed_range = low
                # First drop the grown range, then its second chunk on three retries.
                if low == failed_range and range_drops < 4:
                    range_drops += 1
                    out.write(b'224 headers follow\\r\\n' + fx.header_row(high) + b'\\r\\n')
                    return False
        return respond(out, command, arrived)

    with patch.object(provider, '_command', interrupt), patch.object(S.GroupSearchManager, 'CHUNK_SIZE', 1000):
        job, found = run_search(provider, 'IMG_', connections=52)
    check(job['workers'] > 1 and job['status'] == 'completed', job)
    check(not initial_drop and range_drops == 4 and job['retry_count'] == 5, job)
    expected = set(range(101, provider.high + 1, 101))
    check(job['match_headers'] == len(expected) and {a['article'] for a in found} == expected, job)
    for reply in (b'482 authentication rejected', b'502 wrong password', b'411 no such group'):
        def reject_worker(out, command, arrived):
            if command.startswith('GROUP ') and provider.commands('GROUP'):
                out.write(reply + b'\r\n')
                return True
            return respond(out, command, arrived)
        provider.log.clear()
        with patch.object(provider, '_command', reject_worker):
            job, _ = run_search(provider, 'IMG_')
        check(job['status'] == 'failed' and reply[:3].decode() in job['error'] and job['retry_count'] == 0, job)
    provider.password_ok = False
    job, _ = run_search(provider, 'IMG_')
    check(job['status'] == 'failed' and '481' in job['error'] and job['retry_count'] == 0, job)
    provider.password_ok = True
    provider.missing_groups.add('alt.missing')
    job, _ = run_search(provider, 'IMG_', group='alt.missing')
    check(job['status'] == 'failed' and '411' in job['error'] and job['retry_count'] == 0, job)


def large_page(client, page=2):
    status, data = client.page(page, auto_pages=6, require_online=True)
    check(status == 200 and len(data.get('articles', [])) == 1800, data.get('error', status))


@test
def d3_xzver_used_for_all_search_kinds_and_large_browse_pages():
    for mode in ('binary', 'yenc'):
        provider = fx.FakeProvider(high=6000, capabilities=('XZVER', 'COMPRESS DEFLATE'), xzver=mode)
        client = fx.Client(S, provider)
        check(client.page(1)[0] == 200)
        check(provider.commands('OVER', 'XZVER', 'CAPABILITIES') == ['OVER'], provider.log)
        large_page(client)
        for kind in ('all', 'archives', 'videos', 'media', 'images'):
            job, _ = run_search(provider, 'IMG_', kind=kind)
            check(job['status'] == 'completed' and job['compressed_overview_requests'] > 0, job)
        check(provider.commands('CAPABILITIES', 'COMPRESS') == ['CAPABILITIES'], provider.log)
        provider.log.clear()
        with patch.object(S, 'HEADER_COMPRESSION_ENABLED', False):
            large_page(client, 8)
            job, _ = run_search(provider, 'IMG_')
        check(job['status'] == 'completed' and provider.commands('OVER'), job)
        check(not provider.commands('CAPABILITIES', 'XZVER', 'COMPRESS'), provider.log)


@test
def d3_bad_xzver_turns_off_compression_for_provider():
    for mode in ('binary', 'yenc'):
        provider = fx.FakeProvider(high=6000, capabilities=('XZVER',), xzver=mode, bad_xzver=True)
        client = fx.Client(S, provider)
        large_page(client)
        check(provider.commands('XZVER') == ['XZVER'] and provider.commands('OVER'), provider.log)
        check(S._compression_disabled(('127.0.0.1', provider.port)))
        provider.log.clear()
        large_page(client, 8)
        check(provider.commands('OVER') and not provider.commands('XZVER', 'CAPABILITIES'), provider.log)
        S.save_providers([provider.record()])
        check(not S._COMPRESSION_DISABLED and not S._PROVIDER_HEADER_CAPS)


@test
def d3_compress_deflate_works_and_disables_on_bad_reply():
    provider = fx.FakeProvider(high=6000, capabilities=('COMPRESS DEFLATE',))
    client = fx.Client(S, provider)
    large_page(client)
    job, _ = run_search(provider, 'IMG_')
    check(job['status'] == 'completed' and job['match_headers'] == 6000 and job['compressed_overview_requests'], job)
    # Use a fresh pool entry to exercise corruption immediately after 206.
    client = fx.Client(S, provider, username='bad-deflate')
    provider.bad_deflate = True
    provider.log.clear()
    large_page(client, 8)
    check(provider.commands('COMPRESS', 'CONNECT') == ['CONNECT', 'COMPRESS', 'CONNECT'], provider.log)
    check(S._compression_disabled(('127.0.0.1', provider.port)))
    provider.log.clear()
    job, _ = run_search(provider, 'IMG_')
    check(job['status'] == 'completed' and job['match_headers'] == 6000 and not provider.commands('COMPRESS'), job)
    for reject in (False, True):
        broken = fx.FakeProvider(high=4000, capabilities=('COMPRESS DEFLATE',), bad_deflate=True)
        broken.reject_deflate = reject
        job, _ = run_search(broken, 'IMG_')
        check(job['status'] == 'completed' and job['match_headers'] == 4000 and not job['retry_count'], job)
        check(broken.commands('COMPRESS') == ['COMPRESS'] and S._compression_disabled(('127.0.0.1', broken.port)))


@test
def f3_search_stops_at_the_date_limit():
    old, new = 'Tue, 01 Jan 2019 12:00:00 +0000', fx.recent_date()
    provider = fx.FakeProvider(high=400_000, row=lambda n: fx.header_row(n, date=new if n > 380_000 or n % 997 == 0 else old))
    job, found = run_search(provider, kind='images', age_days=30)
    check(job['status'] == 'completed', job)
    check(job['reached_date_limit'] and job['can_resume'] and job['percent'] < 100, job)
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


def preview_file(name, size, age_seconds):
    path = S.CACHE_DIR / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b'x' * size)
    stamp = time.time() - age_seconds
    os.utime(path, (stamp, stamp))
    return path


@test
def s5_temporary_previews_have_a_size_limit():
    before = S.PREVIEW_CACHE_MAX_BYTES
    S.PREVIEW_CACHE_MAX_BYTES = 1_000_000
    try:
        files = [preview_file(f'{n:024x}.mp4', 200_000, 3600 + 60 * (10 - n)) for n in range(10)]
        watched = files[0]
        with S._preview_lock:
            S._preview_tokens[watched.stem] = {'path': str(watched), 'created': time.time() - 4000, 'used': time.time()}
        building = preview_file('now.mp4.part', 300_000, 1)
        S.cleanup_preview_cache(force=True)
        left = [f for f in files if f.exists()]
        check(watched.exists(), 'a preview being watched was removed')
        check(building.exists(), 'a file being written was removed')
        check(sum(f.stat().st_size for f in left) + 300_000 <= 1_000_000, f'{len(left)} files left')
        check(files[-1] in left, 'the newest preview was removed first')
    finally:
        S.PREVIEW_CACHE_MAX_BYTES = before


@test
def s6_build_locks_are_released():
    import gc
    for number in range(500):
        with S._preview_build_lock(f'lock-{number}'):
            pass
    gc.collect()
    check(not [k for k in list(S._preview_build_locks) if str(k).startswith('lock-')], len(S._preview_build_locks))
    first = S._preview_build_lock('same')
    check(first is S._preview_build_lock('same'), 'two locks for one preview')


@test
def s6_thumbnail_list_forgets_no_answers():
    S._THUMB_CATALOG_READY = True
    size = len(S._THUMB_CATALOG)
    for number in range(200):
        check(S.thumbnail_prefers_full_preview(f'{number:032x}') is False)
    check(len(S._THUMB_CATALOG) == size, 'remembered thumbnails that do not exist')


@test
def s6_old_markers_are_removed():
    S.THUMB_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    old = [S.THUMB_CACHE_DIR / f'{"a" * 32}.small.json', S.THUMB_CACHE_DIR / f'{"b" * 32}.full']
    new = S.THUMB_CACHE_DIR / f'{"c" * 32}.full'
    for path in (*old, new):
        path.write_text('{}')
    for path in old:
        os.utime(path, (time.time() - 90 * 86400,) * 2)
    S.cleanup_thumbnail_cache(force=True)
    check(not any(p.exists() for p in old) and new.exists(), 'wrong markers removed')


@test
def s6_thumbnail_removed_during_scan_stays_removed():
    token = 'd' * 32
    S.THUMB_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = S.THUMB_CACHE_DIR / f'{token}.jpg'
    path.write_bytes(bytes.fromhex('ffd8ff') + b'x' * 100)
    real, S.image_dimensions = S.image_dimensions, lambda p: (S._thumbnail_catalog_remove(token), (10, 10))[1]
    S._THUMB_CATALOG_BUILDING = True
    try:
        S._thumbnail_catalog_build()
    finally:
        S.image_dimensions = real
    check(token not in S._THUMB_CATALOG, 'a removed thumbnail came back')


def tiny_jpeg(width, height, extra=0):
    """Just enough of a JPEG for its size to be read."""
    return b'\xff\xd8\xff\xc0\x00\x11\x08' + height.to_bytes(2, 'big') + width.to_bytes(2, 'big') + b'\x03' + bytes(9) + b'x' * extra + b'\xff\xd9'


@test
def t11_a_second_start_opens_only_new_or_changed_thumbnails():
    folder = S.THUMB_CACHE_DIR
    folder.mkdir(parents=True, exist_ok=True)
    tokens = [f'{0xe0000 + n:032x}' for n in range(300)]
    small, added = 'f' * 31 + '1', 'f' * 31 + '2'
    for n, token in enumerate(tokens):
        (folder / f'{token}.jpg').write_bytes(tiny_jpeg(480, 300 + n))
    (folder / f'{small}.small.json').write_text('{"width": 90, "height": 60}')
    opened, real = [], S.image_dimensions
    S.image_dimensions = lambda path: (opened.append(path.name.split('.')[0]), real(path))[1]

    def build():
        opened.clear()
        S._THUMB_CATALOG.clear()
        S._THUMB_CATALOG_READY, S._THUMB_CATALOG_BUILDING = False, True
        S._thumbnail_catalog_build()
        return {t: dict(S._THUMB_CATALOG[t]) for t in [*tokens, small, added] if t in S._THUMB_CATALOG}
    try:
        S._thumbnail_catalog_file().unlink(missing_ok=True)
        first = build()
        check(set(tokens) <= set(opened), 'the first start reads every thumbnail')
        check(first[tokens[5]]['thumb_height'] == 305 and first[small]['source_width'] == 90, first[tokens[5]])
        second = build()
        check(not set(opened) & set(tokens), f'{len(set(opened) & set(tokens))} unchanged thumbnails opened again')
        check(second == first, 'the saved list must give the same answers as reading the files')
        (folder / f'{tokens[0]}.jpg').write_bytes(tiny_jpeg(64, 48, extra=50))
        (folder / f'{added}.jpg').write_bytes(tiny_jpeg(480, 480))
        (folder / f'{tokens[1]}.jpg').unlink()
        third = build()
        check(sorted(set(opened) & {*tokens, added}) == sorted([tokens[0], added]), sorted(set(opened) & {*tokens, added}))
        check(third[tokens[0]]['thumb_width'] == 64 and tokens[1] not in third and third[added]['thumb_width'] == 480, 'changes were missed')
        # A thumbnail made during the session is saved too, so the next start need not open it.
        later = folder / f'{"f" * 31}3.jpg'
        later.write_bytes(tiny_jpeg(480, 320))
        S._thumbnail_catalog_register_thumb(later.stem, later, thumb_width=480, thumb_height=320)
        check(S._THUMB_CATALOG_SAVE_TIMER is not None, 'a new thumbnail schedules a save')
        S._thumbnail_catalog_save()
        check(S._THUMB_CATALOG_SAVE_TIMER is None, 'saving now replaces the waiting save')
        tokens.append(later.stem)
        fourth = build()
        check(later.stem not in opened and fourth[later.stem]['thumb_height'] == 320, 'a thumbnail from the last session was opened again')
        S._thumbnail_catalog_file().write_text('not a list')
        build()
        check(len(set(opened) & set(tokens)) == len(tokens) - 1, 'a damaged saved list is ignored')
    finally:
        S.image_dimensions = real
        for token in [*tokens, added]:
            (folder / f'{token}.jpg').unlink(missing_ok=True)
        (folder / f'{small}.small.json').unlink(missing_ok=True)
        S._thumbnail_catalog_file().unlink(missing_ok=True)
        S._THUMB_CATALOG.clear()
        S._THUMB_CATALOG_READY, S._THUMB_CATALOG_BUILDING = False, True
        S._thumbnail_catalog_build()


@test
def s7_name_lookup_connections_close():
    body = fx.yenc(b'0123456789' * 50, name='set.sfv')
    provider = fx.FakeProvider(body=lambda target: body)
    record = provider.record()
    item = {'article': 5, 'message_id': '<5@n>', 'bytes': 700, 'segments': [{'article': 5, 'message_id': '<5@n>', 'part': 1, 'bytes': 700}]}
    worker = threading.Thread(target=lambda: (S._probe_small_metadata(record, 'alt.x', item, 'set.sfv'), time.sleep(5)), daemon=True)
    worker.start()
    deadline = time.time() + 2
    while not provider.commands('BODY') and time.time() < deadline:
        time.sleep(0.02)
    check(provider.commands('BODY'), provider.log)
    deadline = time.time() + S.PREVIEW_CONNECTION_IDLE_CLOSE_SECONDS + 1.5
    while provider.open and time.time() < deadline:
        time.sleep(0.05)
    check(not provider.open, 'the connection stayed open')


@test
def s8_idle_web_connections_end():
    client = fx.Client(S, fx.FakeProvider())
    before, S.AppHandler.IDLE_SECONDS = S.AppHandler.IDLE_SECONDS, 0.3
    try:
        sock = socket.create_connection(('127.0.0.1', client.httpd.server_port))
        sock.settimeout(3)
        started = time.perf_counter()
        check(sock.recv(1) == b'', 'the idle connection stayed open')
        check(time.perf_counter() - started < 2)
        # A slow answer is not an idle connection.
        real, S.AppHandler.articles_api = S.AppHandler.articles_api, lambda self, data: (time.sleep(1), self._json(200, {'ok': 1}))[1]
        try:
            check(client.page(1)[0] == 200)
        finally:
            S.AppHandler.articles_api = real
    finally:
        S.AppHandler.IDLE_SECONDS = before


def index_posts(first, count):
    return [{'article': n, 'message_id': f'<{n}@x>', 'subject': f'Album "IMG_{n}.jpg" yEnc (1/1)', 'from': 'P <p@x>',
             'date': f'Tue, 01 Dec 2026 {n // 3600 % 24:02d}:{n // 60 % 60:02d}:{n % 60:02d} +0000', 'bytes': 739000,
             'media': {'kind': 'image', 'filename': f'IMG_{n}.jpg', 'extension': 'jpg'}, 'complete': True,
             'segments': [{'article': n, 'message_id': f'<{n}@x>', 'part': 1, 'bytes': 739000}],
             'segment_count': 1, 'segment_total': 1} for n in range(first, first + count)]


@test
def f4_multipart_index_merges_without_duplicates():
    import sqlite3
    store = S.LocalHeaderIndex(ROOT / 'f4-merge')
    scope = ('account', 'alt.multipart')
    store.set_group_enabled(*scope, True)

    def fragment(parts, subject):
        segments = [{'part': n, 'article': 100 + n, 'bytes': n * 10} for n in parts]
        return {'article': segments[-1]['article'], 'subject': subject, 'from': 'Alice',
                'segments': segments, 'segment_total': 4, 'message_id': f'<{parts[-1]}@test>'}

    first = fragment([1, 2], 'Album   "clip.mp4" yEnc (2/4)')
    first['media'] = {'filename': 'clip.mp4', 'kind': 'video'}
    first['name_resolution'] = {'filename': 'clip.mp4'}
    last = fragment([4], 'ALBUM "clip.mp4" 4 of 4 yEnc')
    store.ingest_articles(*scope, [first])
    store.ingest_articles(*scope, [fragment([3], 'Album "clip.mp4" yEnc [3/4]'), last])
    store.ingest_articles(*scope, [last])
    result = store.search(scope[0], 'clip', group=scope[1])
    check(result['total'] == 1, result)
    article, = store.browse_offline(*scope)['articles']
    check(article['complete'] and article['segment_count'] == article['segment_total'] == 4, article)
    check(article['article'] == 104 and article['message_id'] == '<4@test>' and article['bytes'] == 100, article)
    check([s['part'] for s in article['segments']] == [1, 2, 3, 4], article)
    check(article['media'] == first['media'] and article['name_resolution'] == first['name_resolution'])

    # Restore the pre-F4 schema with populated external-content FTS and an old partial anchor.
    store.clear(*scope)
    store.set_group_enabled(*scope, True)
    singles = [{**a, 'subject': 'Same single'} for a in index_posts(10, 2)]
    store.ingest_articles(*scope, [first, *singles])
    with contextlib.closing(sqlite3.connect(store._db_path())) as db:
        db.execute('PRAGMA user_version=0')
        db.execute('DROP INDEX idx_headers_scope_post_key')
        db.execute('ALTER TABLE headers DROP COLUMN post_key')
    store = S.LocalHeaderIndex(store.data_dir)
    check(store.search(scope[0], 'clip')['total'] == 1)
    store.ingest_articles(*scope, [fragment([3, 4], 'Album "clip.mp4" yEnc [4/4]')])
    article, = store.search(scope[0], 'clip')['articles']
    check(article['complete'] and article['article'] == 104 and article['segment_count'] == 4, article)
    repost = fragment([1], 'Album "clip.mp4" yEnc [1/4]')
    repost.update(article=201, message_id='<repost@test>')
    repost['segments'][0].update(article=201, message_id='<repost@test>')
    store.ingest_articles(*scope, [repost, last])
    posts = store.search(scope[0], 'clip')['articles']
    check(sorted([[seg['article'] for seg in p['segments']] for p in posts]) == [[101, 102, 103, 104], [201]], posts)
    check(store.search(scope[0], 'single')['total'] == 2)
    check(store.status(*scope)['group']['total_articles'] == 4)


@test
def f4_index_learns_from_search_and_video_discovery():
    provider = fx.FakeProvider(high=240, row=lambda n: fx.header_row(n, f'"clip{n}.mp4"' if n == 3 else f'"photo{n}.jpg"'))
    acct = S._provider_account_key(provider.record())
    group = 'alt.f4.search'
    S.HEADER_INDEX.set_group_enabled(acct, group, True)
    with patch.object(S, '_header_index_settings_values', return_value=(True, 32)):
        for name in (group, 'alt.f4.optout'):
            job, matches = run_search(provider, 'clip', group=name)
            check(job['status'] == 'completed' and len(matches) == 1, job)
            index = S.HEADER_INDEX_WRITER.settled()
            check(index.search(acct, 'clip', group=name)['total'] == int(name == group))
        check(index.status(acct, group)['group']['ranges'] == [])
        job, _ = run_search(provider, 'p@x.invalid', group=group)
        check(job['status'] == 'completed' and S.HEADER_INDEX_WRITER.settled().status(acct, group)['group']['ranges'] == [[1, 240]])

        client = fx.Client(S, provider)
        index.set_group_enabled(acct, client.group, True)
        options = dict(content_filter='videos', video_discovery=True)
        status, page = client.page(1, limit=100, **options)
        check(status == 200 and page['video_discovery_pending'], page.get('error'))
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            if index.status(acct, client.group)['group']['ranges']:
                break
            time.sleep(0.02)
        S.HEADER_INDEX_WRITER.settled()
        check(index.status(acct, client.group)['group']['ranges'] == [[1, 240]])
        check(index.search(acct, 'clip', group=client.group)['total'] == 1)
        check(index.search(acct, 'photo', group=client.group)['total'] == 239)

        # A small group can finish discovery in the first overview without starting a worker.
        small = fx.Client(S, provider)
        index.set_group_enabled(acct, small.group, True)
        status, page = small.page(1, limit=300, **options)
        check(status == 200 and not page['video_discovery_pending'])
        check(S.HEADER_INDEX_WRITER.settled().status(acct, small.group)['group']['total_articles'] == 240)

    disabled = 'alt.f4.disabled'
    index.set_group_enabled(acct, disabled, True)
    with patch.object(S, '_header_index_settings_values', return_value=(False, 32)):
        job, matches = run_search(provider, 'clip', group=disabled)
        check(job['status'] == 'completed' and matches)
        check(not S.HEADER_INDEX_WRITER.settled().has_group_data(acct, disabled))


@test
def f4_offline_fallback_only_for_network_errors():
    provider = fx.FakeProvider(high=50)
    client = fx.Client(S, provider)
    scope = (S._provider_account_key(provider.record()), client.group)
    S.HEADER_INDEX.set_group_enabled(*scope, True)
    S.HEADER_INDEX.ingest_articles(*scope, index_posts(1, 1))
    with patch.object(S.BROWSE_HEADER_POOL, 'lease', side_effect=ConnectionRefusedError()):
        status, page = client.page(1, refresh=True)
        check(status == 200 and page['offline_index'] and len(page['articles']) == 1, page)
        S.HEADER_INDEX.ingest_articles(*scope, index_posts(2, 5))
        status, page = client.page(4, refresh=True, anchor=4, since_article=2)
        check(status == 200 and [a['article'] for a in page['articles']] == [4, 3], page)
        check(page['paging']['page'] == 1 and page['paging']['since_article'] == 2, page)
    provider.password_ok = False
    status, page = client.page(1, refresh=True)
    check(status == 400 and page.get('code') == 'authentication' and not page.get('offline_index'), page)
    provider.password_ok = True
    provider.missing_groups.add(client.group)
    status, page = client.page(1, refresh=True)
    check(status == 400 and page.get('code') == 'group_unavailable' and not page.get('offline_index'), page)
    provider.missing_groups.clear()
    with patch.object(S.NntpClient, 'overview_chunked', side_effect=TypeError('overview bug')):
        status, page = client.page(1, refresh=True)
        check(status == 500 and not page.get('offline_index'), (status, page))
    for exc in (S.ssl.SSLCertVerificationError(), S.BrowseSessionCancelled(), S.NntpError('430 missing'),
                ValueError('timeout'), S.NntpError('no such group'), RuntimeError('connection')):
        check(not S._is_offline_index_network_error(exc), repr(exc))


@test
def f4_background_saves_yield_to_browse_pages():
    writer = S.HeaderIndexWriter(None)
    writer.MAX_PENDING = 2
    with patch.object(threading.Thread, 'start'), patch.object(threading.Thread, 'is_alive', return_value=True):
        for group, background in [('page1', False), ('search', True), ('page2', False), ('video', True)]:
            writer.submit('a', group, [], background=background)
    check([args[1] for args, _, _ in writer.pending] == ['page1', 'page2'] and writer.dropped == 2)


@test
def s3_full_index_saves_quickly():
    import sqlite3
    from header_index import LocalHeaderIndex
    folder = ROOT / 'idx'
    folder.mkdir()
    store = LocalHeaderIndex(folder)
    store.set_group_enabled('a', 'alt.x', True)
    slow, number, trims = [], 1, 0
    while trims < 4:
        started = time.perf_counter()
        result = store.ingest_articles('a', 'alt.x', index_posts(number, 1500), range_start=number, range_end=number + 1499,
                                       group_low=1, group_high=10**7, limit_mb=32)
        slow.append((time.perf_counter() - started) * 1000)
        trims += bool(result['evicted'])
        number += 1500
    check(max(slow) < 2500, f'slowest save {max(slow):.0f} ms')
    check(store.disk_usage_bytes() < 32 * 1024 * 1024 * 1.3, store.disk_usage_bytes())
    status = store.status('a', 'alt.x')
    check(status['group']['high_article'] == number - 1, 'newest posts were removed')
    found = store.search('a', f'IMG_{number - 1}')
    check(found['total'] == 1 and store.search('a', 'IMG_1.jpg')['total'] == 0, found['total'])
    check(store.rebuild()['ok'], 'the index failed its integrity check')


@test
def s3_old_index_files_still_work():
    import sqlite3
    from contextlib import closing
    from header_index import LocalHeaderIndex
    folder = ROOT / 'idx-old'
    folder.mkdir()
    with closing(sqlite3.connect(folder / LocalHeaderIndex.DB_NAME)) as conn:
        conn.execute('PRAGMA auto_vacuum=NONE')
        conn.execute('PRAGMA journal_mode=WAL')
        conn.execute('CREATE TABLE filler (x)')
        conn.commit()
    store = LocalHeaderIndex(folder)
    store.set_group_enabled('a', 'alt.x', True)
    for number in range(1, 9001, 1500):
        store.ingest_articles('a', 'alt.x', index_posts(number, 1500), limit_mb=-2_000_000)
    check(store.disk_usage_bytes() < 3_500_000, store.disk_usage_bytes())
    check(store.search('a', 'IMG_9000')['total'] == 1 and store.rebuild()['ok'])


@test
def d4_page_is_sent_before_it_is_indexed():
    client = fx.Client(S, fx.FakeProvider())
    saved, real = [], S.HEADER_INDEX.ingest_articles
    real_settings, S.AppHandler._header_index_settings_values = S.AppHandler._header_index_settings_values, lambda self: (True, 256)
    S.HEADER_INDEX.ingest_articles = lambda *a, **k: (time.sleep(0.8), saved.append(1))
    try:
        started = time.perf_counter()
        check(client.page(1)[0] == 200)
        check(time.perf_counter() - started < 0.6, 'the page waited for the index')
        S.HEADER_INDEX_WRITER.settled()
        check(saved == [1], saved)
        for number in range(200):
            S.HEADER_INDEX_WRITER.submit('a', 'g', [])
        check(len(S.HEADER_INDEX_WRITER.pending) <= S.HEADER_INDEX_WRITER.MAX_PENDING, 'the waiting list has no limit')
        S.HEADER_INDEX_WRITER.pending.clear()
    finally:
        S.HEADER_INDEX.ingest_articles = real
        S.AppHandler._header_index_settings_values = real_settings


@test
def d4_saved_pages_do_not_wait_for_the_index():
    """When the provider is unreachable, saved posts are shown without waiting for pages still being indexed."""
    provider = fx.FakeProvider()
    client = fx.Client(S, provider)
    real, real_settings = S.HEADER_INDEX.ingest_articles, S.AppHandler._header_index_settings_values
    S.AppHandler._header_index_settings_values = lambda self: (True, 256)
    S.HEADER_INDEX.set_group_enabled(S._provider_account_key(provider.record()), client.group, True)
    try:
        check(client.page(1)[0] == 200)
        S.HEADER_INDEX_WRITER.settled()
        # Automatic loading keeps the index busy: a long save holds the index lock and more are queued.
        saving = threading.Event()

        def busy(*a, **k):
            with S.HEADER_INDEX._lock:
                saving.set()
                time.sleep(3)
        S.HEADER_INDEX.ingest_articles = busy
        for _ in range(3):
            S.HEADER_INDEX_WRITER.submit('a', 'g', [])
        check(saving.wait(5), 'the index writer did not start')
        provider.max_connections = -1  # every new connection is refused at once
        provider.drop_all()
        started = time.perf_counter()
        status, data = client.page(1, refresh=True)
        took = time.perf_counter() - started
        check(status == 200 and data.get('offline_index') and data.get('articles'), f'{status} {data.get("error")}')
        check(took < 1.5, f'the saved page waited {took:.1f} s for the index')
    finally:
        S.HEADER_INDEX.ingest_articles = real
        S.AppHandler._header_index_settings_values = real_settings
        S.HEADER_INDEX_WRITER.pending.clear()
        S.HEADER_INDEX_WRITER.settled()


@test
def d4_connection_is_free_while_posts_are_grouped():
    client = fx.Client(S, fx.FakeProvider())
    real, busy = S.group_articles, []

    def watched(articles):
        busy.append(sum(bool(h.get('busy')) for pool in S.BROWSE_HEADER_POOL.pools.values() for h in pool))
        return real(articles)

    S.group_articles = watched
    try:
        check(client.page(1)[0] == 200)
    finally:
        S.group_articles = real
    check(busy == [0], f'connections held while grouping: {busy}')


@test
def d4_waiting_for_a_page_uses_a_small_reply():
    provider = fx.FakeProvider()
    client = fx.Client(S, provider)
    status, page = client.page(1)
    check(status == 200 and page['articles'])
    with S.ARTICLE_PAGE_CACHE_LOCK:
        for key, entry in S.ARTICLE_PAGE_CACHE.items():
            if key[1] == client.group:
                entry['payload'] = {**entry['payload'], 'smart_binary_pending': True}
    commands = len(provider.log)
    status, waiting = client.page(1, progressive=True, pending_status=True)
    check(status == 200 and waiting == {'smart_binary_pending': True}, str(waiting)[:200])
    status, full = client.page(1, progressive=True)
    check(full['articles'] and len(provider.log) == commands, 'asked the provider again')
    with S.ARTICLE_PAGE_CACHE_LOCK:
        for key, entry in S.ARTICLE_PAGE_CACHE.items():
            if key[1] == client.group:
                entry['payload'] = {**entry['payload'], 'smart_binary_pending': False}
    check(len(client.page(1, progressive=True, pending_status=True)[1]['articles']) == len(page['articles']))


@test
def d5_found_names_keep_loaded_pages():
    provider = fx.FakeProvider(row=lambda n: fx.header_row(n, f'"{n:032x}" yEnc (1/1)'))
    client = fx.Client(S, provider)
    page = client.page(1)[1]
    post = page['articles'][0]
    commands = len(provider.log)
    real = S._resolve_article_name_worker
    S._resolve_article_name_worker = lambda p, pid, group, item, **k: {
        'client_key': item['client_key'], 'resolved': True, 'filename': 'found.jpg',
        '_cache_key': S._name_resolution_cache_key(pid, group, item),
        '_cache_entry': {'filename': 'found.jpg', 'source': 'yEnc header', 'confidence': 'high', 'ts': time.time()}}
    try:
        status, reply = client.post('/api/articles/resolve-names', {'provider_id': 'p', 'group': client.group,
                                    'items': [{**post, 'client_key': 'k'}]})
    finally:
        S._resolve_article_name_worker = real
    check(status == 200 and reply['resolved'] == 1, reply)
    again = client.page(1)[1]
    check(len(provider.log) == commands, 'the loaded page was thrown away')
    named = [a for a in again['articles'] if a['article'] == post['article']][0]
    check((named.get('media') or {}).get('filename') == 'found.jpg', named.get('media'))
    check(len(again['articles']) == len(page['articles']))


@test
def d5_name_file_is_saved_later_and_on_exit():
    writes, real = [], S._atomic_text_write
    S._save_name_resolution_cache()
    S._atomic_text_write = lambda path, text, **k: (writes.append(str(path)) if 'name-resolution' in str(path) else None, real(path, text, **k))[1]
    try:
        for n in range(20):
            S._store_name_resolution_entries([(f'later{n}', {'filename': f'{n}.jpg', 'ts': time.time()})])
        check(not writes, f'saved at once, {len(writes)} times')
        S._save_name_resolution_cache()
        check(len(writes) == 1, writes)
        saved = S.json_read(S.NAME_RESOLUTION_CACHE_FILE, {})['entries']
        check(all(f'later{n}' in saved for n in range(20)) and 'ts' in saved['later0'])
        S._save_name_resolution_cache()
        check(len(writes) == 1, 'saved again with nothing new')
        # A failed save is tried again and loses nothing.
        S._store_name_resolution_entries([('retry', {'filename': 'r.jpg', 'ts': time.time()})])
        working, S._atomic_text_write = S._atomic_text_write, lambda *a, **k: (_ for _ in ()).throw(PermissionError('busy'))
        S._save_name_resolution_cache()
        S._atomic_text_write = working
        S._save_name_resolution_cache()
        check('retry' in S.json_read(S.NAME_RESOLUTION_CACHE_FILE, {})['entries'], 'the failed save was lost')
    finally:
        S._atomic_text_write = real


@contextlib.contextmanager
def d6_stream_fixture():
    client = fx.Client(S, fx.FakeProvider())
    items = [{'client_key': k, 'article': n} for n, k in enumerate(('fast', 'slow', 'missing'), 1)]
    payload = {'provider_id': 'p', 'group': client.group, 'items': items}
    cache_key = S._name_resolution_cache_key('p', client.group, items[0])

    def probe(provider, pid, group, item, cancel_check=None):
        key = item['client_key']
        deadline = time.monotonic() + {'fast': .01, 'slow': .6, 'missing': .12}[key]
        while time.monotonic() < deadline:
            if cancel_check:
                cancel_check()
            time.sleep(.005)
        if key == 'missing':
            return {'client_key': key, 'resolved': False, 'code': 'probe_articles_missing'}
        return {'client_key': key, 'resolved': True, 'filename': key + '.jpg',
                '_cache_key': S._name_resolution_cache_key(pid, group, item),
                '_cache_entry': {'filename': key + '.jpg', 'ts': time.time()}}

    with patch.object(S, '_resolve_article_name_task', probe):
        yield client, payload, cache_key


@contextlib.contextmanager
def open_name_stream(client, payload):
    with contextlib.closing(http.client.HTTPConnection('127.0.0.1', client.httpd.server_port, timeout=3)) as conn:
        conn.request('POST', '/api/articles/resolve-names', json.dumps({**payload, 'stream': True}),
                     {'Content-Type': 'application/json'})
        with conn.getresponse() as response:
            check(response.status == 200 and 'ndjson' in response.getheader('Content-Type'))
            check(response.getheader('Connection') == 'close' and response.getheader('Cache-Control') == 'no-store')
            yield response


@test
def d6_name_lookup_streams_results_as_found():
    with d6_stream_fixture() as (client, payload, key), open_name_stream(client, payload) as response:
        first = json.loads(response.readline())
        arrived = time.monotonic()
        check(first == {'type': 'item', 'result': {'client_key': 'fast', 'resolved': True, 'filename': 'fast.jpg'}}, first)
        check(S._NAME_RESOLUTION_CACHE[key]['filename'] == 'fast.jpg')
        remaining = [json.loads(line) for line in response]
        check(time.monotonic() - arrived >= .35, 'first name waited for slow probe')
        check([msg['type'] for msg in remaining] == ['item', 'item', 'done'], remaining)
        check({msg['result']['client_key'] for msg in remaining[:-1]} == {'slow', 'missing'})
        check(remaining[-1] == {'type': 'done', 'requested': 3, 'resolved': 2, 'unresolved': 1,
              'retryable': 0, 'opaque_names': 0, 'filename_not_supplied': 0, 'article_unavailable': 1,
              'permanent_unavailable': 1, 'circuit_open': False, 'backoff_seconds': 0}, remaining[-1])


@test
def d6_name_lookup_stream_stops_cleanly_on_cancel():
    with d6_stream_fixture() as (client, payload, key):
        token = 'd6-browser.1'
        S.register_browse_session('p', client.group, token)
        payload['browse_session'] = token
        with open_name_stream(client, payload) as response:
            check(json.loads(response.readline())['result']['client_key'] == 'fast')
            S.register_browse_session('p', client.group, token, stop=True)
            error = json.loads(response.readline())
            check(error['type'] == 'error' and error['error_code'] == 'browse_cancelled', error)
            check(response.read() == b'' and S._NAME_RESOLUTION_CACHE[key]['filename'] == 'fast.jpg')
        status, reply = client.post('/api/articles/resolve-names', {**payload, 'stream': True})
        check(status == 422 and reply['error_code'] == 'browse_cancelled', reply)


@test
def d6_name_lookup_disconnect_aborts_active_probe():
    client = fx.Client(S, fx.FakeProvider())
    started, stopped = threading.Event(), threading.Event()

    def probe(provider, pid, group, item, cancel_check):
        started.set()
        deadline = time.monotonic() + 3
        while time.monotonic() < deadline:
            try:
                cancel_check()
            except S.BrowseSessionCancelled:
                stopped.set()
                raise
            time.sleep(.005)
        raise AssertionError('disconnected probe kept running')

    with patch.object(S, '_resolve_article_name_task', probe):
        with open_name_stream(client, {'provider_id': 'p', 'group': client.group, 'items': [{}]}):
            check(started.wait(1))
        check(stopped.wait(1), 'disconnect without a browse token left the probe running')


@test
def d6_name_lookup_timeout_defers_only_pending_items():
    client = fx.Client(S, fx.FakeProvider())
    futures = [Future() for _ in range(3)]
    futures[1].set_result({'client_key': '1', 'resolved': True, 'filename': 'one.jpg'})

    def deadline(pending, timeout):
        check(69 <= timeout <= 70)
        return as_completed(pending, timeout=0)

    items = [{'client_key': str(index)} for index in range(3)]
    with patch.object(S.NAME_RESOLUTION_EXECUTOR, 'submit', side_effect=futures), patch.object(S, 'as_completed', deadline):
        with open_name_stream(client, {'provider_id': 'p', 'group': client.group, 'items': items}) as response:
            *messages, summary = [json.loads(line) for line in response]
    results = [msg['result'] for msg in messages]
    check([r['client_key'] for r in results] == ['1', '0', '2'])
    check(all(r['deferred'] and r['code'] == 'timeout' for r in results[1:]))
    check(futures[0].cancelled() and futures[2].cancelled())
    check(summary == {'type': 'done', 'requested': 3, 'resolved': 1, 'unresolved': 2, 'retryable': 2,
                      'opaque_names': 0, 'filename_not_supplied': 0, 'article_unavailable': 0,
                      'permanent_unavailable': 0, 'circuit_open': True, 'backoff_seconds': 5}, summary)


@test
def d6_name_lookup_json_remains_in_request_order():
    with d6_stream_fixture() as (client, payload, key):
        status, reply = client.post('/api/articles/resolve-names', payload)
        check(status == 200 and reply['resolved'] == 2, reply)
        check([r['client_key'] for r in reply['results']] == ['fast', 'slow', 'missing'])
        for invalid in ({'provider_id': 'absent'}, {'group': ''}, {'items': {}}, {'items': [None]}):
            status, reply = client.post('/api/articles/resolve-names', {**payload, 'stream': True, **invalid})
            check(status == 400 and reply.get('error'), reply)


@test
def d6_name_lookup_reuses_connections():
    photo, thumb = fx.seeded_bytes(700_000, 61), fx.seeded_bytes(30_000, 62)
    bodies = {n: fx.wire(fx.yenc(photo, name=f'found{n}.jpg')) for n in range(1, 11)}
    bodies[11] = fx.wire([b'=ybegin part=1 total=1 line=128 size=10 name=tiny.jpg'])  # the end comes right after the name
    bodies[121] = bodies[122] = fx.wire(fx.yenc(photo, name='later.jpg'))  # part 120 is missing
    bodies[500] = fx.wire(fx.yenc(thumb, name='thumb.jpg'))
    bodies[900] = fx.wire(fx.yenc(fx.seeded_bytes(2_400_000, 63), name='big.jpg'))
    provider = fx.FakeProvider(delay=0.02, body=lambda target: bodies.get(int(target)) if str(target).isdigit() else None)
    client = fx.Client(S, provider)
    record = provider.record()

    def item(key, *parts, size=739_000):
        segments = [{'article': n, 'message_id': f'<{n}@x>', 'part': i, 'bytes': size} for i, n in enumerate(parts, 1)]
        return {'client_key': key, 'article': parts[0], 'message_id': f'<{parts[0]}@x>', 'subject': f'"{parts[0]:032x}" yEnc (1/{len(parts)})',
                'bytes': size * len(parts), 'segments': segments}

    items = [item(f'k{n}', n) for n in range(1, 12)] + [item('k12', 120, 121, 122)]
    status, reply = client.post('/api/articles/resolve-names', {'provider_id': 'p', 'group': client.group, 'items': items})
    check(status == 200 and reply['resolved'] == 12, reply)
    names = {r['client_key']: r['filename'] for r in reply['results']}
    check(names['k1'] == 'found1.jpg' and names['k11'] == 'tiny.jpg' and names['k12'] == 'later.jpg', names)
    # Three lookups run at once, so three connections are enough. Before, each check opened its own: 13.
    connects = provider.commands('CONNECT')
    check(len(connects) <= 3, f'{len(connects)} connections for 12 names')
    # A thumbnail right after uses a connection a name check left behind, and gets its own picture.
    path = ROOT / 'd6-thumb.jpg'
    S.run_preview_task(S._assemble_segments, record, client.group, [{'article': 500, 'message_id': '<500@x>', 'part': 1, 'bytes': 40_000}],
                       path, None, None, None, 1, provider=record)
    check(path.read_bytes() == thumb, 'the thumbnail got the wrong bytes')
    check(len(provider.commands('CONNECT')) == len(connects), 'the thumbnail opened a new connection')

    # On this thread: a normal article leaves a ready connection, a big one is not read to the end.
    S._close_worker_client()
    check(S._probe_yenc_name(record, client.group, 1)[0] == 'found1.jpg')
    holder = S._preview_worker_local.holder
    check(holder and holder['client'].is_connected(), 'a small article did not leave its connection ready')
    check(S._probe_yenc_name(record, client.group, 900)[0] == 'big.jpg')
    check(not holder['client'].is_connected() and getattr(S._preview_worker_local, 'holder', None) is None,
          'a big article was kept, half read')
    # Known to be big from its size: not read on at all.
    sent = len(provider.commands('BODY'))
    check(S._probe_yenc_name(record, client.group, 900, size=2_500_000)[0] == 'big.jpg')
    check(getattr(S._preview_worker_local, 'holder', None) is None and len(provider.commands('BODY')) == sent + 1)
    # The off switch reads only the first lines and closes the connection, as before.
    S.NAME_RESOLUTION_REUSE = False
    try:
        check(S._probe_yenc_name(record, client.group, 3)[0] == 'found3.jpg')
        check(getattr(S._preview_worker_local, 'holder', None) is None, 'the off switch kept the connection')
    finally:
        S.NAME_RESOLUTION_REUSE = True
    # A missing article leaves the connection ready.
    S._probe_yenc_name(record, client.group, 1)
    holder = S._preview_worker_local.holder
    try:
        S._probe_yenc_name(record, client.group, 120)
        check(False, 'a missing article gave a name')
    except S.NntpError:
        pass
    check(holder['client'].is_connected() and S._preview_worker_local.holder is holder, 'a missing article lost the connection')
    # Stop while the rest of the article is read closes the connection.
    sent = len(provider.commands('BODY'))

    def stop():
        if len(provider.commands('BODY')) > sent:
            raise S.BrowseSessionCancelled('stop')
    try:
        S._probe_yenc_name(record, client.group, 2, cancel_check=stop)
        check(False, 'Stop was ignored')
    except S.BrowseSessionCancelled:
        pass
    check(not holder['client'].is_connected() and getattr(S._preview_worker_local, 'holder', None) is None,
          'a connection stopped half way was kept')


@test
def h2_slow_rename_does_not_hold_other_work():
    import threading
    folder = ROOT / 'rename'
    folder.mkdir()
    source, target = folder / 'a', folder / 'b'
    source.write_bytes(b'x')
    renaming, release = threading.Event(), threading.Event()

    class Slow(type(source)):
        def replace(self, other):
            renaming.set()
            release.wait(5)
            return super().replace(other)

    checks = []
    worker = threading.Thread(target=S._replace_browse_output, args=(Slow(source), target, lambda: checks.append(1)))
    worker.start()
    check(renaming.wait(2))
    free = S._BROWSE_SESSION_LOCK.acquire(timeout=0.5)
    if free:
        S._BROWSE_SESSION_LOCK.release()
    release.set()
    worker.join(5)
    check(free, 'other work waited for the rename')
    check(target.read_bytes() == b'x' and len(checks) == 2, f'cancel checks: {len(checks)}')


@test
def h2_settings_are_read_once_per_change():
    reads, real = [], S.json_read
    S.json_write(S.SETTINGS_FILE, {'preview_limit_mb': 50})
    S.json_read = lambda path, default: (reads.append(path), real(path, default))[1]
    try:
        for _ in range(20):
            check(S.current_settings()['preview_limit_mb'] == 50)
        check(len(reads) <= 1, len(reads))
        S.current_settings()['preview_limit_mb'] = 1
        check(S.current_settings()['preview_limit_mb'] == 50, 'a caller changed the shared copy')
        S.json_write(S.SETTINGS_FILE, {'preview_limit_mb': 75})
        check(S.current_settings()['preview_limit_mb'] == 75, 'a saved change was missed')
    finally:
        S.json_read = real


@test
def h2_brief_status_gap_keeps_full_speed():
    import threading
    from sab_engine import SabDownloadManager
    sab = SabDownloadManager.__new__(SabDownloadManager)
    sab._queue_sample_lock, sab._queue_sample_ts = threading.Lock(), time.time()
    sab._queue_sample_pair = ({'queue': {'slots': []}}, {})
    real, S.DOWNLOAD_MANAGER = S.DOWNLOAD_MANAGER, sab
    ceiling = lambda: S._ACCOUNT_CAPACITY._ceiling({'host': 'h', 'connections': 30})
    try:
        check(ceiling() == 30)
        sab._queue_sample_ts = time.time() - 10
        check(ceiling() == 30, 'a short gap slowed previews')
        check(not sab.allows_speculative_connections(), 'background work must wait for a fresh status')
        sab._idle_confirmed_ts = time.time() - 31
        check(ceiling() == 10, 'an old status was trusted')
        sab._idle_confirmed_ts = time.time()
        sab._queue_sample_ts, sab._queue_sample_pair = time.time(), ({'queue': {'slots': [{'nzo_id': 'x'}]}}, {})
        check(ceiling() == 10, 'a running download must slow previews at once')
        sab._queue_sample_ts = time.time() - 10
        check(ceiling() == 10, 'a gap after a download started must stay slow')
    finally:
        S.DOWNLOAD_MANAGER = real


@test
def d7_group_counters_use_one_trip_and_survive_a_missing_group():
    provider = fx.FakeProvider(delay=0.02)
    client = fx.Client(S, provider)
    names = [f'alt.count{n}' for n in range(20)]
    status, reply = client.post('/api/groups/status', {'provider_id': 'p', 'groups': names})
    check(status == 200 and [g['name'] for g in reply['groups']] == names, reply)
    check(reply['groups'][0]['high'] == provider.high)
    connects = provider.log.count('CONNECT')
    check(client.post('/api/groups/status', {'provider_id': 'p', 'groups': names})[0] == 200)
    check(provider.log.count('CONNECT') == connects, 'opened another connection')
    odd = client.post('/api/groups/status', {'provider_id': 'p', 'groups': ['alt.a' + chr(13) + chr(10) + 'QUIT', 'alt.b c', 'alt.ok']})[1]
    check([g['name'] for g in odd['groups']] == ['alt.ok'], odd)
    provider.missing_groups = {'alt.count0', 'alt.count5'}
    status, reply = client.post('/api/groups/status', {'provider_id': 'p', 'groups': names})
    check(status == 200 and len(reply['groups']) == 18, len(reply['groups']))
    provider.missing_groups = set()
    # A dropped connection is replaced once, without an error.
    provider.drop_all()
    status, reply = client.post('/api/groups/status', {'provider_id': 'p', 'groups': names})
    check(status == 200 and len(reply['groups']) == 20, reply)
    # A provider that keeps failing is not asked 20 times.
    provider.drop_all()
    provider.drop_next = 50
    before = provider.log.count('CONNECT')
    status, reply = client.post('/api/groups/status', {'provider_id': 'p', 'groups': names})
    check(status == 503 and provider.log.count('CONNECT') - before <= 2, (status, provider.log.count('CONNECT') - before))
    provider.drop_next = 0
    # A page still opens the right group afterwards.
    check(client.page(1)[0] == 200)


@test
def d7_accented_subjects_are_readable():
    row = lambda text: b'7\t' + text + b'\tJos\xe9 <p@x>\tTue, 01 Dec 2026 12:00:00 +0000\t<a@b>\t\t100\t1'
    read = lambda text: S.parse_overview([row(text)])[0]
    check(read(b'M\xfcnchen \x96 "a.jpg" yEnc (1/1)')['subject'] == 'M\u00fcnchen \u2013 "a.jpg" yEnc (1/1)')
    check(read('M\u00fcnchen \u65e5\u672c'.encode())['subject'] == 'M\u00fcnchen \u65e5\u672c')
    check(read(b'plain')['from'].startswith('Jos\u00e9'))
    check(read(b'odd \x81\x8d byte')['article'] == 7)


@test
def d7_changing_a_provider_forgets_its_missing_commands():
    S._OVER_UNSUPPORTED[('h', 1)] = time.monotonic()
    record = fx.FakeProvider().record(id='forget')
    S.save_providers([*S.get_providers(), record])
    check(not S._OVER_UNSUPPORTED)


@test
def s1_page_cache_is_limited_by_size():
    post = lambda parts: {'article': 1, 'segments': [{'part': n} for n in range(parts)]}
    with S.ARTICLE_PAGE_CACHE_LOCK:
        kept = dict(S.ARTICLE_PAGE_CACHE)
        S.ARTICLE_PAGE_CACHE.clear()
        try:
            budget = S._article_page_cache_byte_budget()
            check(64 * 1024**2 <= budget <= 400 * 1024**2, budget)
            # 100-part posts are few in number but large in memory.
            for n in range(200):
                S.ARTICLE_PAGE_CACHE[('big', n)] = {'cached_at': n, 'payload': {'articles': [post(2000)] * 20}}
                S._trim_article_page_cache_locked()
            total = sum(S._article_page_bytes(e) for e in S.ARTICLE_PAGE_CACHE.values())
            check(total <= budget, f'{total} over {budget}')
            check(('big', 199) in S.ARTICLE_PAGE_CACHE and ('big', 0) not in S.ARTICLE_PAGE_CACHE, 'newest must stay')
            S.ARTICLE_PAGE_CACHE.clear()
            S.ARTICLE_PAGE_CACHE[('huge', 1)] = {'cached_at': 1, 'payload': {'articles': [post(2_000_000)]}}
            S._trim_article_page_cache_locked()
            check(len(S.ARTICLE_PAGE_CACHE) == 1, 'the page being shown must stay')
        finally:
            S.ARTICLE_PAGE_CACHE.clear()
            S.ARTICLE_PAGE_CACHE.update(kept)


def part_body(target):
    part = int(target) % 100 if target.isdigit() else 0
    if target.startswith('<t') and '.' in target:
        part = int(target.split('.')[1].split('@')[0])
    if 1 <= part <= 6:
        return fx.yenc(b'x' * 20000, 'photo.jpg', part=part, total=6,
                       begin=(part - 1) * 20000 + 1, size=120000)
    return fx.yenc(b'x' * 20000, 'photo.jpg')


def use_everything(client, provider, record, seconds=0, only=''):
    """Run every browsing feature at once. Returns {feature: [problem, ...]}."""
    problems = {}
    lock = threading.Lock()

    def job(name, func, times):
        def run():
            for _ in range(times):
                try:
                    detail = func()
                except Exception as exc:
                    detail = f'{type(exc).__name__}: {exc}'
                if detail:
                    with lock:
                        problems.setdefault(name, []).append(str(detail)[:160])
        thread = threading.Thread(target=run, daemon=True)
        thread.start()
        return thread

    counter = iter(range(1, 10**6))

    def page():
        status, data = client.page(next(counter), limit=100)
        return '' if status == 200 else data

    def thumb():
        number = next(counter)
        segments = [{'article': number * 100 + n, 'message_id': f'<t{number}.{n}@x>', 'part': n, 'bytes': 20000} for n in range(1, 7)]
        path = ROOT / f'thumb-{number}.bin'
        for _ in range(4):  # the page asks again when the account is busy
            try:
                S.run_preview_task(S._assemble_segments, record, client.group, segments, path, None, None, None, 3, provider=record)
                return ''
            except TimeoutError as exc:
                last = exc
        return last

    def names():
        number = next(counter)
        items = [{'client_key': f'k{number}.{n}', 'article': number * 10 + n, 'message_id': f'<n{number}.{n}@x>', 'subject': 'abc', 'bytes': 700000,
                  'segments': [{'article': number * 10 + n, 'message_id': f'<n{number}.{n}@x>', 'part': 1, 'bytes': 700000}]} for n in range(4)]
        status, data = client.post('/api/articles/resolve-names', {'provider_id': 'p', 'group': client.group, 'items': items})
        return '' if status == 200 and all(r.get('resolved') for r in data['results']) else data

    def unknown():
        number = next(counter)
        S.inspect_unknown_article('p', client.group, {'article': number, 'message_id': f'<u{number}@x>', 'subject': 'abc', 'bytes': 20000,
                                                      'segments': [{'article': number, 'message_id': f'<u{number}@x>', 'part': 1, 'bytes': 20000}]})

    def status():
        code, data = client.post('/api/groups/status', {'provider_id': 'p', 'groups': ['alt.a', 'alt.b']})
        return '' if code == 200 else data

    def search():
        code, data = client.post('/api/group-search/start', {'provider_id': 'p', 'group': client.group, 'query': 'IMG_0000', 'filters': {}})
        job_id = data['search']['id']
        end = time.time() + 60
        while time.time() < end:
            state = client.post('/api/group-search/status', {'id': job_id})[1]['search']
            if state['status'] not in ('queued', 'scanning'):
                return '' if state['status'] == 'completed' else state
            time.sleep(0.1)
        client.post('/api/group-search/cancel', {'id': job_id})
        return 'search never finished'

    threads = [job('page', page, 6), job('page', page, 6), job('names', names, 2), job('unknown', unknown, 4),
               job('status', status, 4), job('search', search, 1)] + [job('thumb', thumb, 3) for _ in range(6)]
    for thread in threads:
        thread.join(90)
    if any(thread.is_alive() for thread in threads):
        problems['hang'] = ['something never finished']
    return problems


def settle(record):
    """All slots come back once idle connections close."""
    end = time.time() + 15
    while time.time() < end and S.CONNECTION_BUDGET.in_use(record):
        time.sleep(0.1)
    check(not S.CONNECTION_BUDGET.in_use(record), f'{S.CONNECTION_BUDGET.in_use(record)} connections never gave their place back')
    check(not S.CONNECTION_BUDGET._waiting, S.CONNECTION_BUDGET._waiting)


@contextlib.contextmanager
def connection_limit(limit):
    """Set an account's limit directly. Otherwise the test server counts as downloading, which lowers it."""
    real = S._AccountCapacityLimiter._ceiling
    S._AccountCapacityLimiter._ceiling = staticmethod(lambda provider: limit or provider['connections'])
    try:
        yield
    finally:
        S._AccountCapacityLimiter._ceiling = staticmethod(real)


@contextlib.contextmanager
def count_sockets(port):
    """Count NewzDeck's own open sockets. A provider notices a broken one a little late."""
    real, opened, most = S.socket.create_connection, [], [0]

    def connect(address, *args, **kwargs):
        sock = real(address, *args, **kwargs)
        if address[1] != port:
            return sock
        opened.append(sock)
        most[0] = max(most[0], sum(1 for item in opened if item.fileno() != -1))
        return sock
    S.socket.create_connection = connect
    try:
        yield most
    finally:
        S.socket.create_connection = real


def budget_run(limit=0, **changes):
    provider = fx.FakeProvider(delay=0.01, high=30_000, body=part_body)
    client = fx.Client(S, provider, **changes)
    record = S.get_providers()[0]
    started = time.perf_counter()
    with connection_limit(limit):
        problems = use_everything(client, provider, record)
    return provider, record, problems, time.perf_counter() - started


@test
def h1_three_connections_are_never_exceeded():
    provider, record, problems, seconds = budget_run(connections=3, username='three')
    check(not problems, problems)
    check(provider.peak == 3 and not provider.refused, f'{provider.peak} connections were open at once')
    settle(record)


@test
def h1_two_connections_still_work():
    provider, record, problems, seconds = budget_run(connections=2, username='two')
    check(not problems, problems)
    check(provider.peak == 2, provider.peak)
    settle(record)


@test
def h1_one_connection_still_works():
    provider, record, problems, seconds = budget_run(connections=1, username='one')
    check(not problems, problems)
    check(provider.peak <= 1, provider.peak)
    settle(record)


@test
def h1_busy_downloads_leave_room_for_a_page():
    provider, record, problems, seconds = budget_run(limit=1, connections=3, username='busy')
    check(not problems and provider.peak <= 1, (provider.peak, problems))
    settle(record)


@test
def h1_reconnecting_gives_every_place_back():
    provider = fx.FakeProvider(delay=0.02, high=30_000, body=part_body)
    client = fx.Client(S, provider, connections=4, username='retire')
    record = S.get_providers()[0]
    done = threading.Event()

    def disturb():
        while not done.wait(0.4):
            S.BROWSE_HEADER_POOL.retire_provider('p', provider_ids={'p'})
            S._retire_interactive_previews('p', target_ids={'p'})
            provider.drop_all()
    thread = threading.Thread(target=disturb, daemon=True)
    thread.start()
    with connection_limit(0), count_sockets(provider.port) as most:
        problems = use_everything(client, provider, record)
    done.set()
    thread.join()
    check('hang' not in problems, problems)
    check(2 <= most[0] <= 4, f'{most[0]} sockets were open at once')
    settle(record)
    check(client.page(99, limit=100)[0] == 200, 'pages stopped working')


@test
def h1_a_click_waits_less_than_background_work():
    with connection_limit(0):
        check_click_order()


def check_click_order():
    provider = fx.FakeProvider(delay=0.0, body=part_body)
    record = {**provider.record(), 'connections': 2, 'username': 'order'}
    budget = S.CONNECTION_BUDGET
    work = budget.slot(record, S.SLOT_WORK)
    work.take()
    second = budget.slot(record, S.SLOT_WORK, wait=0.2)
    try:
        second.take()
        check(False, 'background work used the place kept for clicks')
    except S.ConnectionSlotBusy:
        pass
    click = budget.slot(record, S.SLOT_CLICK)
    click.take()
    order, search = [], budget.slot(record, S.SLOT_SEARCH)
    late = budget.slot(record, S.SLOT_WORK)
    threads = [threading.Thread(target=lambda s=s, n=n: (s.take(), order.append(n)), daemon=True) for s, n in ((search, 'search'), (late, 'work'))]
    for thread in threads:
        thread.start()
        time.sleep(0.1)
    click.release()
    work.release()
    time.sleep(0.3)
    check(order == ['work'], order)
    late.release()
    threads[0].join(2)
    check(order == ['work', 'search'], order)
    search.release()
    check(not budget.in_use(record))


@test
def h1_off_switch():
    S.CONNECTION_BUDGET_ENABLED = False
    try:
        provider, record, problems, seconds = budget_run(connections=20, username='off')
        check(not problems and not S.CONNECTION_BUDGET.in_use(record), problems)
    finally:
        S.CONNECTION_BUDGET_ENABLED = True


@test
def d7_every_way_to_refuse_over_still_loads_pages():
    for number, reply in enumerate((b'400 Unrecognized command', b'500 What?', b'501 Bad command', b'502 Not allowed', b'503 Not supported')):
        S._OVER_UNSUPPORTED.clear()
        provider = fx.FakeProvider(over=False)
        provider.unknown_reply = reply + b'\r\n'
        client = fx.Client(S, provider, username=f'over{number}')
        status, data = client.page(1, limit=100)
        check(status == 200 and data['articles'], (reply, status, data))
        check(client.page(2, limit=100)[0] == 200)
        check(provider.log.count('OVER') == 1, f'{reply}: OVER was sent {provider.log.count("OVER")} times')
        check(provider.log.count('CONNECT') == 1, f'{reply}: reconnected for nothing')


@test
def d7_a_goodbye_is_not_mistaken_for_a_missing_command():
    S._OVER_UNSUPPORTED.clear()
    provider = fx.FakeProvider()
    with S.browse_client(provider.record(username='bye'), probe_capabilities=False) as connection:
        connection.group('alt.bye')
        provider.goodbye = True
        try:
            connection.overview(1, 10)
            check(False, 'the goodbye went unnoticed')
        except S.NntpConnectionLost:
            pass
    check(not S._OVER_UNSUPPORTED, 'remembered a passing goodbye as a missing command')


@test
def d7_archive_checks_work_without_over():
    def row(number):
        return fx.header_row(number, '"a.part1.rar" yEnc (1/9)', size=700000)
    for over, reply in ((True, b''), (False, b'400 Unrecognized command\r\n')):
        S._OVER_UNSUPPORTED.clear()
        provider = fx.FakeProvider(over=over, row=row, body=lambda target: [b'=ybegin part=1 total=9 line=128 size=6000000 name=a.part1.rar',
                                                                            b'=ypart begin=1 end=700000'] + [b'x' * 128] * 5400)
        provider.unknown_reply = reply
        with S.browse_client(provider.record(username=f'arc{over}'), probe_capabilities=False) as connection:
            connection.group('alt.arc')
            data = connection.archive_header_sample(5, f'<{5:024x}@n.invalid>', lambda: None)
        check(len(data) > 10000, (over, len(data), provider.log))


@test
def s4_a_drop_while_loading_a_photo_is_not_a_missing_photo():
    provider = fx.FakeProvider(body=part_body)
    fx.Client(S, provider, username='lost')
    record = S.get_providers()[0]

    def fetch(name):
        parts = [{'article': 5, 'message_id': '<lost@x>', 'part': 1, 'bytes': 20000}]
        return S.run_preview_task(S._assemble_segments, record, 'alt.lost', parts, ROOT / name, provider=record)
    fetch('lost-0.bin')
    for number in range(1, 3):  # the warm connection dies while idle, then while asking
        if number == 1:
            provider.drop_all()
        else:
            provider.drop_next = 1
        check(fetch(f'lost-{number}.bin')[0] == 20000)
    provider.body = lambda target: None
    try:
        fetch('lost-3.bin')
        check(False, 'a missing article was not reported')
    except S.NntpError as exc:
        check(S.classify_nntp_failure(exc)['code'] == 'article_missing', exc)


def left_behind(job, times=20):
    """Count objects that only Python's rare full clean-up can free."""
    import gc
    job()
    gc.collect()
    gc.disable()
    try:
        for _ in range(times):
            job()
        return gc.collect()
    finally:
        gc.enable()


@test
def s7_repeated_work_leaves_nothing_behind():
    check(left_behind(S._physical_memory_bytes) < 20, 'reading the PC memory size')
    check(left_behind(S._process_memory_bytes) < 20, 'reading NewzDeck memory use')
    import ctypes
    before = len(ctypes._pointer_type_cache)
    for _ in range(20):
        S._process_memory_bytes()
    check(len(ctypes._pointer_type_cache) == before, 'memory readings are kept forever')
    provider = fx.FakeProvider(body=part_body)
    fx.Client(S, provider, username='behind')
    record = S.get_providers()[0]
    real, S.PREVIEW_CONNECTION_IDLE_CLOSE_SECONDS = S.PREVIEW_CONNECTION_IDLE_CLOSE_SECONDS, 0.02

    def fetch():
        parts = [{'article': 5, 'message_id': '<behind@x>', 'part': 1, 'bytes': 20000}]
        S.run_preview_task(S._assemble_segments, record, 'alt.behind', parts, ROOT / 'behind.bin', provider=record)
        time.sleep(0.15)
    try:
        count = left_behind(fetch, 10)
        check(count < 100, f'{count} objects after 10 closed thumbnail connections')
    finally:
        S.PREVIEW_CONNECTION_IDLE_CLOSE_SECONDS = real


@test
def s5_temporary_previews_have_a_count_limit():
    real, S.PREVIEW_CACHE_MAX_FILES = S.PREVIEW_CACHE_MAX_FILES, 50
    try:
        files = [preview_file(f'{n:024x}.jpg', 10, 3600 + 60 * (80 - n)) for n in range(80)]
        with S._preview_lock:
            S._preview_tokens.update({f.stem: {'path': str(f), 'created': time.time() - 4000} for f in files})
        S.cleanup_preview_cache(force=True)
        left = [f for f in files if f.exists()]
        check(20 <= len(left) <= 50 and files[-1] in left and files[0] not in left, len(left))
        check(not [f for f in files if not f.exists() and f.stem in S._preview_tokens], 'kept records of removed files')
    finally:
        S.PREVIEW_CACHE_MAX_FILES = real


def preview_of(lines, name='preview.bin', size=None, **options):
    """Load one article as a thumbnail does and return the saved bytes and the provider."""
    provider = fx.FakeProvider(body=lines if callable(lines) else lambda target: lines)
    fx.Client(S, provider, username=f'fast-{name}')
    part = {'article': 5, 'message_id': '<fast@x>', 'part': 1, 'bytes': 20000, **options}
    record = S.get_providers()[0]
    S.run_preview_task(S._assemble_segments, record, 'alt.fast', [part], ROOT / name, provider=record)
    return (ROOT / name).read_bytes(), provider


@test
def t2_previews_use_the_fast_decoder():
    data = fx.seeded_bytes(50000)
    used, real = [], S.decode_raw_binary_article
    S.decode_raw_binary_article = lambda raw: (used.append(1), real(raw))[1]
    try:
        check(preview_of(fx.yenc(data), 'fast.bin')[0] == data and used == [1], used)
        # Lines that start with a dot are doubled on the wire.
        dots = bytes((ord('.') - 42) & 255 for _ in range(1280))
        check(preview_of(fx.yenc(dots), 'dots.bin')[0] == dots, 'lines that start with a dot')
    finally:
        S.decode_raw_binary_article = real


@test
def t2_damaged_photos_still_show():
    data = fx.seeded_bytes(50000)
    lines = fx.yenc(data)
    bad = lines[:-1] + [lines[-1].replace(lines[-1][-8:], b'00000000')]
    check(preview_of(bad, 'badcrc.bin')[0] == data, 'wrong checksum')
    # One lost line, and an article that stops before its last line.
    check(len(preview_of(lines[:20] + lines[21:], 'short.bin')[0]) == 50000 - 128, 'a lost line')
    saved, provider = preview_of(lines[:-1], 'noend.bin')
    check(saved == data and provider.log.count('BODY') == 1, ('no end line', len(saved), provider.log.count('BODY')))
    import base64, binascii
    uu = [b'begin 644 a.jpg'] + [binascii.b2a_uu(data[n:n + 45]).rstrip(b'\n') for n in range(0, 4500, 45)] + [b'`', b'end']
    check(preview_of(uu, 'uu.bin')[0] == data[:4500], 'uuencode')
    mime = [b'Content-Type: image/jpeg; name="a.jpg"', b'Content-Transfer-Encoding: base64', b''] + base64.encodebytes(data[:4500]).split(b'\n')
    check(preview_of(mime, 'mime.bin')[0] == data[:4500], 'base64')
    check(preview_of(lambda target: fx.yenc(data) if target == '<fast@x>' else None, 'byid.bin')[0] == data, 'found by Message-ID only')


@test
def t2_previews_do_not_use_the_download_speed_limit():
    used, real = [], S.DOWNLOAD_BANDWIDTH_LIMITER.consume
    S.DOWNLOAD_BANDWIDTH_LIMITER.consume = lambda amount, *a: used.append(amount)
    try:
        preview_of(fx.yenc(fx.seeded_bytes(50000)), 'limit.bin')
        check(not used, f'{sum(used)} bytes counted')
    finally:
        S.DOWNLOAD_BANDWIDTH_LIMITER.consume = real


@test
def t2_a_cut_connection_is_not_a_missing_photo():
    data = fx.seeded_bytes(50000)
    provider = fx.FakeProvider(body=lambda target: fx.yenc(data))
    fx.Client(S, provider, username='cut')
    record = S.get_providers()[0]
    part = [{'article': 5, 'message_id': '<cut@x>', 'part': 1, 'bytes': 20000}]
    provider.cut_body = 1
    S.run_preview_task(S._assemble_segments, record, 'alt.cut', part, ROOT / 'cut.bin', provider=record)
    check((ROOT / 'cut.bin').read_bytes() == data, 'one cut')
    provider.cut_body = 5
    try:
        S.run_preview_task(S._assemble_segments, record, 'alt.cut', part, ROOT / 'cut2.bin', provider=record)
        check(False, 'no error')
    except S.NntpError as exc:
        check(S.classify_nntp_failure(exc)['code'] == 'connection', exc)


@test
def t2_the_off_switch_uses_the_old_decoder():
    data, real, S.FAST_PREVIEW_DECODE = fx.seeded_bytes(50000), S.FAST_PREVIEW_DECODE, False
    real_decode, S.decode_raw_binary_article = S.decode_raw_binary_article, lambda raw: check(False, 'fast decoder used')
    try:
        check(preview_of(fx.yenc(data), 'off.bin')[0] == data)
    finally:
        S.FAST_PREVIEW_DECODE, S.decode_raw_binary_article = real, real_decode


def thumb_job(name, **changes):
    return {'id': name, 'request': {'provider_id': 'p', 'group': 'alt.channel', 'content_filter': 'images',
                                    'segments': [{'article': None, 'message_id': f'<{name}@x>', 'part': 1, 'bytes': 20000}],
                                    'media': {'kind': 'image', 'filename': f'{name}.jpg', 'extension': 'jpg'}, **changes}}


def collect(client, channel, names, seconds=30):
    """Wait for results the way the page does, over one connection."""
    found, got, until = {}, [], time.monotonic() + seconds
    while len(found) < len(names) and time.monotonic() < until:
        status, data = client.post('/api/thumbnail/channel', {'channel': channel, 'open': [n for n in names if n not in found], 'got': got})
        check(status == 200 and data['ok'], (status, data))
        got = [item['id'] for item in data['results']]
        found.update((item['id'], item) for item in data['results'])
        found.update((name, 'lost') for name in data['lost'])
    client.post('/api/thumbnail/channel', {'channel': channel, 'start': [], 'got': got})
    return found


@test
def t2_one_channel_carries_many_thumbnails():
    photo = fx.yenc(fx.seeded_bytes(20000))
    provider = fx.FakeProvider(delay=0.15, body=lambda target: photo)
    client = fx.Client(S, provider, username='chan1', connections=50)
    ceiling, S._AccountCapacityLimiter._ceiling = S._AccountCapacityLimiter._ceiling, staticmethod(lambda p: p['connections'])
    try:
        names = [f'many{n}' for n in range(90)]
        status, data = client.post('/api/thumbnail/channel', {'channel': 'channel-one', 'start': [thumb_job(n) for n in names[:40]]})
        check((status, data['ok'], data['refused']) == (200, True, []), data)
        client.post('/api/thumbnail/channel', {'channel': 'channel-one', 'start': [thumb_job(n) for n in names[40:]]})
        found = collect(client, 'channel-one', names)
        check(len(found) == 90 and all(item['status'] == 200 for item in found.values()), list(found.values())[:3])
        check(30 <= provider.peak <= 50, f'{provider.peak} at once')
        check(not S.THUMBNAIL_CHANNELS.channels['channel-one']['jobs'], 'collected results must not be kept')
    finally:
        S._AccountCapacityLimiter._ceiling = staticmethod(ceiling)


@test
def t2_channel_answers_like_the_old_request():
    photo = fx.yenc(fx.seeded_bytes(20000))
    client = fx.Client(S, fx.FakeProvider(body=lambda target: photo if 'good' in target else None), username='chan2')
    jobs = {'good1': thumb_job('good1'), 'gone1': thumb_job('gone1'), 'nogroup': thumb_job('nogroup', group=''),
            'nomedia': thumb_job('nomedia', media=None), 'noprov': thumb_job('noprov', provider_id='missing')}
    client.post('/api/thumbnail/channel', {'channel': 'channel-two', 'start': list(jobs.values())})
    found = collect(client, 'channel-two', list(jobs))
    for name, job in jobs.items():
        status, data = client.post('/api/thumbnail/image', job['request'])
        keys = ('error', 'error_code', 'code', 'retryable', 'kind', 'filename')
        check(found[name]['status'] == status and [found[name]['data'].get(k) for k in keys] == [data.get(k) for k in keys], (name, status, data, found[name]))


@test
def t2_channel_forgets_what_nobody_wants():
    hold = threading.Event()
    photo = fx.yenc(fx.seeded_bytes(20000))
    def body(target):
        hold.wait(10)
        return photo
    provider = fx.FakeProvider(body=body)
    client = fx.Client(S, provider, username='chan3', connections=2)
    post = lambda **body: client.post('/api/thumbnail/channel', {'channel': 'channel-three', **body})[1]
    channels = S.THUMBNAIL_CHANNELS
    check(post(open=['never'], got=[])['lost'] == ['never'], 'an unknown job must be reported, as after a restart')
    S.register_browse_session('p', 'alt.channel', 'channeltab.1')
    post(start=[thumb_job('run', browse_session='channeltab.1')])
    time.sleep(0.4)
    post(start=[], got=['run'])
    S.register_browse_session('p', 'alt.channel', 'channeltab.1', stop=True)
    hold.set()
    time.sleep(0.6)
    check(not channels.channels['channel-three']['jobs'], 'a dropped job must not keep its result')
    # Too many jobs, and a tab that went away.
    limit, channels.MOST_JOBS = channels.MOST_JOBS, 2
    idle, channels.IDLE_SECONDS = channels.IDLE_SECONDS, 0.2
    try:
        reply = post(start=[thumb_job(f'cap{n}') for n in range(4)])
        check(reply['refused'] == ['cap2', 'cap3'], reply)
        time.sleep(0.5)
        client.post('/api/thumbnail/channel', {'channel': 'channel-four', 'start': []})
        check('channel-three' not in channels.channels, 'a channel nobody uses must go')
    finally:
        channels.MOST_JOBS, channels.IDLE_SECONDS = limit, idle
    for number in range(40):
        client.post('/api/thumbnail/channel', {'channel': f'channel-x{number}', 'start': []})
    check(len(channels.channels) <= channels.MOST_CHANNELS, len(channels.channels))
    status, data = client.post('/api/thumbnail/channel', {'channel': '../bad', 'start': []})
    check(status == 400, (status, data))


@test
def t2_channel_off_switch_and_waiting():
    client = fx.Client(S, fx.FakeProvider(), username='chan5')
    wait, S.THUMBNAIL_CHANNELS.WAIT_SECONDS = S.THUMBNAIL_CHANNELS.WAIT_SECONDS, 0.3
    on, S.THUMBNAIL_CHANNEL = S.THUMBNAIL_CHANNEL, False
    try:
        status, data = client.post('/api/thumbnail/channel', {'channel': 'channel-off', 'start': [thumb_job('off')]})
        check(status == 200 and not data['ok'], (status, data))
        S.THUMBNAIL_CHANNEL = True
        hold = threading.Event()
        slow = fx.FakeProvider(body=lambda target: hold.wait(3) and None)
        client = fx.Client(S, slow, username='chan6')
        client.post('/api/thumbnail/channel', {'channel': 'channel-wait', 'start': [thumb_job('slow')]})
        started = time.perf_counter()
        data = client.post('/api/thumbnail/channel', {'channel': 'channel-wait', 'open': ['slow'], 'got': []})[1]
        check(data['results'] == [] and data['lost'] == [] and 0.2 < time.perf_counter() - started < 2, data)
        hold.set()
    finally:
        S.THUMBNAIL_CHANNELS.WAIT_SECONDS, S.THUMBNAIL_CHANNEL = wait, on


@test
def t3_a_busy_temporary_file_does_not_lose_the_thumbnail():
    photo = fx.yenc(fx.seeded_bytes(20000))
    client = fx.Client(S, fx.FakeProvider(body=lambda target: photo), username='busy')
    real, fails = S.Path.unlink, []
    def unlink(path, *args, **kwargs):
        if path.name.startswith('.thumbsrc-') and path.suffix == '.jpg' and path.exists():  # Windows still holds it
            fails.append(path.name)
            raise PermissionError(32, 'The process cannot access the file because it is being used by another process')
        return real(path, *args, **kwargs)
    maker = S.create_native_thumbnail
    S.create_native_thumbnail = lambda source, token, cancel=None: {'thumbnail_token': token, 'thumbnail_url': f'/thumb/{token}', 'cached': True}
    S.Path.unlink = unlink
    try:
        status, data = client.post('/api/thumbnail/image', thumb_job('busy1')['request'])
        second = client.post('/api/thumbnail/image', thumb_job('busy2')['request'])
    finally:
        S.Path.unlink, S.create_native_thumbnail = real, maker
    check(second[0] == 200 and second[1].get('thumbnail_url'), second)
    check(fails and status == 200 and data.get('error_code') is None, (status, data))
    names = {path.name for path in S.CACHE_DIR.glob('.thumbsrc-*')}
    check(len(names) == len(set(fails)), 'each try must use its own temporary file')
    for name in names:
        (S.CACHE_DIR / name).unlink()


@test
def t3_only_a_real_430_means_missing():
    info = S.preview_error_info
    check(info(OSError('[WinError 32] file in use: preview-cache/.thumbsrc-a5b089ed562684148e430a98.jpg'))['error_code'] != 'article_missing')
    check(info(OSError('could not open part 4230 of 9000'))['error_code'] != 'article_missing')
    for text in ('430 No such article', 'BODY failed: 430 no article with that message-id', '423 No article with that number', 'Article unavailable'):
        check(info(S.NntpError(text))['error_code'] == 'article_missing', text)


@test
def t3_two_tabs_wait_for_a_free_connection():
    photo = fx.yenc(fx.seeded_bytes(20000))
    provider = fx.FakeProvider(delay=0.3, body=lambda target: photo)
    client = fx.Client(S, provider, username='tabs', connections=20)
    # A download just ended, so browsing may use only a third of the account.
    ceiling, S._AccountCapacityLimiter._ceiling = S._AccountCapacityLimiter._ceiling, staticmethod(lambda p: 6)
    try:
        tabs = {f'tab-number-{n}': [f'tab{n}job{j}' for j in range(30)] for n in range(2)}
        for name, jobs in tabs.items():
            client.post('/api/thumbnail/channel', {'channel': name, 'start': [thumb_job(j) for j in jobs]})
        found = {}
        for name, jobs in tabs.items():
            found.update(collect(client, name, jobs, seconds=90))
        bad = [item['data'].get('error') for item in found.values() if item == 'lost' or item['status'] != 200]
        check(len(found) == 60 and not bad, (len(found), bad[:3]))
        check(provider.peak <= 6, provider.peak)
    finally:
        S._AccountCapacityLimiter._ceiling = staticmethod(ceiling)


@test
def t3_a_busy_gallery_leaves_a_ready_connection_for_clicks():
    class Timer:
        def cancel(self):
            pass
    key = ('spare', 'h', 1, False, 'u', 0)
    def idle():
        holder = {'key': key, 'client': object(), 'group': 'g', 'idle_timer': Timer()}
        S._preview_idle_holders.append(holder)
        return holder
    take = lambda rank, busy: (setattr(S._preview_worker_local, 'rank', rank), S._take_idle_preview_holder(key, 'g', busy=busy))[1]
    try:
        spare = idle()
        check(take(S.SLOT_WORK, True) is None, 'a busy gallery must not take the last ready connection')
        check(take(S.SLOT_CLICK, True) is spare, 'a click takes it')
        spare = idle()
        check(take(S.SLOT_WORK, False) is spare, 'a quiet gallery reuses it')
        first, second = idle(), idle()
        check(take(S.SLOT_WORK, True) is not None and take(S.SLOT_WORK, True) is None, 'one stays')
    finally:
        S._preview_idle_holders[:] = [h for h in S._preview_idle_holders if h['key'] != key]
        S._preview_worker_local.rank = S.SLOT_WORK


@test
def t4_a_photo_gives_back_its_connection_before_shrinking():
    photo = fx.yenc(fx.seeded_bytes(20000))
    provider = fx.FakeProvider(body=lambda target: photo)
    client = fx.Client(S, provider, username='shrink', connections=1)
    hold, reached = threading.Event(), []
    def shrink(source, token, cancel=None):
        reached.append(token)
        if len(reached) == 1:
            hold.wait(10)  # the first photo is slow to shrink
        return {'thumbnail_token': token, 'thumbnail_url': f'/thumb/{token}', 'cached': True}
    ceiling, S._AccountCapacityLimiter._ceiling = S._AccountCapacityLimiter._ceiling, staticmethod(lambda p: 1)
    maker, S.create_native_thumbnail = S.create_native_thumbnail, shrink
    first = threading.Thread(target=client.post, args=('/api/thumbnail/image', thumb_job('shrink1')['request']))
    try:
        first.start()
        for _ in range(100):
            if reached:
                break
            time.sleep(0.05)
        started = time.perf_counter()
        status, data = client.post('/api/thumbnail/image', thumb_job('shrink2')['request'])
        took = time.perf_counter() - started
    finally:
        hold.set()
        first.join(10)
        S._AccountCapacityLimiter._ceiling, S.create_native_thumbnail = staticmethod(ceiling), maker
    check(status == 200 and data.get('thumbnail_url') and took < 2, ('the second photo must not wait for the first to shrink', status, data, took))
    check(provider.peak <= 1, f'{provider.peak} connections on a 1-connection account')


@test
def t4_normal_photos_shrink_more_at_once_than_big_ones():
    running, most, lock = [0], {}, threading.Lock()
    def work(source, output, size, timeout):
        with lock:
            running[0] += 1
            most[kind] = max(most.get(kind, 0), running[0])
        time.sleep(0.15)
        with lock:
            running[0] -= 1
        return {'visual_blank': True}
    sizes = {'normal': (4000, 3000), 'big': (10000, 8000), 'unknown': None}
    source = S.CACHE_DIR / 'shrink-test.jpg'
    source.write_bytes(b'x')
    saved = S.THUMB_HELPER_POOL.run, S.image_dimensions, S.THUMB_HELPER_EXE, S.remember_thumbnail_full_fallback
    S.THUMB_HELPER_POOL.run, S.THUMB_HELPER_EXE, S.remember_thumbnail_full_fallback = work, S.Path(sys.executable), lambda token: None
    try:
        for kind, dims in sizes.items():
            S.image_dimensions = lambda path, dims=dims: dims
            threads = [threading.Thread(target=S.create_native_thumbnail, args=(source, f'{kind}{n:028d}')) for n in range(16)]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join(30)
    finally:
        S.THUMB_HELPER_POOL.run, S.image_dimensions, S.THUMB_HELPER_EXE, S.remember_thumbnail_full_fallback = saved
        source.unlink()
    check(most == {'normal': S.THUMB_SHRINK_COUNT, 'big': S.THUMB_DECODE_WORKER_COUNT, 'unknown': S.THUMB_DECODE_WORKER_COUNT}, most)
    check(S.THUMB_DECODE_WORKER_COUNT <= S.THUMB_SHRINK_COUNT <= 2 * S.THUMB_DECODE_WORKER_COUNT, 'memory still limits normal photos')
    check(len(S.THUMB_HELPER_POOL.workers) == S.THUMB_SHRINK_COUNT, 'one helper for each photo that may shrink at once')


def in_parts(data, count, tag, damaged=()):
    """A photo split into yEnc parts, as the provider stores it, and its segment list."""
    step, bodies, segments = -(-len(data) // count), {}, []
    for n in range(count):
        chunk, mid = data[n * step:(n + 1) * step], f'<{tag}{n}@x>'
        lines = fx.yenc(chunk, part=n + 1, total=count, begin=n * step + 1, size=len(data))
        if n in damaged:  # a wrong checksum, which the fast decoder refuses
            lines = lines[:-1] + [lines[-1][:-8] + b'00000000']
        bodies[mid] = fx.wire(lines)
        segments.append({'article': None, 'message_id': mid, 'part': n + 1, 'bytes': len(chunk)})
    return bodies, segments


def parts_provider(username, connections=50, delay=0.0, **changes):
    bodies = {}
    provider = fx.FakeProvider(delay=delay, body=lambda target: bodies.get(target))
    record = {**provider.record(username=username, connections=connections, **changes), 'password_configured': True}
    return provider, record, bodies


def fetch_parts(record, segments, name, cancel_check=None, max_segments=None):
    path = ROOT / name
    S.run_preview_task(S._assemble_segments, record, 'alt.parts', segments, path, None, max_segments, cancel_check, provider=record)
    return path.read_bytes()


@test
def t5_parts_of_a_photo_are_fetched_together():
    provider, record, bodies = parts_provider('together', delay=0.3)
    data = fx.seeded_bytes(240000, 5)
    three, segments = in_parts(data, 3, 'tog')
    one, single = in_parts(data[:80000], 1, 'one')
    bodies.update(three, **one)
    fetch_parts(record, single, 'warm.bin')  # opens the connection
    started = time.perf_counter()
    fetch_parts(record, single, 'one.bin')
    alone = time.perf_counter() - started
    started = time.perf_counter()
    check(fetch_parts(record, segments, 'three.bin') == data, 'parts must land in the right place')
    together = time.perf_counter() - started
    check(together - alone < 0.15, f'3 parts took {together:.2f} s, 1 part {alone:.2f} s')
    # A provider set to one request at a time is asked one at a time.
    provider, record, bodies = parts_provider('onebyone', delay=0.3, pipeline_depth=1)
    bodies.update(three)
    started = time.perf_counter()
    check(fetch_parts(record, segments, 'three2.bin') == data)
    check(time.perf_counter() - started > 1.0 + 0.6, 'one request at a time, as the provider setting says')


@test
def t5_parts_fetched_together_still_handle_trouble():
    provider, record, bodies = parts_provider('trouble')
    data = fx.seeded_bytes(240000, 6)
    parts, segments = in_parts(data, 4, 'bad', damaged={1})
    bodies.update(parts)
    check(fetch_parts(record, segments, 'damaged.bin') == data, 'a damaged part still shows')
    # Missing by number, found by Message-ID.
    numbered = [{**seg, 'article': 900 + n} for n, seg in enumerate(segments)]
    check(fetch_parts(record, numbered, 'byid.bin') == data, 'found by Message-ID')
    # The connection drops in the middle of the parts.
    provider.cut_body = 1
    check(fetch_parts(record, segments, 'cut.bin') == data, 'a dropped connection is tried again')
    # Only as many parts as asked for.
    provider.log.clear()
    check(fetch_parts(record, segments, 'first.bin', max_segments=1) == data[:60000], 'the first part only')
    check(provider.log.count('BODY') == 1, provider.log)


@test
def t5_a_stop_in_the_middle_leaves_no_half_read_connection():
    provider, record, bodies = parts_provider('halfway', connections=1)
    data, other = fx.seeded_bytes(400000, 7), fx.seeded_bytes(50000, 8)
    parts, segments = in_parts(data, 4, 'half')
    second, single = in_parts(other, 1, 'next')
    bodies.update(parts, **second)
    for stop_at in (2, 3, 5):
        calls = [0]
        def stop():
            calls[0] += 1
            if calls[0] >= stop_at:
                raise S.BrowseSessionCancelled('stopped')
        try:
            fetch_parts(record, segments, 'stopped.bin', cancel_check=stop)
            check(False, f'not stopped at check {stop_at}')
        except S.BrowseSessionCancelled:
            pass
        check(fetch_parts(record, single, 'after.bin') == other, f'the next photo after a stop at check {stop_at} got the wrong bytes')
    check(provider.peak <= 1, provider.peak)


def box(kind, payload=b'', large=False, open_end=False):
    """One MP4 box. `large` uses the 64-bit size, `open_end` a size of 0 (to the end of the file)."""
    if large:
        return struct.pack('>I4sQ', 1, kind, 16 + len(payload)) + payload
    return struct.pack('>I4s', 0 if open_end else 8 + len(payload), kind) + payload


def video_file(media=3_000_000, index=200_000, at_end=True, large=False, open_end=False, after=b'', before=b'', seed=9):
    """An MP4 with its index (moov) at the start or at the end, and its pieces."""
    ftyp = box(b'ftyp', b'isom\x00\x00\x02\x00isomiso2avc1mp41')
    moov = box(b'moov', box(b'mvhd', bytes(100)) + box(b'trak', fx.seeded_bytes(index, seed + 1)))
    mdat = box(b'mdat', fx.seeded_bytes(media, seed), large=large, open_end=open_end)
    data = ftyp + mdat + before + moov + after if at_end else ftyp + moov + mdat
    return data, len(ftyp), moov


def joined(data, mdat_start, moov, cut):
    """What the sample should be: the start, with the media data ending at the cut, then the index."""
    head = bytearray(data[:cut])
    if struct.unpack_from('>I', head, mdat_start)[0] == 1:
        struct.pack_into('>Q', head, mdat_start + 8, cut - mdat_start)
    else:
        struct.pack_into('>I', head, mdat_start, cut - mdat_start)
    return bytes(head) + moov


@test
def t9_an_index_at_the_end_is_joined_to_the_start():
    for large in (False, True):
        for after, before in ((b'', b''), (box(b'free', bytes(50)), b''), (b'', box(b'free', bytes(70)))):
            data, start, moov = video_file(media=100_000, index=5_000, large=large, after=after, before=before)
            head = data[:40_000]
            where = S._mp4_index_missing(head)
            check(where == (start, len(data) - len(moov) - len(after) - len(before)), (large, where))
            tail = data[where[1]:]
            check(S._mp4_join_index(head, where[0], tail) == joined(data, start, moov, 40_000), ('joined wrong', large, after, before))
            check(S._mp4_join_index(head, where[0], tail[:-len(after) - 10]) is None, 'an index cut short is not used')
    faststart = video_file(media=100_000, at_end=False)[0]
    check(S._mp4_index_missing(faststart[:40_000]) is None, 'the index is already at the start')
    check(S._mp4_index_missing(video_file(media=100_000, open_end=True)[0][:40_000]) is None, 'nothing follows media data that runs to the end')
    check(S._mp4_index_missing(b'\x1aE\xdf\xa3' + bytes(40_000)) is None, 'not an MP4 (Matroska)')
    check(S._mp4_index_missing(fx.seeded_bytes(40_000, 3)) is None, 'not an MP4 (noise)')
    data, start, moov = video_file(media=100_000)
    check(S._mp4_join_index(data[:40_000], start, b'junk' + data[-len(moov):]) is None, 'the index must sit where the media data ends')


def video_post(provider_bodies, data, tag, count):
    parts, segments = in_parts(data, count, tag)
    provider_bodies.update(parts)
    return segments


def video_sample(record, segments, name='clip.mp4'):
    media = {'kind': 'video', 'filename': name, 'extension': 'mp4'}
    saved = S._ffmpeg_path
    S._ffmpeg_path = lambda: None  # the page makes the picture from the sample
    try:
        result = S.run_preview_task(S.prepare_video_thumbnail, record, 'alt.parts', segments, media, None, 'all', provider=record)
    finally:
        S._ffmpeg_path = saved
    token = result['sample_url'].rsplit('/', 1)[-1]
    return result, S.Path(S._preview_tokens[token]['path']).read_bytes()


@test
def t9_a_video_with_its_index_at_the_end_reads_the_last_parts():
    provider, record, bodies = parts_provider('videoend')
    data, start, moov = video_file()  # about 3.2 MB in 40 parts of 80 KB
    segments = video_post(bodies, data, 'end', 40)
    step = -(-len(data) // 40)
    result, sample = video_sample(record, segments)
    check(sample == joined(data, start, moov, 12 * step), ('the sample must be the start and the index', len(sample)))
    check(provider.log.count('BODY') <= 12 + 4, provider.log.count('BODY'))
    check(result['partial'], 'the page is told this is only part of the video')
    # The index is already at the start: nothing more is read.
    provider.log.clear()
    first = video_file(at_end=False, seed=21)[0]
    result, sample = video_sample(record, video_post(bodies, first, 'start', 40), 'first.mp4')
    check(sample == first[:12 * step] and provider.log.count('BODY') == 12, provider.log.count('BODY'))
    # An index too big for the 24 MB limit is not read.
    provider.log.clear()
    saved = S.VIDEO_THUMB_SAMPLE_MB
    S.VIDEO_THUMB_SAMPLE_MB = 2
    try:
        big, start, moov = video_file(index=1_500_000, seed=31)
        result, sample = video_sample(record, video_post(bodies, big, 'big', 60), 'big.mp4')
    finally:
        S.VIDEO_THUMB_SAMPLE_MB = saved
    check(provider.log.count('BODY') == 12 and len(sample) <= 2 * 1024 * 1024, (provider.log.count('BODY'), len(sample)))


FAKE_FFMPEG = r'''
import os, sys, time
folder, seconds, pattern = sys.argv[1], float(sys.argv[2]), sys.argv[3]
# One log per process: on Windows, appends from two processes to one file can overwrite each other.
log = os.path.join(folder, f'{os.getpid()}.txt')
with open(log, 'a') as f:
    f.write(f'start {os.getpid()} {time.time()}\n')
time.sleep(seconds)
for n, size in ((1, 100), (2, 900), (3, 300)):
    with open(pattern.replace('%d', str(n)), 'wb') as f:
        f.write(bytes([48 + n]) * size)
with open(log, 'a') as f:
    f.write(f'end {os.getpid()} {time.time()}\n')
'''


@test
def t9_frames_two_at_once_biggest_wins_and_a_stop_ends_it():
    script, log = ROOT / 'fake_ffmpeg.py', ROOT / 'ffmpeg-logs'
    script.write_text(FAKE_FFMPEG)
    log.mkdir(exist_ok=True)
    logged = lambda: ''.join(item.read_text() for item in log.glob('*.txt'))
    seconds = [0.5]
    source = S.CACHE_DIR / 'clip.sample.mp4'
    source.write_bytes(b'video')
    saved = S._ffmpeg_path, S._ffmpeg_frame_args, S.FFMPEG_TIMEOUT_SECONDS
    S._ffmpeg_path = lambda: 'ffmpeg.exe'
    S._ffmpeg_frame_args = lambda ffmpeg, source, pattern: [sys.executable, str(script), str(log), str(seconds[0]), str(pattern)]
    try:
        results = {}
        threads = [threading.Thread(target=lambda n=n: results.__setitem__(n, S._try_ffmpeg_frame(source, f'{n:032x}'))) for n in range(5)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(30)
        check(len(results) == 5 and all(results.values()), results)
        events = sorted((float(at), 1 if kind == 'start' else -1) for kind, _, at in (line.split() for line in logged().splitlines()))
        running = most = 0
        for _, change in events:
            running += change
            most = max(most, running)
        check(most == S.FFMPEG_AT_ONCE == 2, f'{most} frame tools at once')
        check(S.thumbnail_cache_path(f'{0:032x}').read_bytes() == b'2' * 900, 'the biggest frame is kept')
        check(not list(S.thumbnail_cache_path(f'{0:032x}').parent.glob('*.part-*')), 'no frames left behind')
        # A stop ends the frame tool at once, and the next one can start.
        seconds[0] = 20
        calls = [0]
        def stop():
            calls[0] += 1
            if calls[0] > 3:
                raise S.BrowseSessionCancelled('stopped')
        for item in log.glob('*.txt'):
            item.unlink()
        started = time.perf_counter()
        try:
            S._try_ffmpeg_frame(source, f'{7:032x}', stop)
            check(False, 'not stopped')
        except S.BrowseSessionCancelled:
            pass
        check(time.perf_counter() - started < 3, f'stopping took {time.perf_counter() - started:.1f} s')
        # Too slow: given up after the time limit.
        S.FFMPEG_TIMEOUT_SECONDS = 1
        started = time.perf_counter()
        check(S._try_ffmpeg_frame(source, f'{8:032x}') is None, 'a frame tool that never finishes gives no picture')
        check(time.perf_counter() - started < 5, f'gave up after {time.perf_counter() - started:.1f} s')
        time.sleep(1)
        check('end' not in logged(), 'the stopped frame tools must be ended, not left running')
        seconds[0] = 0.1
        check(S._try_ffmpeg_frame(source, f'{9:032x}'), 'turns are given back after a stop')
    finally:
        S._ffmpeg_path, S._ffmpeg_frame_args, S.FFMPEG_TIMEOUT_SECONDS = saved
        source.unlink()


def anchors(articles):
    return {max(int(s['article']) for s in a['segments']) for a in articles}


def three_part_rows(*firsts):
    """Posts in three parts that start at the given numbers; the rest are single photos."""
    parts = {first + n: (first, n + 1) for first in firsts for n in range(3)}

    def row(number):
        if number not in parts:
            return fx.header_row(number)
        first, part = parts[number]
        return fx.header_row(number, f'Clip "VID_{first}.mkv" yEnc ({part}/3)')
    return row


@test
def d1_automatic_loading_reads_several_pages_in_one_request():
    high = 50_000_000
    # One post crosses the line between pages 4 and 5 inside a request, one the line between two requests.
    provider = fx.FakeProvider(row=three_part_rows(high - 4 * 300 - 1, high - 7 * 300 - 1))
    client = fx.Client(S, provider)
    check(client.page(1)[0] == 200)
    status, batch = client.page(2, auto_pages=6)
    check(status == 200, batch.get('error'))
    paging = batch['paging']
    # The chosen page size stays the unit, so page numbers mean the same rows as before.
    check((paging['page'], paging['scanned_page_end'], paging['next_page']) == (2, 7, 8), str(paging))
    check(paging['end'] - paging['start'] + 1 == 6 * 300, f'{paging["start"]}..{paging["end"]}')
    single = fx.Client(S, provider, username='single')
    one_by_one = set()
    for number in range(2, 8):
        one_by_one |= anchors(single.page(number)[1]['articles'])
    check(anchors(batch['articles']) == one_by_one, 'the same posts as six single pages')
    clips = [a for a in batch['articles'] if a['subject'].startswith('Clip')]
    check(len(clips) == 2 and all(len(a['segments']) == 3 for a in clips), 'both clips whole, each once')
    status, after = client.page(8, auto_pages=6)
    check(after['paging']['end'] == paging['start'] - 1, 'the next request carries on with no gap or overlap')
    check(not anchors(after['articles']) & anchors(batch['articles']), 'no post twice')
    check(not [a for a in after['articles'] if a['subject'].startswith('Clip')], 'the clip on the line stays with the first request')
    # Oldest first: the same, going up.
    first = client.page(2, auto_pages=6, direction='oldest')[1]
    second = client.page(first['paging']['next_page'], auto_pages=6, direction='oldest')[1]
    check(first['paging']['start'] == 301 and second['paging']['start'] == first['paging']['end'] + 1, 'oldest first, no gap')
    check(not anchors(first['articles']) & anchors(second['articles']), 'oldest first, no post twice')
    # A normal page request never gets the bigger answer from the memory.
    check(client.page(2)[1]['paging']['scanned_page_end'] == 2, 'a click gets one page')
    # At most 2,000 headers at once.
    check(client.page(20, auto_pages=100)[1]['paging']['scanned_page_end'] == 25, 'capped at 2,000 headers')
    check(client.page(3, limit=2000, auto_pages=6)[1]['paging']['scanned_page_end'] == 3, 'a 2,000 page is already the most')
    saved = S.BROWSE_AUTO_PAGES
    try:
        S.BROWSE_AUTO_PAGES = False
        check(client.page(40, auto_pages=6)[1]['paging']['scanned_page_end'] == 40, 'the off switch keeps one page')
    finally:
        S.BROWSE_AUTO_PAGES = saved


@test
def t3_a_leftover_temporary_file_is_removed_later():
    # A temporary photo file Windows still held is left behind. It must go with the old previews.
    old = S.CACHE_DIR / '.thumbsrc-leftover-0000.jpg'
    old.write_bytes(b'x')
    day_ago = time.time() - 86400
    os.utime(old, (day_ago, day_ago))
    S.cleanup_preview_cache(force=True)
    check(not old.exists(), 'the leftover file is still there')


def archive_fixture(**options):
    S._clear_archive_inspection_caches()
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, 'w') as archive:
        archive.writestr('Poster.pdf', b'poster')
    content = stream.getvalue().ljust(100000, b'x')
    archive_wire = fx.wire(fx.yenc(content, 'set.zip', total=2, size=200000))

    def row(number):
        if number == 2:
            return fx.header_row(number, '"set.sfv" yEnc (1/1)', size=25)
        return fx.header_row(number, '"set.zip" yEnc (1/2)')

    def body(target):
        if target == archive_id(2):
            return [b'Sidecar.pdf 12345678']
        if target == archive_id(3):
            return [b'no archive metadata']
        return archive_wire

    provider = fx.FakeProvider(row=row, body=body, **options)
    client = fx.Client(S, provider, connections=2)
    token = f'a4fixture.{fx.Client.made}'
    S.register_browse_session('p', client.group, token)

    def inspect(number, **extras):
        return client.post('/api/articles/archive-contents', {
            'provider_id': 'p', 'group': client.group, 'browse_session': token,
            'article': number, 'message_id': archive_id(number), **extras})
    return provider, inspect


def archive_id(number):
    return f'<{number:024x}@n.invalid>'


def reload_archive_cache():
    with S._ARCHIVE_CONTENTS_LOCK:
        S._ARCHIVE_CONTENTS_CACHE.clear()
        S._ARCHIVE_CONTENTS_DISK_LOADED = False


@test
def a4_disk_hit_by_message_id():
    provider, inspect = archive_fixture()
    status, first = inspect(1)
    check(status == 200 and first['names'] == ['Poster.pdf'] and not first['cached'], first)
    S._save_archive_contents_cache(force=True)
    disk = json.loads(S.ARCHIVE_CONTENTS_CACHE_FILE.read_bytes())
    check(disk['version'] == 2 and disk['entries'][0]['key'] == [archive_id(1)], disk)
    reload_archive_cache()
    provider.log.clear()
    status, second = inspect(99, message_id=archive_id(1)[1:-1])
    check(status == 200 and second == {**first, 'cached': True} and not provider.log, second)


@test
def a4_positive_and_negative_expiry():
    provider, inspect = archive_fixture()
    check(inspect(1)[1]['names'])
    check(inspect(3)[1]['coverage'] == 'unavailable')
    S._save_archive_contents_cache(force=True)
    reload_archive_cache()
    provider.log.clear()
    now = time.time()
    with patch.object(S.time, 'time', return_value=now + 86300):
        check(inspect(3)[1]['cached'] and not provider.log)
    with patch.object(S.time, 'time', return_value=now + 86401):
        check(inspect(1)[1]['cached'] and not provider.log)
        check(not inspect(3)[1]['cached'] and provider.commands('BODY'))
    provider.log.clear()
    with patch.object(S.time, 'time', return_value=now + 90 * 86400 + 1):
        check(not inspect(1)[1]['cached'] and provider.commands('BODY'))


@test
def a4_failed_and_unverified_probes_retry():
    provider, inspect = archive_fixture()
    provider.cut_body = 1
    check(inspect(1)[0] != 200, 'truncated BODY treated as complete')
    check(not inspect(1)[1]['cached'])
    for _ in range(2):
        provider.log.clear()
        check(inspect(4, message_id=archive_id(5))[1]['coverage'] == 'unavailable')
        check(provider.commands('OVER') and not provider.commands('BODY'))
    # A failed sidecar may fall back to a clean archive answer. Retry the sidecar later.
    sidecar = {'article': 2, 'filename': 'set.sfv', 'message_id': archive_id(2)}
    body = provider.body
    provider.body = lambda target: None if target == archive_id(2) else body(target)
    check(inspect(3, sidecar=sidecar)[1]['coverage'] == 'unavailable')
    provider.body = body
    check(inspect(3, sidecar=sidecar)[1]['names'] == ['Sidecar.pdf'])


@test
def a4_late_sidecar_improves_cached_negative():
    provider, inspect = archive_fixture()
    check(inspect(3)[1]['coverage'] == 'unavailable')
    sidecar = {'article': 2, 'filename': 'set.sfv', 'message_id': archive_id(2)}
    check(inspect(3, sidecar=sidecar)[1]['names'] == ['Sidecar.pdf'])
    S._save_archive_contents_cache(force=True)
    reload_archive_cache()
    provider.log.clear()
    check(inspect(3)[1]['cached'])
    check(inspect(3, sidecar={**sidecar, 'filename': 'SET.SFV'})[1]['cached'])
    check(not provider.log)


@test
def a4_disk_byte_limit_keeps_recently_used_entries():
    provider, inspect = archive_fixture()
    for number in (1, 4, 5):
        check(inspect(number)[1]['names'])
    check(inspect(1)[1]['cached'])
    S._save_archive_contents_cache(force=True)
    cap = S.ARCHIVE_CONTENTS_CACHE_FILE.stat().st_size - 1
    with patch.object(S, 'ARCHIVE_CONTENTS_DISK_MAX_BYTES', cap):
        S._save_archive_contents_cache(force=True)
        raw = S.ARCHIVE_CONTENTS_CACHE_FILE.read_bytes()
        check(len(raw) <= cap)
        check([entry['key'] for entry in json.loads(raw)['entries']] == [[archive_id(5)], [archive_id(1)]])
        reload_archive_cache()
        provider.log.clear()
        check(inspect(1)[1]['cached'] and not provider.log)
        check(not inspect(4)[1]['cached'] and provider.commands('BODY'))


@test
def a4_concurrent_requests_obey_account_budget():
    provider, inspect = archive_fixture(max_connections=2, delay=0.04)
    start = threading.Barrier(4)

    def fetch(number):
        start.wait(3)
        return inspect(number)
    with patch.object(S.DOWNLOAD_MANAGER, 'recently_idle', return_value=True, create=True), ThreadPoolExecutor(4) as workers:
        results = list(workers.map(fetch, (1, 4, 5, 6)))
    check(all(status == 200 and data['names'] == ['Poster.pdf'] for status, data in results), results)
    check(provider.peak == 2 and provider.refused == 0, (provider.peak, provider.refused))


@test
def a4_gate_reserves_foreground_and_prioritizes_queued_clicks():
    noop = lambda: None
    order = []

    def waiter(background, ready):
        check(S._claim_archive_inspection(ready.set, background=background))
        try:
            order.append(background)
        finally:
            S._release_archive_inspection(background=background)

    # Three background jobs saturate their own lane. A click still enters immediately.
    for _ in range(3):
        check(S._claim_archive_inspection(noop, background=True))
    bg_ready, fg_ready = threading.Event(), threading.Event()
    with ThreadPoolExecutor(2) as workers:
        bg = workers.submit(waiter, True, bg_ready)
        check(bg_ready.wait(2))
        check(S._claim_archive_inspection(noop))
        fg = workers.submit(waiter, False, fg_ready)
        check(fg_ready.wait(2))
        S._release_archive_inspection(background=True)
        fg.result(2)
        bg.result(2)
    S._release_archive_inspection()
    for _ in range(2):
        S._release_archive_inspection(background=True)
    check(order == [False, True], order)


@test
def a4_queue_cancellation_and_backpressure():
    provider, inspect = archive_fixture()
    noop = lambda: None
    entered, cancel = threading.Event(), threading.Event()

    def check_cancelled():
        entered.set()
        if cancel.is_set():
            raise S.BrowseSessionCancelled('test cancellation')

    with contextlib.ExitStack() as held:
        for _ in range(4):
            check(S._claim_archive_inspection(noop))
            held.callback(S._release_archive_inspection)
        with ThreadPoolExecutor(1) as workers:
            waiting = workers.submit(S._claim_archive_inspection, check_cancelled)
            check(entered.wait(2))
            with patch.object(S, 'ARCHIVE_INSPECTION_MAX_WAITING', 1):
                check(inspect(1, background=True)[0] == 429)
            cancel.set()
            try:
                waiting.result(1)
            except S.BrowseSessionCancelled:
                pass
            else:
                raise AssertionError('queued cancellation was ignored')
        with patch.object(S, 'ARCHIVE_INSPECTION_BG_WAIT_SECONDS', 0.05):
            check(inspect(1, background=True)[0] == 429)
    check(not provider.log, 'queued work opened a connection')
    with patch.object(S.NntpClient, 'connect', side_effect=S.ConnectionSlotBusy()):
        check(inspect(1, background=True)[0] == 429)
    check(not inspect(1)[1]['cached'])


@test
def a4_slow_connect_preserves_read_budget():
    provider, inspect = archive_fixture(delay=0.12)
    # Greeting, login and GROUP take longer than the entire read allowance.
    with patch.object(S, 'ARCHIVE_INSPECTION_READ_TIMEOUT', 0.42):
        check(inspect(1)[1]['names'] == ['Poster.pdf'])
    with patch.object(S, 'ARCHIVE_INSPECTION_READ_TIMEOUT', 0.03):
        check(inspect(4)[0] != 200)
    check(not inspect(4)[1]['cached'], 'read timeout was cached')


def rar_vint(value):
    out = bytearray()
    while value >= 128:
        out.append(value & 127 | 128)
        value >>= 7
    return bytes(out) + bytes([value])


def rar_sample(version, sizes, *, file_flags=0, later=False, declared=None):
    def rar5(header):
        return bytes(4) + rar_vint(len(header)) + header

    if version == 4:
        archive = bytearray(b'Rar!\x1a\x07\x00' + struct.pack('<HBHH6x', 0, 0x73, int(later), 13))
    else:
        archive = bytearray(b'Rar!\x1a\x07\x01\x00' + rar5(b'\x01\x00' + (b'\x03\x01' if later else b'\x00')))
    for i, size in enumerate(sizes):
        name = f'file{i}.bin'.encode()
        packed = size if declared is None else declared
        if version == 4:
            archive += struct.pack('<HBHHII11xH4x', 0, 0x74, 0x8000 | file_flags, 32 + len(name),
                                   packed, size, len(name)) + name
        else:
            archive += rar5(bytes([2, 2 | file_flags]) + rar_vint(packed) + b'\x00' + rar_vint(size)
                            + bytes(3) + rar_vint(len(name)) + name)
        archive += b'x' * size
    archive += struct.pack('<HBHH', 0, 0x7B, 0, 7) if version == 4 else rar5(b'\x05\x00\x00')
    return archive


def rar_fixture(data, *, part_size=100000, later_part_size=None, name='sample.rar', fixture=None):
    provider, inspect = fixture or archive_fixture()
    cuts = [0, *range(part_size, len(data), later_part_size or part_size), len(data)]
    total = len(cuts) - 1
    fetched = []

    def body(target):
        n = int(target[1:25], 16)
        fetched.append(n)
        begin, end = cuts[n-1:n+1]
        lines = fx.yenc(data[begin:end], name, n, total, begin + 1, len(data))
        if total == 1:
            lines[:2] = [f'=ybegin line=128 size={len(data)} name={name}'.encode()]
        return fx.wire(lines)

    provider.row = lambda n: fx.header_row(n, f'"{name}" yEnc ({n}/{total})', size=cuts[n]-cuts[n-1])
    provider.body = body
    hints = [dict(article=n, message_id=archive_id(n), part=n) for n in range(2, total + 1)]
    return inspect, hints, fetched


def check_rar_hops(version):
    sizes = [290000, 290001, 290002, 290003]
    inspect, hints, fetched = rar_fixture(rar_sample(version, sizes))
    check(inspect(1)[1]['coverage'] == 'partial')
    fetched.clear()
    result = inspect(1, rar_segments=hints)[1]
    check(result['coverage'] == 'complete', result)
    check([(e['name'], e['size']) for e in result['entries']] ==
          [(f'file{i}.bin', size) for i, size in enumerate(sizes)], result)
    check(fetched == [1, 3, 6, 9, 12], fetched)
    check(inspect(1, rar_segments=hints[::-1])[1]['cached'])


@test
def a2_rar4_header_hopping():
    check_rar_hops(4)


@test
def a2_rar5_header_hopping():
    check_rar_hops(5)


@test
def a2_rar_hop_slow_connect_completes_and_caches():
    sizes = [200000] * 5
    # Greeting, AUTHINFO and GROUP each incur the fake provider's delay.
    provider, inspect = archive_fixture(delay=0.07)
    _, hints, fetched = rar_fixture(rar_sample(4, sizes), fixture=(provider, inspect))
    with patch.object(S, 'ARCHIVE_INSPECTION_READ_TIMEOUT', 0.8):
        with patch.object(S, 'ARCHIVE_RAR_HOP_TOTAL_TIMEOUT', 0.1):
            status, partial = inspect(1, rar_segments=hints)
            check(status == 200 and partial['coverage'] == 'partial' and not partial['cached'], partial)
            check(fetched == [1] and provider.log.count('CONNECT') == 2, provider.log)

        fetched.clear()
        with patch.object(S, 'ARCHIVE_RAR_HOP_TOTAL_TIMEOUT', 10.0):
            status, full = inspect(1, rar_segments=hints)
            check(status == 200 and full['coverage'] == 'complete' and not full['cached'], full)
            check([(e['name'], e['size']) for e in full['entries']] ==
                  [(f'file{i}.bin', size) for i, size in enumerate(sizes)], full)
            check(fetched == [1, 3, 5, 7, 9, 11], fetched)
            S._save_archive_contents_cache(force=True)
            reload_archive_cache()
            provider.log.clear()
            status, repeat = inspect(1, rar_segments=hints)
            check(status == 200 and repeat == {**full, 'cached': True}, repeat)
            check(not provider.log, provider.log)


@test
def a2_rar_hop_limit_and_size_guards():
    inspect, hints, fetched = rar_fixture(rar_sample(4, [200000] * 14))
    result = inspect(1, rar_segments=hints)[1]
    check(result['coverage'] == 'partial' and len(result['entries']) == 11, result)
    check(fetched == list(range(1, 22, 2)), fetched)
    for version in (4, 5):
        for declared in (0, 0xffffffff):
            inspect, hints, fetched = rar_fixture(rar_sample(version, [200000], declared=declared))
            check(inspect(1, rar_segments=hints)[1]['coverage'] == 'partial' and fetched == [1], fetched)


@test
def a2_rar_adjacent_part_and_wire_budget():
    # Part 3 is estimated, but slightly longer parts put the next header at the end of part 2.
    data = rar_sample(4, [200100, 100, 220000])
    inspect, hints, fetched = rar_fixture(data, later_part_size=105000)
    result = inspect(1, rar_segments=hints)[1]
    check(result['coverage'] == 'complete' and len(result['entries']) == 3, result)
    check(fetched == [1, 3, 2, 5], fetched)
    inspect, hints, fetched = rar_fixture(data)
    with patch.object(S, 'ARCHIVE_RAR_HOP_WIRE_LIMIT', 8192):
        result = inspect(1, rar_segments=hints)[1]
    check(result['coverage'] == 'partial' and fetched == [1, 3], fetched)


@test
def a2_header_crosses_article_boundary():
    for version in (4, 5):
        template = rar_sample(version, [0, 0])
        second = template.index(b'file1.bin') - (32 if version == 4 else 14)
        # Put the first few bytes of the next fixed header at the end of part 2.
        inspect, hints, fetched = rar_fixture(rar_sample(version, [200000 - second - 5, 200000]))
        result = inspect(1, rar_segments=hints)[1]
        check(result['coverage'] == 'complete' and result['names'] == ['file0.bin', 'file1.bin'], result)


@test
def a2_rar_segment_validation_and_cached_complete():
    provider, inspect = archive_fixture()
    check(inspect(1)[1]['coverage'] == 'complete')
    provider.log.clear()
    hint = dict(article=2, part=2, message_id=archive_id(2))
    check(inspect(1, rar_segments=[hint])[1]['cached'] and not provider.log)
    for invalid in (None, [hint] * 5001, [{**hint, 'article': True}], [{**hint, 'part': 1}],
                    [{**hint, 'message_id': 'bad id'}]):
        check(inspect(1, rar_segments=invalid)[0] == 400, invalid)
    check(S._archive_rar_segments({'rar_segments': [hint, {**hint, 'article': 3}]}) ==
          {2: (2, archive_id(2))})


@test
def a3_single_article_archive_over_80kb_is_sampled():
    for size in (120000, 40000):
        inspect, _, fetched = rar_fixture(rar_sample(4, [size]), part_size=200000)
        result = inspect(1)[1]
        if size > 81920:
            check(result['names'] == ['file0.bin'] and result['coverage'] == 'partial' and fetched == [1], result)
        else:
            check(result['coverage'] == 'unavailable' and not fetched, result)


@test
def a3_later_rar_volume_reports_filename_as_partial():
    for version in (4, 5):
        for later, flags in ((True, 0), (False, 1 if version == 4 else 8), (False, 2 if version == 4 else 16)):
            data = rar_sample(version, [10], later=later, file_flags=flags)
            inspect, _, _ = rar_fixture(data.ljust(120000, b'x'), part_size=200000, name='sample.part02.rar')
            result = inspect(1)[1]
            check(result['coverage'] == 'partial' and result['names'] == ['file0.bin'], result)


@test
def a3_archive_xover_fallback_remembered():
    S._OVER_UNSUPPORTED.clear()
    provider = fx.FakeProvider()
    with S.browse_client(provider.record(username='archive-bye'), probe_capabilities=False) as client:
        client.group('alt.arc')
        provider.goodbye = True
        try:
            client.archive_header_sample(1, archive_id(1), lambda: None)
        except S.NntpConnectionLost:
            pass
        else:
            check(False, 'Archive overview ignored a goodbye')
    check(not S._OVER_UNSUPPORTED and 'XOVER' not in provider.log)
    for refusal in (b'500 Unsupported', b'501 Syntax error', b'400 Unrecognized command'):
        S._OVER_UNSUPPORTED.clear()
        provider, inspect = archive_fixture(over=False)
        provider.unknown_reply = refusal + b'\r\n'
        for n in (1, 4):
            check(inspect(n)[1]['names'] == ['Poster.pdf'])
        check(provider.log.count('OVER') == 1 and provider.log.count('XOVER') == 2, provider.log)


def tail_fixture(data, filename, *, last_size=4096, final_volume=None):
    provider, inspect = archive_fixture()
    cuts = [0, 100000, 135000, len(data) - last_size, len(data)]
    parts = {}
    for n, (begin, end) in enumerate(zip(cuts, cuts[1:]), 1):
        parts[n] = (filename, n, 4, fx.yenc(data[begin:end], filename, n, 4, begin + 1, len(data)))
    if final_volume is not None:
        # A standalone yEnc article has neither a part number nor an =ypart line.
        name = 'sample.7z.002'
        lines = fx.yenc(final_volume, name)
        parts[5] = (name, 1, 1, [b'=ybegin line=128 size=%d name=sample.7z.002' % len(final_volume),
                                   *lines[2:]])
    fetched = []

    def row(n):
        name, part, total, _ = parts[n]
        return fx.header_row(n, f'"{name}" yEnc ({part}/{total})')

    def body(target):
        n = int(target[1:25], 16)
        fetched.append(n)
        return fx.wire(parts[n][3])

    provider.row, provider.body = row, body
    hints = [dict(article=n, message_id=archive_id(n), part=parts[n][1], total=parts[n][2])
             for n in ([5] if final_volume is not None else [3, 4])]
    if final_volume is not None:
        hints[0]['split_volume'] = True
    return inspect, hints, fetched


def archive_zip():
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, 'w') as archive:
        archive.writestr('first.dat', b'x' * 190000)
        archive.writestr('second.txt', b'second')
    return stream.getvalue()


@test
def a1_zip_final_article_upgrades_partial():
    inspect, hints, fetched = tail_fixture(archive_zip(), 'sample.zip')
    check(inspect(1)[1]['coverage'] == 'partial')
    fetched.clear()
    result = inspect(1, tail_segments=hints)[1]
    check(result['coverage'] == 'complete' and result['source'] == 'ZIP Central Directory', result)
    check(result['names'] == ['first.dat', 'second.txt'] and fetched == [1, 4], fetched)
    S._save_archive_contents_cache(force=True)
    reload_archive_cache()
    check(inspect(1, tail_segments=hints)[1]['cached'] and fetched == [1, 4])
    provider, inspect = archive_fixture()
    check(inspect(1)[1]['coverage'] == 'complete')
    provider.log.clear()
    check(inspect(1, tail_segments=hints)[1]['cached'] and not provider.log)


@test
def a1_zip_directory_spans_final_articles():
    inspect, hints, fetched = tail_fixture(archive_zip(), 'sample.zip', last_size=42)
    result = inspect(1, tail_segments=hints)[1]
    check(result['coverage'] == 'complete' and len(result['entries']) == 2, result)
    check(fetched == [1, 4, 3], fetched)


@test
def a1_zip64_and_split_directory_offsets():
    with patch.object(zipfile, 'ZIP64_LIMIT', 32):
        data = archive_zip()
    offset = 180000
    result = S._inspect_zip_tail(data[offset:], tail_offset=offset)
    check(result['coverage'] == 'complete' and result['entries'][0]['size'] == 190000, result)
    check(S._inspect_zip_tail(data[-45:], tail_offset=len(data)-45).get('needs_more_tail'))
    split = bytearray(archive_zip()[offset:])
    eocd = split.rfind(b'PK\x05\x06')
    struct.pack_into('<I', split, eocd + 16, 1234)
    check(S._inspect_zip_tail(split)['coverage'] == 'complete')
    # A truncated variable-length field inside an otherwise intact directory.
    struct.pack_into('<H', split, split.index(b'PK\x01\x02') + 32, 65535)
    check(S._inspect_zip_tail(split)['coverage'] == 'unavailable')


@test
def a1_split_zip_final_volume_starts_inside_a_file():
    # Dropping the first volume also leaves the original CD offset unusable.
    inspect, hints, fetched = tail_fixture(archive_zip()[10000:], 'sample.zip')
    result = inspect(1, tail_segments=hints)[1]
    check(result['coverage'] == 'complete' and result['names'] == ['first.dat', 'second.txt'], result)
    check(fetched == [1, 4], fetched)


@test
def a1_unverified_tail_and_shared_wire_limit():
    inspect, hints, fetched = tail_fixture(archive_zip(), 'sample.zip', last_size=42)
    wrong = {**hints[-1], 'message_id': archive_id(2)}
    result = inspect(1, tail_segments=[wrong])[1]
    check(result['coverage'] == 'partial' and fetched == [1])
    original = S.NntpClient.archive_tail_segment
    budgets = []
    def limited(client, *args, **kwargs):
        answer = original(client, *args, **kwargs, wire_limit=1000)
        budgets.append(client._archive_wire_remaining)
        return answer
    with patch.object(S.NntpClient, 'archive_tail_segment', limited):
        result = inspect(1, tail_segments=hints)[1]
        check(result['coverage'] == 'partial' and len(budgets) == 2 and 0 < budgets[0] < 1000 and budgets[1] == 0)
    check(inspect(1, tail_segments=hints)[1]['coverage'] == 'complete')


def real_7z_fixture(*options, last_size=4096, encoded=True):
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        names = {f'document-{n:03}.txt': 4 for n in range(20)}
        names['large.bin'] = 205000
        for name, size in names.items():
            (root / name).write_bytes(os.urandom(size))
        subprocess.run([S._sevenzip_path(), 'a', '-t7z', '-mhc=on', *options, 'sample.7z', *names],
                       cwd=root, check=True, capture_output=True, timeout=30)
        volumes = sorted(root.glob('sample.7z*'))
        data = b''.join(path.read_bytes() for path in volumes)
        offset, _, _ = S._parse_7z_start_header(data)
        check(len(data) > 150000 and data[32 + offset] == (0x17 if encoded else 1))
        inspect, hints, fetched = tail_fixture(volumes[0].read_bytes(), volumes[0].name, last_size=last_size,
            final_volume=volumes[1].read_bytes() if len(volumes) == 2 else None)
    return inspect, hints, fetched, names


def check_7z_files(result, names):
    check(result['coverage'] == 'complete' and result['source'] == '7-Zip directory', result)
    check({e['path']: e['size'] for e in result['entries']} == names, result)


@test
def a1_compressed_7z():
    inspect, hints, fetched, names = real_7z_fixture()
    check_7z_files(inspect(1, tail_segments=hints)[1], names)
    check(fetched == [1, 4], fetched)


@test
def a1_7z_packed_stream_spans_articles():
    inspect, hints, fetched, names = real_7z_fixture(last_size=64)
    check_7z_files(inspect(1, tail_segments=hints)[1], names)
    check(fetched == [1, 4, 3], fetched)


@test
def a1_plain_7z_directory():
    inspect, hints, fetched, names = real_7z_fixture('-mhc=off', encoded=False)
    check_7z_files(inspect(1, tail_segments=hints)[1], names)
    check(fetched == [1, 4], fetched)


@test
def a1_split_7z_single_article_final_volume():
    inspect, hints, fetched, names = real_7z_fixture('-v160k')
    check_7z_files(inspect(1, tail_segments=hints)[1], names)
    check(fetched == [1, 5], fetched)


@test
def a1_encrypted_7z_headers():
    inspect, hints, fetched, _ = real_7z_fixture('-psecret', '-mhe=on')
    result = inspect(1, tail_segments=hints)[1]
    check(result['coverage'] == 'password_required' and result['encrypted'], result)
    check(fetched == [1, 4])
    check(inspect(1, tail_segments=hints)[1]['cached'] and fetched == [1, 4])


@test
def a1_installing_missing_7zip_retries():
    inspect, hints, _, names = real_7z_fixture()
    with patch.object(S, '_sevenzip_path', return_value=None):
        result = inspect(1, tail_segments=hints)[1]
        check(result['coverage'] == 'unavailable' and 'Install 7-Zip' in result['reason'], result)
    check_7z_files(inspect(1, tail_segments=hints)[1], names)


@test
def a1_header_and_tool_limits():
    for size, crc in [(2**63, 0), (1, 0)]:
        fields = struct.pack('<QQI', 0, size, crc)
        header = b"7z\xbc\xaf'\x1c\x00\x04" + struct.pack('<I', S.zlib.crc32(fields)) + fields
        check(S._build_synthetic_7z_for_listing(header, b'\x01')[0] is None)
        check(S._parse_7z_start_header(header[:8] + bytes(4) + fields) is None)
    popen = subprocess.Popen
    hang = 'import time; time.sleep(60)'
    oversized = 'import os,time; os.write(1, bytes(600000)); time.sleep(60)'
    for script, timeout, cancel in [(hang, .25, False), (oversized, 5, False), (hang, 5, True)]:
        children = []
        def fake_tool(args, **kwargs):
            check(args[1:-1] == ['l', '-slt', '-p-', '-bd', '-sccUTF-8', '--'])
            paths = list(Path(kwargs['cwd']).iterdir())
            check(paths == [Path(args[-1])])
            child = popen([sys.executable, '-c', script], **kwargs)
            children.append((child, paths[0].parent))
            return child
        with patch.object(S.subprocess, 'Popen', fake_tool), patch.object(S, 'ARCHIVE_7Z_TOOL_TIMEOUT', timeout):
            start = time.monotonic()
            def cancel_check():
                if cancel and children:
                    raise S.BrowseSessionCancelled()
            try:
                result, cacheable = S._list_7z_with_tool(b'header', cancel_check)
                check(not cancel and result['coverage'] == 'unavailable' and not cacheable)
            except S.BrowseSessionCancelled:
                check(cancel)
            check(time.monotonic() - start < 4)
        check(children and all(proc.returncode and not path.exists() for proc, path in children))


def availability_fixture(provider, **record):
    client = fx.Client(S, provider, **record)
    token = f'availability.{fx.Client.made}'
    S.register_browse_session('p', client.group, token)

    def request(ids, **options):
        code, result = client.post('/api/articles/archive-availability', {
            'provider_id': 'p', 'group': client.group, 'browse_session': token,
            'message_ids': ids, **options})
        check(code == 200, result)
        return [part['checks'][0] for part in result['parts']]
    return request


@test
def a5_batched_stat_is_pipelined_and_fast():
    provider = fx.FakeProvider(delay=0.12, body=lambda mid: mid == archive_id(1) or None)
    ids = [archive_id(i) for i in range(16)]
    provider.stat_replies[ids[2]] = b'503 try later\r\n'
    for depth in (8, 1):
        S._clear_archive_inspection_caches()
        request = availability_fixture(provider, pipeline_depth=depth)
        started = time.monotonic()
        checks = request(ids)
        elapsed = time.monotonic() - started
        check([item['status'] for item in checks] == ['absent', 'found', 'failed'] + ['absent'] * 13, checks)
        check(elapsed < 0.9 if depth > 1 else elapsed >= 16 * provider.delay, elapsed)
        print(f'  depth {depth}: {elapsed:.3f}s for 16 IDs')
    check(len(provider.commands('STAT')) == 32)
    provider.log.clear()
    started = time.monotonic()
    expired = request([archive_id(100)], _test_timeout_seconds=0.18)
    check(time.monotonic() - started < 0.35 and not provider.commands('STAT'), expired)
    check(expired[0]['status'] in {'failed', 'unchecked'}, expired)


@test
def a5_found_availability_cached_for_one_day():
    provider = fx.FakeProvider(body=lambda mid: mid == archive_id(1) or None)
    request = availability_fixture(provider)
    ids = [archive_id(1), archive_id(2)]
    check([p['status'] for p in request(ids)] == ['found', 'absent'])
    provider.log.clear()
    check(all(p['cached'] for p in request(ids)) and not provider.log)
    key = S._provider_account_key(provider.record())
    def age(mid, seconds):
        with S._ARCHIVE_AVAILABILITY_LOCK:
            S._ARCHIVE_AVAILABILITY_CACHE[key, mid]['ts'] = time.monotonic() - seconds
    age(ids[0], 12 * 3600)
    age(ids[1], 61)
    found, absent = request(ids)
    check(found['cached'] and absent['status'] == 'absent' and not absent.get('cached'))
    check(provider.commands('STAT') == ['STAT'])
    age(ids[0], 86401)
    found, absent = request(ids)
    check(found['status'] == 'found' and not found.get('cached') and absent['cached'])
    check(len(provider.commands('STAT')) == 2)


def inspect_with_sidecar(filename, data, archive=None, *, total=1, size=None):
    provider, inspect = archive_fixture()
    provider.row = lambda n: (fx.header_row(n, f'"{filename}" yEnc (1/{total})', size=len(data) if size is None else size)
                              if n == 2 else fx.header_row(n, '"set.rar" yEnc (1/2)'))
    fetched = []
    def body(target):
        fetched.append(target)
        if target == archive_id(2):
            return fx.yenc(data, filename)
        if archive:
            return fx.yenc(archive, 'set.rar', total=2, size=2 * len(archive))
        return [b'no archive metadata']
    provider.body = body
    status, result = inspect(1, sidecar={'article': 2, 'message_id': archive_id(2), 'filename': filename})
    check(status == 200, result)
    return result, fetched


@test
def a6_par2_index_lists_whole_set_and_archive_volumes_still_inspect_contents():
    def index(files):
        ids = [n.to_bytes(16, 'little') for n in range(len(files))]
        body = struct.pack('<QI', 4096, len(files)) + b''.join(ids)
        packets = [b'PAR2\0PKT' + struct.pack('<Q', 64 + len(body)) + bytes(32) + b'PAR 2.0\0Main' + bytes(4) + body]
        for file_id, (name, size) in zip(ids, files):
            raw = name.encode()
            raw += bytes(-len(raw) % 4)
            packets.append(b'PAR2\x00PKT' + struct.pack('<Q', 120 + len(raw)) + bytes(32)
                           + b'PAR 2.0\x00FileDesc' + file_id + bytes(32) + struct.pack('<Q', size) + raw)
        return b''.join(packets)
    files = [('Movie.mkv', 7000000000), ('Extras.mp4', 42000)]
    data = index(files)
    for sample in (data[:-1], data[:data.rindex(b'PAR2')], data + b'PAR', data.replace(ids_marker := (1).to_bytes(16, 'little') + bytes(32), b'x' + ids_marker[1:])):
        check(S._inspect_sidecar_bytes(sample, 'set.par2')['coverage'] != 'complete')
    result, fetched = inspect_with_sidecar('set.par2', data)
    check(result['source'] == 'PAR2 index' and result['coverage'] == 'complete', result)
    check([(e['name'], e['size']) for e in result['entries']] == files and fetched == [archive_id(2)])
    wrappers = [('My.Release.part01.rar', 99999), ('My.Release.part02.rar', 55555)]
    archive = rar_sample(4, [7, 11]).ljust(100000, b'x')
    for contents in (archive, b''):
        result, fetched = inspect_with_sidecar('set.par2', index(wrappers), contents)
        check(result['title'] == 'My.Release' and result['title_source'] == 'PAR2 index', result)
        check(result['names'] == (['file0.bin', 'file1.bin'] if contents else [n for n, _ in wrappers]), result)
        check(fetched == [archive_id(2), archive_id(1)], fetched)


@test
def a6_nzb_sidecar_lists_files_and_sizes():
    data = (b'<nzb xmlns="http://www.newzbin.com/DTD/2003/nzb"><file subject="post &quot;Movie.mkv&quot; yEnc">'
            b'<segments><segment bytes="20">a@x</segment><segment bytes="33">b@x</segment></segments></file>'
            b'<file subject="Cover.jpg"><segments><segment bytes="7">c@x</segment></segments></file></nzb>')
    result, fetched = inspect_with_sidecar('set.nzb', data)
    check(result['source'] == 'NZB sidecar' and result['coverage'] == 'complete', result)
    check([(e['name'], e['size']) for e in result['entries']] == [('Movie.mkv', 53), ('Cover.jpg', 7)])
    check(fetched == [archive_id(2)])
    for unsafe in (b'<!DOCTYPE nzb SYSTEM "file:///example">' + data,
                   ('<!DOCTYPE nzb [<!ENTITY a "bad">]>' + data.decode()).encode('utf-16'),
                   data.replace(b'bytes="33"', b'bytes="-2"'), data[:-3]):
        check(not S._inspect_sidecar_bytes(unsafe, 'set.nzb')['entries'])
    for options in ({'total': 2}, {'size': 65537}):
        result, fetched = inspect_with_sidecar('set.nzb', data, **options)
        check(archive_id(2) not in fetched and not result['entries'])


@test
def f5_single_and_multipart_previews_fill_only_gaps_by_message_id():
    for count, lanes in [(1, 1), (5, 1), (6, 3)]:
        segments = [{'article': 100 + n, 'message_id': f'<{n}@x>', 'part': n} for n in range(1, count + 1)]
        def part(n):
            return fx.yenc(bytes([n]), part=n, total=count, begin=n, size=count)
        primary = fx.FakeProvider(body=lambda target: part(2) if target == '102' else None)
        requests = []
        def body(target):
            requests.append(target)
            return next((part(s['part']) for s in segments if s['message_id'] == target), None)
        backup = fx.FakeProvider(body=body)
        backup.missing_groups.add('alt.x')
        disabled = fx.FakeProvider()
        providers = [primary.record(), disabled.record(id='off', role='backup', use_previews=False),
                     backup.record(id='b', role='backup', use_recovery=False)]
        before = S.thumbnail_transfer_stats()
        path = ROOT / 'f5.jpg'
        with patch.object(S, 'get_providers', return_value=providers):
            try:
                check(S._assemble_segments(providers[0], 'alt.x', segments, path, parallel_lanes=lanes) == (count, count))
            finally:
                S._close_worker_client()
        check(path.read_bytes() == bytes(range(1, count + 1)))
        check(sorted(requests) == sorted(s['message_id'] for s in segments if s['part'] != 2), requests)
        check(backup.log.count('CONNECT') == 1 and 'GROUP' not in backup.log and not disabled.log, backup.log)
        deadline = time.monotonic() + 2
        while backup.open and time.monotonic() < deadline:
            time.sleep(.01)
        check(not backup.open, 'backup connection still open')
        after = S.thumbnail_transfer_stats()
        for key in ('backup_hits', 'backup_attempts'):
            check(after[key] - before[key] == len(requests), after)
        check(after['parallel_runs'] - before['parallel_runs'] == int(lanes > 1))


@test
def f5_candidates_filter_accounts_sort_and_cap():
    primary = {'id': 'p', 'host': 'p'}
    def candidate(name, role, priority=1, **extra):
        return dict(id=name, host=name, role=role, priority=priority, **extra)
    records = [dict(primary, host='another'), dict(primary, id='alias'), candidate('secondary', 'primary'),
               candidate('off', 'backup', enabled=False), candidate('recovery', 'recovery'),
               candidate('slow', 'backup', 9), candidate('first', 'backup'), candidate('tie', 'backup')]
    with patch.object(S, 'get_providers', return_value=records):
        check([p['id'] for p in S._preview_backup_providers(primary)] == ['first', 'tie', 'slow'])
        del records[-2:]
        check([p['id'] for p in S._preview_backup_providers(primary)] == ['slow', 'recovery', 'secondary'])


@test
def f5_original_error_cancellation_and_off_switch():
    primary = {'id': 'p', 'host': 'p'}
    backup = fx.FakeProvider()
    segment = {'article': 99, 'message_id': '<one@x>'}
    with patch.object(S, 'get_providers', return_value=[backup.record(id='b')]):
        for error, mid, enabled, attempts in [
                (S.NntpError('423 primary gap'), '', '1', 0),
                (S.NntpError('430 primary gap'), '<one@x>', '0', 0),
                (S.BrowseSessionCancelled('stopped'), '<one@x>', '1', 0),
                (S.NntpError('no supported binary attachment'), '<one@x>', '1', 0),
                (S.NntpError('423 primary gap'), '<one@x>', '1', 1)]:
            backup.log.clear()
            with patch.dict(os.environ, NEWZDECK_PREVIEW_BACKUP_PROVIDER=enabled), patch.object(
                    S, '_preview_worker_client', side_effect=error):
                try:
                    list(S._preview_parts(primary, 'alt.x', [dict(segment, message_id=mid)]))
                except Exception as caught:
                    check(caught is error, (caught, error))
                else:
                    raise AssertionError('primary error was lost')
            check(backup.log.count('CONNECT') == attempts, backup.log)


@test
def f5_primary_retry_and_backup_auth_cooldown():
    primary = {'host': 'primary', 'id': 'p'}
    broken = fx.FakeProvider()
    broken.password_ok = False
    healthy = fx.FakeProvider(body=lambda target: fx.yenc(b'X'))
    providers = [broken.record(id='broken', role='backup'), healthy.record(id='healthy', role='recovery')]
    segment = {'article': 23, 'message_id': '<part@x>'}
    with patch.object(S, 'get_providers', return_value=providers), patch.object(
            S, '_preview_worker_client', side_effect=TimeoutError('timed out')) as worker:
        for count in (2, 1):
            with patch.object(S, '_provider_pipeline_depth', return_value=1):
                pieces = list(S._preview_parts(primary, 'alt.x', [segment] * count))
            check([data for data, _, _ in pieces] == [b'X'] * count)
            check(broken.log.count('CONNECT') == 1, broken.log)
        check([call.kwargs['force_reconnect'] for call in worker.call_args_list] == [False, True] * 3)
        broken.password_ok = True
        S.save_providers(providers)
        list(S._preview_parts(primary, 'alt.x', [segment]))
        check(broken.log.count('CONNECT') == 2 and 'BODY' in broken.log)


@test
def f5_backup_read_cancellation_and_early_stop_release_slot():
    primary = {'id': 'p', 'host': 'p'}
    first = fx.FakeProvider(body=lambda target: fx.yenc(b'x'))
    second = fx.FakeProvider()
    providers = [first.record(id='b'), second.record(id='other')]
    cancel = S.BrowseCancellation('', '', '')
    segments = [{'message_id': '<part@x>'}] * 2
    retrieve = S.retrieve_preview_segment
    def stopped(client, *args, **kwargs):
        check(client in cancel.clients, 'active backup was not tracked')
        cancel.preempt()
        cancel()

    with patch.object(S, 'get_providers', return_value=providers), patch.object(
            S, '_preview_worker_client', side_effect=S.NntpError('420 no current article')), patch.object(
            S, '_provider_pipeline_depth', return_value=1):
        for stop in (False, True):
            with patch.object(S, 'retrieve_preview_segment', stopped if stop else retrieve):
                with contextlib.closing(S._preview_parts(primary, 'alt.x', segments, cancel)) as parts:
                    if stop:
                        try:
                            next(parts)
                        except S.BrowseSessionCancelled:
                            pass
                        else:
                            raise AssertionError('backup cancellation did not propagate')
                    else:
                        check(next(parts)[0] == b'x')
            check(not cancel.clients and not second.log)
            check(S.CONNECTION_BUDGET.in_use(providers[0]) == 0, 'backup slot leaked')


def f5_date_row(number):
    # One article per second from 2025-01-01 UTC, with a hole at the first midpoint.
    if abs(number - 25_000_000) <= 16 or number % 997 == 0:
        return None
    stamp = 0 if number == 25_000_020 else 1735689600 + number
    date = 'bad date' if number % 101 == 0 else S.email.utils.formatdate(stamp, usegmt=True)
    return fx.header_row(number, date=date)


@test
def f5_jump_date_large_range():
    provider = fx.FakeProvider(row=f5_date_row)
    client = fx.Client(S, provider)
    expected = int(S.datetime.fromisoformat('2026-06-16T05:59:59+00:00').timestamp()) - 1735689600
    for direction in ('newest', 'oldest'):
        provider.log.clear()
        body = dict(provider_id='p', group=client.group, direction=direction, date='2026-06-15',
                    limit=300, tz_offset_minutes=360)
        status, jump = client.post('/api/group/jump-date', body)
        check(status == 200, jump)
        calls = len(provider.commands('OVER', 'XOVER'))
        check(calls == jump['probes'] <= 25, (calls, jump))
        print(f"  {direction}: {calls} overview requests on 50,000,000 articles")
        check(not jump['clamped'] and jump['article'] == expected, jump)
        status, data = client.page(jump['page'], direction=direction, smart_binaries=False)
        check(status == 200, data)
        paging = data['paging']
        check(paging['start'] <= jump['article'] <= paging['end'], (jump, paging))
        check(jump['page_count'] == paging['page_count'], paging)
        check(any(abs(a['article'] - expected) < 300 for a in data['articles']), paging)


@test
def f5_jump_date_dst():
    client = fx.Client(S, fx.FakeProvider(row=f5_date_row))
    # Denver clocks advance on March 9. Compare consecutive local day ends in UTC.
    for date, offset, utc_end in [('2025-03-08', 420, '2025-03-09T06:59:59+00:00'),
                                  ('2025-03-09', 360, '2025-03-10T05:59:59+00:00')]:
        status, jump = client.post('/api/group/jump-date', dict(provider_id='p', group=client.group,
                                                               date=date, tz_offset_minutes=offset))
        expected = int(S.datetime.fromisoformat(utc_end).timestamp()) - 1735689600
        check(status == 200 and jump['article'] == expected, (date, jump))


@test
def f5_jump_date_boundaries():
    provider = fx.FakeProvider(high=1000, row=f5_date_row)
    client = fx.Client(S, provider)
    def jump(date, **extra):
        return client.post('/api/group/jump-date', dict(provider_id='p', group=client.group, date=date) | extra)
    for direction, anchor, low, high in [('newest', 800, 1, 800), ('oldest', 201, 201, 1000)]:
        for date, edge, article in [('2030-01-01', 'newest', high), ('2000-01-01', 'oldest', low)]:
            status, data = jump(date, direction=direction, anchor=anchor)
            check(status == 200 and (data['low'], data['high']) == (low, high), data)
            check((data['clamped'], data['article']) == (edge, article), data)
            check(data['page'] == (1 if direction == edge else data['page_count']), data)
    for date in ('', '2026-02-30', 'yesterday'):
        check(jump(date)[0] == 400)
    check(jump('2026-06-15', group='')[0] == 400)
    provider.row = lambda number: fx.header_row(number, date='unknown')
    check(jump('2026-06-15')[0] == 400)
    provider.high = 0
    status, data = jump('2026-06-15')
    check(status == 400 and 'No retained headers' in data['error'], data)


@test
def f5_jump_date_cancel_releases_lease():
    provider = fx.FakeProvider(row=f5_date_row)
    client = fx.Client(S, provider)
    token = 'jumpowner.1'
    S.register_browse_session('p', client.group, token)
    body = dict(provider_id='p', group=client.group, date='2026-06-15', browse_session=token)
    original = S.NntpClient.overview
    calls = []
    def stop_at_second_probe(connection, start, end):
        calls.append(start)
        rows = original(connection, start, end)
        if len(calls) == 2:
            S.register_browse_session('p', client.group, 'jumpowner.2', stop=True)
        return rows
    with patch.object(S.NntpClient, 'overview', stop_at_second_probe):
        status, result = client.post('/api/group/jump-date', body)
    check(status == 422 and len(calls) == 2, (status, calls, result))
    pool = S.BROWSE_HEADER_POOL
    with pool.cond:
        check(not any(h['busy'] for h in pool.pools.get(pool.key(provider.record()), [])))
    check(client.page(1)[0] == 200)


def f5_recording_provider(seen, high=10_000):
    """A 1..high group that notes every article number the server asks headers for.

    A five-part video straddles 9950, so smart-binary reconstruction wants older headers."""
    def row(number):
        seen.append(number)
        if 9948 <= number <= 9952:
            return fx.header_row(number, subject=f'Clip "clip.mkv" yEnc ({number - 9947}/5)')
        return fx.header_row(number)
    return fx.FakeProvider(high=high, row=row)


@test
def f5_new_since_scopes_to_new_headers_and_falls_back_when_empty():
    seen = []
    client = fx.Client(S, f5_recording_provider(seen))
    for smart in (True, False):
        seen.clear()
        status, data = client.page(1, since_article=9950, smart_binaries=smart)
        check(status == 200, data)
        paging = data['paging']
        check(seen and min(seen) >= 9951 and max(seen) <= 10_000, (smart, min(seen), max(seen)))
        check(paging['new_since_active'] and paging['since_article'] == 9950 and paging['new_since_count'] == 50, paging)
        check(paging['page_count'] == 1 and (paging['start'], paging['end']) == (9951, 10_000), paging)
        check((paging['group_low'], paging['group_high']) == (1, 10_000) and not paging['has_next'], paging)
        check(len(data['articles']) == 49, len(data['articles']))
    # The page as the browser asks for it: progressive, finished by the background worker.
    seen.clear()
    background = fx.Client(S, f5_recording_provider(seen))
    status, data = background.page(1, since_article=9950, progressive=True)
    deadline = time.monotonic() + 20
    while status == 200 and data.get('smart_binary_pending') and time.monotonic() < deadline:
        time.sleep(0.05)
        status, data = background.page(1, since_article=9950, progressive=True)
    check(status == 200 and not data.get('smart_binary_pending'), str(data)[:300])
    check(seen and min(seen) >= 9951, ('progressive', min(seen)))
    paging = data['paging']
    check(paging['new_since_active'] and paging['new_since_count'] == 50 and paging['group_low'] == 1, paging)
    original = S.NntpClient.group

    def retention_moved(connection, name):
        return {**original(connection, name), 'low': 5000}

    for since, patched in ((10_000, False), (12_000, False), (4000, True)):
        with patch.object(S.NntpClient, 'group', retention_moved) if patched else contextlib.nullcontext():
            status, data = client.page(1, since_article=since, smart_binaries=False)
        check(status == 200, data)
        paging = data['paging']
        check(paging['new_since_active'] is False and paging['since_article'] == 0, (since, paging))
        check('group_low' not in paging and paging['end'] == 10_000 and paging['start'] == 9701, (since, paging))
        check(paging['page_count'] == (17 if patched else 34) and len(data['articles']) >= 290, (since, paging))
    status, data = client.page(1, since_article=9950, direction='oldest', smart_binaries=False)
    check(status == 200 and 'new_since_active' not in data['paging'] and data['paging']['start'] == 1, data['paging'])


@test
def f5_resume_anchor_persists_in_browser_tabs_and_loads_directly():
    seen = []
    client = fx.Client(S, f5_recording_provider(seen))

    def settings():
        conn = http.client.HTTPConnection('127.0.0.1', client.httpd.server_port, timeout=30)
        conn.request('GET', '/api/settings')
        return json.loads(conn.getresponse().read())

    view = {'page': 3, 'direction': 'newest', 'anchor': {'key': 'k', 'article': 4200, 'offset': 0},
            'scroll_top': 0, 'browse_anchor': '4200', 'updated_ts': 1765000000000.0}
    tabs = [{'id': 'tab-1', 'provider_id': 'p', 'group': client.group, 'title': client.group, 'view': view},
            {'id': 'tab-2', 'provider_id': 'p', 'group': 'alt.other', 'view': {'browse_anchor': 'junk'}}]
    status, saved = client.post('/api/settings/save', {'browser_tabs': tabs, 'active_browser_tab': 'tab-1',
                                                       'browser_tabs_revision': settings()['browser_tabs_revision']})
    check(status == 200, saved)
    restored = settings()['browser_tabs']
    check(restored[0]['view'] == {**view, 'browse_anchor': 4200, 'updated_ts': 1765000000000}, restored[0])
    check(restored[1]['view'] == {'browse_anchor': 0}, restored[1])
    status, data = client.page(1, anchor=restored[0]['view']['browse_anchor'], direction='newest', smart_binaries=False)
    check(status == 200, data)
    paging = data['paging']
    check((paging['page'], paging['start'], paging['end'], paging['high']) == (1, 3901, 4200, 4200), paging)
    check((paging['group_low'], paging['group_high']) == (1, 10_000), paging)
    overlap = min(200, max(25, 300 // 10))
    check(max(seen) <= 4200 and min(seen) >= 3901 - overlap, (min(seen), max(seen)))
    check(max(a['article'] for a in data['articles']) == 4200 and len(data['articles']) == 300, paging)


@contextlib.contextmanager
def f5_downloads(idle):
    """The test server otherwise counts as downloading."""
    with patch.object(S.DOWNLOAD_MANAGER, 'allows_speculative_connections', lambda: idle):
        yield


def f5_watch(client, favorites, **extra):
    favorites = [{'name': name, 'since_article': since, 'limit': 300, 'smart_binaries': True} for name, since in favorites]
    return client.post('/api/groups/watch-favorites', {'provider_id': 'p', 'favorites': favorites, **extra})


def f5_open(client, group, since, **extra):
    """The first page exactly as selectGroup asks for it."""
    token = f'favwatch{abs(hash(group)) % 10 ** 8:08d}.1'
    S.register_browse_session('p', group, token)
    return client.post('/api/articles', {'provider_id': 'p', 'group': group, 'limit': 300, 'page': 1, 'direction': 'newest',
                                         'anchor': 0, 'header_budget': 0, 'media_only': False, 'content_filter': 'all',
                                         'smart_binaries': True, 'progressive': True, 'refresh': False,
                                         'since_article': since, 'browse_session': token, **extra})


@test
def f5_favorites_watch_warms_new_posts_into_cache_for_instant_open():
    seen = []
    provider = f5_recording_provider(seen)
    client = fx.Client(S, provider)
    quiet = client.group + '.quiet'  # visited before, nothing new since
    acct = S._provider_account_key(provider.record())
    S.HEADER_INDEX.set_group_enabled(acct, client.group, True)
    favorites = [(quiet, 10_000), (client.group, 9950)]
    with f5_downloads(True), patch.object(S, '_header_index_settings_values', return_value=(True, 32)):
        warmed_before = S.DIAGNOSTICS.snapshot()['counters'].get('favorites_watch_warmed', 0)
        status, reply = f5_watch(client, favorites, extra_groups=['alt.recent'], active_group='alt.recent')
        check(status == 200 and reply['watching'] and reply['warmed'] == [], reply)
        check([g['name'] for g in reply['groups']] == [quiet, client.group, 'alt.recent'], reply)
        check(S.FAVORITES_WATCH.wait_idle(20), 'the watch never finished')
        check(S.DIAGNOSTICS.snapshot()['counters']['favorites_watch_warmed'] - warmed_before == 2, S.DIAGNOSTICS.snapshot()['counters'])
        coverage = S.HEADER_INDEX_WRITER.settled().status(acct, client.group)['group']
        check((coverage['group_low'], coverage['group_high'], coverage['ranges']) == (1, 10_000, [[9951, 10_000]]), coverage)
        check(not S.HEADER_INDEX_WRITER.settled().has_group_data(acct, quiet), 'a favorite that is not opted in was indexed')
        time.sleep(0.2)  # the watch's goodbye reaches the provider
        before = list(provider.log)
        opened = {}
        for name, since in favorites:
            status, data = f5_open(client, name, since)
            check(status == 200 and data['cache_source'] == 'header cache', (name, data.get('cache_source'), data.get('error')))
            opened[name] = data
        check(provider.log == before, f'opening a warmed favorite asked the provider: {provider.log[len(before):]}')
        check(opened[client.group]['paging']['new_since_active'] and opened[client.group]['paging']['new_since_count'] == 50)
        check(opened[quiet]['paging']['new_since_active'] is False and opened[quiet]['paging']['start'] == 9701)
        # The warmed page is the page a normal load builds.
        for name, since in favorites:
            status, fresh = f5_open(client, name, since, refresh=True, progressive=False)
            check(status == 200 and fresh['cache_source'] == 'provider', fresh.get('error'))
            check(fresh['paging'] == opened[name]['paging'], (fresh['paging'], opened[name]['paging']))
            check(anchors(fresh['articles']) == anchors(opened[name]['articles']), name)
        status, reply = f5_watch(client, favorites)
        check(status == 200 and reply['warmed'] == [quiet, client.group] and not reply['watching'], reply)
        check(all(g['warmed'] and g['warmed_limit'] == 300 for g in reply['groups']), reply['groups'])
        check(reply['groups'][1]['warmed_since'] == 9950 and reply['groups'][1]['warmed_high'] == 10_000)


@test
def f5_favorites_watch_yields_when_downloading_or_busy_or_disabled():
    provider = fx.FakeProvider(high=10_000)
    client = fx.Client(S, provider)
    record = S.get_providers()[0]
    other = client.group + '.other'
    counters = lambda: S.DIAGNOSTICS.snapshot()['counters']
    overviews = lambda: len(provider.commands('OVER', 'XOVER', 'XZVER'))
    fav = {'name': other, 'since': 9950, 'limit': 300, 'smart_binaries': True}

    with f5_downloads(True), patch.dict(os.environ, {'NEWZDECK_FAVORITES_WATCH': '0'}):
        status, reply = f5_watch(client, [(other, 9950)])
    check(status == 200 and not reply['watching'] and reply['groups'][0]['high'] == 10_000, reply)
    check(S.FAVORITES_WATCH.wait_idle(5) and overviews() == 0, 'the off switch still warmed')

    busy = counters().get('favorites_watch_skipped_busy', 0)
    with f5_downloads(False):
        status, reply = f5_watch(client, [(other, 9950)])
        check(status == 200 and not reply['watching'], reply)
        # Downloads that start after the reply stop the run before it connects.
        check(S.FAVORITES_WATCH.schedule(record, 'p', [fav]) and S.FAVORITES_WATCH.wait_idle(5))
    check(overviews() == 0 and counters()['favorites_watch_skipped_busy'] - busy == 2, counters())

    with f5_downloads(True), connection_limit(2):
        held = S.CONNECTION_BUDGET.slot(record, S.SLOT_CLICK, wait=0)
        check(S.CONNECTION_BUDGET.try_take(held))
        try:
            started = time.perf_counter()
            status, reply = f5_watch(client, [(other, 9950)])
            check(status == 200 and S.FAVORITES_WATCH.wait_idle(5), reply)
            check(time.perf_counter() - started < 3 and overviews() == 0, 'a full account was used or waited for')
            check(S.CONNECTION_BUDGET.in_use(record) == 2 and not S.CONNECTION_BUDGET._waiting, S.CONNECTION_BUDGET.in_use(record))
        finally:
            held.release()

    gate = threading.Event()
    real = S._warm_favorite_page
    warmed = []

    def slow(connection, provider_record, provider_id, item):
        gate.wait(10)
        warmed.append(item['name'])
        return real(connection, provider_record, provider_id, item)
    in_use = S.CONNECTION_BUDGET.in_use(record)
    with f5_downloads(True), patch.object(S, '_warm_favorite_page', slow):
        started = time.perf_counter()
        status, reply = f5_watch(client, [(client.group, 9950), (other, 9950)], active_group=client.group)
        check(status == 200 and reply['watching'] and time.perf_counter() - started < 2, 'the reply waited for the warming')
        thread = S.FAVORITES_WATCH.thread
        status, again = f5_watch(client, [(other, 9950)])
        check(again['watching'] and S.FAVORITES_WATCH.thread is thread, 'a second run started')
        check(not S.FAVORITES_WATCH.wait_idle(0.1))
        gate.set()
        check(S.FAVORITES_WATCH.wait_idle(10))
    check(warmed == [other], warmed)
    page = lambda name: S._favorite_page_key('p', {**fav, 'name': name})
    check(S._favorite_page_fresh(page(other), 10_000) and not S._favorite_page_fresh(page(client.group), 10_000))
    check(S.CONNECTION_BUDGET.in_use(record) == in_use and not S.CONNECTION_BUDGET._waiting, 'the watch kept its connection')


@test
def w2b_hard_stop_restores_completed_range_and_matches():
    provider = fx.FakeProvider(high=15000, row=lambda n: fx.header_row(n) if n % 500 == 0 else None)
    record = provider.record()
    checkpoint = ROOT / 'killed-search.json'
    requested = []
    blocked = threading.Event()
    release = threading.Event()
    original = provider._command

    def gate(out, command, arrived):
        if command.startswith('OVER '):
            bounds = tuple(map(int, command.split()[1].split('-')))
            requested.append(bounds)
            if bounds[1] < 15000:
                blocked.set()
                release.wait(20)
        return original(out, command, arrived)

    # The child uses the parent's isolated profile. Termination skips all
    # worker finally blocks, atexit handlers and graceful cancel paths.
    child = """
import json, sys, time
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import server as s
s.get_providers = lambda: [json.loads(sys.argv[2])]
manager = s.GroupSearchManager(Path(sys.argv[3]))
manager.MAX_LANES = 1
manager.start('p', 'alt.crash', 'IMG_')
time.sleep(60)
"""
    with patch.object(provider, '_command', gate):
        process = subprocess.Popen([sys.executable, '-B', '-c', child, str(fx.APP), json.dumps(record), str(checkpoint)])
        try:
            check(blocked.wait(10) and checkpoint.exists(), 'no durable in-flight checkpoint')
            process.kill()
            process.wait(5)
        finally:
            release.set()
            if process.poll() is None:
                process.kill()
                process.wait(5)
        requested.clear()
        manager = S.GroupSearchManager(checkpoint)
        with patch.object(S, 'get_providers', return_value=[record]):
            recovered = manager.resumable('p', 'alt.crash')
            check(recovered['scanned_headers'] == 5000 and recovered['match_posts'] == 10, recovered)
            jid = manager.resume(recovered['id'])['id']
            deadline = time.monotonic() + 10
            while manager.status(jid)['status'] == 'scanning' and time.monotonic() < deadline:
                time.sleep(.01)
        check(manager.status(jid)['status'] == 'completed')
        check(sorted(n for lo, hi in requested for n in range(lo, hi + 1)) == list(range(1, 10001)), requested)
        check(sorted(r['article'] for r in manager.jobs[jid]['matches']) == list(range(500, 15001, 500)))


@test
def w2b_search_frontier_resets_between_old_pockets():
    old, recent = 'Tue, 01 Jan 2019 12:00:00 +0000', fx.recent_date()
    def row(n):
        return fx.header_row(n, date=old if 200 < n <= 300 or 400 < n <= 500 else recent)
    with patch.multiple(S.GroupSearchManager, CHUNK_SIZE=100, MAX_CHUNK_SIZE=100, MAX_LANES=1):
        job, rows = run_search(fx.FakeProvider(high=500, row=row), kind='images', age_days=30)
    check(job['scanned_headers'] == 500 and not job['reached_date_limit'], job)
    check(any(r['article'] == 1 for r in rows))


@test
def w2b_date_boundary_resume_after_results_and_slow_checkpoint():
    old, recent = 'Tue, 01 Jan 2019 12:00:00 +0000', fx.recent_date()
    provider = fx.FakeProvider(high=500, row=lambda n: fx.header_row(n, date=old if 100 < n <= 400 else recent))
    client = fx.Client(S, provider)
    manager = S.GroupSearchManager(ROOT / 'age-search.json')
    manager.CHUNK_SIZE = manager.MAX_CHUNK_SIZE = 100
    manager.MAX_LANES = 1
    writing, release = threading.Event(), threading.Event()
    write = S._atomic_text_write

    def slow_write(path, *args, **kwargs):
        if path == manager.checkpoint_path:
            writing.set()
            check(release.wait(5), 'status polling blocked during checkpoint I/O')
        return write(path, *args, **kwargs)

    def wait_done(jid):
        until = time.monotonic() + 10
        while manager.status(jid)['status'] in ('queued', 'scanning') and time.monotonic() < until:
            time.sleep(.01)
        return manager.status(jid)

    with patch.object(S, '_atomic_text_write', slow_write):
        jid = manager.start('p', client.group, 'IMG_', {'age_days': 30})['id']
        try:
            check(writing.wait(5))
            check(manager.status(jid)['scanned_headers'] == 100)
        finally:
            release.set()
        paused = wait_done(jid)
        check(paused['can_resume'] and paused['remaining_headers'] == 200, paused)
        check(len(manager.results(jid, 1, 500)['articles']) == 100)
        manager.resume(jid)
        done = wait_done(jid)
        rows = manager.results(jid, 1, 500)['articles']
        check(done['percent'] == 100 and not done['can_resume'], done)
        check(sorted(r['article'] for r in rows) == [*range(1, 101), *range(401, 501)])


@test
def w2b_jump_date_retention_and_right_flank():
    provider = fx.FakeProvider(high=1000, row=lambda n: f5_date_row(n) if n == 15 else None)
    client = fx.Client(S, provider)
    def jump(date):
        status, data = client.post('/api/group/jump-date', dict(provider_id='p', group=client.group, date=date))
        check(status == 200, data)
        return data
    for n, date in [(15, '2000-01-01'), (750, '2030-01-01')]:
        provider.row = lambda number: f5_date_row(number) if number == n else None
        result = jump(date)
        check((result['article'], result['date']) == (n, f5_date_row(n).split(b'\t')[3].decode()), result)


@test
def w2b_thumbnail_batch_rollback_and_stale_worker():
    channels = S.ThumbnailChannels()
    tasks = []
    def queue(*args):
        tasks.append(args)
        if len(tasks) == 2:
            raise RuntimeError('executor unavailable')
    first = {'id': 'a', 'request': {'version': 1}}
    try:
        with patch.object(channels.workers, 'submit', side_effect=queue):
            with TestCase().assertRaises(ValueError):
                channels.start('x', [first, {}])
            check(not tasks)
            with TestCase().assertRaises(RuntimeError):
                channels.start('x', [first, {**first, 'id': 'b'}])
            check(not channels.channels['x']['jobs'])
        started, release = threading.Event(), threading.Event()
        def render(request, **kw):
            if request['version'] == 1:
                started.set()
                release.wait(5)
            return 200, request['version']
        with patch.object(S, 'image_thumbnail_reply', render):
            channels.start('x', [first])
            check(started.wait(2))
            channels.forget('x', ['a'])
            channels.start('x', [{'id': 'a', 'request': {'version': 2}}])
            check(channels.collect('x', ['a'])[0][0]['data'] == 2)
            release.set()
            channels.workers.shutdown(wait=True)
            check(channels.collect('x', ['a'])[0][0]['data'] == 2)
    finally:
        channels.workers.shutdown()


@test
def w2b_parallel_unlink_returns_permits_and_slots():
    _, record, _ = parts_provider('unlink')
    lanes = threading.BoundedSemaphore(2)
    budget = S.ConnectionBudget()
    output = ROOT / 'locked.jpg'
    with patch.object(S, 'THUMB_EXTRA_LANE_SEMAPHORE', lanes), patch.object(S, 'CONNECTION_BUDGET', budget), \
         patch.object(S, '_preview_worker_client'), patch.object(Path, 'unlink', side_effect=PermissionError):
        with TestCase().assertRaises(PermissionError):
            S._assemble_segments_parallel(record, 'alt.parts', [{}] * 4, output, 3)
    check(lanes.acquire(False) and lanes.acquire(False) and not lanes.acquire(False))
    check(not any(budget._slots.values()), budget._slots)


@test
def w2b_preview_bounds_and_overlaps():
    _, record, bodies = parts_provider('intervals')
    _, segments = in_parts(b'abcdefgh', 4, 'interval')
    for lanes in (1, 3):
        for begin, error in ((100000000, 'offset'), (0, 'offset'), (2, 'Overlapping')):
            for i, seg in enumerate(segments):
                bodies[seg['message_id']] = fx.wire(fx.yenc(b'ab', part=i+1, total=4,
                                                   begin=begin if i == 1 else 1+i*2, size=8))
            output = ROOT / 'interval.jpg'
            with TestCase().assertRaisesRegex(ValueError, error):
                S.run_preview_task(S._assemble_segments, record, 'alt.parts', segments, output,
                                   8, None, None, lanes, provider=record)
            check(not output.exists() and not output.with_suffix('.jpg.part').exists())


@test
def w2b_preview_token_checks_final_size_and_cached_file():
    _, provider, _ = parts_provider('final-size')
    segments, media = [{'article': 1}], {'filename': 'disk.jpg', 'kind': 'image'}
    token = S.preview_cache_token(provider, 'alt.parts', segments, media)
    output = S.CACHE_DIR / (token + '.jpg')
    limit = 1024 * 1024
    def assemble(*args, **kwargs):
        with output.open('wb') as out:
            out.truncate(limit + 1)
        return 1, 1
    with patch.object(S, '_assemble_segments', assemble):
        with TestCase().assertRaisesRegex(ValueError, 'safety limit'):
            S.prepare_preview(provider, 'alt.parts', segments, media, 1)
    check(token not in S._preview_tokens and not output.exists())
    assemble()
    with TestCase().assertRaisesRegex(ValueError, 'Cached preview'):
        S.prepare_preview(provider, 'alt.parts', segments, media, 1)
    check(token not in S._preview_tokens)
    output.unlink()


@test
def w2b_nntp_reader_budgets_retire_connection():
    def reader(data):
        client = S.NntpClient('fixture', 119, False)
        client.sock = socket.socket()
        client.file = io.BytesIO(data)
        return client
    with patch.multiple(S, NNTP_LINE_LIMIT=64, NNTP_WIRE_LIMIT=80, NNTP_DECODED_LIMIT=120):
        for data in (b'x' * 65, b'abc', fx.wire([b'abc'] * 20)):
            c = reader(data)
            with TestCase().assertRaises(S.NntpError):
                c._read_multiline()
            check(not c.is_connected() and c.file is None)
        for data in (fx.wire(fx.yenc(b'X' * 100)), zlib.compress(b'A' * 121 + b'\r\n.\r\n'),
                     zlib.compress(b'A' * 65 + b'\r\n.\r\n'), zlib.compress(b'truncated')):
            c = reader(data)
            with patch.object(c, 'command', return_value=(224, '')), TestCase().assertRaises(S.NntpError):
                c.compressed_overview(1, 10)
            check(not c.is_connected())
        # Incompressible legal short lines exhaust compressed wire before decoded bytes.
        for data in (b'A' * 1000, fx.wire([b'abc'] * 32),
                     fx.wire([bytes(range(65, 105)), bytes(range(20, 60)), b'0123456789'])):
            compressor = zlib.compressobj(wbits=-15)
            c = reader(compressor.compress(data) + compressor.flush(zlib.Z_SYNC_FLUSH))
            c.file = io.BufferedReader(S._InflatedReader(c.file, ('fixture', 119)))
            c._deflater = compressor
            with TestCase().assertRaises(S.NntpError):
                c._read_multiline()
            check(not c.is_connected())


@test
def w2b_http_framing_and_upload_deadline_close():
    client = fx.Client(S, fx.FakeProvider())
    cases = [(b'Content-Length: -1', 400), (b'Content-Length: x', 400),
             (b'Content-Length: 1\r\nContent-Length: 1', 400),
             (b'Content-Length: 2\r\nContent-Length: 3', 400),
             (b'Content-Length: -1\r\nExpect: 100-continue', 400),
             (b'Content-Length: 2\r\nTransfer-Encoding: chunked', 400),
             (b'', 411), (b'Content-Length: 2000001', 413), (b'Content-Length: 2', None)]
    with patch.object(S.AppHandler, 'UPLOAD_SECONDS', .15):
        for header, expected in cases:
            with socket.create_connection(('127.0.0.1', client.httpd.server_port), timeout=2) as conn:
                conn.sendall(b'POST /api/settings HTTP/1.1\r\nHost: localhost\r\n' + header + b'\r\n\r\n')
                with conn.makefile('rb') as stream:
                    reply = stream.read()  # EOF confirms the handler closed this connection
                code = int(reply.split()[1])
                check(code == expected if expected else code >= 400, reply[:100])


@test
def w3a_held_body_probe_releases_worker_and_slot():
    provider = fx.FakeProvider()
    client = fx.Client(S, provider, connections=1)
    entered, release = threading.Event(), threading.Event()
    command = provider._command

    def hold(out, text, arrived):
        if text.startswith("BODY "):
            out.write(b"222 body\r\n")
            out.flush()
            entered.set()
            release.wait(4)
            return False
        return command(out, text, arrived)

    provider._command = hold
    with ThreadPoolExecutor(1) as workers, patch.object(S, "NAME_RESOLUTION_EXECUTOR", workers), patch.object(S, "NAME_RESOLUTION_BATCH_SECONDS", .5):
        try:
            start = time.monotonic()
            reply = S.resolve_article_names("p", client.group, [{"article": 44}])
            check(entered.is_set() and reply["results"][0]["deferred"], reply)
            check(workers.submit(lambda: True).result(timeout=.2))
            check(time.monotonic() - start < 1.5 and S.CONNECTION_BUDGET.in_use(provider.record()) == 0)
        finally:
            release.set()


@test
def w3a_watch_preempts_inflight_overview_and_drains_second_provider():
    first, second = fx.FakeProvider(high=1000), fx.FakeProvider(high=1000)
    entered, release = threading.Event(), threading.Event()
    command = first._command

    def hold(out, text, arrived):
        if text.startswith(("OVER ", "XOVER ")):
            out.write(b"224 overview\r\n")
            out.flush()
            entered.set()
            release.wait(4)
            return False
        return command(out, text, arrived)

    first._command = hold
    record = first.record(connections=1)
    manager = S.FavoritesWatchManager()
    fav = {"name": "alt.watch.first", "limit": 25, "since": 0, "smart_binaries": False}
    second_fav = {**fav, "name": "alt.watch.second"}
    with f5_downloads(True):
        try:
            manager.schedule(record, "first", [fav])
            check(entered.wait(2))
            manager.schedule(second.record(id="second"), "second", [second_fav])
            start = time.monotonic()
            click = S.browse_client(record, S.SLOT_CLICK, probe_capabilities=False)
            try:
                click.connect()
                check(click.group("alt.foreground")["high"] == 1000)
                check(time.monotonic() - start < 1, "foreground click waited on held overview")
            finally:
                click.close()
            check(manager.wait_idle(2) and S._favorite_page_fresh(S._favorite_page_key("second", second_fav), 1000))
        finally:
            release.set()
            manager.stop()


@test
def w3a_capped_favorite_completed_on_foreground_open():
    provider = fx.FakeProvider(high=2000)
    client = fx.Client(S, provider)
    fav = {"name": client.group, "limit": 25, "since": 0, "smart_binaries": True}
    with patch.object(S, "_smart_binary_expansion_headers", return_value=400), f5_downloads(True):
        check(S.FAVORITES_WATCH.schedule(provider.record(), "p", [fav]) and S.FAVORITES_WATCH.wait_idle(3))
        key = S._favorite_page_key("p", fav)
        warm = S.ARTICLE_PAGE_CACHE[key]["payload"]
        check(warm["smart_binary_pending"] and warm["warmup_missing_headers"] == 100, warm)
        status, ready = client.page(1, limit=25)
        check(status == 200 and not ready["smart_binary_pending"] and ready["header_positions"] == warm["header_positions"] + 100)


@test
def w3a_zip_and_7z_count_encrypted_last_member():
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        names = [f"member-{i:03}.txt" for i in range(101)]
        for name in names:
            (root / name).write_bytes(b"x")
        for extension in ("zip", "7z"):
            archive = root / ("sample." + extension)
            for options, files in (([], names[:-1]), (["-psecret"], names[-1:])):
                subprocess.run([S._sevenzip_path(), "a", *options, str(archive), *files], cwd=root,
                               check=True, capture_output=True, timeout=20)
            raw = archive.read_bytes()
            info = S._inspect_zip_tail(raw) if extension == "zip" else S._list_7z_with_tool(raw, lambda: None)[0]
            check(info["total_entries"] == 101 and info["truncated"] and info["display_limit"] == 100, info)
            check(info["encrypted"] and len(info["entries"]) == 100 and not any(e["encrypted"] for e in info["entries"]), info)


@test
def w3a_download_integrity_and_quick_save_identity():
    data = b"abcdef"
    crc = f"{zlib.crc32(data):08x}"
    raw = b"=ybegin line=128 size=6 name=a.bin\r\n" + bytes(x + 42 for x in data) + b"\r\n=yend size=6 crc32="
    check(S.decode_raw_binary_article(raw + crc.encode())[0] == data)
    with TestCase().assertRaisesRegex(S.NntpError, "CRC mismatch"):
        S.decode_raw_binary_article(raw + b"00000000")
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        source = root / "preview"
        dest = root / "copy.bin"
        source.write_bytes(data)
        dest.write_bytes(b"XXXXXX")
        parts = {0: {"meta": {}}, 1: {"meta": {"crc32": crc}}}
        S._verify_assembled_crc(source, parts)
        with TestCase().assertRaisesRegex(S.NntpError, "CRC mismatch"):
            S._verify_assembled_crc(dest, parts)
        with ThreadPoolExecutor(4) as workers:
            outputs = list(workers.map(lambda _: S._publish_quick_save(source, root, dest.name), range(4)))
        check(len(set(outputs)) == 1 and outputs[0].read_bytes() == data and dest.read_bytes() == b"XXXXXX")
        stage = root / "job"
        stage.mkdir()
        (stage / "flat.bin").write_bytes(data)
        plan = {}
        S.flatten_completed_folder(stage, root, plan, lambda p: None)
        (root / "flat.bin").write_bytes(b"xxxxxx")
        with TestCase().assertRaisesRegex(RuntimeError, "changed"):
            S.flatten_completed_folder(stage, root, plan, lambda p: None)


@test
def w3a_concurrent_provider_and_search_edits():
    with tempfile.TemporaryDirectory() as directory, ThreadPoolExecutor(6) as workers:
        root = Path(directory)
        handler = type("Handler", (), {"_json": lambda self, status, payload: status})()
        with patch.object(S, "get_providers", REAL_GET_PROVIDERS), patch.object(S, "PROVIDERS_FILE", root / "providers.json"), patch.object(S, "SAVED_SEARCHES_FILE", root / "search.json"), patch.object(S.DOWNLOAD_MANAGER, "request_sync"):
            def edit(i):
                check(S.AppHandler.save_provider_api(handler, {"id": str(i), "name": str(i), "host": "localhost"}) == 200)
                S.saved_search_save({"id": str(i), "name": str(i)})
            list(workers.map(edit, range(12)))
            check(len(S.get_saved_searches()) == len(S.get_providers()) == 12)
            check(S.get_providers() == json.loads(S.PROVIDERS_FILE.read_text()) and S._PROVIDERS_CACHE_MTIME_NS == S._provider_file_mtime_ns())


@test
def w3a_backup_providers_read_concurrently():
    entered, release = threading.Event(), threading.Event()
    def slow(target):
        entered.set()
        release.wait(4)
        return fx.yenc(b"A")
    first = fx.FakeProvider(body=slow)
    second = fx.FakeProvider(body=lambda target: fx.yenc(b"B"))
    providers = [first.record(id="a"), second.record(id="b")]
    backups = S._PreviewBackups({"id": "primary"})
    failure = S.NntpError("430 missing")
    def fetch(i):
        stream, _, _ = backups._fetch_preview_segment_from_backups(
            {"message_id": f"<{i}@test>"}, failure, S.classify_nntp_failure(failure), None)
        return stream.getvalue()
    with patch.object(S, "_preview_backup_providers", return_value=providers), ThreadPoolExecutor(2) as workers:
        try:
            busy = workers.submit(fetch, 1)
            check(entered.wait(2))
            check(workers.submit(fetch, 2).result(timeout=1) == b"B")
            release.set()
            check(busy.result(timeout=1) == b"A")
        finally:
            release.set()
            backups.close()


@test
def w3a_local_backpressure_and_transport_retry():
    for exc, offline, code in ((S.ConnectionSlotBusy("busy"), False, "slot_busy"),
                               (S.NntpError("connection reset"), True, "connection")):
        check(S._is_offline_index_network_error(exc) is offline)
        status, result = S._provider_error_reply("/api/articles", exc)
        check(status == 503 and result["retryable"] and result["code"] == code)


@test
def w3a_service_handoff_ack_and_failed_resume():
    class Queue:
        def __init__(self):
            self.paused = False

        def snapshot(self):
            return {"paused": self.paused, "counts": {"queued": 1}}

        def control(self, action):
            self.paused = action == "pause_all"
            return self.snapshot()

    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "owner.json"
        desktop = Queue()
        owner = S.QueueHandoff(desktop, path, False)
        intent = owner.begin()
        check(desktop.paused and intent["paused"] is False and intent == json.loads(path.read_text()))
        with TestCase().assertRaises(ValueError):
            desktop.control("resume_all")
        service = S.QueueHandoff(Queue(), path, True)
        with TestCase().assertRaises(ValueError):
            service.accept("old-generation")
        with patch.object(service, "control", return_value={"paused": True}), TestCase().assertRaises(ValueError):
            service.accept(intent["generation"])
        check(service.blocked and json.loads(path.read_text()) == intent)
        ack = service.accept(intent["generation"])
        check(not service.blocked and ack["phase"] == "acknowledged" and ack["paused"] is False and ack["pid"] == os.getpid())


@test
def w3a_dll_failed_attempts_close_and_success_reuses_directories():
    module = S._YENC_DECODER_MODULE
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory) / "pkg"
        root.mkdir()
        init = root / "__init__.py"
        candidate = root / "sabctools.pyd"
        class Handle:
            closed = False
            def close(self):
                self.closed = True
        handles = []
        def register(path):
            handles.append(Handle())
            return handles[-1]
        with patch.dict(sys.modules), patch.object(module, "_DLL_DIRECTORY_HANDLES", {}), patch.object(os, "add_dll_directory", register, create=True), patch.object(sys, "platform", "win32"):
            init.write_text("raise ImportError('bad package')")
            for _ in range(2):
                with TestCase().assertRaises(ImportError):
                    module._load_sabctools_extension(candidate)
            check(len(handles) == 4 and all(h.closed for h in handles))
            init.write_text("__version__ = '9.6.3'")
            for _ in range(2):
                module._load_sabctools_extension(candidate)
            check(len(handles) == 6 and len(module._DLL_DIRECTORY_HANDLES) == 2)


@test
def w3a_spam_window_and_size_boundaries():
    posts = [{"article": n, "bytes": 1023 + n % 2, "from": "poster", "subject": "click here example.com"} for n in range(126, 130)]
    check([p["spam_score"] for p in S.annotate_spam_scores(posts[::-1])] == [2] * 4)
    for change in ({"bytes": 1800}, {"article": 500}):
        check(all(p["spam_score"] == 1 for p in S.annotate_spam_scores([*posts[:-1], {**posts[-1], **change}])))


def main():
    filters = sys.argv[1:]
    failed = 0
    selected = [item for item in TESTS if not filters or any(term in item.__name__ for term in filters)]
    if not selected:
        print(f'No tests matched {filters!r}')
        fx.finish(ROOT, 2)
    for item in selected:
        started = time.perf_counter()
        try:
            item()
            print(f'PASS {item.__name__} ({(time.perf_counter() - started) * 1000:.0f} ms)', flush=True)
        except Exception as exc:
            failed += 1
            print(f'FAIL {item.__name__}: {type(exc).__name__}: {exc}', flush=True)
    fx.finish(ROOT, 1 if failed else 0)


main()
