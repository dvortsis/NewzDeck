#!/usr/bin/env python3
"""Repeat the measured problems in docs/NEWSGROUPS_REVIEW.md. Prints one line per result.

Usage: benchmark-newsgroups.py [decode] [pages] [loop] [index] [names]
"""
import io
import statistics
import sys
import threading
import time

import newsgroups_fixture as fx

S, ROOT = fx.load_server()
WANT = set(sys.argv[1:]) or {'decode', 'pages', 'loop', 'index', 'names'}


def middle(run, count=5):
    return statistics.median(run() for _ in range(count))


def decode():
    lines = fx.yenc(fx.seeded_bytes(716800))

    class One:
        def body_iter(self, article):
            yield from lines

        def body_raw(self, article, **options):
            return b'\r\n'.join(lines) + b'\r\n'

    S.register_browse_session('p', 'alt.x', 'ownerowner.1')
    check = S.browse_session_cancel_check('p', 'alt.x', 'ownerowner.1')

    def speed(workers, each=10):
        def work():
            for _ in range(each):
                S.retrieve_preview_segment(One(), {'article': 1, 'part': 1}, io.BytesIO(), cancel_check=check)
        threads = [threading.Thread(target=work) for _ in range(workers)]
        started = time.perf_counter()
        [t.start() for t in threads]
        [t.join() for t in threads]
        return workers * each * 0.7168 / (time.perf_counter() - started)

    print('decoder:', S._active_yenc_pipeline_label())
    for fast in (False, True):
        S.FAST_PREVIEW_DECODE = fast
        for workers in (1, 6, 16):
            print(f'decode, {"new" if fast else "old"}, {workers} at once: {middle(lambda: speed(workers)):.0f} MB/s', flush=True)


def pages():
    provider = fx.FakeProvider(delay=0.04)
    client = fx.Client(S, provider)

    def timed(number, limit=300):
        started = time.perf_counter()
        status, _ = client.page(number, limit)
        assert status == 200, status
        return (time.perf_counter() - started) * 1000

    print(f'first page, new connection, 40 ms delay: {timed(1):.0f} ms', flush=True)
    for limit in (300, 2000):
        ms = statistics.median([timed(n, limit) for n in range(2, 7)])
        print(f'{limit} headers per page: {ms:.0f} ms, {limit / ms * 1000:,.0f} headers/s with no pause', flush=True)
    provider.drop_all()
    print('page after the provider dropped its connections: HTTP', client.page(20)[0], flush=True)


def loop():
    """Automatic loading as the page runs it: ask, pause, ask for the next page."""
    provider = fx.FakeProvider(delay=0.04)

    def run(pause, auto_pages, headers):
        client = fx.Client(S, provider)
        assert client.page(1)[0] == 200
        number, done, started = 2, 0, time.perf_counter()
        while done < headers:
            status, data = client.page(number, auto_pages=auto_pages)
            assert status == 200, data
            paging = data['paging']
            done += paging['end'] - paging['start'] + 1
            number = paging['next_page']
            time.sleep(pause)
        return done / (time.perf_counter() - started)

    print(f'automatic loading, 40 ms delay, before (300 a request, 700 ms pause): {run(0.7, 1, 6000):,.0f} headers/s', flush=True)
    print(f'automatic loading, 40 ms delay, now (2,000 a request, 50 ms pause): {middle(lambda: run(0.05, 6, 30000), 3):,.0f} headers/s', flush=True)


def index():
    from header_index import LocalHeaderIndex
    folder = ROOT / 'index'
    folder.mkdir()
    store = LocalHeaderIndex(folder)
    store.set_group_enabled('a', 'alt.x', True)

    def posts(first, count):
        return [{'article': n, 'message_id': f'<{n}@x>', 'subject': f'Album "IMG_{n}.jpg" yEnc (1/1)',
                 'from': 'P <p@x>', 'date': 'Tue, 01 Dec 2026 12:00:00 +0000', 'bytes': 739000,
                 'media': {'kind': 'image', 'filename': f'IMG_{n}.jpg', 'extension': 'jpg'}, 'complete': True,
                 'segments': [{'article': n, 'message_id': f'<{n}@x>', 'part': 1, 'bytes': 739000}],
                 'segment_count': 1, 'segment_total': 1} for n in range(first, first + count)]

    number, normal, full = 1, [], []
    while len(full) < 5 and number < 500_000:
        started = time.perf_counter()
        result = store.ingest_articles('a', 'alt.x', posts(number, 1500), range_start=number, range_end=number + 1499,
                                       group_low=1, group_high=10**7, limit_mb=64)
        (full if result['evicted'] else normal).append((time.perf_counter() - started) * 1000)
        number += 1500
    print(f'index save, 1,500 posts, room left: {statistics.median(normal):.0f} ms')
    print('index save, 64 MB limit reached:', ', '.join(f'{ms:,.0f} ms' for ms in full), flush=True)


def names():
    S._NAME_RESOLUTION_CACHE = {f'{i:064x}': {
        'filename': f'file-{i}.part01.rar', 'source': 'yEnc header', 'confidence': 'high', 'subject': 'x' * 90,
        'ts': time.time(), 'title_hint': '', 'metadata_source': '', 'metadata_names': [], 'archive_source': '',
        'archive_names': [], 'archive_checked_ts': 0.0, 'title_source': 'yEnc header', 'yenc_size': 1} for i in range(12000)}

    def save():
        started = time.perf_counter()
        S._store_name_resolution_entries([('k' * 64, {'filename': 'x.rar', 'ts': time.time()})])
        return (time.perf_counter() - started) * 1000

    print(f'save one found name, 12,000 known: {middle(save):.0f} ms', flush=True)


for name, run in (('decode', decode), ('pages', pages), ('loop', loop), ('index', index), ('names', names)):
    if name in WANT:
        run()
fx.finish(ROOT)
