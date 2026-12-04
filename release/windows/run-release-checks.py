#!/usr/bin/env python3
"""Run the source checks listed in the Windows release workflow on this PC.

The list is read from the workflow, so it cannot drift from what a release runs.
Usage: run-release-checks.py [--only TEXT] [--jobs N]
"""
import argparse, os, re, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = ROOT / '.github/workflows/publish-release-trigger.yml'
CHROME = Path(os.environ.get('ProgramFiles', r'C:\Program Files')) / 'Google/Chrome/Application/chrome.exe'


def commands():
    """Keep workflow order. Skip checks that need files only a release build has."""
    seen = []
    for line in WORKFLOW.read_text('utf8').splitlines():
        match = re.fullmatch(r'\s+(python|node) (release/windows/validate-\S+)((?: --browser)?)\s*', line)
        if match and match.groups() not in seen:
            seen.append(match.groups())
    return seen


def run(item):
    tool, script, extra = item
    cmd = [sys.executable if tool == 'python' else 'node', script, *extra.split()]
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
    args = args.parse_args()
    todo = [c for c in commands() if args.only in c[1]]
    # Browser and timing checks disturb each other, so they run one at a time.
    alone = [c for c in todo if 'browser' in c[2] or c[1].endswith(('spam-filter-ui.js', 'interface-design.js', 'browse-stability.py'))]
    together = [c for c in todo if c not in alone]
    failed = 0
    def report(result):
        nonlocal failed
        (tool, script, extra), code, output, seconds = result
        print(f"{'PASS' if code == 0 else 'FAIL'}  {seconds:6.1f}s  {Path(script).name}{extra}", flush=True)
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
    print(f'{len(todo) - failed} of {len(todo)} passed')
    return 1 if failed else 0


if __name__ == '__main__':
    raise SystemExit(main())
