"""Storage and runtime identity for the marker-enabled Windows ZIP."""
from __future__ import annotations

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

    def encode_paths(self, value):
        """Make storage paths in NewzDeck-owned state independent of the drive or package name."""
        if isinstance(value, dict):
            return {key: self.encode_paths(item) for key, item in value.items()}
        if isinstance(value, list):
            return [self.encode_paths(item) for item in value]
        if isinstance(value, str):
            candidate = Path(value)
            if candidate.is_absolute() and candidate.is_relative_to(self.storage):
                return PORTABLE_PATH_PREFIX + candidate.relative_to(self.storage).as_posix()
        return value

    def decode_paths(self, value, *, require_contained: bool = False):
        if isinstance(value, dict):
            return {key: self.decode_paths(item, require_contained=require_contained) for key, item in value.items()}
        if isinstance(value, list):
            return [self.decode_paths(item, require_contained=require_contained) for item in value]
        if isinstance(value, str) and (value.startswith(PORTABLE_PATH_PREFIX)
                                      or (require_contained and Path(value).is_absolute())):
            return str(self.path(value))
        return value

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
        for directory, subdirs, files in os.walk(self.storage, onerror=self._raise_walk_error):
            for entry in (*subdirs, *files):
                self._check_entry(Path(directory) / entry)
        for folder in ("data", "preview-cache", "thumbnail-cache", "download-temp", "downloads",
                       "sab-engine", "browser-profile", "logs", "updates", "backups", "watch-nzb", "library"):
            self.path(folder).mkdir(exist_ok=True)
        for name in ("TMP", "TEMP", "TMPDIR"):
            os.environ[name] = str(self.temp)
        tempfile.tempdir = str(self.temp)

    @staticmethod
    def _raise_walk_error(exc: OSError) -> None:
        raise exc
