#!/usr/bin/env python3
"""Run the source checks listed in the Windows release workflow on this PC.

Artifact-backed checks run when their inputs are supplied.
Usage: run-release-checks.py [--only TEXT] [--jobs N]
"""
import argparse, os, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

CHROME = Path(os.environ.get('ProgramFiles', r'C:\Program Files')) / 'Google/Chrome/Application/chrome.exe'


REQUIRED = """
    v3735-release-gate.py
    v3734-sab-preservation.py
    v3733-flat-output.py
    v3733-grab-identity.py
    v3732-async-grab.py
    v3732-history.py
    v3731-video-discovery.py
    v3729-metadata-refresh.py
    v3731-video-ui.js
    v3732-grab-ui.js
    v3729-metadata-ui.js
    media-set-key.js
    image-sets-v378.js
    v3720-date-sequences.js
    v3721-visible-sets.js
    v3725-image-sets-pane.js
    v3726-search-ui.js
    v3723-unknown-ui.js
    v379-preview.js
    v3710-image-quality.js
    v3711-image-integrity.js
    v3712-gallery-lifecycle.js
    v3713-deferred-terminal.js
    v3714-completed-ui.js
    v3715-newsgroup-browser.js
    v3715-queue-backend.py
    v3716-video-console.py
    v3717-loose-filenames.py
    v3722-loose-video.py
    v3723-unknown-binary.py
    v3724-yenc-prefix.py
    v3726-live-search.py
    v3726-early-filter.py
    v3727-download-pulse.py
    v3727-download-ui.js
    v3719-library-io.py
    v3714-completed-backend.py
    groups-pane-resizer.js
    portable-isolation.py
    browse-stability.py
    v3699-regressions.py
    newsgroups-stability.py
    import-reliability.py
    spam-filter.py
    header-index.py
    browser-choice.py
    browse-stability.js
    newsgroups-ui.js
    browse-stability.js --browser
    newsgroups-list.js --browser
    spam-filter-ui.js
    interface-design.js
""".splitlines()


def commands(args):
    for line in REQUIRED:
        if line.strip():
            script, *extra = line.split()
            yield 'node' if script.endswith('.js') else 'python', 'release/windows/validate-' + script, extra
    yield 'python', 'release/windows/validate-sabctools-runtime.py', ['--target', args.sab_target] if args.sab_target else None
    portable = ['--portable-zip', args.portable_zip, '--runtime-dir', args.runtime_dir, '--verify-browser-mode']
    yield 'python', 'release/windows/validate-portable-isolation.py', portable if args.portable_zip and args.runtime_dir else None


def run(item):
    tool, script, extra = item
    cmd = [sys.executable if tool == 'python' else 'node', script, *extra]
    env = {**os.environ, 'PYTHONDONTWRITEBYTECODE': '1', 'PYTHONIOENCODING': 'utf-8'}
    env['TEMP'] = env['TMP'] = str(Path(env['LOCALAPPDATA']) / 'Temp')
    if CHROME.is_file():
        env.setdefault('NEWZDECK_BENCH_BROWSER', str(CHROME))
    started = time.time()
    try:
        done = subprocess.run(cmd, cwd=ROOT, env=env, capture_output=True, text=True,
                              encoding='utf-8', errors='replace', timeout=600)
        code, output = done.returncode, done.stdout + done.stderr
    except subprocess.TimeoutExpired:
        code, output = -1, 'took longer than 600 seconds'
    return item, code, output, time.time() - started


sys.stdout.reconfigure(errors="replace")


def main():
    args = argparse.ArgumentParser()
    args.add_argument('--only', default='')
    args.add_argument('--jobs', type=int, default=4)
    args.add_argument('--sab-target', help='installed SABCTools wheel target directory')
    args.add_argument('--portable-zip')
    args.add_argument('--runtime-dir')
    args = args.parse_args()
    todo = [c for c in commands(args) if args.only in ' '.join([c[1], *(c[2] or [])])]
    if not todo:
        print(f'No checks matched {args.only!r}')
        return 2
    skipped = [c for c in todo if c[2] is None]
    for _, script, _ in skipped:
        inputs = '--sab-target' if 'sabctools' in script else '--portable-zip and --runtime-dir'
        print(f'SKIP  {Path(script).name} requires {inputs}')
    todo = [c for c in todo if c[2] is not None]
    # Browser and timing checks disturb each other, so they run one at a time.
    alone = [c for c in todo if '--browser' in c[2] or '--verify-browser-mode' in c[2] or c[1].endswith(('spam-filter-ui.js', 'interface-design.js', 'browse-stability.py'))]
    together = [c for c in todo if c not in alone]
    failed = 0
    def report(result):
        nonlocal failed
        (tool, script, extra), code, output, seconds = result
        print(f"{'PASS' if code == 0 else 'FAIL'}  {seconds:6.1f}s  {Path(script).name}{' '.join(['', *extra])}", flush=True)
        if code:
            failed += 1
            lines = output.strip().splitlines()
            # Failed lines first: the last lines alone may all be passes.
            shown = [line for line in lines[:-12] if 'FAIL' in line] + lines[-12:]
            print('      ' + '\n      '.join(shown), flush=True)
    with ThreadPoolExecutor(args.jobs) as pool:
        for result in pool.map(run, together):
            report(result)
    for item in alone:
        report(run(item))
    print(f'{len(todo) - failed} passed, {len(skipped)} artifact-dependent skipped, {failed} failed')
    return 1 if failed else 0


if __name__ == '__main__':
    raise SystemExit(main())
