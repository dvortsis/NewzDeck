"""Safe completed-download flattening for NewzDeck v3.7.33.

Download, repair and unpack stay inside job-specific staging directories.
Only verified, fully completed output is promoted to the configured root when
Extract into a subfolder is disabled. A persist-before-move name plan and an
atomic no-clobber hard link make retries safe after interruptions. The caller
owns the persisted plan and the completion/ownership checks.
"""
from __future__ import annotations

import hashlib
import os
import stat
from pathlib import Path
from typing import Callable


def _is_link(path: Path) -> bool:
    try:
        info = path.lstat()
    except FileNotFoundError:
        return False
    return stat.S_ISLNK(info.st_mode) or bool(getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)


def _identity(path: Path) -> dict:
    with path.open("rb") as stream:
        return {"size": os.fstat(stream.fileno()).st_size, "sha256": hashlib.file_digest(stream, "sha256").hexdigest()}


def flatten_completed_folder(source: Path, root: Path, plan: dict,
                             save_plan: Callable[[dict], None], *, windows_rename: bool = False) -> dict[str, str]:
    """Promote completed payloads to root without overwrites, or fail closed.

    `plan` maps the original job-relative path to the unique final basename.
    The plan is durably saved BEFORE the first link, allowing a restart to
    recognize a link created just before the process was interrupted.
    A failed operation leaves any remaining source data in the staging folder.
    """
    root = Path(root).expanduser().resolve(strict=True)
    source = Path(source).expanduser()
    if _is_link(source):
        raise ValueError('Refusing to flatten a linked completed-download folder')
    source = source.resolve(strict=False)
    if source == root or root not in source.parents or (source.exists() and not source.is_dir()):
        raise ValueError('Completed source must be a job directory within the Download Folder')
    if not isinstance(plan, dict):
        raise ValueError('Invalid persisted completed-download name plan')
    # Validate every persisted entry, including entries whose source was
    # already removed in a previous pass. No traversal or alternate roots.
    for rel, record in plan.items():
        name = record.get("name") if isinstance(record, dict) else record
        relpath = Path(rel)
        if (not rel or relpath.anchor or '..' in relpath.parts
                or not isinstance(name, str) or not name or ':' in name or Path(name).name != name or name in ('.', '..')):
            raise ValueError('Unsafe completed-download name plan')
    files = []
    dirs = []
    for current, children, filenames in os.walk(source, followlinks=False):
        folder = Path(current)
        for name in children:
            child = folder / name
            if _is_link(child):
                raise ValueError('Refusing to flatten a linked archive directory')
            dirs.append(child)
        for name in filenames:
            child = folder / name
            if _is_link(child) or not child.is_file():
                raise ValueError('Refusing to flatten an unsafe archive entry')
            files.append(child)
    if not files and not plan:
        raise RuntimeError("Completed NZB has no files to finalize")
    reserved = {(value["name"] if isinstance(value, dict) else value).casefold() for value in plan.values()}
    for item in sorted(files, key=lambda entry: entry.relative_to(source).as_posix().casefold()):
        rel = item.relative_to(source).as_posix()
        record = plan.get(rel)
        identity = _identity(item)
        name = record.get("name") if isinstance(record, dict) else record
        if isinstance(record, dict) and record != {"name": name, **identity}:
            raise RuntimeError("Completed staging file no longer matches the persisted identity")
        if isinstance(record, str):
            updated = {**plan, rel: {"name": name, **identity}}
            save_plan(updated)
            plan.update(updated)
        preferred = item.name
        stem, suffix = Path(preferred).stem, Path(preferred).suffix
        index = 1
        while True:
            if name is None:
                proposed = preferred if index == 1 else f'{stem} ({index}){suffix}'
                if proposed.casefold() in reserved or (root / proposed).exists():
                    index += 1
                    continue
                next_plan = dict(plan)
                next_plan[rel] = {"name": proposed, **identity}
                save_plan(next_plan)  # durable before touching source bytes
                plan.clear()
                plan.update(next_plan)
                reserved.add(proposed.casefold())
                name = proposed
            destination = root / name
            if destination.exists():
                try:
                    if not _is_link(destination) and os.path.samefile(item, destination):
                        item.unlink()  # interrupted between atomic link and unlink
                        break
                except OSError:
                    pass
                # Another file already owned the planned basename. Persist a
                # fresh distinct destination, never overwrite or silently skip.
                reserved.discard(name.casefold())
                plan.pop(rel, None)
                name = None
                index += 1
                continue
            try:
                if windows_rename and os.name == 'nt':
                    # Windows rename is atomic and refuses an existing destination.
                    # Portable startup requires outputs to have a single link.
                    item.rename(destination)
                    break
                os.link(item, destination)  # atomic, fails if destination exists
            except FileExistsError:
                # An interrupted/concurrent link of this SAME source is not a
                # collision. Finish its unlink instead of creating a duplicate.
                try:
                    if not _is_link(destination) and destination.is_file() and os.path.samefile(item, destination):
                        item.unlink()
                        break
                except OSError:
                    pass
                # Another file owns this name; never overwrite it.
                reserved.discard(name.casefold())
                plan.pop(rel, None)
                name = None
                index += 1
                continue
            # NTFS supports hard links. If the destination volume does not,
            # retain the complete job folder instead of risking a partial copy.
            item.unlink()
            break
    # An earlier pass may have unlinked all sources but crashed before cleanup.
    # Every planned final output must still exist before removing the job folder.
    for record in plan.values():
        if not isinstance(record, dict):
            raise RuntimeError("Legacy name plan lacks file identity and staging source")
        dest = root / record["name"]
        if not dest.is_file() or _is_link(dest) or record != {"name": dest.name, **_identity(dest)}:
            raise RuntimeError('A previously finalized file is missing or changed; staging folder preserved')
    for folder in sorted(dirs, key=lambda value: len(value.parts), reverse=True):
        folder.rmdir()  # fail closed if SAB or another process left any residue
    if source.exists():
        source.rmdir()
    return {rel: record["name"] for rel, record in plan.items()}
