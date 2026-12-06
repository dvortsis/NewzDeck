"""Fake news server and isolated NewzDeck server for the Newsgroups tests.

Everything stays on this PC and in a temporary profile. Nothing reads the real
NewzDeck profile or contacts a real provider.
"""
import contextlib
import http.client
import importlib
import json
import os
import queue
import random
import shutil
import socket
import socketserver
import sys
import tempfile
import threading
import time
import zlib
from pathlib import Path

APP = Path(__file__).resolve().parents[2] / 'src/app'


def load_server(prefix='nd-newsgroups-'):
    """Import the real server against a new temporary profile."""
    root = tempfile.mkdtemp(prefix=prefix)
    for key in list(os.environ):
        if key.startswith(('NEWZDECK_', 'USENET_BROWSER_')):
            os.environ.pop(key)
    os.environ.update(NEWZDECK_USER_ROOT=root, NEWZDECK_DEFAULT_DOWNLOAD_DIR=root + '/dl',
                      LOCALAPPDATA=root + '/local', APPDATA=root + '/roam', USERPROFILE=root)
    sys.path.insert(0, str(APP))
    sys.dont_write_bytecode = True
    server = importlib.import_module('server')
    server.AppHandler.log_message = lambda *a: None
    return server, Path(root)


def finish(root, code=0):
    """Remove the temporary profile and leave without waiting for daemon threads."""
    sys.stdout.flush()
    shutil.rmtree(root, ignore_errors=True)
    os._exit(code)


def yenc(data, name='photo.jpg', part=1, total=1, begin=1, size=None):
    """One yEnc article body, as a list of lines without line endings."""
    size = size or len(data)
    lines = [b'=ybegin part=%d total=%d line=128 size=%d name=%s' % (part, total, size, name.encode()),
             b'=ypart begin=%d end=%d' % (begin, begin + len(data) - 1)]
    for at in range(0, len(data), 128):
        out = bytearray()
        for byte in data[at:at + 128]:
            code = (byte + 42) & 255
            out += bytes((61, (code + 64) & 255)) if code in (0, 10, 13, 61) else bytes((code,))
        lines.append(bytes(out))
    lines.append(b'=yend size=%d part=%d pcrc32=%08x' % (len(data), part, zlib.crc32(data) & 0xffffffff))
    return lines


def wire(lines):
    return b''.join((b'.' + line if line.startswith(b'.') else line) + b'\r\n' for line in lines) + b'.\r\n'


def header_row(number, subject=None, size=739000, date='Tue, 01 Dec 2026 12:00:00 +0000'):
    subject = subject or f'[{number // 50}] Album {number // 50} "IMG_{number:06d}.jpg" yEnc (1/1)'
    if isinstance(subject, str):
        subject = subject.encode()
    return b'%d\t%s\tP <p@x.invalid>\t%s\t<%024x@n.invalid>\t\t%d\t5600' % (number, subject, date.encode(), number, size)


class DeflatedWriter:
    def __init__(self, stream, provider):
        self.stream, self.provider = stream, provider
        self.compressor = zlib.compressobj(6, zlib.DEFLATED, -zlib.MAX_WBITS)

    def write(self, data):
        payload = self.compressor.compress(data) + self.compressor.flush(zlib.Z_SYNC_FLUSH)
        self.stream.write(b'\xff' if self.provider.bad_deflate else payload)


class FakeProvider:
    """A news server with switches for the problems seen in real use."""

    def __init__(self, delay=0.0, high=50_000_000, over=True, capabilities=('VERSION 2', 'OVER'),
                 max_connections=0, row=header_row, body=None, xzver='yenc', bad_xzver=False, bad_deflate=False):
        self.xzver, self.bad_xzver, self.bad_deflate = xzver, bad_xzver, bad_deflate
        self.reject_deflate = False
        self.delay, self.high, self.over, self.capabilities = delay, high, over, capabilities
        self.max_connections, self.row, self.body = max_connections, row, body or (lambda target: None)
        self.log, self.open, self.peak, self.refused = [], set(), 0, 0
        self.lock, self.password_ok, self.drop_next = threading.Lock(), True, 0
        self.goodbye, self.cut_body, self.silent = False, 0, set()
        self.unknown_reply = b'500 unknown command\r\n'
        self.missing_groups = set()
        self.stat_replies = {}
        owner = self

        class Handler(socketserver.StreamRequestHandler):
            def handle(self):
                owner._serve(self)

        class Server(socketserver.ThreadingTCPServer):
            daemon_threads = allow_reuse_address = True
            request_queue_size = 128

        self.server = Server(('127.0.0.1', 0), Handler)
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def record(self, **changes):
        return {'id': 'p', 'name': 'Test', 'host': '127.0.0.1', 'port': self.port, 'ssl': False, 'username': 'u',
                'password_protected': 'local:cA==', 'connections': 20, 'enabled': True,
                'use_browsing': True, 'use_previews': True, **changes}

    def commands(self, *names):
        return [c for c in self.log if not names or c in names]

    def drop_all(self):
        """Close every open connection, as a provider restart or sleep would."""
        with self.lock:
            for sock in list(self.open):
                with contextlib.suppress(OSError):
                    sock.shutdown(2)
        time.sleep(0.15)

    def silence_all(self):
        """Stop answering on every open connection without closing it, as after a long sleep."""
        with self.lock:
            self.silent |= self.open

    def _serve(self, conn):
        time.sleep(0.03)  # let connections that were just closed leave the count
        with self.lock:
            refuse = self.max_connections and len(self.open) >= self.max_connections
            if refuse:
                self.refused += 1
            else:
                self.open.add(conn.connection)
                self.peak = max(self.peak, len(self.open))
        try:
            if refuse:
                conn.wfile.write(b'502 too many connections\r\n')
                return
            self.log.append('CONNECT')
            time.sleep(self.delay)
            conn.wfile.write(b'200 ready\r\n')
            # Note when each command arrives, so commands sent together are answered
            # together, as over a real network. Otherwise each waited for the one before.
            arrivals = queue.Queue()

            def read():
                try:
                    for line in iter(conn.rfile.readline, b''):
                        arrivals.put((time.monotonic(), line))
                        if (line.strip().upper() == b'COMPRESS DEFLATE' and 'COMPRESS DEFLATE' in self.capabilities
                                and not self.reject_deflate):
                            inflater = zlib.decompressobj(-zlib.MAX_WBITS)
                            pending = bytearray()
                            while block := conn.rfile.read1(65536):
                                pending.extend(inflater.decompress(block))
                                while (end := pending.find(b'\n')) >= 0:
                                    arrivals.put((time.monotonic(), bytes(pending[:end + 1])))
                                    del pending[:end + 1]
                            break
                except (OSError, ValueError, zlib.error):
                    pass
                arrivals.put(None)
            threading.Thread(target=read, daemon=True).start()
            out = conn.wfile
            while True:
                item = arrivals.get()
                if item is None:
                    return
                arrived, line = item
                if conn.connection in self.silent:
                    continue  # the connection looks open, but nothing answers
                if line.strip().upper() == b'COMPRESS DEFLATE' and 'COMPRESS DEFLATE' in self.capabilities:
                    self.log.append('COMPRESS')
                    if self.reject_deflate:
                        out.write(b'503 compression unavailable\r\n')
                        continue
                    out.write(b'206 Compression active\r\n')
                    out = DeflatedWriter(out, self)
                    continue
                if not self._command(out, line.decode('utf-8', 'replace').strip(), arrived):
                    return
        except OSError:
            pass
        finally:
            # Close now. The reader thread would otherwise keep the connection open.
            with contextlib.suppress(OSError):
                conn.connection.shutdown(socket.SHUT_RDWR)
            with self.lock:
                self.open.discard(conn.connection)
                self.silent.discard(conn.connection)

    def _command(self, out, text, arrived):
        name = text.upper().split()[0]
        self.log.append(name)
        if self.delay and name != 'QUIT':
            time.sleep(max(0.0, arrived + self.delay - time.monotonic()))
        if self.goodbye:
            self.goodbye = False
            out.write(b'400 idle timeout, closing\r\n')
            return False
        if self.drop_next:
            self.drop_next -= 1
            return False
        if text.upper().startswith('AUTHINFO USER'):
            out.write(b'381 more\r\n')
        elif text.upper().startswith('AUTHINFO PASS'):
            out.write(b'281 ok\r\n' if self.password_ok else b'481 wrong password\r\n')
        elif name == 'CAPABILITIES':
            out.write(('101 list\r\n' + '\r\n'.join(self.capabilities) + '\r\n.\r\n').encode())
        elif name == 'GROUP' and text.split()[1] in self.missing_groups:
            out.write(b'411 no such group\r\n')
        elif name == 'GROUP':
            out.write(b'211 %d 1 %d %s' % (self.high, self.high, text.split()[1].encode()) + bytes((13, 10)))
        elif name == 'OVER' and not self.over:
            out.write(self.unknown_reply)
        elif name in ('OVER', 'XOVER') or (name == 'XZVER' and 'XZVER' in self.capabilities):
            low, _, high = text.split()[1].partition('-')
            rows = [self.row(n) for n in range(int(low), int(high or low) + 1)]
            data = wire([r for r in rows if r])
            if name == 'XZVER':
                if self.xzver == 'binary':
                    data = zlib.compress(data)
                    if self.bad_xzver:
                        data = data[:-1] + bytes([data[-1] ^ 255])
                else:
                    data = wire(yenc(b'invalid' if self.bad_xzver else zlib.compress(data[:-3])))
            out.write(b'224 list\r\n' + data)
        elif name == 'BODY':
            lines = self.body(text.split()[1])
            if lines and self.cut_body:  # the connection dies in the middle of an article
                self.cut_body -= 1
                out.write(b'222 body' + bytes((13, 10)) + (lines if isinstance(lines, bytes) else wire(lines))[:5000])
                return False
            out.write(b'430 no such article\r\n' if lines is None else b'222 body\r\n' + (lines if isinstance(lines, bytes) else wire(lines)))
        elif name == 'STAT':
            target = text.split()[1]
            out.write(self.stat_replies.get(target) or
                      (b'223 0 ok\r\n' if self.body(target) is not None else b'430 no such article\r\n'))
        elif name == 'QUIT':
            return False
        else:
            out.write(b'500 unknown command\r\n')
        return True


class Client:
    """Talk to a running NewzDeck server the way the page does."""

    made, timeout = 0, 120

    def __init__(self, server, provider, group='', **record):
        Client.made += 1  # a new group per client, so pages never come from another test's cache
        self.group = group or f'alt.x{Client.made}'
        server.get_providers = lambda: [provider.record(**record)]
        self.httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.AppHandler)
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.local = threading.local()

    def post(self, path, body):
        if not hasattr(self.local, 'conn'):
            self.local.conn = http.client.HTTPConnection('127.0.0.1', self.httpd.server_port, timeout=self.timeout)
        self.local.conn.request('POST', path, json.dumps(body), {'Content-Type': 'application/json'})
        reply = self.local.conn.getresponse()
        return reply.status, json.loads(reply.read() or b'{}')

    def page(self, number, limit=300, **extra):
        return self.post('/api/articles', {'provider_id': 'p', 'group': self.group, 'limit': limit, 'page': number,
                                           'smart_binaries': True, 'progressive': False, 'content_filter': 'all', **extra})


def recent_date():
    return time.strftime('%a, %d %b %Y %H:%M:%S +0000', time.gmtime(time.time() - 3600))


def seeded_bytes(size, seed=1):
    return random.Random(seed).randbytes(size)
