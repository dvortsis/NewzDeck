#!/usr/bin/env python3
"""Exercise unmodified HTTP/NNTP handlers behind synthetic loopback fixtures."""

import http.client
import json
import os
import socketserver
import sys
import threading
import time
from pathlib import Path
from tempfile import TemporaryDirectory

from importlib.util import module_from_spec, spec_from_file_location


class Provider(socketserver.StreamRequestHandler):
    def handle(self):
        self.wfile.write(b'200 fixture ready\r\n')
        while raw := self.rfile.readline():
            command, _, value = raw.decode().strip().partition(' ')
            if command == 'GROUP':
                self.wfile.write(b'211 10000 501 10500 alt.fixture\r\n')
            elif command in {'OVER', 'XOVER'}:
                self.server.ranges.append(value)
                self.server.overview_started.set()
                if not self.server.release.wait(5):
                    return
                self.wfile.write(b'224 overview follows\r\n.\r\n')
            elif command == 'QUIT':
                self.wfile.write(b'205 bye\r\n')
                return
            else:
                self.wfile.write(b'500 unsupported fixture command\r\n')


def start(server):
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return thread


def request(port, path, body=None):
    connection = http.client.HTTPConnection('127.0.0.1', port, timeout=5)
    try:
        connection.request('GET' if body is None else 'POST', path,
                           None if body is None else json.dumps(body),
                           {'Content-Type': 'application/json'})
        response = connection.getresponse()
        result = json.loads(response.read())
        assert response.status == 200, result
        return result
    finally:
        connection.close()


def exercise(root):
    app_dir = Path(__file__).resolve().parents[2] / 'src/app'
    distribution = root / 'Portable layout Ω'
    distribution.mkdir()
    appdata = root / 'simulated-appdata'
    legacy = appdata / 'Usenet Browser'
    legacy.mkdir(parents=True)
    (legacy / 'fixture-marker.txt').write_text('synthetic', encoding='utf-8')
    os.environ.pop('NEWZDECK_USER_ROOT', None)
    os.environ.update(LOCALAPPDATA=str(appdata), NEWZDECK_SERVICE='0', NEWZDECK_DESKTOP='0',
                      NEWZDECK_DEFAULT_DOWNLOAD_DIR=str(root / 'simulated-profile' / 'Downloads' / 'NewzDeck'))
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(app_dir))
    spec = spec_from_file_location('server', app_dir / 'server.py')
    app = module_from_spec(spec)
    sys.modules[spec.name] = app
    original_dir = Path.cwd()
    os.chdir(distribution)
    try:
        spec.loader.exec_module(app)
    finally:
        os.chdir(original_dir)

    assert app.USER_ROOT == appdata / 'NewzDeck'
    assert (app.USER_ROOT / 'fixture-marker.txt').is_file() and not legacy.exists()
    assert app.DOWNLOAD_DIR.is_dir() and not app.DOWNLOAD_DIR.is_relative_to(distribution)
    assert app.CACHE_DIR.is_dir() and not app.CACHE_DIR.is_relative_to(distribution)
    app.DOWNLOAD_MANAGER = None  # No download work or provisioning in this probe.

    with socketserver.ThreadingTCPServer(('127.0.0.1', 0), Provider) as provider, \
            app.ThreadingHTTPServer(('127.0.0.1', 0), app.AppHandler) as httpd:
        provider.daemon_threads = True
        provider.ranges = []
        provider.overview_started = threading.Event()
        provider.release = threading.Event()
        start(provider)
        start(httpd)
        port = httpd.server_address[1]
        app.save_providers([{'id': 'fixture', 'host': '127.0.0.1', 'port': provider.server_address[1], 'ssl': False}])
        group_key = 'fixture::alt.fixture'
        try:
            assert request(port, '/api/settings')['group_states'] == {}
            oldest = {'group_states': {group_key: {'article_sort': 'oldest', 'updated_ts': 1}}}
            request(port, '/api/settings/save', oldest)
            stale = request(port, '/api/settings')['group_states']
            request(port, '/api/settings/save', {'group_states': {group_key: {'article_sort': 'newest', 'updated_ts': 2}}})
            request(port, '/api/settings/save', {'group_states': stale, 'thumbnail_size': 'small'})
            assert request(port, '/api/settings')['group_states'][group_key]['article_sort'] == 'oldest'
            app.SETTINGS_FILE.unlink()
            assert request(port, '/api/settings')['group_states'] == {}
            request(port, '/api/settings/save', {'group_states': stale})
            assert request(port, '/api/settings')['group_states'] == stale
            app.SETTINGS_FILE.write_text('{', encoding='utf-8')
            assert request(port, '/api/settings')['group_states'] == {}
            request(port, '/api/settings/save', {'group_states': stale})
            assert request(port, '/api/settings')['group_states'] == stale

            base = {'provider_id': 'fixture', 'group': 'alt.fixture'}
            request(port, '/api/browse/session', {**base, 'browse_session': 'tab-a'})
            cancel_a = app.browse_session_cancel_check('fixture', 'alt.fixture', 'tab-a')
            cancel_a()
            provider.release.set()
            data = request(port, '/api/articles', {**base, 'limit': 300, 'page': 1, 'sort': 'oldest'})
            assert (data['paging']['start'], data['paging']['end']) == (10201, 10500)
            assert provider.ranges == ['10171-10500'], provider.ranges

            provider.release.clear()
            provider.overview_started.clear()
            browser = http.client.HTTPConnection('127.0.0.1', port, timeout=5)
            browser.request('POST', '/api/articles', json.dumps({**base, 'limit': 300, 'page': 2, 'browse_session': 'tab-a'}))
            assert provider.overview_started.wait(3)
            started = time.perf_counter()
            browser.close()
            request(port, '/api/browse/session', {**base, 'browse_session': 'tab-b'})
            try:
                cancel_a()
            except app.BrowseSessionCancelled:
                pass
            else:
                raise AssertionError('Expected same-provider tab B to supersede tab A')
            time.sleep(0.25)
            cache_key = ('fixture', 'alt.fixture', 300, 2, False, False)
            assert cache_key not in app.ARTICLE_PAGE_CACHE
            provider.release.set()
            deadline = time.monotonic() + 3
            while cache_key not in app.ARTICLE_PAGE_CACHE and time.monotonic() < deadline:
                time.sleep(0.01)
            assert cache_key in app.ARTICLE_PAGE_CACHE, 'aborted HTTP request did not finish the provider read'
            print(json.dumps({
                'oldest_first_page_range': [data['paging']['start'], data['paging']['end']],
                'first_over_request': provider.ranges[0], 'stale_tab_overwrites_newer_sort': True,
                'deleted_settings_restored_by_stale_save': True, 'corrupt_settings_replaced_by_stale_save': True,
                'same_provider_tab_supersedes_existing_media_session': True,
                'provider_work_finished_after_client_abort_ms': round((time.perf_counter() - started) * 1000),
                'synthetic_appdata_cache_created': True, 'synthetic_home_download_dir_created': True,
                'synthetic_legacy_root_moved': True,
            }))
        finally:
            provider.release.set()
            httpd.shutdown()
            provider.shutdown()


if __name__ == '__main__':
    if sys.platform != 'win32':
        raise SystemExit('This probe exercises Windows storage defaults.')
    with TemporaryDirectory(prefix='newzdeck-baseline-') as directory:
        exercise(Path(directory))
