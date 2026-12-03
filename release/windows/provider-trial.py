#!/usr/bin/env python3
"""Run a separate copy of NewzDeck for a short trial with a real provider.

Usage: provider-trial.py FOLDER [--port 8798]

FOLDER holds the copy's own profile. It must be empty or made by this script, and
never the real NewzDeck profile. The user adds the provider on the page and types
the password there. No download engine starts, and the copy never opens more than
10 connections. Delete FOLDER afterwards to remove the saved provider.
"""
import argparse
import os
import sys
from pathlib import Path

import newsgroups_fixture as fx

MOST_CONNECTIONS = 10


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('folder')
    parser.add_argument('--port', type=int, default=8798)
    options = parser.parse_args()
    root = Path(options.folder).resolve()
    mark = root / 'newzdeck-trial.txt'
    for name in ('LOCALAPPDATA', 'APPDATA', 'PROGRAMDATA'):
        real = Path(os.environ.get(name) or 'C:/nowhere').resolve() / 'NewzDeck'
        if root == real or real in root.parents or root in real.parents:
            sys.exit('Choose a folder outside the real NewzDeck profile.')
    if root.exists() and any(root.iterdir()) and not mark.is_file():
        sys.exit('Choose an empty folder.')
    root.mkdir(parents=True, exist_ok=True)
    mark.write_text('Separate NewzDeck trial profile. Safe to delete.\n', encoding='utf8')
    fx.tempfile.mkdtemp = lambda prefix='': str(root)
    S, _ = fx.load_server()
    providers = S.get_providers
    S.get_providers = lambda: [{**item, 'connections': min(MOST_CONNECTIONS, int(item.get('connections', 20) or 20))} for item in providers()]
    S._AccountCapacityLimiter._ceiling = staticmethod(lambda provider: min(MOST_CONNECTIONS, max(1, int(provider.get('connections', 10) or 10))))
    httpd = S.ThreadingHTTPServer(('127.0.0.1', options.port), S.AppHandler)
    print(f'Trial copy: http://127.0.0.1:{httpd.server_port}', flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    os._exit(0)


if __name__ == '__main__':
    main()
