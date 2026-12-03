#!/usr/bin/env python3
"""Phase 0 source baseline. Synthetic OVER records, no provider or app data."""

import argparse
import ast
import ctypes
import ctypes.wintypes
import email.header
import json
import mimetypes
import re
import statistics
import sys
import time
from pathlib import Path
from typing import Any, Iterable


def load_parser():
    path = Path(__file__).resolve().parents[2] / 'src/app/server.py'
    tree = ast.parse(path.read_text(encoding='utf-8'), filename=str(path))
    functions = {
        'decode_header_value', 'parse_overview', 'detect_media',
        '_recognized_media_mime', 'multipart_info', '_overview_text',
    }
    constants = {
        'MEDIA_RE', 'BINARY_FILE_RE', 'COMMON_BINARY_EXTS', 'PART_PATTERN',
        'VIDEO_MEDIA_EXTS', 'VIDEO_MIME_OVERRIDES',
    }
    nodes = [node for node in tree.body if (
        isinstance(node, ast.FunctionDef) and node.name in functions
        or isinstance(node, ast.Assign) and any(
            isinstance(target, ast.Name) and target.id in constants for target in node.targets
        )
    )]
    namespace = dict(globals())
    exec(compile(ast.Module(body=nodes, type_ignores=[]), str(path), 'exec'), namespace)
    return namespace['parse_overview']


def header(number):
    if number % 100 == 0:
        return b'malformed overview row'
    if number % 100 == 1:
        return f'{number}\t\t\tbad date\t'.encode()
    sequence = number % 500 + 1
    subjects = (
        f'Mountain-Album-{number // 500}-img-{sequence:04d}.jpg yEnc (1/1)',
        'Sponsored offer visit example.invalid',
        f'Archive-{number // 2:06d}.rar yEnc ({number % 2 + 1}/2)',
        f'Other Album [08/500] DSC_{sequence:04d}.jpg yEnc (1/1)',
        'Sponsored offer visit example.invalid',
        '=?UTF-8?B?Q2Fmw6k=?= photo.jpg',
        'Opaque payload [9/3]',
        f'Mountain-Album-{number // 500}-img-{sequence:04d}.jpg yEnc (1/1)',
    )
    return (f'{number}\t{subjects[number % len(subjects)]}\tPoster {number % 13}'
            f'\tSat, 07 Nov 2026 12:00:00 GMT\t<{number}@example.invalid>'
            '\t\t2050000\t150').encode()


def peak_working_set_mib():
    if sys.platform == 'win32':
        class ProcessMemoryCounters(ctypes.Structure):
            _fields_ = [('cb', ctypes.wintypes.DWORD), ('page_fault_count', ctypes.wintypes.DWORD)] + [
                (name, ctypes.c_size_t) for name in (
                    'peak_working_set', 'working_set', 'quota_peak_paged_pool',
                    'quota_paged_pool', 'quota_peak_nonpaged_pool', 'quota_nonpaged_pool',
                    'pagefile_usage', 'peak_pagefile_usage',
                )
            ]

        kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        kernel.GetCurrentProcess.restype = ctypes.wintypes.HANDLE
        read_memory = kernel.K32GetProcessMemoryInfo
        read_memory.argtypes = [ctypes.wintypes.HANDLE, ctypes.POINTER(ProcessMemoryCounters), ctypes.wintypes.DWORD]
        read_memory.restype = ctypes.wintypes.BOOL
        counters = ProcessMemoryCounters()
        counters.cb = ctypes.sizeof(counters)
        if not read_memory(kernel.GetCurrentProcess(), ctypes.byref(counters), counters.cb):
            raise ctypes.WinError(ctypes.get_last_error())
        return round(counters.peak_working_set / 2**20, 2)

    import resource
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return round(peak / (2**20 if sys.platform == 'darwin' else 2**10), 2)


def benchmark(parse, count, batch_size):
    elapsed = 0
    first_ms = None
    parsed = 0
    for start in range(1, count + 1, batch_size):
        rows = [header(number) for number in range(start, min(count + 1, start + batch_size))]
        begun = time.perf_counter()
        page = parse(rows)
        duration = time.perf_counter() - begun
        if first_ms is None:
            first_ms = duration * 1000
        elapsed += duration
        parsed += len(page)
    assert parsed == count - count // 100
    return first_ms, elapsed, parsed


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('count', type=int, choices=[10_000, 100_000, 1_000_000])
    cli.add_argument('--runs', type=int, default=3)
    args = cli.parse_args()
    parse = load_parser()
    parse([header(n) for n in range(1, 301)])
    runs = [benchmark(parse, args.count, 300) for _ in range(args.runs)]
    seconds = statistics.median(row[1] for row in runs)
    print(json.dumps({
        'input_headers': args.count, 'parsed_headers': runs[0][2], 'runs': len(runs),
        'batch_size': 300, 'first_batch_ms_median': round(statistics.median(row[0] for row in runs), 2),
        'parse_seconds_median': round(seconds, 3), 'input_headers_per_second': round(args.count / seconds),
        'process_peak_working_set_mib': peak_working_set_mib(),
    }))


if __name__ == '__main__':
    main()
