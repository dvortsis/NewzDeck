#!/usr/bin/env python3
"""Verify opt-in SQLite FTS5 local header index: isolation, resets, cap, search, offline browse, backup exclusion."""
from __future__ import annotations

import http.client
import importlib
import json
import os
import sqlite3
import subprocess
import sys
from contextlib import closing, nullcontext
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[2]
APP_DIR = ROOT / "src" / "app"
sys.path.insert(0, str(APP_DIR))


def load_isolated_app(root: Path, *, portable: bool = False):
    for key in list(os.environ):
        if key.startswith(("NEWZDECK_", "USENET_BROWSER_")):
            os.environ.pop(key)
    os.environ["NEWZDECK_USER_ROOT"] = str(root)
    os.environ["NEWZDECK_DEFAULT_DOWNLOAD_DIR"] = str(root / "downloads")
    if portable:
        pkg = root / "portable-pkg"
        pkg.mkdir(parents=True, exist_ok=True)
        os.environ["NEWZDECK_PORTABLE_ROOT"] = str(pkg)
        os.environ["NEWZDECK_PORTABLE_ID"] = "index-fixture"
        os.environ["NEWZDECK_PORTABLE_GENERATION"] = "index-gen-1"
    os.environ["LOCALAPPDATA"] = str(root / "local")
    os.environ["APPDATA"] = str(root / "roaming")
    os.environ["USERPROFILE"] = str(root)
    sys.modules.pop("portable_runtime", None)
    sys.modules.pop("header_index", None)
    sys.modules.pop("server", None)
    import server as app
    return importlib.reload(app)


def post_json(port: int, path: str, body: dict | None = None, *, status: int = 200) -> dict:
    with closing(http.client.HTTPConnection("127.0.0.1", port, timeout=10)) as conn:
        if body is None:
            conn.request("GET", path)
        else:
            conn.request("POST", path, json.dumps(body).encode("utf-8"), {"Content-Type": "application/json"})
        resp = conn.getresponse()
        raw = resp.read().decode("utf-8")
        data = json.loads(raw) if raw else {}
        assert resp.status == status, (path, resp.status, data)
        return data


def sample_article(num: int, name: str, *, kind: str = "image", ext: str = "jpg", group: str = "alt.idx.photos", size: int = 250000):
    return {
        "article": num,
        "message_id": f"<idx-{num}-{group}@fixture.invalid>",
        "subject": f'Album {name} "{name}" yEnc (1/1)',
        "from": "Indexer <poster@example.invalid>",
        "date": f"Sun, 15 Nov 2026 12:{num % 60:02d}:00 +0000",
        "bytes": size,
        "complete": True,
        "segment_count": 1,
        "segment_total": 1,
        "group": group,
        "media": {"kind": kind, "filename": name, "extension": ext},
        "segments": [{"part": 1, "article": num, "message_id": f"<idx-{num}-{group}@fixture.invalid>", "bytes": size}],
    }


def legacy_reposts(root):
    from header_index import LocalHeaderIndex
    scope = ('legacy', 'photos')
    idx = LocalHeaderIndex(root)
    idx.set_group_enabled(*scope, True)

    def part(number, ordinal):
        item = sample_article(number, 'camera.jpg')
        item.update(segment_total=2, complete=False)
        item['segments'][0]['part'] = ordinal
        return item

    # Seed two pre-migration rows as a legacy index would have stored them.
    idx.ingest_articles(*scope, [sample_article(n, 'camera.jpg') for n in (102, 101)])
    with closing(sqlite3.connect(idx._db_path())) as db, db:
        for number in (102, 101):
            db.execute('UPDATE headers SET raw_json=? WHERE article=?',
                       (json.dumps(part(number, number - 100)), number))
        db.execute('PRAGMA user_version=0')

    idx = LocalHeaderIndex(root)
    original, = idx.search(scope[0])['articles']
    assert original['complete']
    idx.ingest_articles(*scope, [part(201, 1), part(102, 2)])
    posts = sorted(idx.search(scope[0])['articles'], key=lambda post: post['article'])
    assert [post['complete'] for post in posts] == [True, False]
    assert [[(seg['part'], seg['article'], seg['message_id']) for seg in p['segments']] for p in posts] == [
        [(1, 101, part(101, 1)['message_id']), (2, 102, part(102, 2)['message_id'])], [(1, 201, part(201, 1)['message_id'])]]


def provider_read_faults(app):
    records = [{'id': 'keep', 'host': 'fixture.invalid'}]
    app.PROVIDERS_FILE.parent.mkdir(parents=True, exist_ok=True)
    app.PROVIDERS_FILE.write_bytes(b'{unfinished')
    with patch.object(app, '_PROVIDERS_CACHE_MTIME_NS', None):
        try:
            app.get_providers()
        except ValueError as exc:
            assert 'providers.json' in str(exc)
        else:
            raise AssertionError('Cold read accepted corrupt providers')
    for fault in ('corrupt', 'locked'):
        app.PROVIDERS_FILE.write_text(json.dumps(records), encoding='utf-8-sig')
        assert app.get_providers(for_update=True) == records
        if fault == 'corrupt':
            app.PROVIDERS_FILE.write_bytes(b'{unfinished')
        before = app.PROVIDERS_FILE.read_bytes()
        stamp = app._PROVIDERS_CACHE_MTIME_NS
        lock = patch.object(Path, 'read_text', side_effect=PermissionError('locked')) if fault == 'locked' else nullcontext()
        with lock:
            with patch.object(app, '_provider_file_mtime_ns', return_value=stamp + 1):
                assert app.get_providers() == records and app._PROVIDERS_CACHE_MTIME_NS == stamp
            try:
                app.save_providers([])
            except ValueError as exc:
                assert 'providers.json' in str(exc)
            else:
                raise AssertionError('Mutation accepted unreadable providers')
        assert app.PROVIDERS_FILE.read_bytes() == before
    app.PROVIDERS_FILE.write_text(json.dumps(records), encoding='utf-8-sig')
    app.save_providers(records)
    assert app.get_providers() == records


def main():
    from header_index import LocalHeaderIndex, build_fts_query, merge_ranges, range_gaps
    from portable_runtime import PortableRuntime

    # 1. Verify SQLite FTS5 in current Python and pinned embeddable python312 (if present)
    assert LocalHeaderIndex(Path(ROOT / "src" / "app")).fts5_available(), "SQLite FTS5 must be enabled"
    pinned_py = Path(os.environ.get("LOCALAPPDATA", "")) / "Temp" / "newzdeck-phase2-toolchain" / "python312" / "python.exe"
    if pinned_py.is_file():
        probe = subprocess.check_output([
            str(pinned_py), "-c",
            "import sqlite3; c=sqlite3.connect(':memory:'); c.execute('CREATE VIRTUAL TABLE t USING fts5(x)'); print('ok')",
        ], text=True).strip()
        assert probe == "ok", probe

    # 2. Range/gap helpers & safe FTS5 query escaping
    merged = merge_ranges([[10, 20], [21, 30], [50, 60]])
    assert merged == [[10, 30], [50, 60]], merged
    assert range_gaps(merged) == [[31, 49]]
    q = build_fts_query('Poster (2026) "foo:bar" -NOT AND sample.jpg')
    assert '"Poster"*' in q and '"foo"*' in q and '"bar"*' in q and "NOT" not in q.split() and "AND" in q.split(), q

    with TemporaryDirectory(prefix="newzdeck-header-index-") as td:
        root = Path(td)
        legacy_reposts(root / "legacy")
        # 3. Direct LocalHeaderIndex unit checks: default-off opt-in, reset detection, storage cap with WAL/SHM, rebuild, clear
        idx = LocalHeaderIndex(root / "unit-data")
        assert idx.ingest_articles("acct1", "alt.idx.photos", [sample_article(10, "ignored.jpg")], range_start=1, range_end=10)["skipped"] is True

        grp_meta = idx.set_group_enabled("acct1", "alt.idx.photos", True)
        assert grp_meta["enabled"] is True
        idx.set_group_enabled("acct1", "alt.idx.videos", True)

        res1 = idx.ingest_articles(
            "acct1", "alt.idx.photos",
            [sample_article(n, f"Movie_Poster_{n}.jpg") for n in range(100, 120)],
            range_start=100, range_end=119, group_low=1, group_high=200,
        )
        assert res1["indexed"] == 20 and res1["ranges"] == [[100, 119]]
        video_arts = []
        for n in range(200, 210):
            art = sample_article(n, f"Trailer_{n}.mp4", kind="video", ext="mp4", group="alt.idx.videos")
            art["date"] = f"Mon, 16 Nov 2026 12:{n % 60:02d}:00 +0000"
            video_arts.append(art)
        res2 = idx.ingest_articles(
            "acct1", "alt.idx.videos",
            video_arts,
            range_start=200, range_end=209, group_low=1, group_high=300,
        )
        assert res2["indexed"] == 10

        # Cross-group FTS5 search across both opted-in groups
        cross = idx.search("acct1", "Poster OR Trailer")
        # Operator words are ignored. All trailers, and only trailers, also match the poster address.
        assert {row['article'] for row in cross['articles']} == set(range(200, 210))
        cross_trailer = idx.search("acct1", "Trailer")
        assert cross_trailer["total"] == 10 and "alt.idx.videos" in cross_trailer["groups_searched"]
        cross_all = idx.search("acct1", "", kind="media")
        assert cross_all["total"] == 30 and set(cross_all["groups_searched"]) == {"alt.idx.photos", "alt.idx.videos"}

        oldest = idx.browse_offline("acct1", "alt.idx.photos", direction="oldest", anchor=118, page=4)
        assert [a["article"] for a in oldest["articles"]] == [118, 119] and oldest["paging"]["page"] == 1
        empty = idx.browse_offline("acct1", "alt.idx.photos", since_article=119)
        assert empty["articles"] == [] and empty["paging"]["page_count"] == 0

        # Disabling stops future ingestion immediately
        idx.set_group_enabled("acct1", "alt.idx.photos", False)
        assert idx.ingest_articles("acct1", "alt.idx.photos", [sample_article(500, "ShouldNotIngest.jpg")], range_start=490, range_end=505)["skipped"] is True
        idx.set_group_enabled("acct1", "alt.idx.photos", True)

        # Provider article-number reset detection clears stale rows cleanly
        reset_res = idx.ingest_articles(
            "acct1", "alt.idx.photos",
            [sample_article(5, "東京 camera ResetPoster_5.jpg")],
            range_start=1, range_end=10, group_low=1, group_high=20,
        )
        assert reset_res["reset_detected"] is True
        after_reset = idx.search("acct1", "", group="alt.idx.photos")
        assert after_reset["total"] == 1 and after_reset["articles"][0]["article"] == 5

        idx.ingest_articles("acct1", "alt.idx.photos", [sample_article(6, "camera.jpg")])
        unicode_page = idx.search("acct1", "東京 camera", page=4)
        assert (unicode_page["page"], unicode_page["total"], [a["article"] for a in unicode_page["articles"]]) == (1, 1, [5])

        # Cap enforcement including DB+WAL/SHM/journal bytes
        many = [sample_article(1000 + n, f"Cap_{n}_" + ("x" * 120) + ".jpg") for n in range(600)]
        with idx._read_connect() as reader:
            count_before = reader.execute("SELECT COUNT(*) FROM headers").fetchone()[0]
            cap_res = idx.ingest_articles("acct1", "alt.idx.photos", many, range_start=1000, range_end=1600,
                                          group_low=1, group_high=2000, limit_mb=-300000)
            assert reader.execute("SELECT COUNT(*) FROM headers").fetchone()[0] == count_before
            survivors = {a["article"] for a in idx.search("acct1", group="alt.idx.photos", limit=1000)["articles"]}
            covered = {n for lo, hi in cap_res["ranges"] for n in range(lo, hi + 1) if n >= 1000}
            assert covered == survivors.intersection(range(1000, 1600)), (covered, survivors)
            assert any(min(covered) < n < max(covered) for n in set(range(1000, 1600)) - covered)
            assert idx.status("acct1", "alt.idx.photos")["group"]["ranges"] == cap_res["ranges"]
        idx.ingest_articles("acct1", "alt.idx.photos", [], limit_mb=-300000)
        assert cap_res["evicted"] > 0 and idx.disk_usage_bytes() <= 350000, (cap_res, idx.disk_usage_bytes())
        photos_status = idx.status("acct1", "alt.idx.photos")["groups"][0]
        if photos_status["total_articles"] > 0:
            for r_lo, r_hi in photos_status["ranges"]:
                assert r_lo >= photos_status["low_article"] and r_hi <= photos_status["high_article"], photos_status
        else:
            assert photos_status["ranges"] == [], photos_status

        rebuilt = idx.rebuild()
        assert rebuilt["ok"] and rebuilt["integrity"] == "ok", rebuilt

        cleared = idx.clear("acct1", "alt.idx.photos")
        assert cleared["ok"]
        assert not idx.has_group_data("acct1", "alt.idx.photos")
        assert idx.has_group_data("acct1", "alt.idx.videos")

    # 4. PortableRuntime path isolation + full loopback server HTTP routes
    with TemporaryDirectory(prefix="newzdeck-index-server-", ignore_cleanup_errors=True) as td:
        root = Path(td)
        pkg = root / "portable-pkg"
        pkg.mkdir(parents=True, exist_ok=True)
        (pkg / "NewzDeck.portable").write_text("NewzDeck Portable 1\n", encoding="utf-8")
        os.environ["NEWZDECK_PORTABLE_ROOT"] = str(pkg)
        os.environ["NEWZDECK_PORTABLE_ID"] = "a" * 64
        os.environ["NEWZDECK_PORTABLE_GENERATION"] = "b" * 64
        rt = PortableRuntime.from_launcher(pkg)
        assert rt is not None
        portable_data = rt.storage / "data"
        portable_idx = LocalHeaderIndex(portable_data, portable=rt)
        assert portable_data in portable_idx._db_path().parents, portable_idx._db_path()
        try:
            LocalHeaderIndex(root / "outside", portable=rt)._db_path()
            raise AssertionError("Expected PortableRuntime to reject header-index path outside storage/data")
        except ValueError:
            pass
        if getattr(rt, "_lock", None) is not None:
            rt._lock.close()
            rt._lock = None

        app = load_isolated_app(root, portable=False)
        provider_read_faults(app)
        # Seed a bookmark & saved search to verify clearing the header index preserves user settings
        with app._SETTINGS_SAVE_WRITE_LOCK:
            app.json_write(app.SETTINGS_FILE, {
                "favorites": [{"name": "alt.idx.offline"}],
                "saved_searches": [{"id": "s1", "name": "KeepMe", "query": "test"}],
                "header_index_enabled": True,
                "header_index_limit_mb": 64,
            })
        with app.ThreadingHTTPServer(("127.0.0.1", 0), app.AppHandler) as httpd:
            import threading
            t = threading.Thread(target=httpd.serve_forever, daemon=True)
            t.start()
            port = httpd.server_address[1]
            try:
                app.save_providers([{
                    "id": "p-idx", "name": "UnreachableOffline", "host": "127.0.0.1", "port": 1, "ssl": False,
                    "username": "idxuser", "use_browsing": True, "use_previews": True, "use_downloads": True,
                }])

                # Enable per-group indexing and populate one indexed group + cached thumb
                st = post_json(port, "/api/header-index/group", {"provider_id": "p-idx", "group": "alt.idx.offline", "enabled": True})
                assert st["group"]["enabled"] is True
                prov = app.provider_by_id("p-idx")
                acct = app._provider_account_key(prov)
                art = sample_article(42, "OfflinePhoto.jpg", group="alt.idx.offline")
                # Register cached thumbnail so offline browse retains cached thumbnail metadata
                thumb_tok = app.thumbnail_cache_token(prov, "alt.idx.offline", art["segments"], art["media"])
                thumb_path = app.thumbnail_cache_path(thumb_tok)
                thumb_path.parent.mkdir(parents=True, exist_ok=True)
                thumb_path.write_bytes(b"\xff\xd8\xff\xd9")
                app._thumbnail_catalog_register_thumb(thumb_tok, thumb_path, thumb_width=640, thumb_height=480, source_width=640, source_height=480)
                app.HEADER_INDEX.ingest_articles(acct, "alt.idx.offline", [art], range_start=40, range_end=50, group_low=1, group_high=60)

                # Config backup must NEVER contain header-index.sqlite3 data
                backup = post_json(port, "/api/config/backup")
                assert "OfflinePhoto" not in json.dumps(backup)

                # Offline read-only browse serves indexed headers with cached thumbnail URL intact!
                scope = {"provider_id": "p-idx", "group": "alt.idx.offline", "browse_session": "offline-idx.1"}
                post_json(port, "/api/browse/session", scope)
                offline_page = post_json(port, "/api/articles", {**scope, "limit": 100, "page": 1})
                assert offline_page.get("offline_index") is True, offline_page
                assert len(offline_page["articles"]) == 1 and offline_page["articles"][0]["cached_thumbnail_url"], offline_page

                online_only = post_json(port, "/api/articles", {**scope, "require_online": True}, status=503)
                assert online_only.get("retryable") and not online_only.get("offline_index"), online_only

                # Non-indexed group still errors cleanly when offline (does not fabricate results)
                unindexed_scope = {"provider_id": "p-idx", "group": "alt.idx.notindexed", "browse_session": "offline-idx.2"}
                post_json(port, "/api/browse/session", unindexed_scope)
                err_res = post_json(port, "/api/articles", {**unindexed_scope, "limit": 100, "page": 1}, status=503)
                assert err_res.get("error"), err_res

                # Search endpoint & rebuild & clear preserve bookmarks/saved_searches
                search_res = post_json(port, "/api/header-index/search", {"provider_id": "p-idx", "query": "OfflinePhoto"})
                assert search_res["total"] == 1 and search_res["articles"][0]["cached_thumbnail_url"]
                assert post_json(port, "/api/header-index/rebuild", {})["ok"] is True
                cleared = post_json(port, "/api/header-index/clear", {"provider_id": "p-idx"})
                assert cleared["ok"] is True and cleared["removed_articles"] == 1
                settings_after = post_json(port, "/api/settings")
                assert settings_after["favorites"] == [{"name": "alt.idx.offline"}]
            finally:
                httpd.shutdown()

    print("PASS: SQLite FTS5 header index (opt-in, coverage/reset, cap w/ WAL, cross-group search, offline browse, clear/rebuild, Portable isolation)")


if __name__ == "__main__":
    main()
