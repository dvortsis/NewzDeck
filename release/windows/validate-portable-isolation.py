#!/usr/bin/env python3
"""Exercise portable Windows storage, runtime identity and actual loopback downloads."""

import argparse
from contextlib import closing
import ctypes
from ctypes import wintypes
import hashlib
import http.client
import json
import os
from pathlib import Path
import runpy
import secrets
import shutil
import socketserver
import struct
import subprocess
import sys
import tempfile
import threading
import time
import zipfile
import zlib
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[2]
PASSWORD = "newzdeck-synthetic-portable-fixture-pass"
PAYLOAD = b"NewzDeck synthetic portable download.\n"


def fixture_image():
    def chunk(name, data):
        return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))

    width, height = 384, 320
    pixels = b"".join(b"\0" + bytes(channel for x in range(width) for channel in (x % 256, y % 256, (x * y) % 256))
                      for y in range(height))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(pixels)) + chunk(b"IEND", b""))


IMAGE = fixture_image()


class Provider(socketserver.StreamRequestHandler):
    def handle(self):
        try:
            self.serve_articles()
        except ConnectionError:
            pass  # The interruption test deliberately closes live NNTP sockets.

    def serve_articles(self):
        self.wfile.write(b"200 portable fixture ready\r\n")
        authorized = False
        while raw := self.rfile.readline():
            command, _, argument = raw.decode().strip().partition(" ")
            if command == "CAPABILITIES":
                self.wfile.write(b"101 capabilities\r\nVERSION 2\r\nREADER\r\nOVER\r\n.\r\n")
            elif command == "AUTHINFO":
                if argument.startswith("USER "):
                    self.wfile.write(b"381 password required\r\n")
                else:
                    authorized = argument == f"PASS {PASSWORD}"
                    self.wfile.write(b"281 authorized\r\n" if authorized else b"481 rejected\r\n")
            elif command == "GROUP" and authorized:
                self.wfile.write(b"211 2 1 2 alt.portable.fixture\r\n")
            elif command in {"BODY", "ARTICLE"} and authorized:
                self.server.body_requests.append(argument)
                if argument == "<recovery-missing@fixture>" and not getattr(self.server, "recovery_source", False):
                    self.wfile.write(b"430 no such article\r\n")
                    continue
                reply = b"222 body\r\n" if command == "BODY" else b"220 article\r\nSubject: fixture\r\n\r\n"
                if argument == "<handoff@fixture>":
                    # Keep this transfer connected during a cold browser start.
                    # The relocation fixtures below still simulate an idle socket.
                    self.wfile.write(reply)
                    reply = b""
                    self.server.interrupted.set()
                    deadline = time.monotonic() + 48
                    while not self.server.release.wait(0.5):
                        if time.monotonic() >= deadline:
                            return
                        self.wfile.write(b"\r\n")
                blocked = argument in {"<interrupted@fixture>", "<stopped@fixture>", "2"}
                if blocked:
                    self.server.interrupted.set()
                    if not self.server.release.wait(15):
                        return
                filename = {"<interrupted@fixture>": "interrupted.bin", "<stopped@fixture>": "stopped.bin",
                            "<recovery-known@fixture>": "recovered.bin", "<recovery-missing@fixture>": "recovered.bin",
                            "<image@fixture>": "image.png", "2": "interrupted.bin"}.get(argument, "completed.bin")
                payload = IMAGE if argument == "<image@fixture>" else PAYLOAD
                archive_part = {"<recovery-known@fixture>": 1, "<recovery-missing@fixture>": 2}.get(argument)
                if archive_part:
                    header = (f"=ybegin part={archive_part} total=2 line=128 size={len(PAYLOAD) * 2} name={filename}\r\n"
                              f"=ypart begin={len(PAYLOAD) * (archive_part - 1) + 1} end={len(PAYLOAD) * archive_part}\r\n")
                    trailer = f"=yend size={len(payload)} part={archive_part} pcrc32={zlib.crc32(payload):08x}\r\n"
                else:
                    header = f"=ybegin line=128 size={len(payload)} name={filename}\r\n"
                    trailer = f"=yend size={len(payload)} crc32={zlib.crc32(payload):08x}\r\n"
                encoded = bytearray()
                for value in payload:
                    code = (value + 42) % 256
                    if code in (0, 10, 13, 61):
                        encoded.extend((61, (code + 64) % 256))
                    else:
                        encoded.append(code)
                try:
                    chunks = []
                    while encoded:
                        end = 127 if len(encoded) > 128 and encoded[127] == 61 else 128
                        part = bytes(encoded[:end])
                        del encoded[:end]
                        chunks.append((b"." if part.startswith(b".") else b"") + part)
                    lines = b"\r\n".join(chunks)
                    self.wfile.write(reply + header.encode() + lines + b"\r\n" + trailer.encode() + b".\r\n")
                except OSError:
                    return
            elif command == "QUIT":
                self.wfile.write(b"205 bye\r\n")
                return
            else:
                self.wfile.write(b"500 unsupported fixture command\r\n")


def request(port, route, body=None, *, headers=None, status=200, raw=False):
    with_response = http.client.HTTPConnection("127.0.0.1", port, timeout=4)
    try:
        with_response.request("GET" if body is None else "POST", route, None if body is None else json.dumps(body),
                              {"Content-Type": "application/json", **(headers or {})})
        response = with_response.getresponse()
        data = response.read()
        assert response.status == status, (route, response.status, data[:400])
        return data if raw else json.loads(data)
    finally:
        with_response.close()


def until(predicate, description, timeout=20):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        try:
            value = predicate()
            if value:
                return value
        except (OSError, json.JSONDecodeError):
            pass
        time.sleep(0.10)
    raise AssertionError(f"Timed out waiting for {description}")


def start_provider():
    server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Provider)
    server.daemon_threads = True
    server.interrupted = threading.Event()
    server.release = threading.Event()
    server.body_requests = []
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def package(path, *, portable=True):
    shutil.copytree(ROOT / "src/app", path, ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copy2(ROOT / "src/assets/NewzDeck.ico", path / "NewzDeck.ico")
    if portable:
        (path / "NewzDeck.portable").write_text("NewzDeck Portable 1\n", encoding="utf-8")
    return path


def record(package_dir):
    return json.loads((package_dir / "storage/desktop-port.json").read_text(encoding="utf-8"))


def owned_health(info):
    health = request(info["port"], "/api/health?startup=1", headers={"X-NewzDeck-Generation": info["runtime_generation"]})
    return health if all(health.get(key) == info[key] for key in ("package_id", "runtime_generation")) else None


def ownership_headers(info):
    return {"X-NewzDeck-Package": info["package_id"], "X-NewzDeck-Generation": info["runtime_generation"]}


def launch_backend(folder, log, env, *, preferred=0):
    generation = secrets.token_hex(32)
    identity = hashlib.sha256(str(folder.resolve()).casefold().encode()).hexdigest()
    current_env = {**env, "NEWZDECK_PORTABLE_ROOT": str(folder), "NEWZDECK_PORTABLE_ID": identity,
                   "NEWZDECK_PORTABLE_GENERATION": generation, "NEWZDECK_PORT": str(preferred)}
    arguments = [sys.executable, "-B"]
    if env.get("NEWZDECK_TEST_THREAD_DUMPS"):
        arguments += ["-c", 'import faulthandler,runpy,sys; faulthandler.dump_traceback_later(5, repeat=True); runpy.run_path(sys.argv[1], run_name="__main__")']
    with log.open("wb") as stream:
        proc = subprocess.Popen([*arguments, str(folder / "server.py")], env=current_env,
                                stdout=stream, stderr=subprocess.STDOUT)
    return proc, generation


def wait_backend(folder, generation, log):
    def ready():
        info = record(folder)
        return info if info["runtime_generation"] == generation and owned_health(info) else None
    try:
        return until(ready, f"owned backend in {folder.name}")
    except AssertionError as exc:
        raise AssertionError(f"{exc}\n{log.read_text(encoding='utf-8', errors='replace')[-5000:]}") from exc


def save_provider(port, nntp_port):
    return request(port, "/api/providers/save", {"id": "fixture", "host": "127.0.0.1", "port": nntp_port,
                   "ssl": False, "username": "portable-fixture", "password": PASSWORD, "connections": 2})


def add_download(port, filename, message_id, *, subject="", poster=""):
    result = request(port, "/api/downloads/add", {"provider_id": "fixture", "group": "alt.portable.fixture", "items": [
        {"subject": subject, "from": poster, "media": {"filename": filename, "kind": "file"}, "segments": [
            {"part": 1, "message_id": message_id, "bytes": len(PAYLOAD)}]}]})
    return result["added"][0]["id"]


def queue_job(port, ident):
    return next((job for job in request(port, "/api/downloads")["jobs"] if job["id"] == ident), {})


def verify_completed(port, ident):
    def completed():
        job = queue_job(port, ident)
        assert job.get("status") not in {"failed", "cancelled"}, job
        return job if job.get("status") == "completed" else None
    return until(completed, f"download {ident}")


def verify_archive_recovery(port, primary, *, sab_downloads=None):
    secondary = start_provider()
    secondary.recovery_source = True
    try:
        request(port, "/api/providers/save", {"id": "fixture-recovery", "name": "Recovery fixture", "host": "127.0.0.1",
                "port": secondary.server_address[1], "ssl": False, "username": "portable-fixture", "password": PASSWORD,
                "connections": 1, "role": "recovery", "use_browsing": False, "use_previews": False,
                "use_downloads": False, "use_recovery": True})
        manifest = f"""<nzb><file subject="&quot;recovered.bin&quot;"><groups><group>alt.portable.fixture</group></groups>
          <segments><segment bytes="{len(PAYLOAD)}" number="1">recovery-known@fixture</segment>
          <segment bytes="{len(PAYLOAD)}" number="2">recovery-missing@fixture</segment></segments></file></nzb>""".encode()
        with closing(http.client.HTTPConnection("127.0.0.1", port, timeout=5)) as connection:
            connection.request("POST", "/api/nzb/inspect", manifest,
                               {"X-Provider-ID": "fixture", "X-Filename": "recovered.nzb"})
            response = connection.getresponse()
            preview = json.loads(response.read())
            assert response.status == 200, preview
        context = {"provider_id": "fixture", "group": "alt.portable.fixture", "browse_session": "portable-repair.1"}
        request(port, "/api/browse/session", context)
        review = request(port, "/api/articles/archive-recovery/review", {**context, "token": preview["token"],
                         "volumes": [{"total": 2, "segments": [{"part": 1, "message_id": "<recovery-known@fixture>"}]}]})
        assert review["matches"] == [{"index": 0, "volume": 0, "known": 1, "additional": 1}]
        assert "<recovery-known@fixture>" not in primary.body_requests and not secondary.body_requests
        selection = {"review": review["review"], "selected": [0], "collection_name": "Fixture archive recovery"}
        result = request(port, "/api/articles/archive-recovery/queue", selection)
        assert request(port, "/api/articles/archive-recovery/queue", selection) == result
        assert len(result["added"]) == 1
        if sab_downloads is not None:
            assert result["pending_engine_handoff"]
            output = until(lambda: next(sab_downloads.rglob("recovered.bin"), None), "SAB recovery output", timeout=50)
            assert output.read_bytes() == PAYLOAD * 2
            assert "<recovery-missing@fixture>" in primary.body_requests
            assert secondary.body_requests == ["<recovery-missing@fixture>"], secondary.body_requests
            return selection, result
        job_id = result["added"][0]["id"]
        try:
            job = verify_completed(port, job_id)
        except AssertionError as error:
            current = queue_job(port, job_id)
            raise AssertionError((current.get("status"), current.get("error"), current.get("status_detail"),
                                  primary.body_requests, secondary.body_requests)) from error
        assert Path(job["path"]).read_bytes() == PAYLOAD * 2
        assert "<recovery-missing@fixture>" in primary.body_requests
        assert secondary.body_requests == ["<recovery-missing@fixture>"], secondary.body_requests
        return selection, result
    finally:
        request(port, "/api/providers/delete", {"id": "fixture-recovery"})
        secondary.shutdown()
        secondary.server_close()


def exercise_sab_archive_recovery(root, asset):
    folder = package(root / "Installed SAB", portable=False)
    user_root = root / "sab-test-state"
    downloads = user_root / "downloads"
    engine_root = user_root / "sab-engine"
    engine_root.mkdir(parents=True)
    shutil.copyfile(asset, engine_root / "SABnzbd-5.1.3-win64-bin.zip")
    environment = {"NEWZDECK_USER_ROOT": str(user_root), "NEWZDECK_DEFAULT_DOWNLOAD_DIR": str(downloads),
                   "LOCALAPPDATA": str(user_root), "NEWZDECK_DOWNLOAD_ENGINE": "sabnzbd",
                   "NEWZDECK_SERVICE": "0", "NEWZDECK_DESKTOP": "0", "NEWZDECK_NO_OPEN": "1"}
    with patch.dict(os.environ, environment):
        app = runpy.run_path(str(folder / "server.py"), run_name="installed_sab_recovery_fixture")
        engine = app["DOWNLOAD_MANAGER"]
        assert type(engine).__name__ == "SabDownloadManager"
        provider = start_provider()
        server = app["ThreadingHTTPServer"](("127.0.0.1", 0), app["AppHandler"])
        threading.Thread(target=server.serve_forever, daemon=True).start()
        port = server.server_port
        try:
            request(port, "/api/settings/save", {"download_folder": str(downloads), "disk_reserve_gb": 0.25})
            save_provider(port, provider.server_address[1])
            verify_archive_recovery(port, provider, sab_downloads=downloads)
            print("PASS: pinned Installed SAB recovery-only provider, confirmed handoff and output bytes")
        finally:
            engine.stop()
            server.shutdown()
            server.server_close()
            provider.shutdown()
            provider.server_close()


def verify_locked_settings(port, path):
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateFileW.argtypes = (wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p,
                                  wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE)
    kernel.CreateFileW.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = (wintypes.HANDLE,)
    previous = path.read_bytes()
    lock = kernel.CreateFileW(str(path), 0x80000000, 1, None, 3, 0, None)  # Read sharing, no replacement.
    if lock == ctypes.c_void_p(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        request(port, "/api/settings/save", {"ui_theme": "light"}, status=400)
        assert path.read_bytes() == previous
    finally:
        kernel.CloseHandle(lock)


def exercise(root):
    a = package(root / "Portable A Ω")
    b = package(root / "Portable B 日本語")
    installed = package(root / "Installed", portable=False)
    external = root / "external"
    legacy = external / "appdata/Usenet Browser"
    legacy.mkdir(parents=True)
    (legacy / "fixture.txt").write_text("keep", encoding="utf-8")
    env = {**os.environ, "LOCALAPPDATA": str(legacy.parent), "NEWZDECK_NO_OPEN": "1",
           "NEWZDECK_USER_ROOT": str(external / "installed-state"), "NEWZDECK_DOWNLOAD_ENGINE": "legacy",
           "NEWZDECK_DEFAULT_DOWNLOAD_DIR": str(external / "installed-downloads"),
           "NEWZDECK_PORT_FILE": str(external / "installed.port"), "NEWZDECK_DESKTOP": "1",
           "PYTHONUTF8": "1"}
    procs = []
    provider = start_provider()
    try:
        log_a = root / "backend-a.log"
        proc_a, gen_a = launch_backend(a, log_a, env)
        procs.append(proc_a)
        own_a = wait_backend(a, gen_a, log_a)
        port_a = own_a["port"]
        assert legacy.is_dir(), "Portable startup moved installed legacy data"
        assert not (external / "installed-state").exists()
        assert not (external / "installed-downloads").exists()
        assert not (external / "installed.port").exists()
        assert request(port_a, "/api/health?startup=1").get("runtime_generation") is None
        assert request(port_a, "/api/diagnostics/ping")["ok"]
        assert request(port_a, "/api/diagnostics")["downloads"]["counts"]["queued"] == 0
        report = request(port_a, "/api/diagnostics/report")["report"]
        assert report.startswith("NewzDeck Diagnostics v") and "Recent events:" in report
        assert b"<title>NewzDeck Portable</title>" in request(port_a, "/", raw=True)

        for route in ("/api/update/online-install", "/api/update/install", "/api/service/install",
                      "/api/service/control", "/api/app/taskbar-identify", "/api/portable/shutdown"):
            request(port_a, route, {}, status=403)
        request(port_a, "/api/settings/save", {"download_folder": str(external / "escape")}, status=400)
        request(port_a, "/api/settings/save", {"watch_folder": "watch-nzb/../../escape"}, status=400)
        request(port_a, "/api/automation/config/save", {"movie_roots": [str(external)]}, status=400)
        assert not (external / "escape").exists()

        request(port_a, "/api/settings/save", {"download_folder": "downloads/Media Ω", "ui_theme": "aurora",
                                               "watch_folder": "watch-nzb/inbox", "disk_reserve_gb": 0.25})
        (a / "storage/library/Movies").mkdir()
        request(port_a, "/api/automation/config/save", {"movie_roots": ["library/Movies"]})
        library_file = a / 'storage/data/media-library.json'
        library_file.parent.mkdir(parents=True, exist_ok=True)
        library_file.write_text(json.dumps([{'id': 'portable-film', 'kind': 'movie', 'title': 'C:\\Title, not a path',
                                             'root_folder': '@storage/library/Movies',
                                             'movie_file': {'path': '@storage/library/Movies/Portable.mp4'}}]), encoding='utf-8')
        backup = request(port_a, '/api/config/backup')
        assert backup['media_automation']['config']['movie_roots'] == ['@storage/library/Movies']
        assert backup['media_automation']['library'][0]['title'] == 'C:\\Title, not a path'
        assert backup['media_automation']['library'][0]['movie_file']['path'] == '@storage/library/Movies/Portable.mp4'
        state_file = a / "storage/data/settings.json"
        assert json.loads(state_file.read_text(encoding="utf-8"))["download_folder"] == "@storage/downloads/Media Ω"
        verify_locked_settings(port_a, state_file)
        assert save_provider(port_a, provider.server_address[1])["provider"]["has_password"]
        assert PASSWORD.encode() not in (a / "storage/data/providers.json").read_bytes()
        assert request(port_a, "/api/providers/test", {"provider_id": "fixture"})["ok"]

        with (root / "installed.log").open("wb") as stream:
            proc_installed = subprocess.Popen([sys.executable, "-B", str(installed / "server.py")],
                                              env={**env, "NEWZDECK_PORT": "8765"}, stdout=stream, stderr=subprocess.STDOUT)
        procs.append(proc_installed)
        installed_port = until(lambda: int((external / "installed.port").read_text() or 0), "installed runtime")
        assert not request(installed_port, "/api/health?startup=1").get("portable", False)
        assert (external / "installed-state/fixture.txt").read_text() == "keep"

        (b / "storage").mkdir()
        shutil.copy2(a / "storage/desktop-port.json", b / "storage/desktop-port.json")
        log_b = root / "backend-b.log"
        proc_b, gen_b = launch_backend(b, log_b, env, preferred=port_a)
        procs.append(proc_b)
        own_b = wait_backend(b, gen_b, log_b)
        assert len({port_a, own_b["port"], installed_port}) == 3
        assert own_b["package_id"] != own_a["package_id"]
        request(port_a, "/api/portable/shutdown", {}, headers=ownership_headers(own_b), status=403)
        assert owned_health(own_a) and owned_health(own_b)

        duplicate, _ = launch_backend(a, root / "duplicate.log", env, preferred=port_a)
        procs.append(duplicate)
        assert duplicate.wait(timeout=8) != 0 and record(a) == own_a

        recovery_selection, recovery_receipt = verify_archive_recovery(port_a, provider)

        completed_id = add_download(port_a, "completed.bin", "<completed@fixture>",
                                    subject='C:\\Ordinary subject', poster='@storage/literal-poster')
        completed = verify_completed(port_a, completed_id)
        assert Path(completed["path"]).read_bytes() == PAYLOAD
        assert Path(completed["path"]).is_relative_to(a / "storage/downloads")
        pending_id = add_download(port_a, "interrupted.bin", "<interrupted@fixture>")
        assert provider.interrupted.wait(10), queue_job(port_a, pending_id)
        proc_a.kill()  # Simulate interruption before the provider sends the body.
        proc_a.wait(timeout=8)
        provider.release.set()

        # Recreate a crash between the old link and unlink steps of flat output.
        root_downloads = a / 'storage/downloads/Media Ω'
        staging = root_downloads / 'interrupted-flat-stage'
        staging.mkdir()
        staged = staging / 'completed.bin'
        os.link(Path(completed['path']), staged)
        queue_path = a / 'storage/data/downloads.json'
        queue = json.loads(queue_path.read_text(encoding='utf-8'))
        item = next(job for job in queue['jobs'] if job['id'] == completed_id)
        assert item['subject'] == 'C:\\Ordinary subject' and item['poster'] == '@storage/literal-poster'
        relative_stage = '@storage/' + staging.relative_to(a / 'storage').as_posix()
        item.update(path=relative_stage + '/completed.bin', post_status='queued', flat_output_requested=True,
                    flat_output_done=False, flat_output_plan={'completed.bin': 'completed.bin'}, flat_output_staging=relative_stage)
        queue_path.write_text(json.dumps(queue), encoding='utf-8')

        moved = root / "Relocated Ω space"
        a.rename(moved)
        log_moved = root / "backend-moved.log"
        proc_moved, generation = launch_backend(moved, log_moved, env, preferred=port_a)
        procs.append(proc_moved)
        own_moved = wait_backend(moved, generation, log_moved)
        moved_port = own_moved["port"]
        same_recovery = request(moved_port, "/api/articles/archive-recovery/queue", recovery_selection)
        assert same_recovery == recovery_receipt
        assert queue_job(moved_port, recovery_receipt["added"][0]["id"])["status"] == "completed"
        assert own_moved["package_id"] != own_a["package_id"] and owned_health(own_b)
        settings = request(moved_port, "/api/settings")
        assert settings["ui_theme"] == "aurora"
        assert settings["download_folder"] == str(moved / "storage/downloads/Media Ω")
        assert not request(moved_port, "/api/providers")["providers"][0]["has_password"]
        final_path = moved / 'storage/downloads/Media Ω/completed.bin'
        recovered = until(lambda: (job if Path((job := queue_job(moved_port, completed_id)).get('path') or '.') == final_path else None),
                          'interrupted flat-output journal')
        assert Path(recovered['path']).read_bytes() == PAYLOAD
        assert Path(recovered['path']).stat().st_nlink == 1
        assert request(moved_port, '/api/config/restore', backup)['ok']
        moved_backup = request(moved_port, '/api/config/backup')
        assert moved_backup['media_automation']['library'][0]['movie_file']['path'] == '@storage/library/Movies/Portable.mp4'
        assert queue_job(moved_port, pending_id)["status"] == "queued"
        save_provider(moved_port, provider.server_address[1])
        assert Path(verify_completed(moved_port, pending_id)["path"]).read_bytes() == PAYLOAD

        provider.interrupted.clear()
        provider.release.clear()
        stopped_id = add_download(moved_port, "stopped.bin", "<stopped@fixture>")
        assert provider.interrupted.wait(10), queue_job(moved_port, stopped_id)
        request(moved_port, "/api/portable/shutdown", {}, headers=ownership_headers(own_moved))
        try:
            assert proc_moved.wait(timeout=12) == 0
        except (subprocess.TimeoutExpired, AssertionError) as exc:
            raise AssertionError(log_moved.read_text(encoding="utf-8", errors="replace")[-12000:]) from exc
        assert record(moved) == own_moved
        provider.release.set()
        log_restart = root / "backend-restart.log"
        restarted, generation = launch_backend(moved, log_restart, env, preferred=moved_port)
        procs.append(restarted)
        own_restarted = wait_backend(moved, generation, log_restart)
        restarted_port = own_restarted["port"]
        assert restarted_port == moved_port, "Available remembered browser origin was lost"
        assert queue_job(restarted_port, stopped_id)["status"] == "queued"
        save_provider(restarted_port, provider.server_address[1])
        assert Path(verify_completed(restarted_port, stopped_id)["path"]).read_bytes() == PAYLOAD
        request(restarted_port, "/api/portable/shutdown", {}, headers=ownership_headers(own_restarted))
        assert restarted.wait(timeout=12) == 0
        request(own_b["port"], "/api/portable/shutdown", {}, headers=ownership_headers(own_b))
        assert proc_b.wait(timeout=12) == 0

        blocked = package(root / "Blocked")
        (blocked / "storage").write_text("file where a directory is required")
        proc_blocked, _ = launch_backend(blocked, root / "blocked.log", env)
        procs.append(proc_blocked)
        assert proc_blocked.wait(timeout=8) != 0 and not (blocked / "storage/desktop-port.json").exists()
        linked = package(root / "Linked")
        shutil.copy2(moved / "storage/data/settings.json", root / "outside-settings.json")
        (linked / "storage/data").mkdir(parents=True)
        os.link(root / "outside-settings.json", linked / "storage/data/settings.json")
        proc_linked, _ = launch_backend(linked, root / "linked.log", env)
        procs.append(proc_linked)
        assert proc_linked.wait(timeout=8) != 0 and not (linked / "storage/desktop-port.json").exists()
        assert b"requires an ordinary file" in (root / "linked.log").read_bytes()
        print("PASS: source startup, installed coexistence, collision, generation ownership, safe paths, session password, completed and interrupted relocation, clean stop and resume")
    finally:
        provider.release.set()
        provider.shutdown()
        provider.server_close()
        for proc in procs:
            if proc.poll() is None:
                proc.kill()
                proc.wait(timeout=8)


def browser_processes(profile, *, close=False, private=None):
    # Limit inspection and cleanup to the three explicitly generated profile paths.
    script = r"""
      $phaseProfile = $env:NEWZDECK_TEST_BROWSER_PROFILE
      $phaseProcesses = @(Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe' OR Name='firefox.exe'" |
          Where-Object { $_.CommandLine -and
              ($_.CommandLine.Contains('--user-data-dir=' + $phaseProfile) -or
               ($_.Name -eq 'firefox.exe' -and $_.CommandLine.Contains('--profile') -and
                $_.CommandLine.Contains($phaseProfile))) })
      if ($env:NEWZDECK_TEST_CLOSE_BROWSER -eq '1') {
          foreach ($phaseProcess in $phaseProcesses) {
              Stop-Process -Id $phaseProcess.ProcessId -ErrorAction SilentlyContinue
          }
      } else {
          foreach ($phaseProcess in $phaseProcesses) {
              $phaseFirefox = $phaseProcess.Name -eq 'firefox.exe'
              $phaseIsolated = if ($phaseFirefox) { $phaseProcess.CommandLine.Contains('--no-remote') } else {
                  $phaseProcess.CommandLine.Contains('--disable-sync') -and -not $phaseProcess.CommandLine.Contains('--no-sandbox')
              }
              $phasePrivate = $phaseProcess.CommandLine -match '(--inprivate|--incognito|--private-window)(\s|$)'
              if ($phaseIsolated -and ($env:NEWZDECK_TEST_PRIVATE_BROWSER -eq '' -or
                  $phasePrivate -eq ($env:NEWZDECK_TEST_PRIVATE_BROWSER -eq '1'))) {
                  Write-Output $phaseProcess.ProcessId
              }
          }
      }
    """
    result = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script], check=True,
                            capture_output=True, timeout=12, creationflags=subprocess.CREATE_NO_WINDOW,
                            env={**os.environ, "NEWZDECK_TEST_BROWSER_PROFILE": str(profile),
                                 "NEWZDECK_TEST_CLOSE_BROWSER": "1" if close else "0",
                                 "NEWZDECK_TEST_PRIVATE_BROWSER": "" if private is None else "1" if private else "0"})
    return result.stdout.splitlines()


def wait_for_windows_process(pid):
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
    kernel.WaitForSingleObject.restype = wintypes.DWORD
    kernel.CloseHandle.argtypes = (wintypes.HANDLE,)
    handle = kernel.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
    if not handle:
        if ctypes.get_last_error() == 87:  # ERROR_INVALID_PARAMETER: process already exited
            return
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        assert kernel.WaitForSingleObject(handle, 15000) == 0, f"Process {pid} still running after shutdown"
    finally:
        kernel.CloseHandle(handle)


def browser_probe_window(marker, *, excluding=None):
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    user32.GetWindowTextW.argtypes = (wintypes.HWND, wintypes.LPWSTR, ctypes.c_int)
    user32.GetWindowThreadProcessId.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.DWORD))
    enum_callback = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user32.EnumWindows.argtypes = (enum_callback, wintypes.LPARAM)
    results = []

    @enum_callback
    def inspect(hwnd, _):
        title = ctypes.create_unicode_buffer(512)
        user32.GetWindowTextW(hwnd, title, len(title))
        if hwnd != excluding and title.value.startswith(marker + " "):
            pid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            results.append((hwnd, pid.value, title.value))
        return True

    user32.EnumWindows(inspect, 0)
    if results:
        assert len(results) == 1, "The test must identify exactly one NewzDeck window"
        return results[0]
    return None


def install_browser_mode_probe(folder):
    # The probe is added to the extracted test copy. It never runs in the release UI.
    marker = "NewzDeck verify " + secrets.token_hex(8)
    script = """<script>
    setTimeout(() => {
      let observed = 'blocked';
      try {
        observed = localStorage.getItem('newzdeck-mode-probe') ? 'warm' : 'cold';
        localStorage.setItem('newzdeck-mode-probe', 'seen');
      } finally {
        const frame = Math.round(window.outerHeight - window.innerHeight);
        document.title = %s + ' ' + observed + ' frame-' + frame;
      }
    }, 200);
    </script>""" % json.dumps(marker)
    index = folder / "static/index.html"
    document = index.read_text(encoding="utf-8")
    assert "</body>" in document
    index.write_text(document.replace("</body>", script + "</body>", 1), encoding="utf-8")
    return marker


def verify_native_privacy(folder, info, profile, browser, marker, processes, root, provider):
    def profile_for(private):
        return profile.with_name("firefox-private" if private else "firefox") if browser == "firefox" else profile

    def observe(expected, current_profile, *, excluding=None):
        window = until(lambda: browser_probe_window(marker, excluding=excluding), f"{browser} test window")
        assert window[2].startswith(f"{marker} {expected}"), window[2]
        assert str(window[1]).encode() in browser_processes(current_profile), "Fixture window must belong to the test profile"
        caption_gap = int(window[2].split("frame-", 1)[1].split()[0])
        assert 1 <= caption_gap <= 62, f"{browser} reserved {caption_gap}px above its app content"
        style = user32.GetWindowLongW(window[0], -16)
        assert style & 0x00080000, f"{browser} lost its Windows system menu"
        return window[0]

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    user32.PostMessageW.argtypes = (wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
    user32.IsWindow.argtypes = (wintypes.HWND,)
    user32.GetWindowLongW.argtypes = (wintypes.HWND, ctypes.c_int)
    user32.GetWindowLongW.restype = wintypes.LONG
    port = info["port"]
    old = observe("cold", profile_for(True))
    provider.interrupted.clear()
    provider.release.clear()
    before = provider.body_requests.count("<handoff@fixture>")
    job = add_download(port, f"{browser}-handoff.bin", "<handoff@fixture>")
    assert provider.interrupted.wait(10), queue_job(port, job)
    request(port, "/api/settings/save", {"desktop_private_browsing": False})
    pending = request(port, "/api/app/browser-window/start", {})
    token = pending["token"]
    until(lambda: request(port, "/api/app/browser-window/status", {"token": token})["status"] == "ready",
          f"{browser} window-specific handoff acknowledgement", timeout=35)
    hwnd = observe("cold", profile_for(False), excluding=old)
    assert hwnd != old and user32.IsWindow(old), "A replacement must acknowledge while the previous window is still usable"
    assert request(port, "/api/app/browser-window/ready", {"token": token})["accepted"] is False
    assert user32.PostMessageW(old, 0x0010, 0, 0), "The old test window could not be closed"
    until(lambda: not user32.IsWindow(old), f"{browser} superseded test window shutdown")
    assert queue_job(port, job)["status"] == "downloading"
    provider.release.set()
    assert Path(verify_completed(port, job)["path"]).read_bytes() == PAYLOAD
    sent = provider.body_requests.count("<handoff@fixture>") - before
    assert sent == 1, f"{browser} handoff caused {sent} transfer attempts"

    current_private = False
    for private, expected in ((False, "warm"), (True, "cold")):
        request(port, "/api/settings/save", {"desktop_private_browsing": private})
        assert user32.PostMessageW(hwnd, 0x0010, 0, 0), "The test window could not be closed"
        current_profile = profile_for(current_private)
        until(lambda: browser_probe_window(marker) is None and not browser_processes(current_profile), f"{browser} window and profile shutdown")
        until(lambda: (owned_health(info) or {}).get("desktop_heartbeat_age_seconds", 0) > 6.5,
              f"{browser} old-window heartbeat expiry")
        launcher = subprocess.Popen([str(folder / "NewzDeck.exe")], cwd=root)
        processes.append(launcher)
        until(lambda: browser_processes(profile_for(private), private=private), f"{browser} persisted launch arguments")
        hwnd = observe(expected, profile_for(private))
        current_private = private
        assert launcher.wait(timeout=28) == 0
        assert owned_health(info), "A window replacement must keep the backend generation"


def exercise_launcher(root, launcher_dir, runtime_dir, archive, *, verify_privacy=False):
    processes = []
    runtimes = []
    profiles = []
    provider = start_provider()
    try:
        for browser, executable in (("edge", "msedge"), ("chrome", "chrome"), ("firefox", "firefox-private")):
            folder = root / f"Native {browser} Ω"
            if archive:
                with zipfile.ZipFile(archive) as zipped:
                    assert zipped.read("NewzDeck.portable").strip() == b"NewzDeck Portable 1"
                    zipped.extractall(folder)
            else:
                package(folder)
                for helper in ("Launcher", "Service", "Tray", "Picker", "Thumb"):
                    dest = "NewzDeck.exe" if helper == "Launcher" else f"NewzDeck{helper}.exe"
                    shutil.copy2(launcher_dir / f"NewzDeck{helper}.exe", folder / dest)
            shutil.copytree(runtime_dir, folder / "runtime")
            marker = install_browser_mode_probe(folder) if verify_privacy else None
            data = folder / "storage/data"
            data.mkdir(parents=True, exist_ok=True)
            (data / "settings.json").write_text(json.dumps({"desktop_browser": browser}), encoding="utf-8")
            if runtimes:
                (folder / "storage/desktop-port.json").write_text(json.dumps(runtimes[0]), encoding="utf-8")
            profile = folder / "storage/browser-profile" / executable
            profiles.append(profile)
            if browser == "firefox":
                profiles.append(profile.with_name("firefox"))
            launcher = subprocess.Popen([str(folder / "NewzDeck.exe")], cwd=root)
            processes.append(launcher)

            def fresh_record():
                info = record(folder)
                if runtimes and info["runtime_generation"] == runtimes[0]["runtime_generation"]:
                    return None
                return info if owned_health(info) else None

            info = until(fresh_record, f"native {browser} launcher backend", timeout=36)
            info["backend_pid"] = request(info["port"], "/api/health")["backend_pid"]
            runtimes.append(info)
            until(lambda: browser_processes(profile, private=True), f"{browser} dedicated profile and default private launch flags")
            until(lambda: (owned_health(info) or {}).get("desktop_heartbeat_seen"), f"{browser} desktop heartbeat", timeout=30)
            assert (profile / ("user.js" if browser == "firefox" else "Default/Preferences")).is_file()
            assert launcher.wait(timeout=28) == 0
            save_provider(info["port"], provider.server_address[1])
            if marker:
                verify_native_privacy(folder, info, profile, browser, marker, processes, root, provider)
            for helper in ("Service", "Tray"):
                assert subprocess.run([str(folder / f"NewzDeck{helper}.exe"), "--portable-validation"], timeout=6).returncode == 1
            media = {"provider_id": "fixture", "group": "alt.portable.fixture",
                     "media": {"kind": "image", "filename": "image.png"},
                     "segments": [{"part": 1, "message_id": "<image@fixture>", "bytes": len(IMAGE)}]}
            preview = request(info["port"], "/api/preview/prepare", media)
            assert request(info["port"], preview["url"], raw=True) == IMAGE
            thumbnail = request(info["port"], "/api/thumbnail/image", media)
            assert thumbnail["method"] == "native-wic", thumbnail
            assert list((folder / "storage/thumbnail-cache").rglob("*.jpg"))

        assert len({entry["package_id"] for entry in runtimes}) == len(runtimes)
        assert len({entry["port"] for entry in runtimes}) == len(runtimes)
        assert all(owned_health(entry) for entry in runtimes)
        print("PASS: native Portable launcher, default-private launch arguments in Edge, Chrome, and Firefox, independent profiles and ports, preview and WIC thumbnail, service/tray guards")
        if verify_privacy:
            print("PASS: native window handoff and private browser storage isolation in Edge, Chrome, and Firefox")
    finally:
        provider.release.set()
        provider.shutdown()
        provider.server_close()
        for proc in processes:
            if proc.poll() is None:
                proc.kill()
                proc.wait(timeout=8)
        for profile in profiles:
            browser_processes(profile, close=True)
        for info in runtimes:
            try:
                request(info["port"], "/api/portable/shutdown", {}, headers=ownership_headers(info))
            except OSError:
                pass
        for info in runtimes:
            wait_for_windows_process(info["backend_pid"])


def main():
    if os.name != "nt":
        raise SystemExit("The portable isolation validator requires Windows.")
    parser = argparse.ArgumentParser(description=__doc__)
    payload = parser.add_mutually_exclusive_group()
    payload.add_argument("--launcher-dir", type=Path, help="directory with the five source-built Go helpers")
    payload.add_argument("--portable-zip", type=Path, help="locally built Portable ZIP")
    parser.add_argument("--runtime-dir", type=Path, help="extracted CPython 3.12.10 Windows embeddable runtime")
    parser.add_argument("--verify-browser-mode", action="store_true", help="observe private and regular browser storage through disposable test windows")
    parser.add_argument("--sab-recovery-zip", type=Path, help="pinned SABnzbd 5.1.3 asset for the Installed recovery integration")
    args = parser.parse_args()
    if bool(args.launcher_dir or args.portable_zip) != bool(args.runtime_dir):
        parser.error("Provide --runtime-dir and either --launcher-dir or --portable-zip for native browser testing.")
    if args.verify_browser_mode and not args.runtime_dir:
        parser.error("--verify-browser-mode requires native browser testing.")
    temporary = tempfile.TemporaryDirectory(prefix="newzdeck-portable-isolation-")
    try:
        folder = Path(temporary.name)
        exercise(folder)
        if args.sab_recovery_zip:
            exercise_sab_archive_recovery(folder, args.sab_recovery_zip)
        if args.runtime_dir:
            exercise_launcher(folder, args.launcher_dir, args.runtime_dir, args.portable_zip, verify_privacy=args.verify_browser_mode)
    finally:
        # A system-managed browser transfer can briefly retain one of the
        # fixture's temporary files after all its windows and processes close.
        for attempt in range(20):
            try:
                temporary.cleanup()
                break
            except PermissionError as error:
                if getattr(error, "winerror", None) not in {5, 32} or attempt == 19:
                    raise
                time.sleep(0.25)


if __name__ == "__main__":
    main()
