#!/usr/bin/env python3
"""Measure gallery thumbnails in real Chrome, with the single requests and with the channel.

Usage: benchmark-thumbnails.py --helper NewzDeckThumb.exe [--count 300] [--connections 50] [--delay 0.1]

NewzDeck uses a temporary profile and a fake provider on this PC. Chrome uses its
own temporary profile.
"""
import argparse
import os
import subprocess
import sys
import tempfile
import threading
import time
from contextlib import suppress
from pathlib import Path

import newsgroups_fixture as fx

PHOTO = r'''
Add-Type -AssemblyName System.Drawing
$r = New-Object Random 7
foreach ($n in 0..3) {
  $b = New-Object Drawing.Bitmap 1600, 1200
  $g = [Drawing.Graphics]::FromImage($b)
  foreach ($i in 0..2500) {
    $c = [Drawing.Color]::FromArgb($r.Next(256), $r.Next(256), $r.Next(256))
    $g.FillEllipse((New-Object Drawing.SolidBrush $c), $r.Next(1600), $r.Next(1200), 60, 60)
  }
  $b.Save((Join-Path $args[0] "$n.jpg"), [Drawing.Imaging.ImageFormat]::Jpeg)
}
'''


def photos():
    with tempfile.TemporaryDirectory(prefix='nd-photos-') as folder:
        script = Path(folder) / 'make.ps1'
        script.write_text(PHOTO)
        subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(script), folder], check=True)
        return [path.read_bytes() for path in sorted(Path(folder).glob('*.jpg'))]


def serve_provider(options):
    # Each photo is split into --parts posts, as large photos are on Usenet.
    count = options.parts
    bodies = []
    for data in photos():
        step = -(-len(data) // count)
        bodies.append([fx.wire(fx.yenc(data[n * step:(n + 1) * step], part=n + 1, total=count, begin=n * step + 1, size=len(data)))
                       for n in range(count)])
    total = 600 * count

    def body(target):
        number = int(target[1:25], 16) if target.startswith('<') else int(target)  # header_row's Message-ID holds the number
        return bodies[(number - 1) // count % len(bodies)][(number - 1) % count]

    def date(n):
        # Each post a second apart, newest last, as in a real group. With one date
        # for all posts, later pages went above the view and the test never saw them.
        return time.strftime('%a, %d %b %Y %H:%M:%S +0000', time.gmtime(time.time() - 3600 - (total - n)))

    def row(n):
        if n > total:
            return None
        return fx.header_row(n, f'"IMG_{(n - 1) // count:06d}.jpg" yEnc ({(n - 1) % count + 1}/{count})', 500_000 // count, date(n))
    provider = fx.FakeProvider(delay=options.delay, high=total, body=body, row=row)
    print(provider.port, flush=True)
    for _ in sys.stdin:
        print(provider.peak, flush=True)
        provider.peak = 0


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--helper', required=True)
    parser.add_argument('--count', type=int, default=300)
    parser.add_argument('--connections', type=int, default=50)
    parser.add_argument('--delay', type=float, default=0.1)
    parser.add_argument('--parts', type=int, default=1)
    parser.add_argument('--provider', action='store_true')
    options = parser.parse_args()
    if options.provider:
        return serve_provider(options)
    # The provider has its own process, so it does not slow NewzDeck down.
    source = subprocess.Popen([sys.executable, '-B', __file__, *sys.argv[1:], '--provider'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    port = int(source.stdout.readline())

    def peak():
        source.stdin.write('peak\n')
        source.stdin.flush()
        return int(source.stdout.readline())
    real_env = dict(os.environ)  # Chrome needs the real Windows folders
    S, root = fx.load_server('nd-thumbs-')
    S.THUMB_HELPER_EXE = Path(options.helper).resolve()
    S._AccountCapacityLimiter._ceiling = staticmethod(lambda provider: provider['connections'])
    record = {'id': 'p', 'name': 'Test', 'host': '127.0.0.1', 'port': port, 'ssl': False, 'username': 'u', 'password_protected': 'local:cA==',
              'connections': options.connections, 'enabled': True, 'use_browsing': True, 'use_previews': True, 'password_configured': True,
              'pipeline_depth': int(os.environ.get('ND_PIPELINE_DEPTH', 0))}  # 1 = one part at a time, to compare
    S.get_providers = lambda: [record]
    # Time each stage of opening a photo. The page opens several, one at a time.
    click = {}
    def timed(name, real):
        def run(*args, **kwargs):
            if name != 'whole request' and getattr(S._preview_worker_local, 'rank', None) != S.SLOT_CLICK:  # clicks only
                return real(*args, **kwargs)
            started = time.perf_counter()
            try:
                return real(*args, **kwargs)
            finally:
                click.setdefault(name, []).append(round((time.perf_counter() - started) * 1000))
        return run
    S.AppHandler.preview_api = timed('whole request', S.AppHandler.preview_api)
    S.prepare_preview = timed('work after a free connection slot', S.prepare_preview)
    S._preview_worker_client = timed('connection', S._preview_worker_client)
    # Count what the server answers for each thumbnail.
    answers = {}
    real_thumbnail = S.prepare_image_thumbnail

    def counted(*args, **kwargs):
        try:
            result = real_thumbnail(*args, **kwargs)
            key = result.get('method') or ('deferred' if result.get('deferred') else 'other')
        except Exception as exc:
            key, result = type(exc).__name__, None
        answers[key] = answers.get(key, 0) + 1
        if result is None:
            raise
        return result
    S.prepare_image_thumbnail = counted
    S._assemble_segments = timed('download', S._assemble_segments)
    S.cleanup_preview_cache = timed('tidy previews', S.cleanup_preview_cache)
    S.NntpClient._read_status = timed('reply', S.NntpClient._read_status)
    S.NntpClient._read_body_raw_response = timed('reading the photo', S.NntpClient._read_body_raw_response)
    httpd = S.ThreadingHTTPServer(('127.0.0.1', 0), S.AppHandler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    for mode in os.environ.get('ND_MODES', 'single,channel,single,channel').split(','):
        # 'still' is the channel without loading photos past the built tiles.
        S.THUMBNAIL_CHANNEL = mode in ('channel', 'still')
        # Windows may still hold a file for a moment, for example during a virus scan. Leaving one behind does no harm.
        for path in S.THUMB_CACHE_DIR.rglob('*'):
            if path.is_file():
                with suppress(OSError):
                    path.unlink()
        S._thumbnail_catalog_clear()
        with S._preview_lock:
            S._preview_tokens.clear()  # so opening a photo is never answered from an earlier run
        for path in S.CACHE_DIR.glob('*'):
            if path.is_file():
                with suppress(OSError):
                    path.unlink(missing_ok=True)
        time.sleep(5)
        peak()
        S._BROWSER_PERF_SERVER.clear()
        click.clear()
        S._THUMB_DECODE_PEAK, before = 0, (S._THUMB_DECODE_RUNS, S._THUMB_DECODE_WAIT_MS, S._THUMB_DECODE_MS)
        most, done, samples = [0], threading.Event(), []

        def watch():
            while not done.wait(0.05):
                now = sum(S._BROWSER_PERF_THUMBNAIL_ACTIVE.values())
                most[0] = max(most[0], now)
                if now or samples:  # from the first photo on
                    samples.append(now)
        threading.Thread(target=watch, daemon=True).start()
        if os.environ.get('ND_STACKS'):  # where the server's threads are 30 s in, to find a stall
            import faulthandler
            threading.Timer(30, faulthandler.dump_traceback, kwargs={'file': sys.stdout, 'all_threads': True}).start()
        run = subprocess.run(['node', str(Path(__file__).with_suffix('.js')), str(httpd.server_port), str(options.count)],
                             capture_output=True, text=True, env={**real_env, 'ND_LOOK_AHEAD': 'off' if mode == 'still' else 'on'})
        done.set()
        print(f'{mode}: {run.stdout.strip()} {run.stderr.strip()[-600:]} most on the server {most[0]}, provider connections {peak()}', flush=True)
        while samples and not samples[-1]:  # the page has finished and Chrome is closing
            samples.pop()
        if samples:
            print(f'  photos loading on the server: average {sum(samples) / len(samples):.1f}, none for {100 * samples.count(0) / len(samples):.0f}% of the time', flush=True)
        print('  opening a photo, ms:', click, flush=True)
        print('  thumbnail answers:', dict(answers), flush=True)
        answers.clear()
        runs, waited, worked = (now - then for now, then in zip((S._THUMB_DECODE_RUNS, S._THUMB_DECODE_WAIT_MS, S._THUMB_DECODE_MS), before))
        print(f'  shrinking: {runs} photos, {S._THUMB_DECODE_PEAK} of {S.THUMB_SHRINK_COUNT} at once, '
              f'average wait for a turn {waited / max(1, runs):.0f} ms, average work {worked / max(1, runs):.0f} ms', flush=True)
        print('  middle / slowest ms:', {stage: f'{sorted(v)[len(v) // 2]:.0f}/{max(v):.0f}' for (_, stage), v in S._BROWSER_PERF_SERVER.items() if v and max(v) >= 5}, flush=True)
    source.kill()
    fx.finish(root)


if __name__ == '__main__':
    main()
