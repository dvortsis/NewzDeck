#!/usr/bin/env python3
"""Use the Newsgroups page hard for a long time and watch for growth.

Usage: soak-newsgroups.py [--minutes 120] [--out FILE.csv]

NewzDeck runs in its own process with a temporary profile and a fake provider,
so nothing reaches the internet or the real profile. The load follows the plan:
browse, automatic loading, previews, names, archives and search, with dropped connections every 10
minutes. One line per minute is saved.
"""
import argparse
import ctypes
import json
import os
import shutil
import statistics
import subprocess
import sys
import threading
import time
from ctypes import wintypes

import newsgroups_fixture as fx

GROWTH_LIMIT = 5.0  # percent, over the second half of the run
NAME_ARTICLES = 10 ** 9  # article numbers from here on are full-size articles with a name


def folder_size(folder):
    """Add up file sizes. NewzDeck may remove a file while this runs."""
    total = 0
    for base, _, names in os.walk(folder):
        for name in names:
            try:
                total += os.stat(os.path.join(base, name)).st_size
            except OSError:
                pass
    return total


def serve(record):
    """The NewzDeck side. Answers 'stats' lines with one line of JSON."""
    S, root = fx.load_server('nd-soak-')
    S.get_providers = lambda: [record]
    S._AccountCapacityLimiter._ceiling = staticmethod(lambda provider: provider['connections'])
    S.AppHandler._header_index_settings_values = lambda self: (True, 64)
    account = S._provider_account_key(record)
    for number in range(60):
        S.HEADER_INDEX.set_group_enabled(account, f'alt.soak{number}', True)
    # Start with full lists and all threads, as late in a long day.
    S._store_name_resolution_entries([(f'{n:064x}', {'filename': f'file{n}.jpg', 'subject': 'x' * 60, 'source': 'yEnc header', 'confidence': 'high',
                                                     'ts': time.time() - 9999, 'archive_names': [], 'metadata_names': []}) for n in range(12000)])
    for pool in (S.PREVIEW_EXECUTOR, S.THUMBNAIL_CHANNELS.workers):
        together = threading.Barrier(pool._max_workers + 1)
        for _ in range(pool._max_workers):
            pool.submit(together.wait)
        together.wait()
    httpd = S.ThreadingHTTPServer(('127.0.0.1', 0), S.AppHandler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    print(json.dumps({'port': httpd.server_port, 'pid': os.getpid(), 'root': str(root)}), flush=True)
    for line in sys.stdin:
        if line.strip() != 'stats':
            break
        disk = folder_size(S.CACHE_DIR)
        print(json.dumps({'python_blocks': sys.getallocatedblocks(), 'tokens': len(S._preview_tokens), 'channel_jobs': sum(len(c['jobs']) for c in S.THUMBNAIL_CHANNELS.channels.values()), 'names': len(S._NAME_RESOLUTION_CACHE), 'threads': threading.active_count(), 'connections': S.CONNECTION_BUDGET.in_use(record),
                          'pages_saved': len(S.ARTICLE_PAGE_CACHE), 'preview_disk_mb': round(disk / 1e6, 1),
                          'index_mb': round(S.HEADER_INDEX.disk_usage_bytes() / 1e6, 1)}), flush=True)
    httpd.shutdown()
    fx.finish(root)


class Counters(ctypes.Structure):
    _fields_ = [('cb', wintypes.DWORD), ('faults', wintypes.DWORD)] + [
        (name, ctypes.c_size_t) for name in ('peak_working', 'working', 'qpp', 'qp', 'qnp', 'qn', 'pagefile', 'peak_pagefile', 'private')]


def process_use(pid):
    """Return private memory in MB and the number of open handles."""
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    kernel.OpenProcess.restype = wintypes.HANDLE
    handle = kernel.OpenProcess(0x1000, False, pid)
    if not handle:
        raise OSError('NewzDeck is not running')
    try:
        memory, handles = Counters(), wintypes.DWORD()
        memory.cb = ctypes.sizeof(memory)
        read = kernel.K32GetProcessMemoryInfo
        read.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD]
        read(handle, ctypes.byref(memory), memory.cb)
        kernel.GetProcessHandleCount.argtypes = [wintypes.HANDLE, ctypes.c_void_p]
        kernel.GetProcessHandleCount(handle, ctypes.byref(handles))
        return round(memory.private / 1e6, 1), handles.value
    finally:
        kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        kernel.CloseHandle(handle)


PLAN = {'auto': (1, 0.05), 'page': (2, 0.5), 'preview': (2, 0.3), 'thumbnail': (2, 0.2), 'channel': (2, 0.2), 'names': (1, 1), 'counters': (1, 20), 'archive': (1, 1), 'search': (1, 30)}
CONNECTION_LIMIT = 20
MAX_PAGE_SECONDS = 10


def load_failures(success, errors, slow, peak):
    failures = [f"no successful {op}" for op in PLAN if success.get(op, 0) < 1]
    if sum(errors.values()) > sum(success.values()) * 0.01:
        failures.append("error budget exceeded (1% of successful operations)")
    if slow > MAX_PAGE_SECONDS:
        failures.append(f"slowest page {slow:.2f}s exceeded {MAX_PAGE_SECONDS}s")
    if peak > CONNECTION_LIMIT:
        failures.append(f"provider peak {peak} exceeded {CONNECTION_LIMIT}")
    return failures


class Load:
    """Everything a busy person would do, repeated with new posts each time."""

    def __init__(self, port):
        class Served:  # the client only needs a port
            server_port = port
        self.client = object.__new__(fx.Client)
        self.client.httpd, self.client.local, self.client.group = Served, threading.local(), ''
        self.stop, self.lock = threading.Event(), threading.Lock()
        self.number, self.done, self.errors, self.slow, self.detail = 0, {}, {}, 0.0, {}
        self.auto_group, self.auto_page = 0, 1

    def next(self):
        with self.lock:
            self.number += 1
            return self.number

    def post(self, path, body):
        return self.client.post(path, {'provider_id': 'p', **body})

    def segments(self, parts=1):
        number = self.next()
        return [{'article': number * 100 + n, 'message_id': f'<s{number}.{n}@x>', 'part': n, 'bytes': 60000} for n in range(1, parts + 1)]

    def page(self):
        number = self.next()
        return self.post('/api/articles', {'group': f'alt.soak{number // 40 % 60}', 'limit': 300, 'page': number % 400 + 1, 'smart_binaries': True,
                                           'progressive': number % 2 == 0, 'content_filter': ('all', 'images', 'videos')[number % 3]})

    def auto(self):
        """Automatic loading as the page does it: six pages per request, then the next six, up to the 50,000 pause."""
        with self.lock:
            if self.auto_page > 50_000 // 300:
                self.auto_group, self.auto_page = self.auto_group + 1, 1  # Continue: the next batch, in another group
            group, page = f'alt.soak{self.auto_group % 60}', self.auto_page
            self.auto_page += 6
        return self.post('/api/articles', {'group': group, 'limit': 300, 'page': page, 'auto_pages': 6, 'smart_binaries': True,
                                           'progressive': False, 'content_filter': 'all'})

    def preview(self, path='/api/preview/prepare'):
        return self.post(path, {'group': 'alt.soak', 'segments': self.segments(3), 'media': {'kind': 'image', 'filename': f'{self.next()}.jpg', 'extension': 'jpg'}})

    def thumbnail(self):
        return self.preview('/api/thumbnail/image')

    def channel(self):
        """Gallery thumbnails the way the page asks for them: a list, then one waiting request."""
        name = f'soaktab-{threading.get_ident()}'
        jobs = [{'id': f'j{self.next()}', 'request': {'group': 'alt.soak', 'provider_id': 'p', 'segments': self.segments(),
                                                       'media': {'kind': 'image', 'filename': f'{self.number}.jpg', 'extension': 'jpg'}}} for _ in range(8)]
        status, data = self.post('/api/thumbnail/channel', {'channel': name, 'start': jobs})
        wanted, got, until = {job['id'] for job in jobs}, [], time.monotonic() + 60
        while status == 200 and data.get('ok') and wanted and time.monotonic() < until:
            status, data = self.post('/api/thumbnail/channel', {'channel': name, 'open': sorted(wanted), 'got': got})
            got = [item['id'] for item in data.get('results', [])]
            bad = [item for item in data.get('results', []) if item['status'] != 200]
            if bad or data.get('lost'):
                return 599, bad or data
            wanted -= set(got)
        self.post('/api/thumbnail/channel', {'channel': name, 'start': [], 'got': got})
        return (200 if status == 200 and not wanted else 599), data

    def names(self):
        """Full-size articles, so name checks read whole articles and leave their connections for thumbnails."""
        items = []
        for _ in range(6):
            number = self.next()
            parts = [{'article': NAME_ARTICLES + number, 'message_id': f'<n{number}@x>', 'part': 1, 'bytes': 739000}]
            items.append({'client_key': parts[0]['message_id'], 'subject': 'x', 'segments': parts, **{k: parts[0][k] for k in ('article', 'message_id', 'bytes')}})
        return self.post('/api/articles/resolve-names', {'group': 'alt.soak', 'items': items})

    def counters(self):
        return self.post('/api/groups/status', {'groups': [f'alt.soak{n}' for n in range(20)]})

    def archive(self):
        part = self.segments()[0]
        # A new visit now and then, as when a person switches groups.
        session = f'soaksoaksoak.{self.number // 500 + 1}'
        self.post('/api/browse/session', {'group': 'alt.soak', 'browse_session': session})
        return self.post('/api/articles/archive-contents', {'group': 'alt.soak', 'article': part['article'], 'message_id': part['message_id'],
                                                            'segment_total': 1, 'background': True, 'browse_session': session})

    def search(self):
        status, data = self.post('/api/group-search/start', {'group': f'alt.soak{self.next() % 60}', 'query': 'IMG_0001', 'filters': {}})
        if status != 200:
            return status, data
        job = data['search']['id']
        while not self.stop.is_set():
            status, data = self.post('/api/group-search/status', {'id': job})
            if status != 200 or data['search']['status'] not in ('queued', 'scanning'):
                break
            time.sleep(0.5)
        self.post('/api/group-search/cancel', {'id': job})
        if status != 200:
            return status, data
        return (200 if data.get('search', {}).get('status') == 'completed' else 599), data

    def run(self, name, pause):
        while not self.stop.wait(pause):
            started = time.perf_counter()
            try:
                status, data = getattr(self, name)()
            except Exception as exc:
                self.client.local.__dict__.clear()
                status, data = 0, f'{type(exc).__name__}: {exc}'
            took = time.perf_counter() - started
            with self.lock:
                if self.stop.is_set():
                    return
                if status == 200:
                    self.done[name] = self.done.get(name, 0) + 1
                if name == 'page':
                    self.slow = max(self.slow, took)
                # A busy or broken connection is expected now and then. The page asks again.
                if status != 200:
                    key = f'{name} {status}'
                    self.errors[key] = self.errors.get(key, 0) + 1
                    self.detail.setdefault(key, str(data)[:300])

    def start(self):
        for name, (count, pause) in PLAN.items():
            for _ in range(count):
                threading.Thread(target=self.run, args=(name, pause), daemon=True).start()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--minutes', type=float, default=120)
    parser.add_argument('--out', default='')
    parser.add_argument('--serve', default='')
    options = parser.parse_args()
    if options.serve:
        return serve(json.loads(options.serve))
    parts = [fx.yenc(fx.seeded_bytes(60000, seed)) for seed in range(8)]
    named = fx.wire(fx.yenc(fx.seeded_bytes(700_000, 99), name='found.jpg'))

    def body(target):
        if target.startswith('<n') or (target.isdigit() and int(target) >= NAME_ARTICLES):
            return named
        return parts[hash(target) % len(parts)]
    provider = fx.FakeProvider(delay=0.01, high=120_000, body=body)
    child = subprocess.Popen([sys.executable, '-B', __file__, '--serve', json.dumps(provider.record(connections=CONNECTION_LIMIT))],
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    hello = json.loads(child.stdout.readline())
    load = Load(hello['port'])
    load.start()
    rows, started, drops = [], time.monotonic(), 0
    slowest_page = 0.0
    out = open(options.out, 'w', encoding='utf8') if options.out else None
    try:
        while time.monotonic() - started < options.minutes * 60:
            time.sleep(min(60, options.minutes * 60 / 8))
            minute = (time.monotonic() - started) / 60
            if int(minute // 10) > drops:
                drops = int(minute // 10)
                provider.drop_all()
            with load.lock:
                errors, slow, load.slow = dict(load.errors), load.slow, 0.0
                slowest_page = max(slowest_page, slow)
                total = sum(load.done.values()) + sum(errors.values())
            memory, handles = process_use(hello['pid'])
            child.stdin.write('stats\n')
            child.stdin.flush()
            row = {'minute': round(minute, 1), 'memory_mb': memory, 'handles': handles, **json.loads(child.stdout.readline()),
                   'provider_connections': len(provider.open), 'requests': total, 'slowest_page_s': round(slow, 2), 'errors': sum(errors.values())}
            provider.log.clear()
            rows.append(row)
            print(json.dumps(row), flush=True)
            if out:
                out.write(','.join(map(str, row if len(rows) == 1 else row.values())) + '\n')
                if len(rows) == 1:
                    out.write(','.join(map(str, row.values())) + '\n')
                out.flush()
    finally:
        load.stop.set()
        child.stdin.close()
        try:
            child.wait(300)  # removing the temporary profile takes a while
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait()
        # Work that was still running may have written files while the child cleaned up.
        shutil.rmtree(hello['root'], ignore_errors=True)
    with load.lock:
        failures = load_failures(load.done, load.errors, max(slowest_page, load.slow), provider.peak)
    for reason in failures:
        print('FAIL', reason)
    settled = rows[len(rows) // 2:]
    third = max(1, len(settled) // 3)
    failed = bool(failures) or not settled
    for name in ('memory_mb', 'handles', 'threads') if settled else ():
        early = statistics.median(row[name] for row in settled[:third])
        late = statistics.median(row[name] for row in settled[-third:])
        growth = (late - early) / early * 100
        failed |= growth > GROWTH_LIMIT
        print(f'{name}: {early:g} -> {late:g} ({growth:+.1f}%)')
    print('most provider connections:', provider.peak, 'of 20. Refused:', provider.refused)
    print('done:', load.done)
    print('errors:', load.errors)
    for key, text in load.detail.items():
        print('  first', key, text)
    print('FAIL' if failed else 'PASS')
    return int(failed)


if __name__ == '__main__':
    sys.exit(main())
