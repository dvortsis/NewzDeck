#!/usr/bin/env python3
"""Exercise browse ownership, paging and settings against loopback HTTP and NNTP."""

import http.client
import json
import os
import select
import socket
import socketserver
import struct
import sys
import threading
import time
import zlib
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import Mock, patch as mock_patch


class Provider(socketserver.StreamRequestHandler):
    def handle(self):
        self.wfile.write(b'200 fixture ready\r\n')
        group = ''
        while line := self.rfile.readline():
            command, _, argument = line.decode().strip().partition(' ')
            if command == 'CAPABILITIES':
                self.wfile.write(b'101 capabilities follow\r\nVERSION 2\r\nXZVER\r\n.\r\n')
            elif command == 'GROUP':
                group = argument
                self.wfile.write(f'211 10000 501 10500 {group}\r\n'.encode())
            elif command == 'STAT':
                self.server.commands.append((command, group, argument))
                replies = {'<primary@fixture.invalid>': b'223 0 present\r\n',
                           '<temporary@fixture.invalid>': b'400 temporary failure\r\n'}
                offset = getattr(self.server, 'nearby_offset', None)
                if group == 'alt.archive-nearby' and offset is not None:
                    article = 799 + offset if offset else 0
                    replies['<799@fixture.invalid>'] = f'223 {article} <799@fixture.invalid>\r\n'.encode()
                self.wfile.write(replies.get(argument, b'430 no such article\r\n'))
            elif command in {'OVER', 'XZVER', 'BODY'}:
                self.server.commands.append((command, group, argument))
                hold = self.server.holds.get((group, argument))
                if hold:
                    started, closed, release = hold
                    started.set()
                    while not release.wait(0.005):
                        readable, _, _ = select.select([self.connection], [], [], 0)
                        if readable and not self.connection.recv(1, socket.MSG_PEEK):
                            closed.set()
                            return
                if command == 'BODY':
                    if argument == '<title-note@fixture.invalid>':
                        self.wfile.write(b'222 body follows\r\nTitle: Fixture Album\r\n.\r\n')
                        continue
                    if argument == '<metadata@fixture.invalid>':
                        self.wfile.write(b'222 body follows\r\nPoster Collection.pdf 12345678\r\n.\r\n')
                        continue
                    if argument == '<single-archive@fixture.invalid>' and getattr(self.server, 'single_zip_bytes', None):
                        raw_zip = self.server.single_zip_bytes
                        encoded = bytearray()
                        for byte in raw_zip:
                            b = (byte + 42) % 256
                            if b in (0, 10, 13, 61):
                                encoded.extend((61, (b + 64) % 256))
                            else:
                                encoded.append(b)
                        escaped = b'\r\n'.join((b'.' + line if line.startswith(b'.') else line)
                                              for line in [bytes(encoded[i:i + 128]) for i in range(0, len(encoded), 128)])
                        self.wfile.write(
                            f'222 0 body follows\r\n=ybegin line=128 size={len(raw_zip)} name=tiny.zip\r\n'.encode()
                            + escaped + f'\r\n=yend size={len(raw_zip)}\r\n.\r\n'.encode()
                        )
                        continue
                    if argument == '<archive@fixture.invalid>':
                        filename = b'Fixture poster.jpg'
                        header = bytearray(30)
                        header[:4] = b'PK\x03\x04'
                        struct.pack_into('<H', header, 26, len(filename))
                        encoded = bytes((byte + 42) % 256 for byte in header + filename)
                        try:
                            self.wfile.write(
                                b'222 0 body follows\r\n=ybegin part=1 total=2 line=128 size=200000 name=fixture.zip\r\n'
                                b'=ypart begin=1 end=100000\r\n' + encoded + b'\r\n'
                                + (b'X' * 128 + b'\r\n') * 600)
                        except ConnectionError:
                            pass
                        return
                    self.wfile.write(b'430 no such article\r\n')
                    continue
                if group == 'alt.sparse':
                    self.wfile.write(b'423 no articles in range\r\n')
                    continue
                lower, upper = map(int, argument.split('-'))
                if group == 'alt.archive':
                    if lower == upper == 804:
                        self.wfile.write(b'224 overview follows\r\n804\t"tiny.nfo"\tFixture\t15 Nov 2026 12:00:00 +0000\t<title-note@fixture.invalid>\t\t350\t1\r\n.\r\n')
                        continue
                    if lower == 803 and upper == 803:
                        self.wfile.write(b'224 overview follows\r\n803\t"tiny.sfv"\tFixture\t15 Nov 2026 12:00:00 +0000\t<metadata@fixture.invalid>\t\t450\t1\r\n.\r\n')
                        continue
                    if lower == 802 and upper == 802 and getattr(self.server, 'single_zip_bytes', None):
                        sz = len(self.server.single_zip_bytes)
                        self.wfile.write(f'224 overview follows\r\n802\t"tiny.zip" yEnc (1/1)\tFixture\t15 Nov 2026 12:00:00 +0000\t<single-archive@fixture.invalid>\t\t{sz + 80}\t10\r\n.\r\n'.encode())
                        continue
                    self.wfile.write(b'224 overview follows\r\n'
                                     b'800\t"fixture.zip" yEnc (1/2)\tFixture\t15 Nov 2026 12:00:00 +0000\t'
                                     b'<archive@fixture.invalid>\t\t101000\t800\r\n.\r\n')
                    continue
                rows = []
                for number, subject in ((520, 'old.jpg'), (799, 'cross.jpg (1/2)'),
                                        (801, 'cross.jpg (2/2)'), (10499, 'new.jpg')):
                    ordinal = number + (getattr(self.server, 'nearby_offset', 0) if group == 'alt.archive-nearby' else 0)
                    if lower <= ordinal <= upper:
                        name, _, part = subject.partition(' ')
                        if group == 'alt.archive-nearby':
                            name = name.removesuffix('.jpg') + '.part01.rar'
                        rows.append(f'{ordinal}\t"{name}" yEnc {part or "(1/1)"}\tFixture <f@fixture.invalid>'
                                    f'\tSun, 15 Nov 2026 12:00:00 +0000\t<{number}@fixture.invalid>\t\t500000\t1\r\n')
                data = ''.join(rows).encode()
                if command == 'XZVER':
                    if group in {'alt.binary-compression', 'alt.bad-binary-compression'}:
                        terminator = b'.\r\n' if group == 'alt.binary-compression' else b''
                        payload = zlib.compress(data + terminator)
                        self.wfile.write(b'224 compressed data follows\r\n' + payload[:1])
                        self.wfile.write(payload[1:])
                        continue
                    payload = zlib.compress(data) if group != 'alt.bad-compression' else b'malformed'
                    encoded = bytearray()
                    for value in payload:
                        value = (value + 42) % 256
                        if value in {0, 9, 10, 13, 32, 46, 61}:
                            encoded.extend((61, (value + 64) % 256))
                        else:
                            encoded.append(value)
                    self.wfile.write(b'224 compressed data follows\r\n=ybegin line=128 size=-1\r\n'
                                     + encoded + b'\r\n=yend\r\n.\r\n')
                else:
                    self.wfile.write(b'224 overview follows\r\n' + data + b'.\r\n')
            elif command == 'QUIT':
                return
            elif command == 'AUTHINFO':
                sub, _, val = argument.partition(' ')
                if sub == 'USER':
                    self.wfile.write(b'381 password required\r\n')
                elif sub == 'PASS':
                    self.wfile.write(b'502 auth rejected\r\n' if val == 'wrong' else b'281 auth ok\r\n')
                else:
                    self.wfile.write(b'500 unsupported authinfo\r\n')
            else:
                self.wfile.write(b'500 unsupported fixture command\r\n')


def open_request(port, path, payload):
    connection = http.client.HTTPConnection('127.0.0.1', port, timeout=6)
    connection.request('GET' if payload is None else 'POST', path,
                       None if payload is None else json.dumps(payload),
                       {'Content-Type': 'application/json'})
    return connection


def request(port, path, payload=None, status=200):
    with closing(open_request(port, path, payload)) as connection:
        response = connection.getresponse()
        result = json.loads(response.read())
        assert response.status == status, (path, result)
        return result


def check_photo_nzb_gallery(port):
    def file_entry(number, extension='jpg', group='alt.fixture', total=1):
        return (f'<file subject="&quot;photo-{number}.{extension}&quot; yEnc (1/{total})" date="1764547200">'
                f'<groups><group>{group}</group></groups><segments>'
                f'<segment number="1" bytes="90000">photo-{number}@fixture.invalid</segment>'
                '</segments></file>')

    def upload(entries):
        raw = ('<nzb>' + ''.join(entries) + '</nzb>').encode()
        with closing(http.client.HTTPConnection('127.0.0.1', port, timeout=6)) as connection:
            connection.request('POST', '/api/nzb/inspect', raw, {'X-Provider-ID': 'fixture', 'X-Filename': 'photos.nzb'})
            response = connection.getresponse()
            result = json.loads(response.read())
            assert response.status == 200, result
            return result['token']

    first = upload(file_entry(n) for n in range(2000))
    second = upload([*(file_entry(n) for n in range(1999, 2500)), file_entry(2500, extension='rar'),
                     file_entry(2501, group='alt.other'), file_entry(2502, total=2)])
    result = request(port, '/api/nzb/image-gallery', {'provider_id': 'fixture', 'group': 'alt.fixture', 'tokens': [first, second]})
    job = result['search']
    assert job['source'] == 'nzb' and job['status'] == 'completed' and job['match_posts'] == 2500
    collected = []
    for page, expected in [(1, 2000), (2, 500)]:
        result = request(port, '/api/group-search/results', {'id': job['id'], 'page': page, 'page_size': 2000})
        assert result['paging']['result_count'] == 2500 and len(result['articles']) == expected
        assert all(a['group'] == 'alt.fixture' and a['complete'] and a['media']['kind'] == 'image' for a in result['articles'])
        assert all(a['segments'][0]['message_id'] and a['segments'][0]['article'] is None for a in result['articles'])
        collected.extend(a['message_id'] for a in result['articles'])
    assert len(set(collected)) == 2500


def check_archive_recovery_review(app, port, provider):
    def nzb_entry(subject, parts, group='alt.fixture'):
        segments = ''.join(f'<segment number="{ordinal}" bytes="3000">{message_id}@fixture.invalid</segment>'
                           for ordinal, message_id in parts)
        return (f'<file subject="&quot;{subject}&quot;"><groups><group>{group}</group></groups>'
                f'<segments>{segments}</segments></file>')

    valid = [(1, 'archive-a'), (2, 'archive-b'), (3, 'archive-c')]
    raw = ('<nzb><head><meta type="title">Fixture release</meta></head>'
           + nzb_entry('renamed.part01.rar', valid)
           + nzb_entry('similar.part01.rar', [(1, 'similar-a'), (2, 'similar-b'), (3, 'similar-c')])
           + nzb_entry('conflict.part01.rar', [(1, 'archive-a'), (2, 'conflict-b'), (3, 'conflict-c')])
           + nzb_entry('other-group.part01.rar', valid, 'alt.other') + '</nzb>').encode()
    with closing(http.client.HTTPConnection('127.0.0.1', port, timeout=6)) as connection:
        connection.request('POST', '/api/nzb/inspect', raw,
                           {'X-Provider-ID': 'fixture', 'X-Filename': 'candidate.nzb'})
        response = connection.getresponse()
        manifest = json.loads(response.read())
        assert response.status == 200

    scope = {'provider_id': 'fixture', 'group': 'alt.fixture', 'browse_session': 'archive-recovery.1'}
    request(port, '/api/browse/session', scope)
    evidence = [{ 'total': 3, 'segments': [
        {'part': 1, 'message_id': '<archive-a@fixture.invalid>'},
        {'part': 3, 'message_id': '<archive-c@fixture.invalid>'},
    ] }]
    compare = {**scope, 'token': manifest['token'], 'volumes': evidence}
    before = len(provider.commands)
    competing = app.parse_nzb_bytes(('<nzb>' + nzb_entry('a.rar', valid) + nzb_entry('b.rar', valid) + '</nzb>').encode())
    assert app._archive_recovery_matches(competing['files'], evidence, scope['group']) == []
    manager = Mock()
    manager.add_nzb_selection.return_value = {'ok': True, 'added': [{'id': 'receipt'}]}
    with mock_patch.object(app, 'DOWNLOAD_MANAGER', manager):
        review = request(port, '/api/articles/archive-recovery/review', compare)
        assert review['release_title'] == 'Fixture release'
        assert review['matches'] == [{'index': 0, 'volume': 0, 'known': 2, 'additional': 1}]
        manager.add_nzb_selection.assert_not_called()
        selection = {'review': review['review'], 'selected': [0]}
        request(port, '/api/articles/archive-recovery/queue', {**selection, 'selected': [1]}, status=400)
        with mock_patch.object(app, '_archive_recovery_provider_revision', return_value='changed'):
            request(port, '/api/articles/archive-recovery/queue', selection, status=409)
        manager.add_nzb_selection.assert_not_called()
        first = request(port, '/api/articles/archive-recovery/queue', selection)
        assert request(port, '/api/articles/archive-recovery/queue', selection) == first
        manager.add_nzb_selection.assert_called_once()
        args = manager.add_nzb_selection.call_args.args
        assert args[0] == 'fixture' and args[2] == [0] and args[1]['files'][0]['segments'][1]['message_id'] == '<archive-b@fixture.invalid>'
        fresh = request(port, '/api/articles/archive-recovery/review', compare)
        repeated = request(port, '/api/articles/archive-recovery/queue',
                           {**selection, 'review': fresh['review'], 'collection_name': 'Same files under a new name'})
        assert repeated == {**first, 'already_queued': True}
        manager.add_nzb_selection.assert_called_once()
        with mock_patch.object(app, '_archive_recovery_reviews', {}):
            assert request(port, '/api/articles/archive-recovery/queue', selection) == first
        stale = request(port, '/api/articles/archive-recovery/review', compare)
        request(port, '/api/browse/session', {**scope, 'browse_session': 'archive-recovery.2'})
        request(port, '/api/articles/archive-recovery/queue', {**selection, 'review': stale['review']}, status=422)
        manager.add_nzb_selection.assert_called_once()
    assert provider.commands[before:] == [], 'Reviewing a candidate NZB must not fetch content'


def check_archive_nearby_cross_provider(app, port):
    source = app.get_providers()
    scope = {'provider_id': 'fixture', 'group': 'alt.archive-nearby', 'browse_session': 'archive-cross-provider.1'}
    request(port, '/api/browse/session', scope)
    payload = {**scope, 'article': 799, 'segments': [{'part': 1, 'message_id': '<799@fixture.invalid>'}]}
    with socketserver.ThreadingTCPServer(('127.0.0.1', 0), Provider) as recovery:
        recovery.daemon_threads = True
        recovery.commands, recovery.holds, recovery.nearby_offset = [], {}, 2000
        thread = threading.Thread(target=recovery.serve_forever, daemon=True)
        thread.start()
        app.save_providers([*source, {'id': 'recovery', 'name': 'Backup fixture', 'host': '127.0.0.1',
                                      'port': recovery.server_address[1], 'ssl': False,
                                      'use_browsing': False, 'use_downloads': False, 'use_recovery': True}])
        try:
            result = request(port, '/api/articles/archive-nearby', payload)['checks']
            assert len(result) == 2 and result[1]['matches'] == result[0]['matches']
            assert result[1]['low'] == 2543 and result[1]['high'] == 3055
            assert recovery.commands == [('STAT', scope['group'], '<799@fixture.invalid>'),
                                         ('OVER', scope['group'], '2543-3055')]
            recovery.nearby_offset = 0
            recovery.commands.clear()
            fallback = request(port, '/api/articles/archive-nearby', payload)['checks']
            assert 'group-local number' in fallback[1]['reason']
            assert recovery.commands == [('STAT', scope['group'], '<799@fixture.invalid>')]
        finally:
            app.save_providers(source)
            recovery.shutdown()


def check_compressed_image_search(port, provider, app):
    for group, compressed in [('alt.compressed', True), ('alt.bad-compression', False),
                              ('alt.binary-compression', True), ('alt.bad-binary-compression', False)]:
        app._COMPRESSION_DISABLED.clear()
        app._PROVIDER_HEADER_CAPS.clear()
        search = request(port, '/api/group-search/start',
                         {'provider_id': 'fixture', 'group': group, 'filters': {'kind': 'images'}})['search']
        deadline = time.monotonic() + 4
        while search['status'] in {'queued', 'scanning'}:
            assert time.monotonic() < deadline, search
            time.sleep(0.025)
            search = request(port, '/api/group-search/status', {'id': search['id']})['search']
        assert search['status'] == 'completed' and search['scanned_headers'] == 10000, search
        assert bool(search['compressed_overview_requests']) is compressed, search
        commands = [command for command, name, _ in provider.commands if name == group]
        assert 'XZVER' in commands and ('OVER' not in commands) is compressed, commands
        results = request(port, '/api/group-search/results', {'id': search['id']})['articles']
        assert {a['media']['filename'] for a in results} == {'old.jpg', 'cross.jpg', 'new.jpg'}
        assert all(a['complete'] for a in results)


def check_settings(app, port):
    key, other = 'fixture::alt.fixture', 'secondary::alt.fixture'
    defaults = request(port, '/api/settings')
    assert defaults['easynews_web_enabled'] is False
    request(port, '/api/app/open-easynews', {}, status=400)
    revision = defaults['settings_revision']
    assert defaults['desktop_private_browsing'] is True and defaults['desktop_browser'] == 'auto'

    for row in (["fixture/first", "album"], ["fixture/second", ""]):
        request(port, '/api/settings/save', {'settings_revision': revision, 'browse_edit_patch': [row]})
    assert dict(request(port, '/api/settings')['browse_edits']) == {"fixture/first": "album", "fixture/second": ""}
    for filename in ("release.nfo", "release.txt"):
        hint = app._inspect_sidecar_bytes(b"Title: Example Release", filename)
        assert hint["title"] == "Example Release" and not hint["entries"]

    def patch(fields, *, rev=revision, group=key, reset=False, status=200):
        return request(port, '/api/settings/save', {
            'settings_revision': rev, 'group_state_patch': {'key': group, 'fields': fields, 'reset': reset},
        }, status=status)

    request(port, '/api/settings/save', {
        'favorites': ['alt.fixture'], 'group_seen_high': {key: 20},
        'group_read_states': {key: {'seen_through': 20}},
        'desktop_browser': 'firefox', 'desktop_private_browsing': False,
        'easynews_web_enabled': True,
        'groups_pane_width': 390, 'last_browse_provider': 'fixture',
    })
    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(patch, {'article_sort': 'oldest'})
        second = workers.submit(patch, {'article_limit': 500})
        first.result()
        second.result()
    patch({'article_sort': 'newest'}, status=409)
    patch({'content_filter': 'all'}, group=other)
    saved = request(port, '/api/settings')
    assert saved['easynews_web_enabled'] is True
    assert request(port, '/api/app/open-easynews', {}) == {'native': False}
    assert saved['desktop_browser'] == 'firefox' and saved['desktop_private_browsing'] is False
    assert saved['groups_pane_width'] == 390 and saved['last_browse_provider'] == 'fixture'
    assert saved['group_states'][key]['article_sort'] == 'oldest'
    assert saved['group_states'][key]['article_limit'] == 500
    reset = patch({}, rev=saved['settings_revision'], reset=True)
    assert set(reset['group_states']) == {other}
    assert reset['favorites'] == ['alt.fixture'] and reset['group_seen_high'][key] == 20
    assert reset['group_read_states'][key]['seen_through'] == 20
    patch({'thumbnail_size': 'large'}, rev=saved['settings_revision'], status=409)
    request(port, '/api/settings/save', {'group_states': saved['group_states']}, status=409)
    app.SETTINGS_FILE.unlink()
    patch({'article_sort': 'oldest'}, rev=reset['settings_revision'], status=409)
    assert not app.SETTINGS_FILE.exists()
    missing = request(port, '/api/settings')
    assert not missing['group_states']
    app.SETTINGS_FILE.write_text('{', encoding='utf-8')
    request(port, '/api/settings', status=409)
    patch({'article_sort': 'oldest'}, rev=missing['settings_revision'], status=409)
    assert app.SETTINGS_FILE.read_text(encoding='utf-8') == '{'
    app.SETTINGS_FILE.unlink()
    snapshot = request(port, '/api/settings')
    with app._SETTINGS_SAVE_WRITE_LOCK:
        app._invalidate_settings_snapshots()
    patch({'article_sort': 'oldest'}, rev=snapshot['settings_revision'], status=409)
    if sys.platform == 'win32':
        revision = request(port, '/api/settings')['settings_revision']
        real_replace = os.replace
        attempts = 0

        def transient_replace(source, destination):
            nonlocal attempts
            if destination == app.SETTINGS_FILE:
                attempts += 1
                if attempts == 1:
                    raise OSError(13, 'Test sharing violation', str(destination), 32)
            return real_replace(source, destination)

        with mock_patch.object(os, 'replace', side_effect=transient_replace):
            recovered = patch({'article_sort': 'oldest'}, rev=revision)
        assert attempts == 2 and recovered['group_states'][key]['article_sort'] == 'oldest'
        assert app.settings_save_reliability_snapshot()['recovered_after_retry'] >= 1


def check_browse(app, port, provider):
    base = {'provider_id': 'fixture', 'group': 'alt.fixture'}
    owner_a, owner_b = 'browser-a.1', 'browser-b.1'

    def register(token, *, group=base['group'], stop=False, status=200):
        return request(port, '/api/browse/session', {**base, 'group': group, 'browse_session': token, 'stop': stop}, status=status)

    def articles(token, **payload):
        return request(port, '/api/articles', {**base, 'browse_session': token, 'limit': 300, **payload})

    register(owner_a)
    register(owner_b)
    app.browse_session_cancel_check('fixture', base['group'], owner_a)()
    oldest = articles(owner_a, direction='oldest')
    newest = articles(owner_b, direction='newest')
    assert (oldest['paging']['start'], oldest['paging']['end']) == (501, 800)
    assert (newest['paging']['start'], newest['paging']['end']) == (10201, 10500)
    assert oldest['paging']['next_page'] == 2 and oldest['paging']['direction'] == 'oldest'
    assert provider.commands[:2] == [('OVER', base['group'], '501-830'), ('OVER', base['group'], '10171-10500')]
    page_two = articles(owner_a, page=2, direction='oldest', smart_binaries=True)
    assert page_two['paging']['start'] == 801 and page_two['paging']['next_page'] == 3
    cross = [row for row in page_two['articles'] if (row.get('media') or {}).get('filename') == 'cross.jpg']
    assert len(cross) == 1 and cross[0]['complete'], cross
    assert not any((row.get('media') or {}).get('filename') == 'cross.jpg' for row in oldest['articles'])
    first_paint = len(provider.commands)
    smart = articles(owner_a, direction='oldest', smart_binaries=True, progressive=True, limit=1000)
    assert smart['progressive_first_paint'] and provider.commands[first_paint][2].startswith('501-')
    assert smart['paging']['next_page'] == 2
    assert (smart['raw_header_count'], smart['header_positions']) == (3, 800)
    deadline = time.monotonic() + 3
    while (completed := articles(owner_a, direction='oldest', smart_binaries=True, progressive=True, limit=1000))['smart_binary_pending']:
        assert time.monotonic() < deadline, completed
        time.sleep(0.01)
    assert (completed['raw_header_count'], completed['header_positions']) == (3, 1100)

    oldest_video = {'direction': 'oldest', 'video_discovery': True, 'content_filter': 'videos',
                    'progressive': True, 'header_budget': 950}
    deadline = time.monotonic() + 3
    while (discovery := articles(owner_a, **oldest_video))['smart_binary_pending']:
        assert time.monotonic() < deadline, discovery
        time.sleep(0.01)
    assert discovery['paging']['scanned_page_end'] == 3 and discovery['paging']['next_page'] == 4
    assert discovery['header_positions'] == 950 and discovery['paging']['direction'] == 'oldest'

    register('browser-sparse.1', group='alt.sparse')
    empty = articles('browser-sparse.1', group='alt.sparse', direction='oldest')
    assert empty['articles'] == [] and empty['paging']['next_page'] == 2
    assert (empty['raw_header_count'], empty['header_positions']) == (0, 330)

    def hold_range(group, value):
        hold = tuple(threading.Event() for _ in range(3))
        provider.holds[(group, value)] = hold
        return hold

    def blocked_over(token, action, group):
        started, closed, release = hold_range(group, '501-830')
        with closing(open_request(port, '/api/articles', {
            **base, 'group': group, 'browse_session': token, 'direction': 'oldest', 'limit': 300,
        })) as browser:
            assert started.wait(2), provider.commands
            before = time.perf_counter()
            action(browser)
            assert closed.wait(0.25), f'{group} socket was not closed within 250 ms'
            elapsed = (time.perf_counter() - before) * 1000
            release.set()
            if browser.sock is not None:
                response = browser.getresponse()
                assert response.status == 422 and json.loads(response.read())['error_code'] == 'browse_cancelled'
        with app.ARTICLE_PAGE_CACHE_LOCK:
            assert not any(key[1] == group for key in app.ARTICLE_PAGE_CACHE)
        return round(elapsed, 1)

    register('browser-a.2', group='alt.stop')
    explicit = blocked_over('browser-a.2', lambda _: register('browser-a.2', group='alt.stop', stop=True), 'alt.stop')
    register('browser-a.2', group='alt.stop', status=422)
    register('browser-a.3', group='alt.supersede')
    supersede = blocked_over('browser-a.3', lambda _: register('browser-a.4'), 'alt.supersede')
    register('browser-a.3', group='alt.supersede', status=422)
    register('browser-a.5', group='alt.disconnect')
    disconnect = blocked_over('browser-a.5', lambda conn: conn.close(), 'alt.disconnect')

    register('browser-a.6', group='alt.background')
    started, closed, release = hold_range('alt.background', '831-1130')
    video = articles('browser-a.6', group='alt.background', direction='oldest', video_discovery=True,
                     content_filter='videos', progressive=True, header_budget=900)
    assert video['smart_binary_pending'] and started.wait(2), provider.commands
    before = time.perf_counter()
    register('browser-a.7')
    assert closed.wait(0.25), 'Progressive video scan survived supersession'
    background = round((time.perf_counter() - before) * 1000, 1)
    release.set()
    with app.ARTICLE_PAGE_CACHE_LOCK:
        owned = [entry['payload'] for key, entry in app.ARTICLE_PAGE_CACHE.items() if key[1] == 'alt.background']
    assert owned and all(payload['smart_binary_pending'] for payload in owned), owned

    def blocked_body(token, group, route, payload):
        register(token, group=group)
        started, closed, release = hold_range(group, '520')
        with closing(open_request(port, route, {**base, 'group': group, 'browse_session': token, **payload})) as browser:
            assert started.wait(2), provider.commands
            before = time.perf_counter()
            register(token, group=group, stop=True)
            assert closed.wait(0.25), f'{route} BODY survived Stop'
            elapsed = round((time.perf_counter() - before) * 1000, 1)
            release.set()
            response = browser.getresponse()
            assert response.status == 422 and json.loads(response.read())['error_code'] == 'browse_cancelled'
        return elapsed

    preview = blocked_body('browser-a.8', 'alt.preview', '/api/preview/prepare', {
        'media': {'kind': 'image', 'filename': 'fixture.jpg'}, 'segments': [{'article': 520, 'part': 1, 'bytes': 500000}],
    })
    names = blocked_body('browser-a.9', 'alt.names', '/api/articles/resolve-names', {
        'items': [{'client_key': 'name', 'article': 520}],
    })
    assert not any(app.CACHE_DIR.glob('*.jpg'))
    assert articles(owner_b, direction='newest', refresh=True)['articles'] == newest['articles']
    print(json.dumps({'stop_ms': explicit, 'supersede_ms': supersede, 'disconnect_ms': disconnect,
                      'background_supersede_ms': background, 'preview_stop_ms': preview, 'name_probe_stop_ms': names}))


def check_tab_revisions_and_thumbnail_identity(app, port):
    initial = request(port, '/api/settings')
    tab = {'id': 'fixture-tab', 'provider_id': 'fixture', 'group': 'alt.fixture'}
    opened = request(port, '/api/settings/save', {'browser_tabs_revision': initial['browser_tabs_revision'],
                     'browser_tabs': [tab], 'active_browser_tab': tab['id']})
    request(port, '/api/settings/save', {'browser_tabs_revision': opened['browser_tabs_revision'],
            'browser_tabs': [], 'active_browser_tab': ''})
    request(port, '/api/settings/save', {'browser_tabs_revision': opened['browser_tabs_revision'],
            'browser_tabs': [tab], 'active_browser_tab': tab['id']}, status=409)
    assert not request(port, '/api/settings')['browser_tabs']

    provider = {'id': 'fixture'}
    media = {'filename': 'fixture.jpg', 'kind': 'image', 'bytes': 1200}
    segments = [{'message_id': f'<{n}@example.invalid>', 'part': n} for n in range(1, 4)]
    token = app.thumbnail_cache_token(provider, 'alt.fixture', segments, media)
    changed = [segments[0], {**segments[1], 'message_id': '<replacement@example.invalid>'}, segments[2]]
    assert app.thumbnail_cache_token(provider, 'alt.fixture', changed, media) != token
    assert app.thumbnail_cache_token(provider, 'alt.fixture', segments, media) == token


def main(root):
    os.environ.update(NEWZDECK_USER_ROOT=str(root / 'storage'), NEWZDECK_SERVICE='0', NEWZDECK_DESKTOP='0',
                      NEWZDECK_DEFAULT_DOWNLOAD_DIR=str(root / 'downloads'), LOCALAPPDATA=str(root / 'appdata'))
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'src/app'))
    import server as app

    app.DOWNLOAD_MANAGER = None
    check_speculative_preview_admission(app)
    check_browser_handoff_state(app)
    with socketserver.ThreadingTCPServer(('127.0.0.1', 0), Provider) as provider, \
            app.ThreadingHTTPServer(('127.0.0.1', 0), app.AppHandler) as httpd:
        provider.daemon_threads = True
        provider.commands, provider.holds = [], {}
        for listener in (provider, httpd):
            threading.Thread(target=listener.serve_forever, daemon=True).start()
        app.save_providers([{'id': 'fixture', 'host': '127.0.0.1', 'port': provider.server_address[1], 'ssl': False}])
        try:
            with mock_patch.object(app, 'diagnostics_snapshot', side_effect=RuntimeError('Fixture collection failure')):
                for route in ('/api/diagnostics', '/api/diagnostics/report'):
                    error = request(httpd.server_address[1], route, status=500)
                    assert 'diagnostics.log' in error['error']
            events = [entry for entry in app.DIAGNOSTICS.snapshot()['events'] if entry['area'] == 'diagnostics']
            assert {entry['details']['path'] for entry in events} == {'/api/diagnostics', '/api/diagnostics/report'}
            assert all(entry['details']['error'] == 'Fixture collection failure' for entry in events)
            assert request(httpd.server_address[1], '/api/diagnostics/ping')['ok']
            check_photo_nzb_gallery(httpd.server_address[1])
            assert not provider.commands, 'Photo NZB indexing must not fetch article bodies or queue downloads'
            check_settings(app, httpd.server_address[1])
            check_tab_revisions_and_thumbnail_identity(app, httpd.server_address[1])
            check_browse(app, httpd.server_address[1], provider)
            check_compressed_image_search(httpd.server_address[1], provider, app)
            api_port = httpd.server_address[1]
            scope = {'provider_id': 'fixture', 'group': 'alt.fixture', 'browse_session': 'archive-review.1'}
            request(api_port, '/api/browse/session', scope)
            since = len(provider.commands)
            result = request(api_port, '/api/articles/archive-availability', {**scope, 'message_ids': [
                'primary@fixture.invalid', 'missing@fixture.invalid', 'temporary@fixture.invalid',
            ]})
            assert [part['checks'][0]['status'] for part in result['parts']] == ['found', 'absent', 'failed']
            assert [command for command, _, _ in provider.commands[since:]] == ['STAT', 'STAT', 'STAT']
            since = len(provider.commands)
            inspection = request(api_port, '/api/articles/archive-contents', {
                **scope, 'article': 799, 'message_id': '<different@fixture.invalid>', 'segment_total': 2,
            })
            assert inspection['names'] == []
            assert provider.commands[since:] == [('OVER', 'alt.fixture', '799-799')]
            nearby_scope = {**scope, 'group': 'alt.archive-nearby', 'browse_session': 'archive-nearby.1'}
            request(api_port, '/api/browse/session', nearby_scope)
            since = len(provider.commands)
            nearby = request(api_port, '/api/articles/archive-nearby', {
                **nearby_scope, 'article': 799, 'segments': [{'part': 1, 'message_id': '<799@fixture.invalid>'}],
            })['checks'][0]
            assert nearby['matches'] == [{'part': 2, 'message_id': '<801@fixture.invalid>'}]
            assert nearby['range_complete'] and nearby['low'] == 543 and nearby['high'] == 1055
            assert provider.commands[since:] == [('OVER', 'alt.archive-nearby', '543-1055')]
            unverified = request(api_port, '/api/articles/archive-nearby', {
                **nearby_scope, 'article': 799, 'segments': [{'part': 1, 'message_id': '<different@fixture.invalid>'}],
            })['checks'][0]
            assert not unverified['matches']
            archive_scope = {**scope, 'group': 'alt.archive', 'browse_session': 'archive-sample.1'}
            request(api_port, '/api/browse/session', archive_scope)
            since = len(provider.commands)
            sample = request(api_port, '/api/articles/archive-contents', {
                **archive_scope, 'article': 800, 'message_id': 'archive@fixture.invalid',
            })
            assert sample['names'] == ['Fixture poster.jpg'], sample
            assert provider.commands[since:] == [('OVER', 'alt.archive', '800-800'),
                                                ('BODY', 'alt.archive', '<archive@fixture.invalid>')]
            assert request(api_port, '/api/providers/reconnect', scope)['ok']
            check_sprint1_reconnect_capacity_cache(app, api_port, provider)
            check_archive_recovery_review(app, api_port, provider)
            check_archive_nearby_cross_provider(app, api_port)
            check_sprint3_archive_recovery_and_parsers(app, api_port, provider)
        finally:
            for _, _, release in provider.holds.values():
                release.set()
            httpd.shutdown()
            provider.shutdown()
    print('PASS: settings revisions, directional paging, multipart overlap and cancelled NNTP sockets')


def check_speculative_preview_admission(app):
    from sab_engine import SabDownloadManager

    engine = SabDownloadManager.__new__(SabDownloadManager)
    engine._queue_sample_lock = threading.Lock()
    engine._queue_sample_pair = ({'queue': {'slots': []}}, {})
    engine._queue_sample_ts = time.time() - 5
    assert not engine.allows_speculative_connections()
    engine._queue_sample_ts = time.time()
    engine._queue_sample_pair = ({'queue': {'slots': [{'nzo_id': 'active'}]}}, {})
    assert not engine.allows_speculative_connections()
    engine._queue_sample_pair = ({'queue': {'slots': []}}, {})
    assert engine.allows_speculative_connections()

    token = 'speculative-fixture.1'
    app.register_browse_session('fixture', 'alt.fixture', token)
    check = app.browse_session_cancel_check('fixture', 'alt.fixture', token)
    started, aborted = threading.Event(), threading.Event()
    client = Mock(abort=aborted.set)

    def background():
        with check.track(client):
            started.set()
            assert aborted.wait(3), 'Foreground work must cancel the speculative socket'
            check()

    permits = SimpleNamespace(allows_speculative_connections=lambda: False)
    with mock_patch.object(app, 'DOWNLOAD_MANAGER', permits):
        assert app.run_preview_task(background, speculative_cancel=check)['reason'] == 'preview-busy'
        assert not started.is_set()
        permits.allows_speculative_connections = lambda: True
        with ThreadPoolExecutor(max_workers=1) as callers:
            pending = callers.submit(app.run_preview_task, background, speculative_cancel=check)
            assert started.wait(3)
            assert app.run_preview_task(lambda: 'selected image') == 'selected image'
            try:
                pending.result(timeout=3)
            except app.BrowseSessionCancelled:
                pass
            else:
                raise AssertionError('Speculative job did not stop')
        app.browse_session_cancel_check('fixture', 'alt.fixture', token)()


def check_browser_handoff_state(app):
    token = 'e' * 64
    pending = {'token': token, 'status': 'starting', 'deadline': time.monotonic() + 5}
    with mock_patch.object(app, '_DESKTOP_WINDOW_HANDOFF', pending):
        assert not app._desktop_window_status(token, 'ready')['accepted']
        assert app._desktop_window_status('invalid', 'claim')['status'] == 'expired'
        assert app._desktop_window_status(token, 'claim')['accepted']
        assert not app._desktop_window_status(token, 'claim')['accepted']
        assert app._desktop_window_status(token, 'status')['status'] == 'opening'
        assert app._desktop_window_status(token, 'ready')['accepted']
        assert not app._desktop_window_status(token, 'failed')['accepted']
        pending['deadline'] = 0
        assert app._desktop_window_status(token, 'status')['status'] == 'expired'


def check_sprint1_reconnect_capacity_cache(app, port, provider):
    from sab_engine import SabDownloadManager

    # 1. Reconnect with distinct effective preview provider + alias retirement + verify_credentials
    original = app.get_providers()
    browse_prov = {
        'id': 'fixture', 'name': 'BrowseMain', 'host': '127.0.0.1',
        'port': provider.server_address[1], 'ssl': False, 'username': 'user-a',
        'use_browsing': True, 'use_previews': False, 'use_downloads': True, 'use_recovery': True,
    }
    alias_prov = {
        'id': 'fixture-alias', 'name': 'BrowseAlias', 'host': '127.0.0.1',
        'port': provider.server_address[1], 'ssl': False, 'username': 'user-a',
        'use_browsing': True, 'use_previews': False, 'use_downloads': False, 'use_recovery': False,
    }
    preview_prov = {
        'id': 'preview-box', 'name': 'PreviewBox', 'host': '127.0.0.1',
        'port': provider.server_address[1], 'ssl': False, 'username': 'user-b',
        'use_browsing': False, 'use_previews': True, 'use_downloads': False, 'use_recovery': False,
    }
    app.save_providers([browse_prov, alias_prov, preview_prov])
    try:
        # Warm a header pool holder for the alias and verify reconnecting 'fixture' retires both
        with app.BROWSE_HEADER_POOL.lease(alias_prov, 'alt.fixture'):
            pass
        assert any(k[0] == 'fixture-alias' for k in app.BROWSE_HEADER_POOL.pools)
        reconn = request(port, '/api/providers/reconnect', {
            'provider_id': 'fixture', 'group': 'alt.fixture', 'purpose': 'browsing',
        })
        assert reconn['ok'] and reconn['effective_preview_provider']['id'] == 'preview-box', reconn
        assert not any(k[0] in {'fixture', 'fixture-alias'} for k in app.BROWSE_HEADER_POOL.pools)

        # verify_credentials: true against an unreachable port must fail 422 without saving or syncing
        with socket.socket() as unused:
            unused.bind(('127.0.0.1', 0))
            closed_port = unused.getsockname()[1]
        sync_mock = Mock()
        with mock_patch.object(app, 'DOWNLOAD_MANAGER', sync_mock):
            bad = request(port, '/api/providers/save', {
                'id': 'fixture', 'name': 'BrowseMain', 'host': '127.0.0.1',
                'port': closed_port, 'ssl': False, 'username': 'user-a', 'password': 'fixture',
                'verify_credentials': True,
            }, status=422)
            assert bad.get('code'), bad
            sync_mock.request_sync.assert_not_called()
        persisted = [p for p in app.get_providers() if p['id'] == 'fixture'][0]
        assert persisted['port'] == provider.server_address[1]
    finally:
        app.save_providers(original)

    # 2. SabDownloadManager speculative guard + _AccountCapacityLimiter
    sab = SabDownloadManager.__new__(SabDownloadManager)
    sab._queue_sample_lock = threading.Lock()
    sab._queue_sample_ts = time.time()
    sab._queue_sample_pair = ({'queue': {'slots': [], 'status': 'Repairing', 'kbpersec': 0}}, {})
    assert not sab.allows_speculative_connections()
    sab._queue_sample_pair = ({'queue': {'slots': [], 'status': 'Idle', 'kbpersec': 500}}, {})
    assert not sab.allows_speculative_connections()
    sab._queue_sample_pair = ({'queue': {'slots': [], 'status': 'Idle', 'kbpersec': 0}}, {})
    sab.lock = threading.Lock()
    sab._tracked = lambda: {'t1': {'pending_submit': True, 'terminal_status': ''}}
    assert not sab.allows_speculative_connections()
    sab._tracked = lambda: {}
    assert sab.allows_speculative_connections()

    app.register_browse_session('fixture', 'alt.fixture', 'sprint1-cap.1')
    cap_check = app.browse_session_cancel_check('fixture', 'alt.fixture', 'sprint1-cap.1')
    one_conn = {'id': 'one', 'host': '127.0.0.1', 'port': 119, 'ssl': False, 'username': 'cap-user', 'connections': 1}
    permits = SimpleNamespace(allows_speculative_connections=lambda: True)
    with mock_patch.object(app, 'DOWNLOAD_MANAGER', permits):
        with app._ACCOUNT_CAPACITY.acquire(one_conn, speculative=False):
            deferred = app.run_preview_task(lambda: 'should-defer', speculative_cancel=cap_check, provider=one_conn, cancel_check=cap_check)
            assert deferred == {'deferred': True, 'reason': 'preview-busy'}, deferred
        app._ACCOUNT_CAPACITY.note_connection_limit(one_conn, seconds=2.0)
        try:
            deferred_backoff = app.run_preview_task(lambda: 'should-defer', speculative_cancel=cap_check, provider=one_conn, cancel_check=cap_check)
            assert deferred_backoff == {'deferred': True, 'reason': 'preview-busy'}, deferred_backoff
        finally:
            with app._ACCOUNT_CAPACITY._cond:
                app._ACCOUNT_CAPACITY._backoff_until.clear()

    # 3. Preview & thumbnail cache clear generation + _preview_tokens invalidation
    before_gen = request(port, '/api/health')['media_cache_generation']
    app.CACHE_DIR.mkdir(parents=True, exist_ok=True)
    dummy = app.CACHE_DIR / 'sprint1-dummy.jpg'
    dummy.write_bytes(b'abc')
    with app._preview_lock:
        app._preview_tokens['sprint1-token'] = {'path': str(dummy), 'mime': 'image/jpeg', 'filename': 'a.jpg', 'created': time.time()}
    cleared_preview = request(port, '/api/cache/preview/clear', {})
    assert cleared_preview['ok'] and cleared_preview['removed'] >= 1
    assert cleared_preview['cache_generation'] > before_gen
    with app._preview_lock:
        assert not app._preview_tokens
    cleared_thumb = request(port, '/api/cache/clear', {})
    assert cleared_thumb['ok'] and cleared_thumb['cache_generation'] > cleared_preview['cache_generation']
    assert request(port, '/api/health')['media_cache_generation'] == cleared_thumb['cache_generation']


def check_sprint3_archive_recovery_and_parsers(app, port, provider):
    import io
    import struct
    import zipfile
    from unittest.mock import Mock
    from sab_engine import SabDownloadManager

    def rar4_file_block(path_bytes: bytes, *, unp_size: int = 1234, pack_size: int = 4, flags: int = 0x8000):
        head_size = 32 + len(path_bytes)
        header = bytearray(head_size)
        struct.pack_into('<HBHHII', header, 0, 0, 0x74, flags, head_size, pack_size, unp_size)
        struct.pack_into('<I', header, 20, (2026 - 1980) << 25 | (11 << 21) | (15 << 16))
        struct.pack_into('<H', header, 26, len(path_bytes))
        header[32:] = path_bytes
        return bytes(header) + b'X' * pack_size

    def rar_vint(value: int) -> bytes:
        out = bytearray()
        while True:
            b = value & 0x7F
            value >>= 7
            if value:
                out.append(b | 0x80)
            else:
                out.append(b)
                break
        return bytes(out)

    def rar5_block(header_type: int, header_flags: int, body: bytes, *, extra: bytes = b'', data: bytes = b'') -> bytes:
        inner = bytearray()
        inner.extend(rar_vint(header_type))
        flags = header_flags | (0x0001 if extra else 0) | (0x0002 if data else 0)
        inner.extend(rar_vint(flags))
        if extra:
            inner.extend(rar_vint(len(extra)))
        if data:
            inner.extend(rar_vint(len(data)))
        inner.extend(body)
        inner.extend(extra)
        return b'\x00\x00\x00\x00' + rar_vint(len(inner)) + bytes(inner) + data

    # 1. RAR4 multi-entry + encrypted header detection
    rar4_multi = (
        b'Rar!\x1a\x07\x00'
        + struct.pack('<HBHH', 0, 0x73, 0, 13) + b'\x00' * 6
        + rar4_file_block(b'Show/Ep01.mkv', unp_size=4096)
        + rar4_file_block(b'Show/Ep02.mkv', unp_size=8192, flags=0x8004)
        + struct.pack('<HBHH', 0, 0x7B, 0, 7)
    )
    info4 = app._inspect_archive_prefix(rar4_multi)
    assert info4['names'] == ['Ep01.mkv', 'Ep02.mkv'], info4
    assert info4['coverage'] == 'complete' and info4['encrypted'], info4
    assert [e['path'] for e in info4['entries']] == ['Show/Ep01.mkv', 'Show/Ep02.mkv'], info4
    assert info4['entries'][0]['size'] == 4096 and info4['entries'][1]['encrypted'], info4

    rar4_enc = b'Rar!\x1a\x07\x00' + struct.pack('<HBHH', 0, 0x73, 0x0080, 13) + b'\x00' * 6
    assert app._inspect_archive_prefix(rar4_enc)['coverage'] == 'password_required'

    # 2. RAR5 multi-entry + encrypted extra record + header encryption
    def rar5_file_body(path: bytes, size: int) -> bytes:
        return rar_vint(0) + rar_vint(size) + rar_vint(0) + rar_vint(0) + rar_vint(0) + rar_vint(len(path)) + path

    enc_extra = rar_vint(2) + rar_vint(0x01) + b'\x00'
    rar5_multi = (
        b'Rar!\x1a\x07\x01\x00'
        + rar5_block(2, 0, rar5_file_body(b'Season/S01E01.mkv', 10000), data=b'AA')
        + rar5_block(2, 0, rar5_file_body(b'Season/S01E02.mkv', 20000), extra=enc_extra, data=b'BB')
        + rar5_block(5, 0, rar_vint(0))
    )
    info5 = app._inspect_archive_prefix(rar5_multi)
    assert info5['names'] == ['S01E01.mkv', 'S01E02.mkv'], info5
    assert info5['coverage'] == 'complete' and info5['encrypted'], info5
    assert info5['entries'][1]['path'] == 'Season/S01E02.mkv' and info5['entries'][1]['encrypted']

    rar5_enc = b'Rar!\x1a\x07\x01\x00' + rar5_block(4, 0, b'\x00')
    assert app._inspect_archive_prefix(rar5_enc)['coverage'] == 'password_required'

    # 3. ZIP Central Directory (complete) vs Local File Header only (partial) + 7z encoded header
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as zf:
        zf.writestr('docs/readme.txt', b'hello archive')
        zf.writestr('docs/guide.pdf', b'%PDF-1.4\n' * 10)
    zip_bytes = buf.getvalue()
    info_zip_full = app._inspect_archive_prefix(zip_bytes)
    assert info_zip_full['coverage'] == 'complete' and info_zip_full['source'] == 'ZIP Central Directory', info_zip_full
    assert [e['path'] for e in info_zip_full['entries']] == ['docs/readme.txt', 'docs/guide.pdf'], info_zip_full
    zip_local_only = zip_bytes[:zip_bytes.find(b'PK\x01\x02')]
    info_zip_partial = app._inspect_archive_prefix(zip_local_only)
    assert info_zip_partial['coverage'] == 'partial' and info_zip_partial['names'] == ['readme.txt', 'guide.pdf'], info_zip_partial

    sevenz_encoded = b"7z\xbc\xaf'\x1c\x00\x04\x00\x00\x00\x00" + struct.pack('<QQI', 0, 1, 0) + b'\x17'
    info_7z = app._inspect_archive_prefix(sevenz_encoded)
    assert info_7z['coverage'] == 'unavailable' and not info_7z['encrypted'], info_7z
    assert 'encoded' in info_7z['reason'] and not info_7z['names'], info_7z
    payload_like_name = 'ImaginedMovie.mkv'.encode('utf-16le')
    header = b"7z\xbc\xaf'\x1c\x00\x04\x00\x00\x00\x00" + struct.pack('<QQI', len(payload_like_name) + 1, 32, 0)
    assert not app._inspect_archive_prefix(header + payload_like_name)['names']

    # 4. Never fetch a complete single-article archive for a contents preview.
    with app._ARCHIVE_CONTENTS_LOCK:
        app._ARCHIVE_CONTENTS_CACHE.clear()
    with app._ARCHIVE_AVAILABILITY_LOCK:
        app._ARCHIVE_AVAILABILITY_CACHE.clear()

    provider.single_zip_bytes = zip_bytes
    try:
        arch_scope = {'provider_id': 'fixture', 'group': 'alt.archive', 'browse_session': 'sprint3-single.1'}
        request(port, '/api/browse/session', arch_scope)
        since_single = len(provider.commands)
        single_resp = request(port, '/api/articles/archive-contents', {
            **arch_scope, 'article': 802, 'message_id': '<single-archive@fixture.invalid>', 'segment_total': 1,
        })
        assert single_resp['coverage'] == 'unavailable' and not single_resp['names'], single_resp
        assert not any(command == 'BODY' for command, _, _ in provider.commands[since_single:])
        scope_archive = {**arch_scope, 'article': 802, 'message_id': '<single-archive@fixture.invalid>'}
        mislabeled = request(port, '/api/articles/archive-contents', {
            **scope_archive, 'sidecar': {'article': 802, 'message_id': '<single-archive@fixture.invalid>', 'filename': 'tiny.sfv'},
        })
        assert not mislabeled['names']
        assert not any(command == 'BODY' for command, _, _ in provider.commands[since_single:])
        actual = request(port, '/api/articles/archive-contents', {
            **scope_archive, 'background': True,
            'sidecar': {'article': 803, 'message_id': '<metadata@fixture.invalid>', 'filename': 'tiny.sfv'},
        })
        assert actual['coverage'] == 'partial' and actual['names'] == ['Poster Collection.pdf'], actual
        assert [row for row in provider.commands[since_single:] if row[0] == 'BODY'] == [
            ('BODY', 'alt.archive', '<metadata@fixture.invalid>')]

        described = request(port, '/api/articles/archive-contents', {
            **scope_archive, 'sidecar': {'article': 804, 'message_id': '<title-note@fixture.invalid>', 'filename': 'tiny.nfo'},
        })
        assert described['title'] == 'Fixture Album' and described['title_source'] == 'NFO sidecar', described
        assert not described['names'] and described['coverage'] == 'unavailable', described
        assert ('BODY', 'alt.archive', '<single-archive@fixture.invalid>') not in provider.commands[since_single:]
    finally:
        provider.single_zip_bytes = None

    scope = {'provider_id': 'fixture', 'group': 'alt.fixture', 'browse_session': 'sprint3-archive.1'}
    request(port, '/api/browse/session', scope)
    # Test availability cache hit on second identical call & unchecked on expired deadline
    since = len(provider.commands)
    avail1 = request(port, '/api/articles/archive-availability', {**scope, 'message_ids': ['primary@fixture.invalid']})
    assert avail1['parts'][0]['checks'][0]['status'] == 'found'
    stat_count_1 = sum(1 for cmd, _, _ in provider.commands[since:] if cmd == 'STAT')
    assert stat_count_1 == 1
    since2 = len(provider.commands)
    avail2 = request(port, '/api/articles/archive-availability', {**scope, 'message_ids': ['primary@fixture.invalid']})
    assert avail2['parts'][0]['checks'][0]['cached'] is True
    stat_count_2 = sum(1 for cmd, _, _ in provider.commands[since2:] if cmd == 'STAT')
    assert stat_count_2 == 0, '60s availability cache must avoid duplicate STAT'
    unchecked_res = request(port, '/api/articles/archive-availability', {
        **scope, 'message_ids': ['missing@fixture.invalid'], '_test_timeout_seconds': -1,
    })
    assert unchecked_res['parts'][0]['checks'][0]['status'] == 'unchecked', unchecked_res

    assert app._archive_recovery_candidates([
        {'groups': ['alt.fixture'], 'is_par2': False, 'is_auxiliary': False, 'media': {'filename': 'Exact.part01.rar'}, 'segments': [{'part': 1, 'message_id': '<exact-1@f>'}]},
        {'groups': ['alt.fixture'], 'is_par2': False, 'is_auxiliary': False, 'media': {'filename': 'ReleaseX.part02.rar'}, 'segments': [{'part': 1, 'message_id': '<repost-1@f>'}]},
    ], [{'filename': 'ReleaseX.part01.rar', 'total': 2, 'segments': [{'part': 1, 'message_id': '<orig-1@f>'}]}], 'alt.fixture', {0}) == [
        {'index': 1, 'reason': 'Matching filename in same newsgroup (different Message-IDs — possible repost)'}
    ]

    # 5. Recovery review ledger clears pre-submission ValueError so user can retry, while locking out ambiguous failures
    manifest = ('<nzb><file subject="&quot;Retry.part01.rar&quot;"><groups><group>alt.fixture</group></groups>'
                '<segments><segment bytes="10" number="1">retry-a@f</segment>'
                '<segment bytes="10" number="2">retry-b@f</segment></segments></file></nzb>').encode()
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=5)
    conn.request('POST', '/api/nzb/inspect', manifest, {'X-Provider-ID': 'fixture', 'X-Filename': 'retry.nzb'})
    resp = conn.getresponse()
    prev_tok = json.loads(resp.read())['token']
    conn.close()
    rev = request(port, '/api/articles/archive-recovery/review', {
        **scope, 'token': prev_tok,
        'volumes': [{'filename': 'Retry.part01.rar', 'total': 2, 'segments': [{'part': 1, 'message_id': '<retry-a@f>'}]}],
    })
    failing_mgr = Mock()
    failing_mgr.add_nzb_selection.side_effect = ValueError('Simulated config validation error before queueing')
    with mock_patch.object(app, 'DOWNLOAD_MANAGER', failing_mgr):
        request(port, '/api/articles/archive-recovery/queue', {'review': rev['review'], 'selected': [0]}, status=400)
    ok_mgr = Mock()
    ok_mgr.add_nzb_selection.return_value = {'ok': True, 'added': [{'id': 'recovered-after-value-error'}]}
    with mock_patch.object(app, 'DOWNLOAD_MANAGER', ok_mgr):
        queued = request(port, '/api/articles/archive-recovery/queue', {'review': rev['review'], 'selected': [0]})
        assert queued['ok'] and queued['added'][0]['id'] == 'recovered-after-value-error', queued

    # 6. sab_engine _managed_server_capacity & archive_recovery cleanup_archives=False preservation
    assert SabDownloadManager._managed_server_capacity({'enabled': True, 'role': 'backup', 'connections': 20, 'use_downloads': False, 'use_recovery': True, 'use_browsing': False, 'use_previews': False}) == (True, 20)
    assert SabDownloadManager._managed_server_capacity({'enabled': True, 'role': 'recovery', 'connections': 10, 'use_downloads': True, 'use_recovery': False, 'use_browsing': False, 'use_previews': True}) == (True, 7)
    mgr = SabDownloadManager.__new__(SabDownloadManager)
    captured = {}
    def fake_queue_nzb(provider_id, source_name, raw, automation_context=None, *, job_name=''):
        captured['automation_context'] = automation_context
        captured['job_name'] = job_name
        return {'ok': True}
    mgr.queue_nzb = fake_queue_nzb
    mgr.add_nzb_selection('p1', {
        'name': 'Recovered Release', 'source_name': 'rec.nzb', 'archive_recovery': True,
        'files': [{'subject': 'f', 'groups': ['alt.fixture'], 'bytes': 10, 'segments': [{'part': 1, 'bytes': 10, 'message_id': '<m@f>'}]}],
    }, [0], 'Recovered Release')
    assert captured['automation_context'] is None and captured['job_name'] == 'Recovered Release', captured

    # 7. Sprint 4: SERVICE_MODE browser window handoff & Easynews delegate cleanly through tray_helper_request
    old_service_mode = app.SERVICE_MODE
    old_desktop_mode = app.DESKTOP_MODE
    try:
        app.SERVICE_MODE = True
        app.DESKTOP_MODE = False
        app._DESKTOP_WINDOW_HANDOFF = None
        tray_calls = []
        fake_launcher = Path(port_dir_launcher_file := (app.APP_DIR / '__test_fake_launcher__.exe')) if False else None
        with mock_patch.object(app, '_ensure_tray_running', return_value=True), \
                mock_patch.object(app, 'tray_helper_request', side_effect=lambda action, **kw: tray_calls.append((action, kw)) or {'ok': True}), \
                mock_patch.object(Path, 'is_file', return_value=True):
            started = request(port, '/api/app/browser-window/start', {})
            assert len(started.get('token', '')) == 64, started
            assert tray_calls and tray_calls[0][0] == 'replace_window' and tray_calls[0][1]['token'] == started['token'], tray_calls
            app.json_write(app.SETTINGS_FILE, {**app.json_read(app.SETTINGS_FILE, {}), 'easynews_web_enabled': True})
            easy_res = request(port, '/api/app/open-easynews', {})
            assert easy_res == {'native': True} and tray_calls[1][0] == 'open_easynews', (easy_res, tray_calls)
        with mock_patch.object(app, '_ensure_tray_running', return_value=False), \
                mock_patch.object(app, 'tray_helper_request', side_effect=ValueError('tray not running')), \
                mock_patch.object(Path, 'is_file', return_value=True):
            easy_fallback = request(port, '/api/app/open-easynews', {})
            assert easy_fallback == {'native': False}, easy_fallback
    finally:
        app.SERVICE_MODE = old_service_mode
        app.DESKTOP_MODE = old_desktop_mode
        app._DESKTOP_WINDOW_HANDOFF = None


if __name__ == '__main__':
    with TemporaryDirectory(prefix='newzdeck-browse-') as directory:
        main(Path(directory))
