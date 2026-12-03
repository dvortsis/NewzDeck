#!/usr/bin/env python3
"""Exercise production Watch Folder and SAB handoff logic with local fixtures."""
from __future__ import annotations

import ast
import json
import re
import threading
import time
import uuid
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch


APP = Path(__file__).resolve().parents[2] / 'src/app'


def load_definitions(filename, namespace, names, class_name=None):
    source = APP / filename
    nodes = ast.parse(source.read_text(encoding='utf-8')).body
    if class_name:
        nodes = next(node.body for node in nodes if isinstance(node, ast.ClassDef) and node.name == class_name)
    selected = [node for node in nodes if getattr(node, 'name', None) in names]
    assert len(selected) == len(names)
    exec(compile(ast.Module(body=selected, type_ignores=[]), str(source), 'exec'), namespace)
    return [namespace[name] for name in names]


def watch_retry(root):
    incoming = root / 'watch'
    incoming.mkdir()
    nzb = incoming / 'example.nzb'
    nzb.write_bytes(b'first fixture')
    submitted = []

    def read(path, default):
        return json.loads(path.read_text(encoding='utf-8')) if path.exists() else default

    def submit(provider, parsed, selections, name):
        submitted.append(parsed['raw'])
        return {'added': [{'id': 'fixture'}]}

    ns = dict(globals(), DATA_DIR=root, PORTABLE=None, DEFAULT_WATCH_FOLDER=str(incoming),
              DEFAULT_WATCH_ARCHIVE_PROCESSED=True, json_read=read,
              json_write_compact=lambda path, payload: path.write_text(json.dumps(payload), encoding='utf-8'),
              _download_settings_snapshot=lambda: {'watch_folder_enabled': True, 'watch_archive_processed': True},
              _managed_folder=lambda value, default, subtree: default,
              parse_nzb_bytes=lambda raw, name: {'raw': raw}, recommended_nzb_indices=lambda parsed: [0],
              DOWNLOAD_MANAGER=SimpleNamespace(add_nzb_selection=submit), DIAGNOSTICS=SimpleNamespace(event=lambda *a, **kw: None))
    watcher, = load_definitions('server.py', ns, ['AutomationManager'])

    def instance():
        runner = watcher()
        runner._provider_id = lambda settings: 'provider'
        return runner

    runner = instance()
    runner._watch_once()
    with patch.object(Path, 'rename', side_effect=PermissionError('fixture file is held open')):
        runner._watch_once()
        runner._watch_once()
        assert submitted == [b'first fixture'] and nzb.exists()
    instance()._watch_once()  # retry archiving after a restart
    assert submitted == [b'first fixture'] and not nzb.exists()
    assert (incoming / 'Processed' / nzb.name).read_bytes() == b'first fixture'
    nzb.write_bytes(b'new file with the same name')
    runner = instance()
    runner._watch_once()
    runner._watch_once()
    assert submitted == [b'first fixture', b'new file with the same name']


def sab_handoff(root):
    ns = dict(globals(), _safe_name=lambda value, fallback=None: value or fallback,
              _is_smart_import_context=lambda context: bool(context), SAB_VERSION='fixture')
    uncertain, = load_definitions('sab_engine.py', ns, ['SabSubmissionUncertain'])
    cancel, control, submit, flush = load_definitions('sab_engine.py', ns,
        ['_cancel_pending_ticket', 'control', '_submit_nzb', '_flush_pending_submissions'], 'SabDownloadManager')
    ticket = 'pending-' + '5' * 32
    path = root / f'{ticket}.nzb'
    path.write_bytes(b'queued fixture')
    records = {ticket: {'pending_submit': True, 'pending_path': str(path), 'name': 'Fixture'}}
    tombstones = []
    remote_calls = []

    def reject(*args, **kwargs):
        remote_calls.append(args)
        raise ValueError('fixture API rejected the NZB')

    guard = threading.Lock()
    fake = SimpleNamespace(incoming_dir=root, lock=threading.RLock(), sync_event=threading.Event(),
        _try_kernel_file_lock=lambda lock_path: guard if guard.acquire(blocking=False) else None,
        _release_kernel_file_lock=lambda held: held.release(), _refresh_shared_state=lambda: None,
        _tracked=lambda: records, _mark_removed_locked=lambda nzo, reason: tombstones.append((nzo, reason)),
        _save_state=lambda: None, _touch_job_locked=lambda live: None,
        _ids=lambda nzo, ids: [nzo] if nzo else list(ids or []), snapshot=lambda: {},
        start_background_threads=lambda: None, ensure_running=lambda **kw: None,
        settings_getter=lambda: {}, _priority_value=lambda p: 0, _api=reject,
        _is_transient_control_error=lambda exc: False, _sab_ids_for_name=lambda *a, **kw: None,
        _remove_terminal_history_ids=lambda ids: None)
    fake._cancel_pending_ticket = lambda nzo, action: cancel(fake, nzo, action)
    with guard:
        try:
            control(fake, 'cancel', ticket)
        except ValueError as error:
            assert 'receiving' in str(error)
        else:
            raise AssertionError('An in-flight pending ticket was reported cancelled')
    assert ticket in records and path.exists() and not remote_calls
    assert flush(fake) == 0 and not remote_calls  # cannot submit until absence is provable
    records[ticket]['pending_next_ts'] = 0
    fake._sab_ids_for_name = lambda *args, **kwargs: set()
    fake._event = lambda *args, **kwargs: None

    def interrupt_submission(*args, **kwargs):
        assert records[ticket]['pending_ambiguous_since'] > 0 and guard.locked()
        raise KeyboardInterrupt('simulated exit after the SAB request started')

    fake._submit_nzb = interrupt_submission
    try:
        flush(fake)
    except KeyboardInterrupt:
        pass
    else:
        raise AssertionError('The simulated interruption did not run')
    assert records[ticket]['pending_ambiguous_since'] > 0 and not guard.locked()
    records[ticket]['pending_ambiguous_since'] = time.time()
    assert cancel(fake, ticket, 'remove') and ticket in records
    records[ticket]['pending_ambiguous_since'] = 0
    control(fake, 'remove', ticket)
    assert ticket not in records and not path.exists() and tombstones == [(ticket, 'remove')]
    try:
        submit(fake, 'provider', 'source.nzb', b'temporary', name='Fixture', expected_bytes=10, file_count=1)
    except ValueError:
        pass
    else:
        raise AssertionError('The SAB rejection should propagate')
    assert remote_calls == [('addlocalfile',)] and not list(root.glob('*.nzb'))
    fake._api = lambda *args, **kwargs: {'status': True}
    fake._confirm_new_sab_submission = lambda *args, **kwargs: None
    try:
        submit(fake, 'provider', 'source.nzb', b'temporary', name='Fixture', expected_bytes=10, file_count=1)
    except uncertain as error:
        assert 'could not safely confirm whether SAB accepted' in str(error)
    else:
        raise AssertionError('A response without a job ID should be treated as ambiguous')
    assert not list(root.glob('*.nzb'))


with TemporaryDirectory(prefix='newzdeck-import-audit-') as temp:
    root = Path(temp)
    watch_retry(root)
    sab_handoff(root)
print('PASS: Watch Folder cleanup retry/restart and SAB pending cancellation, ambiguity and failed staging cleanup')
