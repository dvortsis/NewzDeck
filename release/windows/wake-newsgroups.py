#!/usr/bin/env python3
"""Stand-in for sleep and wake, for a PC that cannot be put to sleep.

Usage: wake-newsgroups.py [--asleep 180]

NewzDeck runs in its own process with a temporary profile and a fake provider.
Its process is frozen while it is busy, its provider connections die, and it is
started again. First the provider closes the connections. Then it leaves them
open but never answers on them, as after a long sleep. Pages must work again
without a click, and nothing may be left behind. A real sleep also stops the
network card and the clock, which this does not test.
"""
import argparse
import ctypes
import importlib.util
import json
import shutil
import subprocess
import sys
import threading
import time
from ctypes import wintypes
from pathlib import Path

import newsgroups_fixture as fx

spec = importlib.util.spec_from_file_location('soak', Path(__file__).with_name('soak-newsgroups.py'))
soak = importlib.util.module_from_spec(spec)
spec.loader.exec_module(soak)
RECOVER_LIMIT = 60  # seconds


class Load(soak.Load):
    """The page sleeps too, so requests wait while NewzDeck is frozen."""

    def __init__(self, port):
        super().__init__(port)
        self.client.timeout = 900
        self.awake, self.failed = threading.Event(), []
        self.awake.set()

    def post(self, path, body):
        self.awake.wait()
        status, data = super().post(path, body)
        if status != 200:
            self.failed.append((time.monotonic(), path, status, str(data)[:160]))
        return status, data


def freeze(pid, on):
    kernel, nt = ctypes.WinDLL('kernel32'), ctypes.WinDLL('ntdll')
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    call = nt.NtSuspendProcess if on else nt.NtResumeProcess
    call.argtypes = [wintypes.HANDLE]
    handle = kernel.OpenProcess(0x0800, False, pid)
    if not handle or call(handle):
        raise OSError('could not freeze or continue NewzDeck')
    kernel.CloseHandle(handle)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--asleep', type=float, default=180)
    options = parser.parse_args()
    parts = [fx.yenc(fx.seeded_bytes(60000, seed)) for seed in range(8)]
    provider = fx.FakeProvider(delay=0.01, high=120_000, body=lambda target: parts[hash(target) % len(parts)])
    child = subprocess.Popen([sys.executable, '-B', soak.__file__, '--serve', json.dumps(provider.record(connections=20))],
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    hello, passed = json.loads(child.stdout.readline()), True
    load = Load(hello['port'])

    def stats():
        child.stdin.write('stats\n')
        child.stdin.flush()
        data = json.loads(child.stdout.readline())
        return {'threads': data['threads'], 'connections': data['connections'], 'handles': soak.process_use(hello['pid'])[1]}
    load.start()
    try:
        time.sleep(90)
        for name, end in (('closed by the provider', provider.drop_all), ('open but silent', provider.silence_all)):
            before, errors = stats(), len(load.failed)
            load.awake.clear()
            freeze(hello['pid'], True)
            try:
                end()
                time.sleep(options.asleep)
            finally:
                freeze(hello['pid'], False)
            woke = time.monotonic()
            load.awake.set()
            first = load.page()
            first_s = time.monotonic() - woke
            time.sleep(120)
            late = [item for item in load.failed[errors:] if item[0] - woke > RECOVER_LIMIT]
            last = max((item[0] - woke for item in load.failed[errors:]), default=0)
            after = stats()
            grew = [key for key in ('threads', 'handles') if after[key] > before[key] * 1.1 + 5]
            good = first[0] == 200 and not late and not grew and after['connections'] <= 20
            passed &= good
            print(f'{name}: first page {first[0]} after {first_s:.1f} s, {len(load.failed) - errors} errors, last after {last:.0f} s, '
                  f'{before} -> {after} {"ok" if good else "FAIL"}', flush=True)
            for item in load.failed[errors:][:5]:
                print('  %.0f s' % (item[0] - woke), *item[1:])
    finally:
        load.stop.set()
        load.awake.set()
        child.stdin.close()
        try:
            child.wait(300)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait()
        shutil.rmtree(hello['root'], ignore_errors=True)
    print('most provider connections:', provider.peak, 'of 20')
    print('PASS' if passed else 'FAIL')
    return int(not passed)


if __name__ == '__main__':
    sys.exit(main())
