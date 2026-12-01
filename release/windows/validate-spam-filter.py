#!/usr/bin/env python3
"""Validate Phase 4 with locked synthetic labels and real loopback browse/search."""

import importlib.util
import json
import os
import runpy
import socketserver
import statistics
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory


HERE = Path(__file__).resolve().parent
APP = HERE.parent.parent / "src" / "app"
sys.dont_write_bytecode = True
sys.path.insert(0, str(APP))
from spam_filter import annotate_spam_scores


def header(number, subject, **fields):
    return {
        "article": number, "subject": subject, "from": "Poster <poster@example.test>",
        "message_id": f"<{number}@fixture.test>", "bytes": 58000 + number % 9,
        "segment_total": 1, **fields,
    }


def labeled_headers():
    # Fixed labels cover cohesive photo/media sets, discussion of ads and
    # deliberately ambiguous campaigns with only partial subject evidence.
    for n in range(256, 268):
        yield False, header(n, f'"Glacier sample 2026-{n}.jpg" yEnc (1/3)', segment_total=3)
    for n in range(288, 294):
        yield False, header(n, f'"Forest scan {n}.png" yEnc (1/1)')
    for n, subject in enumerate((
        'Re: Register now for an exclusive offer at pay.example.test',
        'PSA: Click here for a free gift card at pay.example.test',
        'Spam report: claim your free trial at banner.example.test',
        'Review of “claim your free trial at ads.example.test”',
        'Claim your photo "summer.example.com.jpg" yEnc (1/1)',
        'Register now — feedback thread for maintainers',
        'Release notes at www.example.test',
        'Corrections from team@design.example.test: claim your account',
        'Photo inventory at storage.example.test [03/12]',
        'Free Trial (2024) "episode_01.mkv" yEnc (1/12)',
        '',
    ), 320):
        yield False, header(n, subject)
    for n in range(512, 518):
        yield True, header(n, f'Register now: free gift card {n} at rewards.example.test')
    for n in range(640, 644):
        yield True, header(n, f'Guaranteed returns, promotion #{n}, https://money.example.test/join')
    for n, subject in enumerate((
        'Claim your limited time offer at signup.example.test',
        'Sponsored offer: visit deals.example.test',
        'Exclusive offer from deals.example.test',
        'Ｃｌｉｃｋ ｈｅｒｅ for a free trial at offer．example．test',
        'Read the attachment for an offer',
        'Offer details available by reply',
    ), 800):
        yield True, header(n, subject)


def validate_rules():
    labels = list(labeled_headers())
    records = [article for _, article in labels]
    scored = annotate_spam_scores(records)
    assert [{k: v for k, v in a.items() if k != "spam_score"} for a in scored] == records
    assert not any("spam_score" in a for a in records), "Input headers were changed"
    assert annotate_spam_scores(list(reversed(records))) == list(reversed(scored))
    assert annotate_spam_scores([None, {}, {"subject": []}, {"subject": "bad"}]) == [
        None, {}, {"subject": []}, {"subject": "bad"},
    ]
    report = {}
    for level, label in ((3, "low"), (2, "medium"), (1, "high")):
        false_positive = sum(not spam and a.get("spam_score", 0) >= level for (spam, _), a in zip(labels, scored))
        false_negative = sum(spam and a.get("spam_score", 0) < level for (spam, _), a in zip(labels, scored))
        assert false_positive == 0, (label, false_positive)
        report[label] = {"false_positive": false_positive, "false_negative": false_negative}
    assert [report[x]["false_negative"] for x in ("low", "medium", "high")] == [10, 4, 2]
    candidate = header(901, "Claim your free trial at offer.example.test")
    assert [a["spam_score"] for a in annotate_spam_scores([candidate] * 5)] == [2] * 5
    assert annotate_spam_scores([header(1, "x" * 1024 + candidate["subject"])])[0].get("spam_score") is None
    nearby = [header(n, candidate["subject"], **fields) for n, fields in zip(range(1024, 1028), [
        {}, {"from": "Someone else"}, {"bytes": 800000}, {"segment_total": 2},
    ])]
    assert [a["spam_score"] for a in annotate_spam_scores(nearby)] == [2] * 4
    oversized = [header(n, candidate["subject"]) for n in range(2048, 4052)]
    assert [a["spam_score"] for a in annotate_spam_scores(oversized)[-4:]] == [2] * 4
    print(json.dumps({"legitimate": 29, "spam": 16, "sensitivities": report}))


class Provider(socketserver.StreamRequestHandler):
    def handle(self):
        self.wfile.write(b"200 fixture ready\r\n")
        while raw := self.rfile.readline():
            command, _, arg = raw.decode().strip().partition(" ")
            self.server.commands.append((command, arg))
            if command == "GROUP":
                self.wfile.write(b"211 25 512 536 alt.fixture\r\n")
            elif command in {"OVER", "XOVER"}:
                low, high = (int(value) for value in arg.split("-"))
                self.wfile.write(b"224 overview follows\r\n")
                for a in self.server.records:
                    n = a["article"]
                    if low <= n <= high:
                        columns = (n, a["subject"], a["from"], "Mon, 30 Nov 2026 14:00:00 GMT",
                                   a["message_id"], "", a["bytes"], 40)
                        self.wfile.write(("\t".join(map(str, columns)) + "\r\n").encode())
                self.wfile.write(b".\r\n")
            elif command == "QUIT":
                self.wfile.write(b"205 bye\r\n")
                return
            else:
                self.wfile.write(b"500 unsupported fixture command\r\n")


def validate_routes(root):
    helpers = runpy.run_path(str(HERE / "probe-stability-baseline.py"))
    request, start = helpers["request"], helpers["start"]
    os.environ.update(NEWZDECK_USER_ROOT=str(root / "app-data"), LOCALAPPDATA=str(root / "local"),
                      NEWZDECK_DEFAULT_DOWNLOAD_DIR=str(root / "downloads"),
                      NEWZDECK_SERVICE="0", NEWZDECK_DESKTOP="0")
    spec = importlib.util.spec_from_file_location("server", APP / "server.py")
    app = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = app
    spec.loader.exec_module(app)
    app.DOWNLOAD_MANAGER = None

    with (socketserver.ThreadingTCPServer(("127.0.0.1", 0), Provider) as provider,
          app.ThreadingHTTPServer(("127.0.0.1", 0), app.AppHandler) as httpd):
        provider.daemon_threads = True
        provider.commands = []
        provider.records = [a for _, a in labeled_headers() if 512 <= a["article"] <= 536]
        provider.records += [header(n, f'"Glacier survey {n}.jpg" yEnc (1/1)') for n in range(518, 537)]
        app.save_providers([{"id": "fixture", "host": "127.0.0.1", "port": provider.server_address[1], "ssl": False}])
        start(provider)
        start(httpd)
        port = httpd.server_address[1]
        base = {"provider_id": "fixture", "group": "alt.fixture", "limit": 25, "page": 1}
        classifier = app.annotate_spam_scores
        try:
            assert request(port, "/api/settings")["spam_filter_level"] == 0
            request(port, "/api/settings/save", {"spam_filter_level": 2})
            request(port, "/api/settings/save", {"thumbnail_size": "small"})
            assert request(port, "/api/settings")["spam_filter_level"] == 2
            request(port, "/api/settings/save", {"spam_filter_level": True})
            assert request(port, "/api/settings")["spam_filter_level"] == 0

            app.annotate_spam_scores = lambda rows: rows
            baseline = request(port, "/api/articles", {**base, "refresh": True})
            baseline_over = [arg for cmd, arg in provider.commands if cmd in {"OVER", "XOVER"}]
            assert baseline_over == ["512-536"], provider.commands
            app.annotate_spam_scores = classifier
            provider.commands.clear()
            fresh = request(port, "/api/articles", {**base, "refresh": True})
            assert [arg for cmd, arg in provider.commands if cmd in {"OVER", "XOVER"}] == baseline_over
            assert fresh["paging"] == baseline["paging"]
            assert fresh["articles"] == classifier(baseline["articles"])
            assert len(fresh["articles"]) == 25 and sum(a.get("spam_score") == 3 for a in fresh["articles"]) == 6
            provider.commands.clear()
            cached = request(port, "/api/articles", base)
            assert cached["cache_source"] == "header cache" and cached["articles"] == fresh["articles"]
            assert request(port, "/api/articles", {**base, "media_only": True})["articles"] == [
                a for a in fresh["articles"] if a["media"]
            ]
            assert not provider.commands
            cache_entry = next(iter(app.ARTICLE_PAGE_CACHE.values()))
            assert all("spam_score" not in a for a in cache_entry["payload"]["articles"])

            search = request(port, "/api/group-search/start", {**base, "filters": {"min_bytes": 1}})["search"]
            deadline = time.monotonic() + 5
            while search["status"] in {"queued", "scanning", "cancelling"} and time.monotonic() < deadline:
                time.sleep(.025)
                search = request(port, "/api/group-search/status", {"id": search["id"]})["search"]
            assert search["status"] == "completed", search
            past_scan = provider.commands.copy()
            payload = request(port, "/api/group-search/results", {"id": search["id"], "page_size": 25})
            assert payload["paging"]["result_count"] == 25
            assert [a.get("spam_score") for a in payload["articles"]] == [a.get("spam_score") for a in fresh["articles"]]
            assert provider.commands == past_scan
            assert not {"BODY", "ARTICLE", "HEAD"}.intersection(cmd for cmd, _ in past_scan)
            print("PASS: unchanged browse OVER range, zero provider commands for cached/search result reads, zero body reads")
        finally:
            httpd.shutdown()
            provider.shutdown()


def benchmark():
    baseline = runpy.run_path(str(HERE / "benchmark-stability-baseline.py"))
    parse, build_header = baseline["load_parser"](), baseline["header"]
    rows = [[build_header(n) for n in range(start, start + 300)] for start in range(1, 30_001, 300)]
    parse_times, filter_times = [], []
    for _ in range(5):
        for batch in rows:
            start = time.perf_counter()
            parsed = parse(batch)
            parsed_at = time.perf_counter()
            annotate_spam_scores(parsed)
            parse_times.append((parsed_at - start) * 1000)
            filter_times.append((time.perf_counter() - parsed_at) * 1000)
    parse_median = statistics.median(parse_times)
    filter_median = statistics.median(filter_times)
    print(json.dumps({"batch_headers": 300, "samples": len(parse_times),
                      "parse_ms_median": round(parse_median, 3),
                      "filter_ms_median": round(filter_median, 3),
                      "overhead_pct_of_parse": round(filter_median / parse_median * 100, 1)}))


if __name__ == "__main__":
    validate_rules()
    with TemporaryDirectory(prefix="newzdeck-phase4-") as directory:
        validate_routes(Path(directory))
    benchmark()
