"""Opt-in bounded SQLite FTS5 local header index for repeat search and offline read-only browse."""
from __future__ import annotations

import email.utils
import json
import re
import sqlite3
import threading
import time
from contextlib import closing, contextmanager
from itertools import chain
from pathlib import Path
from typing import Any


def merge_ranges(ranges: list[list[int]] | list[tuple[int, int]]) -> list[list[int]]:
    cleaned = sorted(
        ([min(int(a), int(b)), max(int(a), int(b))] for a, b in ranges if int(a) > 0 and int(b) > 0),
        key=lambda item: (item[0], item[1]),
    )
    if not cleaned:
        return []
    merged: list[list[int]] = [cleaned[0]]
    for start, end in cleaned[1:]:
        prev = merged[-1]
        if start <= prev[1] + 1:
            if end > prev[1]:
                prev[1] = end
        else:
            merged.append([start, end])
    return merged


def range_gaps(ranges: list[list[int]]) -> list[list[int]]:
    merged = merge_ranges(ranges)
    gaps: list[list[int]] = []
    for idx in range(len(merged) - 1):
        left_end = merged[idx][1]
        right_start = merged[idx + 1][0]
        if right_start > left_end + 1:
            gaps.append([left_end + 1, right_start - 1])
    return gaps


def _article_timestamp(date_raw: str) -> float:
    text = str(date_raw or "").strip()
    if not text:
        return 0.0
    try:
        dt = email.utils.parsedate_to_datetime(text)
        return float(dt.timestamp()) if dt else 0.0
    except Exception:
        return 0.0


def build_fts_query(raw: str) -> str:
    tokens = re.findall(r"[A-Za-z0-9_@.-]+", str(raw or "").strip())
    parts: list[str] = []
    for token in tokens[:16]:
        cleaned = token.replace('"', "").strip("-.")
        if not cleaned or cleaned.upper() in {"AND", "OR", "NOT", "NEAR"}:
            continue
        parts.append(f'"{cleaned}"*')
    return " AND ".join(parts)


def _segment_total(article: dict[str, Any]) -> int:
    multipart = article.get("multipart")
    return max(int(article.get("segment_total") or 0),
               int(multipart.get("total") or 0) if isinstance(multipart, dict) else 0)


def _multipart_post_key(article: dict[str, Any]) -> str:
    total = _segment_total(article)
    if total <= 1 and len(article.get("segments") or []) <= 1:
        return ""
    subject = str(article.get("subject") or "").casefold()
    subject = re.sub(r"(?:[\[(]\s*)?\b\d+\s*(?:/|\bof\b)\s*\d+\b(?:\s*[\])])?|\byenc\b", " ", subject)
    subject = " ".join(subject.split()).strip(" -_[]()")
    poster = str(article.get("from") or article.get("poster") or "").strip().casefold()
    return json.dumps([poster, subject, total], separators=(",", ":"))


def _merge_multipart_article(existing: dict[str, Any], incoming: dict[str, Any]) -> dict[str, Any]:
    by_part = {}
    for item in (existing, incoming):
        segments = item.get("segments") or []
        multipart = item.get("multipart")
        if not segments and isinstance(multipart, dict) and multipart.get("part"):
            segments = [{"part": multipart["part"], "article": item["article"],
                         "message_id": item.get("message_id", ""), "bytes": item.get("bytes", 0)}]
        for segment in segments:
            by_part[int(segment["part"])] = segment
    segments = [by_part[part] for part in sorted(by_part)]
    count = len(segments)
    total = max(_segment_total(existing), _segment_total(incoming), count)
    older, newer = sorted((existing, incoming), key=LocalHeaderIndex._anchor_article_number)
    merged = {**older, **newer}
    for field in ("media", "name_resolution", "subject", "message_id", "date"):
        merged[field] = newer.get(field) or older.get(field)
    if older.get("name_resolution") and not newer.get("name_resolution") and older.get("media"):
        merged["media"] = older["media"]
    merged.update(segments=segments, segment_count=count, segment_total=total,
                  complete=total > 0 and count >= total,
                  article=max((int(seg["article"]) for seg in segments), default=int(newer.get("article") or 0)),
                  bytes=sum(int(seg.get("bytes") or 0) for seg in segments)
                        or max(int(item.get("bytes") or 0) for item in (existing, incoming)))
    if merged.get("multipart_fragment") and count > 1:
        merged["multipart_fragment"] = False
    return merged


class LocalHeaderIndex:
    """Bounded per-account + per-group header store backed by SQLite + FTS5."""

    DB_NAME = "header-index.sqlite3"
    DEFAULT_LIMIT_MB = 256

    def __init__(self, data_dir: Path, *, portable: Any = None) -> None:
        self.data_dir = Path(data_dir)
        self.portable = portable
        self._lock = threading.RLock()
        self._fts5_checked: bool | None = None

    def _db_path(self) -> Path:
        path = self.data_dir / self.DB_NAME
        if self.portable is not None:
            path = self.portable.path(path, within="data")
            for suffix in ("-wal", "-shm", "-journal", "-rebuild"):
                self.portable.path(path.with_name(path.name + suffix), within="data")
        return path

    def exists(self) -> bool:
        try:
            return self._db_path().is_file()
        except Exception:
            return False

    def disk_usage_bytes(self) -> int:
        path = self._db_path()
        total = 0
        for candidate in (
            path,
            path.with_name(path.name + "-wal"),
            path.with_name(path.name + "-shm"),
            path.with_name(path.name + "-journal"),
        ):
            try:
                if candidate.is_file():
                    total += int(candidate.stat().st_size)
            except OSError:
                pass
        return total

    def fts5_available(self) -> bool:
        if self._fts5_checked is not None:
            return self._fts5_checked
        try:
            with closing(sqlite3.connect(":memory:")) as conn:
                conn.execute("CREATE VIRTUAL TABLE _probe_fts USING fts5(body, tokenize='unicode61')")
            self._fts5_checked = True
        except sqlite3.Error:
            self._fts5_checked = False
        return bool(self._fts5_checked)

    @contextmanager
    def _connect(self, *, create: bool = True):
        path = self._db_path()
        if not create and not path.is_file():
            yield None
            return
        path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(path, timeout=4.0)) as conn:
            conn.row_factory = sqlite3.Row
            # Takes effect only while the file is new.
            conn.execute("PRAGMA auto_vacuum=INCREMENTAL")
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA synchronous=NORMAL")
            conn.execute("PRAGMA busy_timeout=4000")
            self._ensure_schema(conn)
            yield conn

    @contextmanager
    def _read_connect(self):
        """Open the index only to read, without the lock that saves hold.

        Saves can hold the lock for seconds while automatic loading runs. In WAL mode
        plain reads never wait for a save, so no setup that writes is done here.
        """
        with closing(sqlite3.connect(self._db_path(), timeout=0.5)) as conn:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA busy_timeout=500")
            yield conn

    def _ensure_schema(self, conn: sqlite3.Connection) -> None:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS index_groups (
                account_key TEXT NOT NULL,
                group_name TEXT NOT NULL,
                enabled INTEGER NOT NULL DEFAULT 0,
                low_article INTEGER NOT NULL DEFAULT 0,
                high_article INTEGER NOT NULL DEFAULT 0,
                group_low INTEGER NOT NULL DEFAULT 0,
                group_high INTEGER NOT NULL DEFAULT 0,
                total_articles INTEGER NOT NULL DEFAULT 0,
                last_indexed_ts REAL NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'idle',
                coverage_json TEXT NOT NULL DEFAULT '[]',
                PRIMARY KEY (account_key, group_name)
            );
            CREATE TABLE IF NOT EXISTS headers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                account_key TEXT NOT NULL,
                group_name TEXT NOT NULL,
                article INTEGER NOT NULL,
                message_id TEXT NOT NULL DEFAULT '',
                subject TEXT NOT NULL DEFAULT '',
                poster TEXT NOT NULL DEFAULT '',
                date_raw TEXT NOT NULL DEFAULT '',
                date_ts REAL NOT NULL DEFAULT 0,
                bytes INTEGER NOT NULL DEFAULT 0,
                kind TEXT NOT NULL DEFAULT 'file',
                filename TEXT NOT NULL DEFAULT '',
                extension TEXT NOT NULL DEFAULT '',
                raw_json TEXT NOT NULL,
                post_key TEXT NOT NULL DEFAULT '',
                UNIQUE (account_key, group_name, article)
            );
            CREATE INDEX IF NOT EXISTS idx_headers_scope_article
                ON headers (account_key, group_name, article DESC);
            CREATE INDEX IF NOT EXISTS idx_headers_evict
                ON headers (date_ts ASC, article ASC);
            """
        )
        if "post_key" not in {row[1] for row in conn.execute("PRAGMA table_info(headers)")}:
            conn.execute("ALTER TABLE headers ADD COLUMN post_key TEXT NOT NULL DEFAULT ''")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_headers_scope_post_key ON headers (account_key, group_name, post_key)")
        if self.fts5_available():
            conn.executescript(
                """
                CREATE VIRTUAL TABLE IF NOT EXISTS headers_fts USING fts5(
                    subject, filename, poster, message_id, group_name,
                    content='headers', content_rowid='id', tokenize='unicode61'
                );
                CREATE TRIGGER IF NOT EXISTS headers_ai AFTER INSERT ON headers BEGIN
                    INSERT INTO headers_fts(rowid, subject, filename, poster, message_id, group_name)
                    VALUES (new.id, new.subject, new.filename, new.poster, new.message_id, new.group_name);
                END;
                CREATE TRIGGER IF NOT EXISTS headers_ad AFTER DELETE ON headers BEGIN
                    INSERT INTO headers_fts(headers_fts, rowid, subject, filename, poster, message_id, group_name)
                    VALUES ('delete', old.id, old.subject, old.filename, old.poster, old.message_id, old.group_name);
                END;
                CREATE TRIGGER IF NOT EXISTS headers_au AFTER UPDATE ON headers BEGIN
                    INSERT INTO headers_fts(headers_fts, rowid, subject, filename, poster, message_id, group_name)
                    VALUES ('delete', old.id, old.subject, old.filename, old.poster, old.message_id, old.group_name);
                    INSERT INTO headers_fts(rowid, subject, filename, poster, message_id, group_name)
                    VALUES (new.id, new.subject, new.filename, new.poster, new.message_id, new.group_name);
                END;
                """
            )

    def _group_payload(self, row: sqlite3.Row) -> dict[str, Any]:
        try:
            ranges = merge_ranges(json.loads(row["coverage_json"] or "[]"))
        except Exception:
            ranges = []
        gaps = range_gaps(ranges)
        return {
            "account_key": str(row["account_key"]),
            "group": str(row["group_name"]),
            "enabled": bool(row["enabled"]),
            "low_article": int(row["low_article"] or 0),
            "high_article": int(row["high_article"] or 0),
            "group_low": int(row["group_low"] or 0),
            "group_high": int(row["group_high"] or 0),
            "total_articles": int(row["total_articles"] or 0),
            "last_indexed_ts": float(row["last_indexed_ts"] or 0.0),
            "status": str(row["status"] or "idle"),
            "ranges": ranges,
            "gaps": gaps,
            "gap_count": len(gaps),
        }

    def is_group_enabled(self, account_key: str, group_name: str) -> bool:
        if not account_key or not group_name or not self.exists():
            return False
        try:
            with self._read_connect() as conn:
                row = conn.execute(
                    "SELECT enabled FROM index_groups WHERE account_key = ? AND group_name = ?",
                    (str(account_key), str(group_name)),
                ).fetchone()
                return bool(row and row["enabled"])
        except sqlite3.Error:
            return False

    def has_group_data(self, account_key: str, group_name: str) -> bool:
        if not account_key or not group_name or not self.exists():
            return False
        with self._lock, self._connect(create=False) as conn:
            if conn is None:
                return False
            row = conn.execute(
                "SELECT 1 FROM headers WHERE account_key = ? AND group_name = ? LIMIT 1",
                (str(account_key), str(group_name)),
            ).fetchone()
            return row is not None

    def set_group_enabled(self, account_key: str, group_name: str, enabled: bool) -> dict[str, Any]:
        acct = str(account_key or "").strip()
        grp = str(group_name or "").strip()
        if not acct or not grp:
            raise ValueError("Account key and newsgroup are required")
        with self._lock, self._connect(create=True) as conn:
            assert conn is not None
            with conn:
                conn.execute(
                    """
                    INSERT INTO index_groups (account_key, group_name, enabled, status)
                    VALUES (?, ?, ?, ?)
                    ON CONFLICT(account_key, group_name) DO UPDATE SET
                        enabled = excluded.enabled,
                        status = CASE WHEN excluded.enabled = 1 THEN 'ready' ELSE 'paused' END
                    """,
                    (acct, grp, 1 if enabled else 0, "ready" if enabled else "paused"),
                )
            row = conn.execute(
                "SELECT * FROM index_groups WHERE account_key = ? AND group_name = ?",
                (acct, grp),
            ).fetchone()
            return self._group_payload(row)

    @staticmethod
    def _compact_raw_article(article: dict[str, Any]) -> str:
        cleaned = {k: v for k, v in article.items() if k not in {"cached_thumbnail_url", "cached_thumbnail_token"}}
        return json.dumps(cleaned, separators=(",", ":"), ensure_ascii=False)

    @staticmethod
    def _anchor_article_number(article: dict[str, Any]) -> int:
        nums = [int(seg.get("article", 0) or 0) for seg in (article.get("segments") or []) if isinstance(seg, dict)]
        return max(nums) if nums else int(article.get("article", 0) or 0)

    def _refresh_group_aggregates(self, conn: sqlite3.Connection, account_key: str, group_name: str, *, clip_coverage: bool = False) -> None:
        agg = conn.execute(
            "SELECT COUNT(*) AS cnt, COALESCE(MIN(article), 0) AS lo, COALESCE(MAX(article), 0) AS hi FROM headers WHERE account_key = ? AND group_name = ?",
            (account_key, group_name),
        ).fetchone()
        cnt = int(agg["cnt"] or 0)
        lo = int(agg["lo"] or 0)
        hi = int(agg["hi"] or 0)
        if not clip_coverage:
            conn.execute("UPDATE index_groups SET total_articles = ?, low_article = ?, high_article = ? WHERE account_key = ? AND group_name = ?",
                         (cnt, lo, hi, account_key, group_name))
            return
        meta = conn.execute(
            "SELECT coverage_json FROM index_groups WHERE account_key = ? AND group_name = ?",
            (account_key, group_name),
        ).fetchone()
        if cnt <= 0 or lo <= 0 or hi < lo:
            clipped_json = "[]"
        else:
            try:
                existing = json.loads((meta["coverage_json"] if meta else "") or "[]")
            except Exception:
                existing = []
            clipped: list[list[int]] = []
            for span in existing:
                if not isinstance(span, (list, tuple)) or len(span) < 2:
                    continue
                a = max(lo, int(span[0]))
                b = min(hi, int(span[1]))
                if a <= b:
                    clipped.append([a, b])
            clipped_json = json.dumps(merge_ranges(clipped), separators=(",", ":"))
        conn.execute(
            "UPDATE index_groups SET total_articles = ?, low_article = ?, high_article = ?, coverage_json = ? WHERE account_key = ? AND group_name = ?",
            (cnt, lo, hi, clipped_json, account_key, group_name),
        )

    @staticmethod
    def _page_stats(conn: sqlite3.Connection) -> tuple[int, int, int]:
        """Return page size, total pages and free pages."""
        return tuple(int(conn.execute(f"PRAGMA {name}").fetchone()[0]) for name in ("page_size", "page_count", "freelist_count"))

    def _enforce_storage_cap(self, conn: sqlite3.Connection, limit_bytes: int) -> int:
        """Remove the oldest posts until the index fills at most 90% of its limit.

        SQLite reuses the space of removed rows, so the file is never rewritten.
        Trimming well below the limit means most saves do not trim at all.
        """
        cap = max(256 * 1024, int(limit_bytes))
        size, pages, free = self._page_stats(conn)
        if (pages - free) * size <= cap:
            self._shrink_file(conn, cap)
            return 0
        target = cap * 0.9
        evicted = 0
        for _ in range(12):
            size, pages, free = self._page_stats(conn)
            used = (pages - free) * size
            if used <= target:
                break
            total_rows = int(conn.execute("SELECT COUNT(*) FROM headers").fetchone()[0] or 0)
            if total_rows <= 0:
                break
            share = min(0.5, (used - target) / used * 1.05)
            rows = conn.execute(
                "SELECT id, account_key, group_name FROM headers ORDER BY date_ts ASC, article ASC LIMIT ?",
                (max(50, int(total_rows * share)),),
            ).fetchall()
            touched = {(str(r["account_key"]), str(r["group_name"])) for r in rows}
            with conn:
                conn.executemany("DELETE FROM headers WHERE id = ?", [(int(r["id"]),) for r in rows])
                for acct, grp in touched:
                    self._refresh_group_aggregates(conn, acct, grp, clip_coverage=True)
                if self.fts5_available():
                    # Full-text search keeps removed words until they are merged away.
                    conn.execute("INSERT INTO headers_fts(headers_fts, rank) VALUES('merge', -400)")
            evicted += len(rows)
        self._shrink_file(conn, cap)
        return evicted

    def _shrink_file(self, conn: sqlite3.Connection, cap: int) -> None:
        """Give back only the space above the limit, and empty a large write-ahead log."""
        try:
            path = self._db_path()
            wal = path.with_name(path.name + "-wal")
            if wal.is_file() and wal.stat().st_size > min(cap // 8, 8 * 1024 * 1024):
                conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
            size, pages, free = self._page_stats(conn)
            extra = min(free, (pages * size - cap) // size + 1) if pages * size > cap else 0
            if extra > 0 and int(conn.execute("PRAGMA auto_vacuum").fetchone()[0]) == 2:
                conn.execute(f"PRAGMA incremental_vacuum({extra})").fetchall()
                conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
            elif extra > 0 and free > pages * 0.3:
                # An index made before 3.7.36, or a much lower limit. Rare, so one rewrite is fine.
                conn.execute("PRAGMA auto_vacuum = INCREMENTAL")
                conn.execute("VACUUM")
                conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        except (OSError, sqlite3.Error):
            pass

    def ingest_articles(
        self,
        account_key: str,
        group_name: str,
        articles: list[dict[str, Any]],
        *,
        range_start: int = 0,
        range_end: int = 0,
        group_low: int = 0,
        group_high: int = 0,
        limit_mb: int = DEFAULT_LIMIT_MB,
    ) -> dict[str, Any]:
        acct = str(account_key or "").strip()
        grp = str(group_name or "").strip()
        if not acct or not grp or not self.exists():
            return {"indexed": 0, "skipped": True}
        with self._lock, self._connect(create=False) as conn:
            if conn is None:
                return {"indexed": 0, "skipped": True}
            # Serialize the read/merge/upsert even if two index instances share the database.
            conn.execute("BEGIN IMMEDIATE")
            meta = conn.execute(
                "SELECT * FROM index_groups WHERE account_key = ? AND group_name = ?",
                (acct, grp),
            ).fetchone()
            if not meta or not meta["enabled"]:
                return {"indexed": 0, "skipped": True}

            reset_detected = False
            stored_low = int(meta["low_article"] or 0)
            stored_high = int(meta["high_article"] or 0)
            if (group_high > 0 and stored_low > 0 and group_high < stored_low) or (
                group_low > 0 and stored_high > 0 and group_low > stored_high
            ):
                reset_detected = True

            try:
                existing_ranges = [] if reset_detected else json.loads(meta["coverage_json"] or "[]")
            except Exception:
                existing_ranges = []
            lo_span = int(range_start or 0)
            hi_span = int(range_end or 0)
            if lo_span > 0 and hi_span >= lo_span:
                existing_ranges.append([lo_span, hi_span])
            merged = merge_ranges(existing_ranges)

            singles = []
            multipart = {}
            for item in articles:
                if not isinstance(item, dict):
                    continue
                key = _multipart_post_key(item)
                if key:
                    multipart[key] = _merge_multipart_article(multipart.get(key, {}), item)
                else:
                    singles.append(("", item))

            batch: list[tuple[Any, ...]] = []
            now = time.time()
            with conn:
                if reset_detected:
                    conn.execute("DELETE FROM headers WHERE account_key = ? AND group_name = ?", (acct, grp))
                for key, item in multipart.items():
                    numbers = [int(seg["article"]) for seg in item["segments"]]
                    rows = conn.execute("""
                        SELECT article, raw_json FROM headers WHERE account_key = ? AND group_name = ? AND post_key = ?
                        UNION ALL
                        SELECT article, raw_json FROM headers INDEXED BY idx_headers_scope_article
                        WHERE account_key = ? AND group_name = ?
                        AND article IN (SELECT value FROM json_each(?)) AND post_key = ''
                        ORDER BY article DESC
                    """, (acct, grp, key, acct, grp, json.dumps(numbers))).fetchall()
                    for row in rows:
                        item = _merge_multipart_article(json.loads(row["raw_json"]), item)
                    conn.executemany("DELETE FROM headers WHERE account_key = ? AND group_name = ? AND article = ?",
                                     [(acct, grp, row["article"]) for row in rows if row["article"] != item["article"]])
                    multipart[key] = item
                for key, item in chain(singles, multipart.items()):
                    art_num = self._anchor_article_number(item)
                    if art_num <= 0:
                        continue
                    media = item.get("media") if isinstance(item.get("media"), dict) else {}
                    date_raw = str(item.get("date") or "")
                    batch.append(
                        (
                            acct,
                            grp,
                            art_num,
                            key,
                            str(item.get("message_id") or ""),
                            str(item.get("subject") or ""),
                            str(item.get("from") or item.get("poster") or ""),
                            date_raw,
                            _article_timestamp(date_raw),
                            max(0, int(item.get("bytes", 0) or 0)),
                            str(media.get("kind") or "file"),
                            str(media.get("filename") or ""),
                            str(media.get("extension") or "").lower().lstrip("."),
                            self._compact_raw_article(item),
                        )
                    )
                if batch:
                    conn.executemany(
                        """
                        INSERT INTO headers (
                            account_key, group_name, article, post_key, message_id, subject, poster,
                            date_raw, date_ts, bytes, kind, filename, extension, raw_json
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(account_key, group_name, article) DO UPDATE SET
                            post_key = excluded.post_key,
                            message_id = excluded.message_id,
                            subject = excluded.subject,
                            poster = excluded.poster,
                            date_raw = excluded.date_raw,
                            date_ts = excluded.date_ts,
                            bytes = excluded.bytes,
                            kind = excluded.kind,
                            filename = excluded.filename,
                            extension = excluded.extension,
                            raw_json = excluded.raw_json
                        """,
                        batch,
                    )
                conn.execute(
                    """
                    UPDATE index_groups
                    SET group_low = ?, group_high = ?, last_indexed_ts = ?, status = 'indexed', coverage_json = ?
                    WHERE account_key = ? AND group_name = ?
                    """,
                    (
                        int(group_low or meta["group_low"] or 0),
                        int(group_high or meta["group_high"] or 0),
                        now,
                        json.dumps(merged, separators=(",", ":")),
                        acct,
                        grp,
                    ),
                )
                self._refresh_group_aggregates(conn, acct, grp)

            cap_bytes = int(limit_mb) if limit_mb < 0 else max(32, min(4096, int(limit_mb or self.DEFAULT_LIMIT_MB))) * 1024 * 1024
            evicted = self._enforce_storage_cap(conn, cap_bytes) if limit_mb >= 0 else self._enforce_storage_cap(conn, abs(int(limit_mb)))
            return {
                "indexed": len(batch),
                "reset_detected": reset_detected,
                "evicted": evicted,
                "ranges": merged,
                "gaps": range_gaps(merged),
            }

    def search(
        self,
        account_key: str,
        query: str = "",
        *,
        group: str | None = None,
        kind: str = "all",
        poster: str = "",
        min_bytes: int = 0,
        max_bytes: int = 0,
        age_days: int = 0,
        limit: int = 300,
        page: int = 1,
    ) -> dict[str, Any]:
        acct = str(account_key or "").strip()
        grp = str(group or "").strip()
        if not acct or not self.exists():
            return {"articles": [], "total": 0, "page": 1, "page_count": 0, "groups_searched": [], "coverage": [], "source": "local_index"}

        limit = max(25, min(1000, int(limit or 300)))
        page = max(1, int(page or 1))
        offset = (page - 1) * limit
        fts_query = build_fts_query(query)
        clauses: list[str] = ["h.account_key = ?"]
        params: list[Any] = [acct]
        join_sql = ""
        if fts_query and self.fts5_available():
            join_sql = "JOIN headers_fts fts ON fts.rowid = h.id"
            clauses.append("headers_fts MATCH ?")
            params.append(fts_query)
        elif str(query or "").strip():
            like = f"%{str(query).strip()}%"
            clauses.append("(h.subject LIKE ? OR h.filename LIKE ? OR h.poster LIKE ? OR h.message_id LIKE ?)")
            params.extend([like, like, like, like])
        if grp:
            clauses.append("h.group_name = ?")
            params.append(grp)
        k = str(kind or "all").lower()
        if k == "images":
            clauses.append("h.kind = 'image'")
        elif k == "videos":
            clauses.append("h.kind = 'video'")
        elif k == "media":
            clauses.append("h.kind IN ('image', 'video')")
        elif k == "archives":
            clauses.append("(h.kind = 'archive' OR h.extension IN ('rar','zip','7z','par2','sfv','nfo'))")
        if str(poster or "").strip():
            clauses.append("LOWER(h.poster) LIKE ?")
            params.append(f"%{str(poster).strip().lower()}%")
        if int(min_bytes or 0) > 0:
            clauses.append("h.bytes >= ?")
            params.append(int(min_bytes))
        if int(max_bytes or 0) > 0:
            clauses.append("h.bytes <= ?")
            params.append(int(max_bytes))
        if int(age_days or 0) > 0:
            clauses.append("h.date_ts >= ?")
            params.append(time.time() - int(age_days) * 86400)

        where_sql = " AND ".join(clauses)
        with self._lock, self._connect(create=False) as conn:
            if conn is None:
                return {"articles": [], "total": 0, "page": 1, "page_count": 0, "groups_searched": [], "coverage": [], "source": "local_index"}
            total = int(conn.execute(f"SELECT COUNT(*) FROM headers h {join_sql} WHERE {where_sql}", params).fetchone()[0] or 0)
            rows = conn.execute(
                f"SELECT h.raw_json, h.group_name FROM headers h {join_sql} WHERE {where_sql} ORDER BY h.date_ts DESC, h.article DESC LIMIT ? OFFSET ?",
                [*params, limit, offset],
            ).fetchall()
            group_rows = conn.execute(
                "SELECT * FROM index_groups WHERE account_key = ?" + (" AND group_name = ?" if grp else " ORDER BY last_indexed_ts DESC"),
                [acct, grp] if grp else [acct],
            ).fetchall()
            coverage = [self._group_payload(r) for r in group_rows if int(r["total_articles"] or 0) > 0 or bool(r["enabled"])]
            articles: list[dict[str, Any]] = []
            for row in rows:
                try:
                    item = json.loads(row["raw_json"])
                    if isinstance(item, dict):
                        item.setdefault("group", row["group_name"])
                        articles.append(item)
                except Exception:
                    continue
            page_count = max(1, (total + limit - 1) // limit) if total else 0
            return {
                "articles": articles,
                "total": total,
                "page": min(page, page_count) if page_count else 1,
                "page_count": page_count,
                "groups_searched": sorted({c["group"] for c in coverage}),
                "coverage": coverage,
                "source": "local_index",
            }

    def browse_offline(
        self,
        account_key: str,
        group_name: str,
        *,
        limit: int = 300,
        page: int = 1,
        direction: str = "newest",
    ) -> dict[str, Any] | None:
        acct = str(account_key or "").strip()
        grp = str(group_name or "").strip()
        if not acct or not grp or not self.exists():
            return None
        # Shown when the provider is unreachable, so it must not wait behind a save.
        try:
            with self._read_connect() as conn:
                return self._browse_offline(conn, acct, grp, limit=limit, page=page, direction=direction)
        except sqlite3.Error:
            return None

    def _browse_offline(self, conn: sqlite3.Connection, acct: str, grp: str, *, limit: int, page: int, direction: str) -> dict[str, Any] | None:
        meta = conn.execute(
            "SELECT * FROM index_groups WHERE account_key = ? AND group_name = ?",
            (acct, grp),
        ).fetchone()
        total = int(
            conn.execute("SELECT COUNT(*) FROM headers WHERE account_key = ? AND group_name = ?", (acct, grp)).fetchone()[0] or 0
        )
        if total <= 0:
            return None
        limit = max(25, min(2000, int(limit or 300)))
        page = max(1, int(page or 1))
        page_count = max(1, (total + limit - 1) // limit)
        page = min(page, page_count)
        order = "ASC" if direction == "oldest" else "DESC"
        offset = (page - 1) * limit
        rows = conn.execute(
            f"SELECT raw_json FROM headers WHERE account_key = ? AND group_name = ? ORDER BY article {order} LIMIT ? OFFSET ?",
            (acct, grp, limit, offset),
        ).fetchall()
        articles: list[dict[str, Any]] = []
        for row in rows:
            try:
                obj = json.loads(row["raw_json"])
                if isinstance(obj, dict):
                    articles.append(obj)
            except Exception:
                continue
        cov = self._group_payload(meta) if meta else {"ranges": [], "gaps": [], "gap_count": 0, "total_articles": total, "last_indexed_ts": 0.0}
        return {
            "articles": articles,
            "paging": {
                "page": page,
                "page_count": page_count,
                "page_size": limit,
                "has_next": page < page_count,
                "has_prev": page > 1,
                "next_page": page + 1 if page < page_count else None,
                "prev_page": page - 1 if page > 1 else None,
                "low": cov.get("low_article", 0),
                "high": cov.get("high_article", 0),
            },
            "index_coverage": cov,
        }

    def status(self, account_key: str | None = None, group_name: str | None = None) -> dict[str, Any]:
        with self._lock, self._connect(create=False) as conn:
            if conn is None:
                return {
                    "fts5_available": self.fts5_available(),
                    "disk_bytes": self.disk_usage_bytes(),
                    "total_articles": 0,
                    "groups": [],
                    "group": None,
                }
            if account_key and group_name:
                grp_row = conn.execute(
                    "SELECT * FROM index_groups WHERE account_key = ? AND group_name = ?",
                    (str(account_key), str(group_name)),
                ).fetchone()
            else:
                grp_row = None
            rows = conn.execute(
                "SELECT * FROM index_groups" + (" WHERE account_key = ?" if account_key else "") + " ORDER BY last_indexed_ts DESC",
                [str(account_key)] if account_key else [],
            ).fetchall()
            groups = [self._group_payload(row) for row in rows]
            total = sum(int(g["total_articles"] or 0) for g in groups)
            return {
                "fts5_available": self.fts5_available(),
                "disk_bytes": self.disk_usage_bytes(),
                "total_articles": total,
                "groups": groups,
                "group": self._group_payload(grp_row) if grp_row else None,
            }

    def clear(self, account_key: str | None = None, group_name: str | None = None) -> dict[str, Any]:
        with self._lock:
            if not self.exists():
                return {"ok": True, "removed_articles": 0, "disk_bytes": 0}
            acct = str(account_key or "").strip()
            grp = str(group_name or "").strip()
            with self._connect(create=False) as conn:
                assert conn is not None
                with conn:
                    if acct and grp:
                        removed = int(conn.execute("SELECT COUNT(*) FROM headers WHERE account_key = ? AND group_name = ?", (acct, grp)).fetchone()[0] or 0)
                        conn.execute("DELETE FROM headers WHERE account_key = ? AND group_name = ?", (acct, grp))
                        conn.execute("DELETE FROM index_groups WHERE account_key = ? AND group_name = ?", (acct, grp))
                    elif acct:
                        removed = int(conn.execute("SELECT COUNT(*) FROM headers WHERE account_key = ?", (acct,)).fetchone()[0] or 0)
                        conn.execute("DELETE FROM headers WHERE account_key = ?", (acct,))
                        conn.execute("DELETE FROM index_groups WHERE account_key = ?", (acct,))
                    else:
                        removed = int(conn.execute("SELECT COUNT(*) FROM headers").fetchone()[0] or 0)
                        conn.execute("DELETE FROM headers")
                        conn.execute("DELETE FROM index_groups")
                try:
                    conn.commit()
                    conn.execute("VACUUM")
                    conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
                except sqlite3.Error:
                    pass
            return {"ok": True, "removed_articles": removed, "disk_bytes": self.disk_usage_bytes()}

    def rebuild(self) -> dict[str, Any]:
        with self._lock, self._connect(create=True) as conn:
            assert conn is not None
            if self.fts5_available():
                with conn:
                    conn.execute("INSERT INTO headers_fts(headers_fts) VALUES('rebuild')")
            row = conn.execute("PRAGMA integrity_check").fetchone()
            integrity = str(row[0] if row else "unknown")
            return {"ok": integrity == "ok", "integrity": integrity, "disk_bytes": self.disk_usage_bytes()}
