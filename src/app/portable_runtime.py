"""Storage and runtime identity for the marker-enabled Windows ZIP."""
from __future__ import annotations

import json
import os
import re
import stat
import tempfile
from pathlib import Path


PORTABLE_MARKER = "NewzDeck.portable"
PORTABLE_MARKER_TEXT = "NewzDeck Portable 1"
PORTABLE_PATH_PREFIX = "@storage/"


class PortableRuntime:
    def __init__(self, package: Path):
        self.package = package.resolve(strict=True)
        self.storage = self.package / "storage"
        self.temp = self.storage / "temp"
        self.package_id = os.environ.get("NEWZDECK_PORTABLE_ID", "")
        self.generation = os.environ.get("NEWZDECK_PORTABLE_GENERATION", "")
        self.port_record = self.storage / "desktop-port.json"
        self._lock = None

    @classmethod
    def from_launcher(cls, package: Path):
        marker = package / PORTABLE_MARKER
        if not os.path.lexists(marker):
            return None
        runtime = cls(package)
        runtime._check_entry(marker)
        if marker.read_text(encoding="utf-8").strip() != PORTABLE_MARKER_TEXT:
            raise RuntimeError("Invalid NewzDeck portable marker")
        root = os.environ.get("NEWZDECK_PORTABLE_ROOT", "")
        if not root or not Path(root).samefile(runtime.package) or not all(
            re.fullmatch(r"[0-9a-f]{64}", token) for token in (runtime.package_id, runtime.generation)
        ):
            raise RuntimeError("Start NewzDeck Portable with NewzDeck.exe in the extracted package")
        runtime.prepare()
        return runtime

    @staticmethod
    def _check_entry(path: Path) -> None:
        try:
            info = path.lstat()
        except FileNotFoundError:
            return
        if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            raise ValueError(f"Portable storage cannot use a link or reparse point: {path}")
        if not stat.S_ISDIR(info.st_mode) and (not stat.S_ISREG(info.st_mode) or info.st_nlink > 1):
            raise ValueError(f"Portable storage requires an ordinary file: {path}")

    def path(self, value: str | Path, *, within: str = "") -> Path:
        """Resolve a managed path and reject links, traversal and external paths."""
        value = str(value)
        candidate = Path(value.removeprefix(PORTABLE_PATH_PREFIX))
        if not candidate.is_absolute():
            if candidate.anchor:
                raise ValueError("Portable paths must be relative to storage or fully qualified")
            candidate = self.storage / candidate
        boundary = self.storage / within
        reserved = getattr(os.path, "isreserved", None)
        if (not candidate.is_relative_to(boundary) or ".." in candidate.parts
                or any(":" in part or part.endswith((" ", ".")) or (reserved(part) if reserved else Path(part).is_reserved())
                       for part in candidate.relative_to(self.storage).parts)):
            raise ValueError(f"Choose a folder inside {boundary}")
        for path in (candidate, *candidate.parents):
            if path == self.package:
                break
            self._check_entry(path)
        return candidate

    def stored_path(self, value: str | Path, *, within: str = "") -> str:
        return PORTABLE_PATH_PREFIX + self.path(value, within=within).relative_to(self.storage).as_posix()

    def record_paths(self, record, fields, *, encode: bool, within: str = ""):
        """Translate declared path fields without interpreting titles or other metadata."""
        if not isinstance(record, dict):
            return record
        transform = self.stored_path if encode else self.path
        result = dict(record)
        for field in fields:
            value = result.get(field)
            if isinstance(value, list):
                result[field] = [str(transform(path, within=within)) if path else path for path in value]
            elif value:
                result[field] = str(transform(value, within=within))
        return result

    def download_state(self, state, *, encode: bool):
        if not isinstance(state, dict):
            return state

        def context_path(record):
            context = record.get("automation_context")
            if isinstance(context, dict):
                record["automation_context"] = self.record_paths(context, ("planned_root_folder",), encode=encode)

        result = dict(state)
        if isinstance(state.get("jobs"), list):
            jobs = [self.record_paths(job, ("path", "partial_path", "flat_output_staging"), encode=encode) for job in state["jobs"]]
            for job in jobs:
                if isinstance(job, dict):
                    context_path(job)
            result["jobs"] = jobs
        if isinstance(state.get("collections"), dict):
            collections = {}
            for key, raw in state["collections"].items():
                record = self.record_paths(raw, ("automation_destination",), encode=encode)
                collections[key] = record
                if not isinstance(record, dict):
                    continue
                context_path(record)
                if "direct_unpack" in record:
                    record["direct_unpack"] = self.record_paths(record["direct_unpack"], ("first_archive", "output_dir"), encode=encode)
                imported = self.record_paths(record.get("automation_import"), ("destination", "destinations"), encode=encode)
                if isinstance(imported, dict):
                    for name in ("files", "kept_files", "inspection"):
                        rows = imported.get(name)
                        if isinstance(rows, list):
                            imported[name] = [self.record_paths(row, ("destination",), encode=encode) for row in rows]
                    record["automation_import"] = imported
            result["collections"] = collections
        return result

    def prepare(self) -> None:
        for directory in (self.storage, self.temp):
            self.path(directory).mkdir(exist_ok=True)
            with tempfile.TemporaryFile(dir=directory):
                pass
        # Keep the handle alive until the process exits. A crashed backend releases
        # its lock through the OS while leaving the remembered port on disk.
        lock = self.path(self.storage / ".desktop.lock").open("a+b")
        try:
            if os.name == "nt":
                import msvcrt
                lock.seek(0)
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            lock.close()
            raise RuntimeError("This portable folder already has a running NewzDeck backend") from exc
        self._lock = lock
        self._recover_flat_output_links()
        for directory, subdirs, files in os.walk(self.storage, onerror=self._raise_walk_error):
            for entry in (*subdirs, *files):
                self._check_entry(Path(directory) / entry)
        for folder in ("data", "preview-cache", "thumbnail-cache", "download-temp", "downloads",
                       "sab-engine", "browser-profile", "logs", "updates", "backups", "watch-nzb", "library"):
            self.path(folder).mkdir(exist_ok=True)
        for name in ("TMP", "TEMP", "TMPDIR"):
            os.environ[name] = str(self.temp)
        tempfile.tempdir = str(self.temp)

    def _recover_flat_output_links(self) -> None:
        """Finish an old, journaled promotion whose two names are both local."""
        try:
            settings = json.loads(self.path("data/settings.json").read_text(encoding="utf-8-sig"))
            state = json.loads(self.path("data/downloads.json").read_text(encoding="utf-8-sig"))
        except FileNotFoundError:
            return
        except (OSError, ValueError):
            return  # The storage walk still validates every unrecognized link.
        if not isinstance(settings, dict) or not isinstance(state, dict) or not isinstance(state.get("jobs"), list):
            return
        try:
            root = self.path(settings.get("download_folder") or "downloads", within="downloads")
        except (OSError, ValueError):
            return
        inspected = set()
        for job in state["jobs"]:
            if not isinstance(job, dict) or not job.get("flat_output_requested") or job.get("flat_output_done"):
                continue
            plan = job.get("flat_output_plan")
            if not isinstance(plan, dict) or not plan or not job.get("path"):
                continue
            original = Path(str(job["path"]).removeprefix(PORTABLE_PATH_PREFIX))
            try:
                stage = self.path(job.get("flat_output_staging") or original.parent, within="downloads")
            except (OSError, ValueError):
                continue
            if stage in inspected or stage == root or not stage.is_relative_to(root):
                continue
            inspected.add(stage)
            for relative, record in plan.items():
                name = record.get("name") if isinstance(record, dict) else record
                rel = Path(relative)
                if (rel.anchor or not rel.parts or any(part in {".", ".."} or ":" in part or part.endswith((" ", ".")) for part in rel.parts)
                        or not isinstance(name, str) or not name or Path(name).name != name or ":" in name or name.endswith((" ", "."))):
                    continue
                source, dest = stage / rel, root / name
                self.path(source.parent, within="downloads")
                try:
                    first, second = source.lstat(), dest.lstat()
                except FileNotFoundError:
                    continue
                if all(stat.S_ISREG(info.st_mode) and info.st_nlink == 2 and info.st_ino
                       and not getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
                       for info in (first, second)) and (first.st_dev, first.st_ino) == (second.st_dev, second.st_ino):
                    # Keep the staging source so recovery can verify or upgrade the plan.
                    dest.unlink()

    @staticmethod
    def _raise_walk_error(exc: OSError) -> None:
        raise exc
