from __future__ import annotations

import configparser
import contextlib
import hashlib
import http.client
import io
import json
import os
import queue
import re
import shutil
import socket
import struct
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any, Callable

# The shipped Windows CPython 3.12 isolated runtime does not guarantee that
# sab_engine.py's sibling folder is on sys.path. Always compile the exact
# installed NewzDeck source rather than importing stale bytecode by name.
def _load_flat_output_from_installed_source():
    import importlib.util
    source_path = Path(__file__).resolve().with_name("flat_output.py")
    spec = importlib.util.spec_from_file_location("newzdeck_flat_output", source_path)
    if spec is None:
        raise ImportError(f"Cannot load completed-output helper: {source_path}")
    module = importlib.util.module_from_spec(spec)
    exec(compile(source_path.read_bytes(), str(source_path), "exec", dont_inherit=True), module.__dict__)
    return module.flatten_completed_folder

flatten_completed_folder = _load_flat_output_from_installed_source()

SAB_VERSION = "5.1.3"
ADAPTER_VERSION = "3.7.35"
SAB_WINDOWS_X64_URL = "https://github.com/sabnzbd/sabnzbd/releases/download/5.1.3/SABnzbd-5.1.3-win64-bin.zip"
SAB_WINDOWS_X64_SHA256 = "62733e427534a1afec6a64b89dd06253f1a3cf51cb189d980f4e759c04f8d7eb"
ENGINE_STATE_VERSION = 2
TERMINAL_HISTORY_VERSION = 3
TERMINAL_HISTORY_MAX_ROWS = 5000
STATISTICS_ACCOUNTED_MAX_ROWS = 20000
AUTOMATION_MEDIA_EXTS = {".mkv", ".mp4", ".m4v", ".avi", ".mov", ".wmv", ".ts", ".m2ts", ".webm", ".mpg", ".mpeg"}

SMART_IMPORT_SOURCES = {"automation_grab", "manual_media_grab"}

def _rotate_bounded_log_file(path: Path, *, max_bytes: int = 2_000_000, backups: int = 2) -> None:
    """Bound a persistent local diagnostic log without risking active runtime state."""
    try:
        path = Path(path)
        if not path.exists() or path.stat().st_size <= max(1024, int(max_bytes)):
            return
        keep = max(1, int(backups))
        oldest = path.with_name(path.name + f".{keep}")
        oldest.unlink(missing_ok=True)
        for index in range(keep - 1, 0, -1):
            source = path.with_name(path.name + f".{index}")
            target = path.with_name(path.name + f".{index + 1}")
            if source.exists():
                os.replace(source, target)
        os.replace(path, path.with_name(path.name + ".1"))
    except OSError:
        # Log rotation is hygiene only. A sharing lock must never affect downloads.
        pass

def _sab_text(value: Any) -> str:
    """Return the most useful human-readable string from a SAB API field."""
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, (list, tuple)):
        for item in reversed(value):
            text = _sab_text(item)
            if text:
                return text
        return ""
    if isinstance(value, dict):
        for key in ("text", "message", "detail", "status"):
            text = _sab_text(value.get(key))
            if text:
                return text
        return ""
    return str(value).strip() if value is not None else ""

def _sab_post_progress(slot: dict[str, Any], fallback_stage: str = "") -> tuple[str, int, bool, str]:
    """Translate SAB's live action_line into NewzDeck post-processing progress.

    SAB 5.x intentionally exposes current post-processing work through ``action_line``
    (for example ``Verifying: 03/12`` or ``Unpacking: 04/18 00:31``) rather
    than a dedicated percentage field.  Parse only explicit percentages/fractions;
    stages without measurable counters stay indeterminate rather than inventing progress.
    """
    raw = _sab_text(slot.get("action_line"))
    action = ""
    detail = ""
    if raw:
        if ":" in raw:
            action, detail = (part.strip() for part in raw.split(":", 1))
        else:
            detail = raw.strip()
    low_action = action.casefold()
    low_detail = detail.casefold()
    stage = str(fallback_stage or "").strip()
    if "direct unpack" in low_action or "unpack" in low_action or "extract" in low_action:
        stage = "extracting"
    elif "verifying repair" in low_action:
        stage = "repairing"
    elif "repair" in low_action:
        stage = "verifying" if "quick check" in low_detail else "repairing"
    elif "fetching" in low_action:
        stage = "repairing"
    elif "verify" in low_action or "checking" in low_action:
        stage = "verifying"
    elif "moving" in low_action or "running script" in low_action:
        stage = "importing"

    progress = 0
    known = False
    source = detail or raw
    if source:
        percent = re.search(r"(?<!\d)(\d{1,3}(?:\.\d+)?)\s*%", source)
        if percent:
            progress = max(0, min(100, int(round(float(percent.group(1))))))
            known = True
        else:
            fraction = re.search(r"(?<!\d)(\d+)\s*/\s*(\d+)", source)
            if fraction:
                current, total = int(fraction.group(1)), int(fraction.group(2))
                if total > 0:
                    progress = max(0, min(100, int(round(current * 100.0 / total))))
                    known = True
    if source.casefold() == "completed":
        progress, known = 100, True

    message = raw or _sab_text(slot.get("stage_log")) or _sab_text(slot.get("status"))
    return stage, progress, known, message


def _sab_stage_log_lines(value: Any, *, limit: int = 16) -> list[str]:
    """Normalize SAB History ``stage_log`` into a small, durable text timeline."""
    lines: list[str] = []

    def add(item: Any) -> None:
        if item is None:
            return
        if isinstance(item, str):
            for raw in item.replace("\r", "\n").split("\n"):
                text = re.sub(r"\s+", " ", raw).strip()
                if text:
                    lines.append(text[:500])
            return
        if isinstance(item, (list, tuple)):
            for child in item:
                add(child)
            return
        if isinstance(item, dict):
            preferred = False
            for key in ("text", "message", "detail", "status"):
                if key in item:
                    preferred = True
                    add(item.get(key))
            if not preferred:
                for child in item.values():
                    if isinstance(child, (str, list, tuple, dict)):
                        add(child)
            return
        text = str(item).strip()
        if text:
            lines.append(text[:500])

    add(value)
    out: list[str] = []
    seen: set[str] = set()
    for line in lines:
        key = line.casefold()
        if key in seen:
            continue
        seen.add(key)
        out.append(line)
    return out[-max(1, int(limit)):]


def _sab_repair_telemetry(slot: dict[str, Any]) -> dict[str, Any]:
    """Describe what SAB actually reported about Verify/PAR2/Repair.

    SAB remains the authority on recoverability. NewzDeck deliberately does not
    invent recovery-block counts that SAB History does not expose reliably; this
    helper persists only observable status/log/failure evidence.
    """
    status = str(slot.get("status") or "").strip()
    low_status = status.casefold()
    action = _sab_text(slot.get("action_line"))
    fail_message = _sab_text(slot.get("fail_message"))
    stage_lines = _sab_stage_log_lines(slot.get("stage_log"))
    joined = " ".join([status, action, fail_message, *stage_lines]).casefold()

    verification_observed = low_status in {"quickcheck", "verifying", "repairing", "fetching"} or any(
        marker in joined for marker in (
            "quick check", "quickcheck", "verifying", "verification", "par2", "par 2",
            "all files are correct", "all files correct", "verified",
        )
    )
    repair_attempted = low_status in {"repairing", "fetching"} or any(
        marker in joined for marker in (
            "repair is required", "repairing", "repair attempt", "starting repair",
            "verification and repair", "par2 repair", "repaired", "repair successful",
        )
    )
    par2_fetch_observed = low_status == "fetching" or any(
        marker in joined for marker in (
            "fetching par2", "fetching repair", "extra par2", "additional par2",
            "recovery block", "recovery blocks", "par2 volume",
        )
    )

    failure_class = ""
    repair_outcome = "not_observed"
    summary = "No PAR2 verification/repair activity was reported by SAB."

    if low_status in {"quickcheck", "verifying"}:
        repair_outcome = "verifying"
        summary = "SAB is verifying the downloaded data."
    elif low_status in {"repairing", "fetching"}:
        repair_outcome = "repairing"
        summary = "SAB is repairing the download" + (" and fetching additional PAR2 data." if par2_fetch_observed else ".")
    elif low_status == "failed":
        password_markers = ("password", "encrypted archive", "encrypted rar", "wrong password", "incorrect password")
        filesystem_markers = ("disk full", "no space left", "not enough space", "access is denied", "permission denied", "write error", "cannot create", "could not move", "failed to move")
        unpack_markers = ("unpack", "unrar", "7zip", "7-zip", "extract", "archive is corrupt", "crc failed")
        unrecoverable_markers = (
            "aborted, cannot be completed", "cannot be completed", "not enough repair",
            "not enough recovery", "insufficient recovery", "repair is not possible",
            "repair impossible", "unrepairable", "unrecoverable", "par2 repair failed",
            "not enough blocks", "too many missing", "missing articles",
        )
        if any(marker in joined for marker in password_markers):
            failure_class = "password"
            repair_outcome = "failed_password"
            summary = "The download failed because the archive requires or rejected a password; this is not a PAR2 recoverability failure."
        elif any(marker in joined for marker in filesystem_markers):
            failure_class = "filesystem"
            repair_outcome = "failed_filesystem"
            summary = "The download failed during filesystem/disk post-processing; this is not evidence that PAR2 recovery was insufficient."
        elif any(marker in joined for marker in unpack_markers):
            failure_class = "unpack"
            repair_outcome = "failed_unpack"
            summary = "The download failed during unpack/extraction; PAR2 may have completed or may not have been required."
        elif any(marker in joined for marker in unrecoverable_markers):
            failure_class = "unrecoverable"
            repair_outcome = "unrecoverable"
            summary = "SAB reported the download cannot be completed with the available article/recovery data."
        elif "post-processing was aborted" in joined or "post processing was aborted" in joined:
            failure_class = "post_processing_aborted"
            repair_outcome = "post_processing_aborted"
            summary = "SAB reported that post-processing was aborted."
        else:
            failure_class = "other"
            repair_outcome = "failed_other"
            summary = "SAB marked the download Failed, but did not report a PAR2-specific terminal reason."
    elif low_status == "completed":
        if repair_attempted:
            repair_outcome = "repaired"
            summary = "SAB completed the download after repair activity was observed."
        elif verification_observed:
            repair_outcome = "verified"
            summary = "SAB verified the download and completed it without observed repair activity."

    postproc_seconds = _duration_seconds(slot.get("postproc_time"))
    return {
        "verification_observed": bool(verification_observed),
        "repair_attempted": bool(repair_attempted),
        "par2_fetch_observed": bool(par2_fetch_observed),
        "repair_outcome": repair_outcome,
        "repair_summary": summary,
        "failure_class": failure_class,
        "sab_fail_message": fail_message,
        "sab_stage_log": stage_lines,
        "postproc_seconds": int(postproc_seconds),
        "recovery_blocks_reported": False,
    }

def _is_smart_import_context(context: dict[str, Any] | None) -> bool:
    return isinstance(context, dict) and str(context.get("source") or "") in SMART_IMPORT_SOURCES


def _atomic_json_write(path: Path, value: Any) -> None:
    """Atomically replace a local JSON state file, tolerating brief Windows sharing locks.

    Windows can reject ``os.replace`` with ERROR_ACCESS_DENIED/ERROR_SHARING_VIOLATION
    when another NewzDeck thread has the old JSON file open for a very short read.
    The state files are tiny, so retrying only those transient sharing errors avoids
    turning a harmless read/write overlap into a failed SAB completion/import cycle.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + f".tmp-{os.getpid()}-{threading.get_ident()}-{uuid.uuid4().hex[:8]}")
    temp.write_text(json.dumps(value, indent=2, ensure_ascii=False), encoding="utf-8")
    try:
        for attempt in range(20):
            try:
                os.replace(temp, path)
                return
            except PermissionError as exc:
                winerror = getattr(exc, "winerror", None)
                if os.name != "nt" or winerror not in {5, 32} or attempt >= 19:
                    raise
                time.sleep(min(0.01 * (attempt + 1), 0.08))
    finally:
        try:
            if temp.exists():
                temp.unlink()
        except OSError:
            pass


def _json_read(path: Path, default: Any) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _json_read_retry(path: Path, default: Any, *, attempts: int = 20, strict_existing: bool = False) -> Any:
    """Read JSON without treating a transient Windows sharing/partial-read failure as missing state."""
    path = Path(path)
    existed = path.exists()
    last: Exception | None = None
    for attempt in range(max(1, int(attempts))):
        try:
            if not path.exists():
                if existed and strict_existing:
                    raise FileNotFoundError(str(path))
                return default
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:
            last = exc
            if attempt + 1 >= max(1, int(attempts)):
                break
            time.sleep(min(0.01 * (attempt + 1), 0.08))
    if strict_existing and existed:
        raise RuntimeError(f"Could not read existing state file {path.name} after retries: {last}")
    return default


def _clamp_int(value: Any, low: int, high: int, default: int = 0) -> int:
    try:
        return max(low, min(high, int(float(value))))
    except (TypeError, ValueError):
        return default


def _num(value: Any, default: float = 0.0) -> float:
    try:
        if isinstance(value, str):
            value = value.replace(",", "").strip()
        return float(value)
    except (TypeError, ValueError):
        return default


def _mb_to_bytes(value: Any) -> int:
    return max(0, int(_num(value) * 1024 * 1024))


def _sab_size_to_bytes(value: Any) -> int:
    """Parse SAB human-readable sizes such as ``678.1 G`` into bytes.

    Queue ``mb``/``mbleft`` fields are numeric MiB and continue to use
    ``_mb_to_bytes``. History aggregate sizes are formatted strings, so treating
    them as numeric MiB silently turns values like ``678.1 G`` into zero.
    """
    if isinstance(value, (int, float)):
        return max(0, int(value))
    text = str(value or "").strip().replace(",", "")
    if not text:
        return 0
    match = re.fullmatch(r"([0-9]+(?:\.[0-9]+)?)\s*([KMGTPE]?)(?:I?B)?", text, re.I)
    if not match:
        return 0
    amount = float(match.group(1))
    unit = match.group(2).upper()
    power = {"": 0, "K": 1, "M": 2, "G": 3, "T": 4, "P": 5, "E": 6}.get(unit, 0)
    return max(0, int(amount * (1024 ** power)))


def _kb_to_bps(value: Any) -> int:
    return max(0, int(_num(value) * 1024))


def _duration_seconds(value: Any) -> int:
    """Parse SAB-style H:MM:SS / D:HH:MM:SS duration strings."""
    text = str(value or "").strip()
    if not text or text.casefold() in {"unknown", "none", "-", "—"}:
        return 0
    try:
        if ":" not in text:
            return max(0, int(float(text)))
        parts = [int(float(x or 0)) for x in text.split(":")]
        if len(parts) == 3:
            hours, minutes, seconds = parts
            return max(0, hours * 3600 + minutes * 60 + seconds)
        if len(parts) == 4:
            days, hours, minutes, seconds = parts
            return max(0, days * 86400 + hours * 3600 + minutes * 60 + seconds)
    except (TypeError, ValueError):
        return 0
    return 0


def _safe_name(value: str, fallback: str = "NewzDeck Download") -> str:
    text = str(value or "").strip()
    for char in '<>:"/\\|?*':
        text = text.replace(char, "_")
    text = " ".join(text.split()).strip(" .")
    return (text[:180] or fallback)



def _browser_opaque_filename(value: str) -> bool:
    name = Path(str(value or "").replace("\\", "/").split("/")[-1]).name.strip()
    stem = Path(name).stem
    compact = re.sub(r"[^A-Za-z0-9]", "", stem)
    if not compact:
        return True
    if re.fullmatch(r"[a-fA-F0-9]{14,}", compact):
        return True
    separators = len(re.findall(r"[._ -]", stem))
    if separators == 0 and len(compact) >= 20:
        digits = len(re.findall(r"\d", compact))
        vowels = len(re.findall(r"[aeiou]", compact, re.I))
        if digits >= 3 and vowels / max(1, len(compact)) < 0.18:
            return True
    return False


def _browser_par2_descriptors(path: Path) -> list[dict[str, Any]]:
    """Read exact protected-file identities from a local PAR2 FileDesc packet."""
    try:
        data = path.read_bytes()
    except OSError:
        return []
    magic = b"PAR2\x00PKT"
    if not data.startswith(magic) and magic not in data[:1024 * 1024]:
        return []
    out: list[dict[str, Any]] = []
    pos = 0
    while True:
        idx = data.find(magic, pos)
        if idx < 0 or idx + 64 > len(data):
            break
        try:
            packet_len = int(struct.unpack_from("<Q", data, idx + 8)[0])
        except (struct.error, ValueError):
            break
        if packet_len < 64 or packet_len > 64 * 1024 * 1024 or idx + packet_len > len(data):
            pos = idx + 8
            continue
        if data[idx + 48:idx + 64] == b"PAR 2.0\x00FileDesc" and packet_len >= 120:
            try:
                size = int(struct.unpack_from("<Q", data, idx + 112)[0])
            except (struct.error, ValueError):
                size = -1
            raw = data[idx + 120:idx + packet_len].rstrip(b"\x00")
            name = ""
            for enc in ("utf-8", "cp1252", "latin-1"):
                try:
                    name = raw.decode(enc).strip().replace("\\", "/").split("/")[-1]
                    break
                except UnicodeDecodeError:
                    name = ""
            if name and size >= 0:
                out.append({"filename": _safe_name(name, ""), "size": size, "md5": data[idx + 80:idx + 96].hex()})
        pos = idx + packet_len
    unique: list[dict[str, Any]] = []
    seen: set[tuple[str, int, str]] = set()
    for row in out:
        key = (str(row.get("filename") or "").casefold(), int(row.get("size", -1)), str(row.get("md5") or ""))
        if not key[0] or key in seen:
            continue
        seen.add(key); unique.append(row)
    return unique[:500]


def _browser_file_md5(path: Path) -> str:
    digest = hashlib.md5()
    with path.open("rb") as src:
        while True:
            chunk = src.read(4 * 1024 * 1024)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def _browser_recovery_key(provider_id: str, group: str) -> str:
    return hashlib.sha256((str(provider_id) + "\n" + str(group)).encode("utf-8", errors="replace")).hexdigest()


def _browser_title_hint(names: list[str]) -> str:
    candidates: list[str] = []
    for raw in names:
        base = Path(str(raw or "").replace("\\", "/").split("/")[-1]).name.strip()
        base = re.sub(r"(?i)[._ -]part0*\d{1,5}\.rar$", "", base)
        base = re.sub(r"(?i)\.r\d{2,3}$", "", base)
        base = re.sub(r"(?i)\.(?:rar|zip|7z|mkv|mp4|m4v|avi|mov|webm|mp3|flac|wav|iso|img|exe|pdf|epub|nfo|sfv)$", "", base)
        base = base.strip(" ._-[]()")
        if len(base) >= 4 and not _browser_opaque_filename(base):
            candidates.append(base)
    if not candidates:
        return ""
    counts: dict[str, tuple[int, str]] = {}
    for candidate in candidates:
        norm = re.sub(r"[._ -]+", " ", candidate).casefold().strip()
        count, _ = counts.get(norm, (0, candidate))
        counts[norm] = (count + 1, candidate)
    return max(counts.values(), key=lambda item: (item[0], len(item[1])))[1][:512]


def _automation_identity(context: dict[str, Any] | None) -> tuple[str, str, str]:
    """Return human-readable target, original release and planned library root.

    SAB payload filenames are often intentionally obfuscated. The Downloads UI must
    therefore describe Automation work from the preserved release/target context,
    never from the payload filename alone.
    """
    ctx = context if isinstance(context, dict) else {}
    if not _is_smart_import_context(ctx):
        return "", "", ""
    title = str(ctx.get("title") or "TV/Movies").strip() or "TV/Movies"
    kind = str(ctx.get("kind") or "")
    label = title
    if kind == "tv" and ctx.get("season") is not None:
        try:
            season = int(ctx.get("season") or 0)
        except (TypeError, ValueError):
            season = 0
        if bool(ctx.get("season_pack")) or ctx.get("episode") is None:
            label = f"{title} • Season {season}"
        else:
            try:
                episode = int(ctx.get("episode") or 0)
            except (TypeError, ValueError):
                episode = 0
            label = f"{title} • S{season:02d}E{episode:02d}"
            ep_title = str(ctx.get("episode_title") or "").strip()
            if ep_title:
                label += f" • {ep_title}"
    release = str(ctx.get("release_title") or "").strip()
    root = str(ctx.get("planned_root_folder") or "").strip()
    return label, release, root

def _xml_text(value: str) -> str:
    return str(value or "").strip().strip("<>")


def build_nzb_bytes(name: str, entries: list[dict[str, Any]], password: str = "") -> bytes:
    """Create a standard NZB from NewzDeck's normalized article entries."""
    ns = "http://www.newzbin.com/DTD/2003/nzb"
    ET.register_namespace("", ns)
    root = ET.Element(f"{{{ns}}}nzb")
    head = ET.SubElement(root, f"{{{ns}}}head")
    meta = ET.SubElement(head, f"{{{ns}}}meta", {"type": "title"})
    meta.text = _safe_name(name)
    if password:
        pw = ET.SubElement(head, f"{{{ns}}}meta", {"type": "password"})
        pw.text = str(password)
    usable = 0
    for index, entry in enumerate(entries):
        media = entry.get("media") if isinstance(entry.get("media"), dict) else {}
        filename = str(media.get("filename") or entry.get("filename") or f"file-{index+1}.bin")
        segments = entry.get("segments") if isinstance(entry.get("segments"), list) else []
        good_segments = []
        for seg in segments:
            if not isinstance(seg, dict):
                continue
            msgid = _xml_text(seg.get("message_id") or "")
            if not msgid:
                continue
            good_segments.append((
                max(1, _clamp_int(seg.get("part"), 1, 10_000_000, len(good_segments) + 1)),
                max(0, _clamp_int(seg.get("bytes"), 0, 2_147_483_647, 0)),
                msgid,
            ))
        if not good_segments:
            continue
        good_segments.sort(key=lambda x: x[0])
        subject = str(entry.get("subject") or f'"{filename}" yEnc ({len(good_segments)}/{len(good_segments)})')
        attrs = {
            "poster": str(entry.get("from") or entry.get("poster") or "NewzDeck"),
            "date": str(max(0, _clamp_int(entry.get("posted_ts"), 0, 4_000_000_000, int(time.time())))),
            "subject": subject,
        }
        fnode = ET.SubElement(root, f"{{{ns}}}file", attrs)
        groups = ET.SubElement(fnode, f"{{{ns}}}groups")
        raw_groups = entry.get("groups") if isinstance(entry.get("groups"), list) else []
        if not raw_groups and entry.get("group"):
            raw_groups = [entry.get("group")]
        for group in raw_groups or ["alt.binaries.multimedia"]:
            g = ET.SubElement(groups, f"{{{ns}}}group")
            g.text = str(group)
        snode = ET.SubElement(fnode, f"{{{ns}}}segments")
        for number, byte_count, msgid in good_segments:
            segnode = ET.SubElement(snode, f"{{{ns}}}segment", {"bytes": str(byte_count), "number": str(number)})
            segnode.text = msgid
        usable += 1
    if usable <= 0:
        raise ValueError("The selected articles do not contain Message-ID values that can be submitted to the download engine")
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)



class _ExternalWindowsProcess:
    """Minimal Popen-like reference for a process brokered into the user session."""
    STILL_ACTIVE = 259
    PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
    PROCESS_TERMINATE = 0x0001

    def __init__(self, pid: int):
        self.pid = int(pid)
        self.returncode = None

    @staticmethod
    def _kernel32():
        import ctypes
        from ctypes import wintypes
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        k32.OpenProcess.restype = wintypes.HANDLE
        k32.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
        k32.GetExitCodeProcess.restype = wintypes.BOOL
        k32.TerminateProcess.argtypes = [wintypes.HANDLE, wintypes.UINT]
        k32.TerminateProcess.restype = wintypes.BOOL
        k32.CloseHandle.argtypes = [wintypes.HANDLE]
        k32.CloseHandle.restype = wintypes.BOOL
        return k32

    def poll(self):
        if os.name != "nt":
            return self.returncode
        import ctypes
        k32 = self._kernel32()
        handle = k32.OpenProcess(self.PROCESS_QUERY_LIMITED_INFORMATION, False, self.pid)
        if not handle:
            self.returncode = 0
            return self.returncode
        try:
            from ctypes import wintypes
            code = wintypes.DWORD()
            if not k32.GetExitCodeProcess(handle, ctypes.byref(code)):
                return None
            if int(code.value) == self.STILL_ACTIVE:
                return None
            self.returncode = int(code.value)
            return self.returncode
        finally:
            k32.CloseHandle(handle)

    def terminate(self):
        if os.name != "nt":
            return
        k32 = self._kernel32()
        handle = k32.OpenProcess(self.PROCESS_TERMINATE, False, self.pid)
        if handle:
            try:
                k32.TerminateProcess(handle, 1)
            finally:
                k32.CloseHandle(handle)

    kill = terminate

    def wait(self, timeout=None):
        deadline = None if timeout is None else time.monotonic() + float(timeout)
        while True:
            rc = self.poll()
            if rc is not None:
                return rc
            if deadline is not None and time.monotonic() >= deadline:
                raise subprocess.TimeoutExpired(str(self.pid), timeout)
            time.sleep(0.05)

class SabSubmissionUncertain(RuntimeError):
    """SAB may have accepted a request whose durable handoff was interrupted."""


class SabDownloadManager:
    """NewzDeck Download Engine v2 adapter around a private SABnzbd instance.

    NewzDeck owns the visible queue metadata and Automation context. SABnzbd owns
    NNTP transfer, article caching, yEnc, repair and unpack. The engine is bound
    to localhost and provisioned from the official Windows portable release.
    """

    def __init__(self, *, user_root: Path, app_dir: Path, download_dir_getter: Callable[[], Path],
                 settings_getter: Callable[[], dict[str, Any]], providers_getter: Callable[[], list[dict[str, Any]]],
                 secret_unprotect: Callable[[str], str], parse_nzb: Callable[[bytes, str], dict[str, Any]],
                 diagnostics: Any = None, legacy_statistics_file: Path | None = None, start_threads: bool = True,
                 keep_engine_running: Callable[[], bool] | None = None,
                 process_launcher: Callable[[Path, list[str], Path, Path], dict[str, Any]] | None = None):
        self.user_root = Path(user_root)
        self.app_dir = Path(app_dir)
        self.download_dir_getter = download_dir_getter
        self.settings_getter = settings_getter
        self.providers_getter = providers_getter
        self.secret_unprotect = secret_unprotect
        self.parse_nzb = parse_nzb
        self.diagnostics = diagnostics
        self.legacy_statistics_file = legacy_statistics_file
        legacy_raw = _json_read(legacy_statistics_file, {}) if legacy_statistics_file else {}
        self.legacy_statistics = dict(legacy_raw.get("statistics") or {}) if isinstance(legacy_raw, dict) and isinstance(legacy_raw.get("statistics"), dict) else {}
        # v3.6.49: downloads.json is the retired native-engine ledger when SAB is
        # authoritative. Completed legacy jobs can retain tens of thousands of raw
        # article segment dictionaries that are no longer needed for resume/retry.
        # Strip only those terminal per-article details; keep job identity, timing,
        # statistics, paths and all non-terminal records intact.
        self._legacy_compaction_jobs = 0
        self._legacy_compaction_segments = 0
        self._legacy_compaction_bytes_before = 0
        self._legacy_compaction_bytes_after = 0
        if legacy_statistics_file and isinstance(legacy_raw, dict):
            try:
                self._legacy_compaction_bytes_before = int(Path(legacy_statistics_file).stat().st_size)
            except OSError:
                self._legacy_compaction_bytes_before = 0
            changed = False
            for legacy_job in list(legacy_raw.get("jobs") or []):
                if not isinstance(legacy_job, dict) or str(legacy_job.get("status") or "").casefold() not in {"completed", "failed", "cancelled", "canceled"}:
                    continue
                segments = legacy_job.get("segments") if isinstance(legacy_job.get("segments"), list) else []
                if segments:
                    count = len(segments)
                    legacy_job["segments"] = []
                    legacy_job["legacy_segments_compacted"] = count
                    self._legacy_compaction_jobs += 1
                    self._legacy_compaction_segments += count
                    changed = True
                if legacy_job.get("segment_errors"):
                    legacy_job["legacy_segment_error_count"] = len(legacy_job.get("segment_errors") or [])
                    legacy_job["segment_errors"] = []
                    changed = True
                if legacy_job.get("recovery_sources"):
                    legacy_job["legacy_recovery_source_count"] = len(legacy_job.get("recovery_sources") or {})
                    legacy_job["recovery_sources"] = {}
                    changed = True
            if changed:
                legacy_raw["legacy_terminal_segments_compacted_by"] = "3.6.49"
                legacy_raw["legacy_terminal_segments_compacted_ts"] = time.time()
                try:
                    _atomic_json_write(Path(legacy_statistics_file), legacy_raw)
                    self._legacy_compaction_bytes_after = int(Path(legacy_statistics_file).stat().st_size)
                except OSError:
                    try:
                        self._legacy_compaction_bytes_after = int(Path(legacy_statistics_file).stat().st_size)
                    except OSError:
                        self._legacy_compaction_bytes_after = self._legacy_compaction_bytes_before
            else:
                # Already-compacted legacy state is a no-op, not a zero-byte result.
                # Report the real current size so diagnostics cannot imply data loss.
                self._legacy_compaction_bytes_after = self._legacy_compaction_bytes_before
        self.keep_engine_running = keep_engine_running or (lambda: False)
        self.process_launcher = process_launcher

        self.root = self.user_root / "sab-engine"
        self.engine_dir = self.root / SAB_VERSION
        self.admin_dir = self.root / "admin"
        self.legacy_admin_dir = self.root / "admin"
        self.incoming_dir = self.root / "incoming"
        self.incomplete_dir = self.root / "incomplete"
        self.cache_dir = self.root / "cache"
        self.state_file = self.root / "newzdeck-jobs.json"
        self.terminal_history_file = self.root / "terminal-history.json"
        self.browser_name_recovery_file = self.root / "browser-name-recovery.json"
        self.state_lock_file = self.root / ".newzdeck-jobs.lock"
        self.engine_state_file = self.root / "engine.json"
        self.identity_history_file = self.root / "engine-identities.json"
        self.identity_lock_file = self.root / ".engine-identity.lock"
        self.bootstrap_lock_file = self.root / ".bootstrap.lock"
        self.launch_lock_file = self.root / ".engine-start.lock"
        self.config_file = self.admin_dir / "sabnzbd.ini"
        for d in (self.root, self.admin_dir, self.incoming_dir, self.incomplete_dir, self.cache_dir):
            d.mkdir(parents=True, exist_ok=True)
        self._cleanup_stale_identity_temps()

        raw = _json_read(self.state_file, {})
        self.state = raw if isinstance(raw, dict) else {}
        self.state.setdefault("version", ENGINE_STATE_VERSION)
        self.state.setdefault("paused", False)
        self.state.setdefault("jobs", {})
        self.state.setdefault("statistics", {})
        self.state.setdefault("statistics_accounted_jobs", {})
        self.state.setdefault("completed_imports", {})
        self.state.setdefault("removed_jobs", {})
        self.state.setdefault("removed_job_reasons", {})
        self.state.setdefault("_paused_updated_ts", 0.0)
        self.lock = threading.RLock()
        # v3.6.53: NewzDeck owns a compact terminal-history presentation index that
        # outlives SAB's bounded History window. The active presentation index is a
        # copy-on-write memory snapshot so routine Live rendering never waits on the
        # cross-runtime job ledger lock or scans hundreds of historical records.
        self._terminal_history_lock = threading.RLock()
        loaded_terminal = _json_read(self.terminal_history_file, {})
        loaded_terminal_version = int(_num(loaded_terminal.get("version"), 0)) if isinstance(loaded_terminal, dict) else 0
        self._terminal_history = loaded_terminal if isinstance(loaded_terminal, dict) else {}
        self._terminal_history.setdefault("version", TERMINAL_HISTORY_VERSION)
        self._terminal_history.setdefault("rows", {})
        loaded_terminal_rows = self._terminal_history.get("rows") if isinstance(self._terminal_history.get("rows"), dict) else {}
        self._terminal_history_needs_normalization = bool(
            loaded_terminal_version < TERMINAL_HISTORY_VERSION
            or any(isinstance(row, dict) and "automation_context" in row for row in loaded_terminal_rows.values())
        )
        self._terminal_history_writes = 0
        self._terminal_history_bootstrap_rows = 0
        self._terminal_history_pruned_rows = 0
        self._terminal_history_last_write_ts = 0.0
        # v3.6.54: page-native terminal indexes are rebuilt only when durable
        # terminal history changes. Completed/Failed UI requests therefore slice
        # an ordered ID vector instead of copying/sorting every history row.
        self._terminal_history_index: dict[str, list[str]] = {"completed": [], "failed": []}
        # User-facing durable counts follow the same presentation scope as the
        # Completed/Failed indexes. Raw SAB transfer outcomes are retained separately
        # so an import-integrity hold can be Failed in NewzDeck without rewriting the
        # authoritative SAB fact that its transfer completed successfully.
        self._terminal_status_counts: dict[str, int] = {"completed": 0, "failed": 0, "cancelled": 0}
        self._terminal_transfer_status_counts: dict[str, int] = {"completed": 0, "failed": 0, "cancelled": 0}
        # v3.6.56: exact completed-release identifiers used to demote stale SAB
        # warning text after authoritative terminal completion. Rebuilt only with
        # durable history, so provider-health reads never scan all 5,000 rows.
        self._terminal_resolved_warning_keys: set[str] = set()
        self._terminal_history_index_rebuilds = 0
        self._terminal_history_sync_runs = 0
        self._terminal_history_sync_noops = 0
        self._terminal_history_sync_changed_rows = 0
        # v3.6.58: one-time schema-v3 maintenance classifies unmistakable legacy
        # v3.6.56 Smart Import duplicate holds without changing live Automation state.
        self._terminal_history_integrity_holds_normalized = 0
        self._terminal_history_integrity_hold_normalization_last_ts = 0.0
        self._terminal_page_reads = 0
        self._terminal_page_rows_projected = 0
        self._tracked_terminal_retired_jobs = 0
        self._tracked_terminal_retired_last_ts = 0.0
        self._presentation_index: dict[str, Any] = {}
        self._presentation_index_publishes = 0
        self._presentation_index_last_ts = 0.0
        self._snapshot_state_patch_queue: queue.SimpleQueue[tuple[str,str]] = queue.SimpleQueue()
        # Build the loaded durable index exactly once. Later completion-monitor sync
        # passes can then return immediately when no terminal row actually changed.
        with self._terminal_history_lock:
            self._rebuild_terminal_history_indexes_locked()
        self._sync_terminal_history_from_state(persist=True)
        # The v3.6.53 migration intentionally kept historical terminal jobs in the
        # operational ledger. Once their compact durable rows are present, v3.6.54
        # can safely retire finalized Completed rows immediately.
        if self._has_retirable_terminal_jobs_locked(self.state):
            self._save_state()
        self._publish_presentation_index_locked()
        # engine.json is shared by the UI polling, SAB coordination and completion
        # threads.  Serializing identity normalization prevents Windows read/replace
        # races from starving the Automation completion monitor.
        self._identity_lock = threading.RLock()
        self.shutdown_event = threading.Event()
        self.sync_event = threading.Event()
        self.media_automation = None
        self._process: subprocess.Popen | _ExternalWindowsProcess | None = None
        self._last_error = ""
        self._last_ready_ts = 0.0
        # v3.5.11: a single slow localhost heartbeat must never remap a finished
        # history item back into a synthetic Queued placeholder. Keep the download
        # engine logically ready through a short probe grace window; if the queue
        # API also times out, snapshot() simply returns the last coherent view.
        self._engine_unready_since = 0.0
        self._engine_probe_grace_seconds = 8.0
        # The Downloads live path already probes SAB Queue frequently. Cache the
        # heavier identity/auth heartbeat so 250 ms UI refreshes do not perform
        # redundant version/auth requests four times per second.
        self._engine_status_cache: dict[str, Any] = {}
        self._engine_status_ts = 0.0
        self._last_snapshot: dict[str, Any] | None = None
        self._last_snapshot_ts = 0.0
        # v3.6.52: one latest coherent snapshot remains the compatibility cache, but
        # it is tagged by projection scope. Routine Live polling may therefore build
        # only live/non-terminal cards without accidentally serving that bounded view
        # to Completed/Failed callers that require the full terminal history.
        self._last_snapshot_scope = "all"
        self._snapshot_scope_native_live_builds = 0
        self._snapshot_scope_native_terminal_skips = 0
        self._snapshot_scope_native_last_projected_jobs = 0
        # v3.5.37 Live Downloads: serialize snapshot generation so fast foreground
        # polling never launches overlapping Queue/History reads that can complete
        # out of order. v3.6.48 reduces visible polling pressure and keeps a slightly
        # wider coherent cache window so diagnostics/sidebar callers reuse the same
        # authoritative presentation instead of forcing redundant rebuilds.
        self._snapshot_lock = threading.Lock()
        self._snapshot_cache_seconds = 0.40
        self._snapshot_sequence = 0
        # v3.6.41: foreground/API snapshot callers must never queue behind a long
        # snapshot build once a coherent presentation snapshot already exists.
        self._snapshot_lock_busy_returns = 0
        self._snapshot_lock_busy_last_ts = 0.0
        self._snapshot_last_build_ms = 0.0
        self._snapshot_max_build_ms = 0.0
        self._snapshot_slow_builds = 0
        # v3.6.49: keep a bounded rolling latency sample so diagnostics can report
        # p50/p90/p95/p99 instead of interpreting cumulative slow-build counts.
        self._snapshot_build_samples_ms: list[float] = []
        self._snapshot_sample_limit = 256
        # v3.6.48: split slow snapshot time into the two bounded external/recovery
        # phases that diagnostics can act on. The remaining time is presentation/
        # reconciliation work inside NewzDeck and is derived from total minus these.
        self._snapshot_sab_reconcile_last_ms = 0.0
        self._snapshot_sab_reconcile_max_ms = 0.0
        self._snapshot_provider_health_last_ms = 0.0
        self._snapshot_provider_health_max_ms = 0.0
        # v3.6.50: attribute the formerly opaque pre-SAB snapshot time. A real
        # v3.6.49 production capture observed one 63-second build while the SAB
        # reconciliation phase itself peaked around 4.5 seconds. Presentation
        # snapshots therefore use a bounded ledger refresh and report each phase.
        self._snapshot_shared_state_last_ms = 0.0
        self._snapshot_shared_state_max_ms = 0.0
        self._snapshot_shared_state_lock_skips = 0
        self._snapshot_shared_state_lock_skip_last_ts = 0.0
        self._snapshot_engine_status_last_ms = 0.0
        self._snapshot_engine_status_max_ms = 0.0
        # v3.6.51: split card/collection/statistics projection out of the old
        # catch-all "other" phase so heavy-load diagnostics can name the real
        # remaining presentation cost.
        self._snapshot_projection_last_ms = 0.0
        self._snapshot_projection_max_ms = 0.0
        self._snapshot_worst_build_ts = 0.0
        self._snapshot_worst_phase = ""
        self._snapshot_worst_phase_ms = 0.0
        # v3.6.20: all NewzDeck -> SAB HTTP requests share one transport lock.
        # The anonymized SAB log proved SAB itself stayed alive and downloaded while
        # NewzDeck saw WinError 10054 from overlapping localhost control requests.
        # Serialize control-plane traffic and make Queue/History freshness explicit.
        self._sab_transport_lock = threading.RLock()
        # v3.6.29: keep one serialized HTTP/1.1 connection open to the private
        # localhost SAB API instead of explicitly closing a TCP socket after every
        # Queue/History/control request. v3.6.28 proved the Downloads continuity
        # bridge works, but production diagnostics still observed heavy WinError
        # 10054 churn while SAB itself remained healthy. Persistent transport keeps
        # the proven single-filed request model while removing connection teardown
        # from the normal control path.
        self._sab_http_connection: http.client.HTTPConnection | None = None
        self._sab_http_port = 0
        self._sab_http_opened_ts = 0.0
        self._sab_http_last_request_ts = 0.0
        self._sab_http_requests = 0
        self._sab_http_connections_opened = 0
        self._sab_http_connections_reused = 0
        self._sab_http_reconnects = 0
        self._sab_http_transport_resets = 0
        self._sab_http_server_closes = 0
        self._sab_http_idle_reopens = 0
        self._sab_http_last_reset_ts = 0.0
        self._sab_http_last_reset_mode = ""
        self._sab_http_resets_by_mode: dict[str, int] = {}
        # v3.6.41: live presentation reads get a bounded wait for the serialized
        # SAB transport. Long-running control work may own the transport, but it
        # must not make /api/downloads and diagnostics wait behind it indefinitely.
        self._sab_transport_busy_timeouts = 0
        self._sab_transport_busy_last_ts = 0.0
        self._sab_transport_last_wait_ms = 0.0
        self._sab_transport_max_wait_ms = 0.0
        self._sab_transport_active_mode = ""
        self._sab_transport_last_completed_mode = ""
        # v3.6.30: production v3.6.29 proved the persistent transport itself is
        # healthy (97%+ reuse and essentially zero Queue/History read resets), while
        # nearly every residual transport reset came from a redundant key-free SAB
        # ``version`` fingerprint. Runtime liveness now uses the current generation's
        # authenticated ``auth`` endpoint; full version fingerprints are reserved for
        # startup, reconciliation and explicit recovery/occupancy boundaries.
        self._sab_version_probes = 0
        self._sab_version_probe_failures = 0
        self._sab_version_probe_last_ts = 0.0
        self._running_sab_version = ""
        self._sab_version_upgrade_next_ts = 0.0
        # v3.6.52: once the pinned SAB version has been proven, do not fingerprint
        # the same localhost process every three-second engine-loop pass. API/auth
        # traffic already proves liveness; the full version fingerprint is a startup,
        # recovery and sparse boundary check.
        self._sab_version_current_recheck_seconds = 300.0
        self._sab_version_probe_cooldown_skips = 0
        self._sab_version_upgrade_attempts = 0
        self._sab_version_upgrade_successes = 0
        self._sab_version_upgrade_deferred = 0
        self._sab_version_upgrade_last_from = ""
        self._sab_runtime_auth_probes = 0
        self._sab_runtime_auth_failures = 0
        self._sab_runtime_auth_last_ts = 0.0
        self._sab_sync_noop_skips = 0
        # Reopen proactively after a long quiet interval. This is not a failure:
        # Cheroot may legitimately retire an idle keep-alive socket. Busy Downloads
        # sessions should reuse the same connection continuously.
        self._sab_http_idle_reopen_seconds = 25.0
        self._queue_history_lock = threading.RLock()
        self._queue_history_busy_fallbacks = 0
        self._queue_history_busy_last_ts = 0.0
        self._last_good_queue_payload: dict[str, Any] | None = None
        self._last_good_queue_ts = 0.0
        self._last_good_history_payload: dict[str, Any] | None = None
        self._last_good_history_ts = 0.0
        self._last_coherent_sab_snapshot_ts = 0.0
        self._sab_read_resets = 0
        self._sab_read_stale_uses = 0
        self._sab_control_degraded_snapshots = 0
        self._sab_stale_snapshot_suppressed = 0
        # Queue is the live data plane. History changes much less often, so cache it
        # briefly and refresh immediately when a queue id disappears (the normal
        # Queue -> History handoff). This keeps live progress responsive without
        # hammering SAB's History API four times per second.
        self._live_history_payload: dict[str, Any] | None = None
        self._live_history_fetch_ts = 0.0
        self._live_queue_payload: dict[str, Any] | None = None
        self._live_queue_fetch_ts = 0.0
        self._live_queue_reuses = 0
        self._live_queue_fetches = 0
        self._live_queue_ids: set[str] = set()
        # v3.6.50: one background sampler owns routine Queue/History reads. UI
        # snapshots and the completion monitor consume this coherent pair instead
        # of independently competing for SAB's serialized localhost transport.
        self._queue_sample_lock = threading.RLock()
        self._queue_sample_pair: tuple[dict[str, Any], dict[str, Any]] | None = None
        self._queue_sample_ts = 0.0
        self._queue_sampler_cycles = 0
        self._queue_sampler_successes = 0
        self._queue_sampler_failures = 0
        self._queue_sampler_last_success_ts = 0.0
        self._queue_sampler_last_error = ""
        self._queue_sampler_last_failure_error = ""
        self._queue_sampler_last_failure_ts = 0.0
        self._queue_sampler_failure_reasons: dict[str, int] = {}
        self._queue_sample_consumers = 0
        self._queue_sample_stale_consumers = 0
        self._queue_sample_bootstrap_fetches = 0
        # v3.6.50: snapshot reconciliation may discover durable bookkeeping updates,
        # but a presentation request must never block while persisting them. Queue
        # the save for the engine worker; strict mutation/control paths still call
        # _save_state() synchronously.
        self._deferred_state_persist_event = threading.Event()
        self._deferred_state_persist_requests = 0
        self._deferred_state_persist_flushes = 0
        self._deferred_state_persist_failures = 0
        self._deferred_state_persist_last_request_ts = 0.0
        self._deferred_state_persist_last_flush_ts = 0.0
        # SAB queue snapshots can briefly report the foreground job as Queued, or
        # omit a slot for one poll while its internal queue is being reshaped. Keep
        # a short presentation latch so NewzDeck does not flicker Active/Queued
        # even though the underlying transfer never stopped.
        self._job_last_seen_ts: dict[str, float] = {}
        self._job_last_view: dict[str, dict[str, Any]] = {}
        self._active_latch_until: dict[str, float] = {}
        self._job_missing_since: dict[str, float] = {}
        self._job_fresh_missing_since: dict[str, float] = {}
        # Consecutive queued observations are used only for presentation stability.
        # A previously-active package must be coherently observed as queued several
        # times before NewzDeck removes it from Active, unless another package has
        # clearly become SAB's foreground transfer.
        self._job_queued_observations: dict[str, int] = {}
        # v3.6.13: once SAB has positively proven that a package is the live
        # transfer owner, keep that ownership stable across longer all-zero / Queued
        # presentation gaps. SAB can spend more than the old 8-second latch reshaping
        # its queue at file boundaries while the transfer itself continues. A job is
        # demoted immediately when SAB explicitly pauses it, exposes a terminal history
        # record, or clearly moves a different package into the foreground. Otherwise
        # a bounded continuity lease prevents the Active card from disappearing.
        self._job_active_confirmed_ts: dict[str, float] = {}
        self._active_continuity_seconds = 35.0
        self._active_bridge_open: set[str] = set()
        self._active_continuity_bridges = 0
        self._active_continuity_last_ts = 0.0
        # v3.6.28: a tracked non-terminal package must not disappear from the
        # Downloads response merely because one fresh-looking SAB Queue/History pair
        # temporarily omits its slot. Keep the durable card visible until SAB proves a
        # terminal state, the user explicitly removes it, or the existing ownership
        # retention window expires under fresh Queue + History absence.
        self._visibility_bridge_open: set[str] = set()
        self._visibility_bridges = 0
        self._queued_visibility_bridges = 0
        self._visibility_last_ts = 0.0
        self._visibility_longest_gap_ms = 0
        self._sab_job_omission_events = 0
        self._sab_job_omission_last_ts = 0.0
        # v3.6.20: SAB can briefly report the *whole queue* as Paused during
        # internal queue/file transitions even though NewzDeck never requested a
        # pause and the underlying transfer resumes moments later. The older Active
        # continuity lease intentionally treats any pause as authoritative, so that
        # one transient aggregate sample could still empty the Active tab. Keep a
        # separate bounded presentation bridge keyed to NewzDeck's own pause intent.
        self._unexpected_sab_pause_since = 0.0
        self._unexpected_sab_pause_bridge_open = False
        self._unexpected_sab_pause_bridges = 0
        self._unexpected_sab_pause_last_ts = 0.0
        self._unexpected_sab_pause_grace_seconds = 12.0
        self._unexpected_sab_pause_last_resume_request_ts = 0.0
        self._resume_intent_event = threading.Event()
        # v3.6.20 canonical Downloads-state invariants.
        # SAB aggregate counters are retained for diagnostics, but user-facing
        # Remaining/counts are derived from the same visible job set as the cards.
        self._snapshot_consistency_mismatches = 0
        self._snapshot_consistency_last_ts = 0.0
        # v3.6.51: SAB can expose a newly accepted queue slot a moment before the
        # submitting runtime's durable NewzDeck ledger write becomes visible. Keep
        # the card visible immediately, but suppress the scary ownership warning for
        # a short handoff grace window and emit at most one warning per true orphan.
        self._untracked_queue_first_seen_ts: dict[str, float] = {}
        self._untracked_queue_warned: set[str] = set()
        self._untracked_queue_grace_seconds = 4.0
        self._untracked_queue_grace_suppressions = 0
        self._engine_pause_mismatch_since = 0.0
        self._engine_pause_reassert_count = 0
        self._engine_pause_reassert_last_ts = 0.0
        self._import_dead_owner_reclaims = 0
        self._import_dead_owner_last_ts = 0.0
        self._import_progress_persist_ts: dict[str, float] = {}
        self._import_progress_persist_writes = 0
        self._import_progress_persist_skips = 0
        self._unsafe_output_fallback_rejections = 0
        self._multi_episode_output_rejections = 0
        # v3.6.13: an explicit Remove/Cancel must not hide a card until SAB has
        # actually stopped owning that NZO id. Earlier code treated the localhost
        # delete call as best-effort, immediately tombstoned the NewzDeck record,
        # and could therefore leave a hidden SAB transfer consuming bandwidth.
        self._removed_cleanup_attempt_ts: dict[str, float] = {}
        self._orphan_removed_cleanup_count = 0
        self._orphan_removed_cleanup_last_ts = 0.0
        # Terminal SAB failures need to feed back into Interactive Search promptly.
        # Keep an in-process guard as well as a persisted per-job flag so the UI poll
        # and completion thread can both observe a fast failure without duplicate work.
        self._failed_release_feedback_seen: set[str] = set()
        self._last_sync_signature = ""
        # v3.6.20: do not let a transient localhost control-plane miss become a
        # disruptive private-engine/configuration recovery. SAB's data plane can be
        # perfectly healthy while one HTTP probe times out under load.
        self._last_api_success_ts = 0.0
        self._ensure_probe_miss_since = 0.0
        self._ensure_probe_miss_count = 0
        self._ensure_transient_probe_misses = 0
        self._ensure_recovery_deferred = 0
        self._ensure_launch_recoveries = 0
        self._config_sync_attempts = 0
        self._config_sync_failures = 0
        self._config_retry_storms_suppressed = 0
        self._config_sync_last_error_ts = 0.0
        # Corrections count distinct overlap episodes, not every 400 ms snapshot
        # that observes the same healthy SAB download/post-process overlap.
        self._multiple_active_slot_corrections = 0
        self._multiple_active_slot_samples = 0
        self._multiple_active_slot_condition = ""
        self._multiple_active_slot_condition_since = 0.0
        self._multiple_active_slot_last_ts = 0.0
        self._multiple_active_slot_last_signature = ""
        # v3.6.56: raw SAB per-slot status overlap is diagnostic evidence, not a
        # user-visible correction. Keep it separate and bounded.
        self._raw_sab_active_overlap_episodes = 0
        self._raw_sab_active_overlap_samples = 0
        self._raw_sab_active_overlap_active = False
        self._raw_sab_active_overlap_since = 0.0
        self._raw_sab_active_overlap_last_ts = 0.0
        self._raw_sab_active_slot_count = 0
        self._raw_sab_active_slot_examples: list[str] = []
        self._raw_sab_foreground_id = ""
        self._progress_regression_corrections = 0
        self._progress_regression_last_ts = 0.0
        # v3.6.20: one authoritative private SAB identity. Historical identities
        # are retirement credentials only and may never be adopted into engine.json.
        self._identity_cross_adoptions_blocked = 0
        self._identity_authoritative_key_repairs = 0
        self._stale_engine_quarantine_last_ts = 0.0
        self._stale_engine_ports_seen = 0
        self._stale_engine_live_slots_paused = 0
        self._stale_engines_shutdown = 0
        self._stale_engine_last_port = 0
        self._stale_engine_last_slots = 0
        # v3.6.31: historical SAB retirement is intentionally low-frequency, but
        # v3.6.30 production telemetry showed that probing known-dead historical
        # localhost ports still generated one failed mode=version request per port
        # per sweep. Preflight the TCP listener first so closed/free historical
        # ports are skipped without disturbing the authoritative persistent SAB
        # control connection. Occupied ports retain the full version+key proof.
        self._historical_sab_sweeps = 0
        self._historical_sab_ports_considered = 0
        self._historical_sab_closed_port_skips = 0
        self._historical_sab_occupied_port_probes = 0
        self._historical_sab_authenticated = 0
        self._stale_duplicate_queue_cleanups = 0
        self._stale_duplicate_queue_last_ts = 0.0
        self._completion_control_failures = 0
        self._completion_backoff_seconds = 2.0
        self._completion_last_warning_ts = 0.0
        self._engine_fault = ""
        self._engine_fault_last_ts = 0.0
        self._engine_fault_last_logged = ""
        # v3.5.7: keep a lightweight view of SAB's *real* server/socket state.
        # v3.5.5 rendered configured connection capacity as if every socket were
        # active, which hid the exact failure mode where SAB had a Downloading
        # queue entry but zero live NNTP connections.
        self._provider_health_cache: dict[str, Any] = {}
        self._provider_health_ts = 0.0
        self._provider_health_success_ts = 0.0
        # v3.6.49 snapshots consume the most recent provider-health proof without
        # synchronously reading SAB config/status/warnings on the HTTP request path.
        # The engine worker refreshes this cache independently every few seconds.
        self._provider_health_background_last_ts = 0.0
        # v3.6.51: the engine worker owns live engine-status refreshes. Downloads
        # presentation consumes this cache and never performs a SAB heartbeat or
        # engine-identity JSON read on the HTTP snapshot path.
        self._engine_status_background_refreshes = 0
        self._engine_status_background_failures = 0
        self._engine_status_background_last_ts = 0.0
        self._provider_unblock_after: dict[str, float] = {}
        self._zero_socket_since = 0.0
        self._last_stall_repair_ts = 0.0
        # v3.5.9: SAB can legitimately drop to zero live sockets for a few seconds
        # while it rolls between files/articles or reconnects a provider socket.
        # Recovery must be driven by sustained *lack of queue progress*, not a
        # single zero-socket sample, otherwise NewzDeck's own repair routine can
        # interrupt an otherwise healthy transfer.
        self._last_queue_remaining: int | None = None
        self._last_queue_progress_ts = time.time()
        self._provider_probe_fail_count = 0
        self._provider_sync_errors: list[str] = []
        # v3.5.7: distinguish three different provider states: settings saved in
        # SAB's config, a runtime Downloader server actually loaded, and a provider
        # credential/connection test that can open a real NNTP session. v3.5.6 only
        # inspected the runtime status list, so an empty/missing runtime server could
        # produce zero sockets with no useful error text.
        self._provider_probe_cache: dict[str, Any] = {}
        self._provider_probe_ts = 0.0
        self._last_forced_restart_ts = 0.0
        self._engine_recovery_lock = threading.Lock()
        self._ensure_next_launch_after = 0.0
        self._ensure_launch_cooldowns = 0
        # v3.5.10 presentation telemetry: SAB's instantaneous kbpersec and live
        # socket count legitimately touch zero during article/file handoffs. Keep a
        # short rolling transfer estimate based on actual remaining-byte progress so
        # the NewzDeck UI reports a useful speed/ETA instead of flashing blank.
        self._telemetry_last_sample_ts = 0.0
        self._telemetry_last_remaining: int | None = None
        self._telemetry_smoothed_bps = 0.0
        self._telemetry_last_positive_ts = 0.0
        self._telemetry_last_live_connections = 0
        self._telemetry_last_live_connections_ts = 0.0
        self._telemetry_active_until = 0.0
        self._provisioning = False
        self._download_progress: dict[str, Any] = {"active": False, "bytes": 0, "total": 0, "started": 0.0}
        # v3.6.24 durable SAB statistics. The public Download Statistics panel
        # must survive process restarts, service/desktop handoff and History clears.
        self._statistics_server_poll_ts = 0.0
        self._statistics_backfill_started = False
        self._statistics_backfill_lock = threading.Lock()
        self._statistics_backfill_thread: threading.Thread | None = None
        self._ensure_statistics_schema(self.state)
        self._engine_thread = None
        self._completion_thread = None
        self._queue_sampler_thread = None
        self._background_threads_lock = threading.Lock()
        self._import_kick_lock = threading.Lock()
        self._import_kick_inflight: set[str] = set()
        # v3.6.38 crash-recovery telemetry/guards. A hard Windows restart can leave
        # SAB history intact while NewzDeck's final Smart Import markers never reach
        # disk, and can also leave one recovered queue item individually paused.
        self._recovered_import_reconciliations = 0
        self._recovered_import_last_ts = 0.0
        self._recovered_pause_resume_attempted: set[str] = set()
        self._recovered_pause_resumes = 0
        self._recovered_pause_resume_last_ts = 0.0
        # v3.6.40 runtime-storage hygiene. Cleanup is intentionally fail-closed:
        # only non-authoritative generations whose saved localhost ports are proven
        # free are removed, and active/incomplete/job state is never touched.
        self._runtime_storage_cleanup_last_ts = 0.0
        self._runtime_storage_admin_dirs_removed = 0
        self._runtime_storage_files_removed = 0
        self._runtime_storage_bytes_removed = 0
        self._runtime_storage_last_summary = ""
        if start_threads:
            self.start_background_threads()

    def start_background_threads(self) -> None:
        """Start SAB coordination workers once, after the local HTTP server is ready.

        v3.5.34 decouples localhost/UI readiness from SAB identity probing and
        completion reconciliation. These workers remain asynchronous exactly as
        before; only their start point moves out of module import.
        """
        with self._background_threads_lock:
            if self.shutdown_event.is_set():
                return
            if self._engine_thread is None or not self._engine_thread.is_alive():
                self._engine_thread = threading.Thread(target=self._engine_loop, name="newzdeck-sab-engine", daemon=True)
                self._engine_thread.start()
            if self._queue_sampler_thread is None or not self._queue_sampler_thread.is_alive():
                self._queue_sampler_thread = threading.Thread(target=self._queue_sampler_loop, name="newzdeck-sab-sampler", daemon=True)
                self._queue_sampler_thread.start()
            if self._completion_thread is None or not self._completion_thread.is_alive():
                self._completion_thread = threading.Thread(target=self._completion_loop, name="newzdeck-sab-completion", daemon=True)
                self._completion_thread.start()

    def _event(self, level: str, message: str, **details: Any) -> None:
        try:
            if self.diagnostics is not None:
                self.diagnostics.event(level, "sab-engine", message, **details)
        except Exception:
            pass

    def _cleanup_stale_identity_temps(self) -> None:
        cutoff = time.time() - 30.0
        removed = 0
        for pattern in ("engine.json.tmp-*", "engine-identities.json.tmp-*", "engine.json.*.tmp", "engine-identities.json.*.tmp"):
            try:
                candidates = list(self.root.glob(pattern))
            except OSError:
                candidates = []
            for temp in candidates:
                try:
                    if temp.stat().st_mtime > cutoff:
                        continue
                    temp.unlink()
                    removed += 1
                except OSError:
                    pass
        if removed:
            self._event("info", f"Cleaned {removed} stale SAB identity temp file(s)")

    @contextlib.contextmanager
    def _identity_file_guard(self):
        self.identity_lock_file.parent.mkdir(parents=True, exist_ok=True)
        fh = self.identity_lock_file.open("a+b")
        try:
            fh.seek(0, os.SEEK_END)
            if fh.tell() <= 0:
                fh.write(b"0")
                fh.flush()
            fh.seek(0)
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(fh.fileno(), msvcrt.LK_LOCK, 1)
                try:
                    yield
                finally:
                    fh.seek(0)
                    msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl
                fcntl.flock(fh.fileno(), fcntl.LOCK_EX)
                try:
                    yield
                finally:
                    fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
        finally:
            fh.close()

    @contextlib.contextmanager
    def _state_file_guard(self):
        """Cross-process lock for the SAB/NewzDeck tracking ledger."""
        self.state_lock_file.parent.mkdir(parents=True, exist_ok=True)
        fh = self.state_lock_file.open("a+b")
        try:
            fh.seek(0, os.SEEK_END)
            if fh.tell() <= 0:
                fh.write(b"0")
                fh.flush()
            fh.seek(0)
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(fh.fileno(), msvcrt.LK_LOCK, 1)
                try:
                    yield
                finally:
                    fh.seek(0)
                    msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl
                fcntl.flock(fh.fileno(), fcntl.LOCK_EX)
                try:
                    yield
                finally:
                    fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
        finally:
            fh.close()

    @contextlib.contextmanager
    def _try_state_file_guard(self):
        """Try the cross-process ledger lock once without blocking the caller."""
        self.state_lock_file.parent.mkdir(parents=True, exist_ok=True)
        fh = self.state_lock_file.open("a+b")
        acquired = False
        try:
            fh.seek(0, os.SEEK_END)
            if fh.tell() <= 0:
                fh.write(b"0")
                fh.flush()
            fh.seek(0)
            try:
                if os.name == "nt":
                    import msvcrt
                    msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
                else:
                    import fcntl
                    fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
                acquired = True
            except (OSError, BlockingIOError):
                acquired = False
            yield acquired
        finally:
            if acquired:
                try:
                    fh.seek(0)
                    if os.name == "nt":
                        import msvcrt
                        msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
                    else:
                        import fcntl
                        fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
                except OSError:
                    pass
            fh.close()

    @staticmethod
    def _normalize_state_value(raw: Any) -> dict[str, Any]:
        out = dict(raw) if isinstance(raw, dict) else {}
        out.setdefault("version", ENGINE_STATE_VERSION)
        out["jobs"] = dict(out.get("jobs") or {}) if isinstance(out.get("jobs"), dict) else {}
        out["statistics"] = dict(out.get("statistics") or {}) if isinstance(out.get("statistics"), dict) else {}
        out["statistics_accounted_jobs"] = dict(out.get("statistics_accounted_jobs") or {}) if isinstance(out.get("statistics_accounted_jobs"), dict) else {}
        out["completed_imports"] = dict(out.get("completed_imports") or {}) if isinstance(out.get("completed_imports"), dict) else {}
        out["removed_jobs"] = dict(out.get("removed_jobs") or {}) if isinstance(out.get("removed_jobs"), dict) else {}
        out["removed_job_reasons"] = dict(out.get("removed_job_reasons") or {}) if isinstance(out.get("removed_job_reasons"), dict) else {}
        out["paused"] = bool(out.get("paused", False))
        out["_paused_updated_ts"] = float(out.get("_paused_updated_ts") or 0.0)
        return out

    @staticmethod
    def _job_state_stamp(rec: Any) -> float:
        if not isinstance(rec, dict):
            return 0.0
        return max(
            _num(rec.get("_updated_ts"), 0),
            _num(rec.get("import_claim_ts"), 0),
            _num(rec.get("created_ts"), 0),
        )

    def _merge_shared_states(self, disk_raw: Any, memory_raw: Any) -> dict[str, Any]:
        disk = self._normalize_state_value(disk_raw)
        memory = self._normalize_state_value(memory_raw)
        merged = dict(disk)

        jobs: dict[str, Any] = {}
        all_ids = set(disk["jobs"]) | set(memory["jobs"])
        for nzo_id in all_ids:
            a = disk["jobs"].get(nzo_id)
            b = memory["jobs"].get(nzo_id)
            if a is None:
                chosen = b
            elif b is None:
                chosen = a
            else:
                sa, sb = self._job_state_stamp(a), self._job_state_stamp(b)
                if sb > sa:
                    chosen = b
                elif sa > sb:
                    chosen = a
                else:
                    score_a = int(bool((a or {}).get("automation_context"))) + int(bool((a or {}).get("import_status"))) + len(a or {})
                    score_b = int(bool((b or {}).get("automation_context"))) + int(bool((b or {}).get("import_status"))) + len(b or {})
                    chosen = b if score_b >= score_a else a
            if isinstance(chosen, dict):
                jobs[str(nzo_id)] = dict(chosen)

        removed: dict[str, float] = {}
        for src in (disk.get("removed_jobs", {}), memory.get("removed_jobs", {})):
            for nzo_id, ts in src.items():
                removed[str(nzo_id)] = max(float(removed.get(str(nzo_id), 0.0) or 0.0), _num(ts, 0))
        cutoff = time.time() - 7 * 86400
        removed = {k: v for k, v in removed.items() if v >= cutoff}
        removed_reasons: dict[str, str] = {}
        for src in (disk.get("removed_job_reasons", {}), memory.get("removed_job_reasons", {})):
            if not isinstance(src, dict):
                continue
            for nzo_id, reason in src.items():
                text = str(reason or "").strip()
                if text:
                    removed_reasons[str(nzo_id)] = text
        for nzo_id, ts in list(removed.items()):
            rec = jobs.get(nzo_id)
            if rec is None:
                continue
            stamp = self._job_state_stamp(rec)
            if ts >= stamp:
                jobs.pop(nzo_id, None)
            else:
                # A newer real ownership record supersedes an older tombstone. This is
                # important when v3.6.13 recovers a job that an older build incorrectly
                # auto-pruned while SAB was still downloading it.
                removed.pop(nzo_id, None)
                removed_reasons.pop(nzo_id, None)

        merged["jobs"] = jobs
        merged["removed_jobs"] = removed
        merged["removed_job_reasons"] = {k: v for k, v in removed_reasons.items() if k in removed}

        if float(memory.get("_paused_updated_ts") or 0) >= float(disk.get("_paused_updated_ts") or 0):
            merged["paused"] = bool(memory.get("paused", False))
            merged["_paused_updated_ts"] = float(memory.get("_paused_updated_ts") or 0)
        else:
            merged["paused"] = bool(disk.get("paused", False))
            merged["_paused_updated_ts"] = float(disk.get("_paused_updated_ts") or 0)

        stats = dict(disk.get("statistics") or {})
        for key, val in (memory.get("statistics") or {}).items():
            if key == "tracking_since_ts" and isinstance(val, (int, float)):
                existing = _num(stats.get(key), 0)
                incoming = _num(val, 0)
                if incoming > 0 and (existing <= 0 or incoming < existing):
                    stats[key] = incoming
            elif isinstance(val, (int, float)) and isinstance(stats.get(key), (int, float)):
                # Durable statistics are monotonic counters/maxima. Cross-process
                # merge must therefore never move them backwards.
                stats[key] = max(stats[key], val)
            elif key not in stats:
                stats[key] = val
        merged["statistics"] = stats
        accounted: dict[str, float] = {}
        for source in (disk.get("statistics_accounted_jobs", {}), memory.get("statistics_accounted_jobs", {})):
            if not isinstance(source, dict):
                continue
            for nzo_id, completed_ts in source.items():
                key = str(nzo_id or "").strip()
                if key:
                    accounted[key] = max(_num(accounted.get(key), 0), _num(completed_ts, 0))
        if len(accounted)>STATISTICS_ACCOUNTED_MAX_ROWS:
            accounted=dict(sorted(accounted.items(),key=lambda kv:(_num(kv[1],0),kv[0]),reverse=True)[:STATISTICS_ACCOUNTED_MAX_ROWS])
        merged["statistics_accounted_jobs"] = accounted
        merged["completed_imports"] = {**dict(disk.get("completed_imports") or {}), **dict(memory.get("completed_imports") or {})}
        merged["version"] = max(int(disk.get("version") or ENGINE_STATE_VERSION), int(memory.get("version") or ENGINE_STATE_VERSION))
        return merged

    def _refresh_shared_state(self) -> None:
        """Refresh this process from the canonical cross-process tracking ledger."""
        with self.lock:
            with self._state_file_guard():
                disk = _json_read(self.state_file, {})
                self.state = self._merge_shared_states(disk, self.state)
                self._publish_presentation_index_locked()

    def _refresh_shared_state_for_snapshot(self, max_wait_seconds: float = 0.0) -> bool:
        """Attempt the in-memory presentation gate exactly once and never wait.

        v3.6.51 removed ledger disk/JSON work, but a 2 ms retry sleep could still
        overshoot the nominal budget by more than 100 ms when Windows/Python was
        heavily scheduled. Presentation already owns a coherent previous snapshot,
        so waiting has no correctness benefit: acquire once or immediately fall back.
        Strict background workers retain authoritative state synchronization.
        """
        started = time.monotonic()
        if self.lock.acquire(blocking=False):
            try:
                elapsed = max(0.0, (time.monotonic() - started) * 1000.0)
                self._snapshot_shared_state_last_ms = elapsed
                self._snapshot_shared_state_max_ms = max(self._snapshot_shared_state_max_ms, elapsed)
                return True
            finally:
                self.lock.release()
        elapsed = max(0.0, (time.monotonic() - started) * 1000.0)
        self._snapshot_shared_state_last_ms = elapsed
        self._snapshot_shared_state_max_ms = max(self._snapshot_shared_state_max_ms, elapsed)
        self._snapshot_shared_state_lock_skips += 1
        self._snapshot_shared_state_lock_skip_last_ts = time.time()
        return False

    def _save_state(self) -> None:
        """Merge and save without allowing another NewzDeck runtime to clobber jobs."""
        with self.lock:
            with self._state_file_guard():
                disk = _json_read(self.state_file, {})
                merged = self._merge_shared_states(disk, self.state)
                # v3.6.54: terminal-history.json is the bounded durable history.
                # Keep newzdeck-jobs.json operational/actionable instead of letting
                # every successful download inflate that cross-runtime merge forever.
                self._retire_finalized_terminal_jobs_locked(merged)
                _atomic_json_write(self.state_file, merged)
                self.state = merged
                self._publish_presentation_index_locked()

    def _request_deferred_state_persist(self) -> None:
        """Schedule durable reconciliation bookkeeping without blocking presentation/sampling."""
        self._deferred_state_persist_requests += 1
        self._deferred_state_persist_last_request_ts = time.time()
        self._deferred_state_persist_event.set()
        # Wake the engine worker so persistence normally happens immediately rather
        # than waiting for its next three-second coordination tick.
        self.sync_event.set()

    def _flush_deferred_state_persist(self) -> bool:
        """Persist deferred reconciliation bookkeeping on a background worker.

        Clear before saving so a new request that arrives while the strict save owns
        the ledger lock remains set for the following pass rather than being lost.
        """
        if not self._deferred_state_persist_event.is_set():
            return False
        self._deferred_state_persist_event.clear()
        try:
            self._save_state()
            self._deferred_state_persist_flushes += 1
            self._deferred_state_persist_last_flush_ts = time.time()
            return True
        except Exception:
            self._deferred_state_persist_failures += 1
            self._deferred_state_persist_event.set()
            raise

    def _ensure_statistics_schema(self, state: dict[str, Any] | None = None) -> dict[str, Any]:
        """Migrate legacy/session statistics into a durable SAB-aware schema.

        ``downloads.json`` is the pre-SAB baseline. The private SAB engine owns a
        separate lifetime byte counter, so the two are additive rather than competing
        values. The migration is idempotent and deliberately keeps the original
        tracking date.
        """
        target = state if isinstance(state, dict) else self.state
        stats = dict(target.get("statistics") or {}) if isinstance(target.get("statistics"), dict) else {}
        legacy = self.legacy_statistics if isinstance(self.legacy_statistics, dict) else {}
        if int(_num(stats.get("statistics_schema_version"), 0)) < 1:
            old_total = max(0, int(_num(stats.get("total_downloaded_bytes"), 0)))
            old_files = max(0, int(_num(stats.get("completed_files"), 0)))
            old_transfer = max(0.0, _num(stats.get("transfer_seconds"), 0))
            old_peak = max(0, int(_num(stats.get("peak_speed_bps"), 0)))
            old_recovered = max(0, int(_num(stats.get("recovered_blocks"), 0)))
            stats["legacy_baseline_total_downloaded_bytes"] = max(
                max(0, int(_num(legacy.get("total_downloaded_bytes"), 0))), old_total
            )
            stats["legacy_baseline_completed_files"] = max(
                max(0, int(_num(legacy.get("completed_files"), 0))), old_files
            )
            stats["legacy_baseline_transfer_seconds"] = max(
                max(0.0, _num(legacy.get("transfer_seconds"), 0)), old_transfer
            )
            stats["legacy_baseline_peak_speed_bps"] = max(
                max(0, int(_num(legacy.get("peak_speed_bps"), 0))), old_peak
            )
            stats["legacy_baseline_recovered_blocks"] = max(
                max(0, int(_num(legacy.get("recovered_blocks"), 0))), old_recovered
            )
            candidates = [
                _num(stats.get("tracking_since_ts"), 0),
                _num(legacy.get("tracking_since_ts"), 0),
            ]
            positives = [x for x in candidates if x > 0]
            stats["tracking_since_ts"] = min(positives) if positives else time.time()
            stats["sab_total_downloaded_bytes"] = max(0, int(_num(stats.get("sab_total_downloaded_bytes"), 0)))
            stats["sab_completed_files"] = max(0, int(_num(stats.get("sab_completed_files"), 0)))
            stats["sab_transfer_seconds"] = max(0.0, _num(stats.get("sab_transfer_seconds"), 0))
            stats["sab_timed_downloaded_bytes"] = max(0, int(_num(stats.get("sab_timed_downloaded_bytes"), 0)))
            stats["durable_peak_speed_bps"] = max(
                max(0, int(_num(stats.get("durable_peak_speed_bps"), 0))),
                int(stats["legacy_baseline_peak_speed_bps"]),
            )
            stats["statistics_schema_version"] = 1
        # Ensure every r1 field exists even if an earlier test partially wrote schema 1.
        defaults = {
            "sab_total_downloaded_bytes": 0,
            "sab_server_total_observed_bytes": 0,
            "sab_server_total_observed_ts": 0.0,
            "sab_completed_files": 0,
            "sab_transfer_seconds": 0.0,
            "sab_timed_downloaded_bytes": 0,
            "durable_peak_speed_bps": max(0, int(_num(stats.get("legacy_baseline_peak_speed_bps"), 0))),
            "history_backfill_complete": 0,
            "history_backfill_partial": 0,
            "history_backfill_slots_seen": 0,
            "statistics_last_reconciled_ts": 0.0,
        }
        for key, value in defaults.items():
            stats.setdefault(key, value)
        target["statistics"] = stats
        if not isinstance(target.get("statistics_accounted_jobs"), dict):
            target["statistics_accounted_jobs"] = {}
        return stats

    def _mutate_statistics(self, updater: Callable[[dict[str, Any], dict[str, float]], bool]) -> bool:
        """Atomically mutate statistics against the canonical cross-process ledger."""
        changed = False
        with self.lock:
            with self._state_file_guard():
                disk = _json_read(self.state_file, {})
                merged = self._merge_shared_states(disk, self.state)
                stats = self._ensure_statistics_schema(merged)
                accounted = merged.setdefault("statistics_accounted_jobs", {})
                changed = bool(updater(stats, accounted))
                if len(accounted)>STATISTICS_ACCOUNTED_MAX_ROWS:
                    merged["statistics_accounted_jobs"]=dict(sorted(accounted.items(),key=lambda kv:(_num(kv[1],0),kv[0]),reverse=True)[:STATISTICS_ACCOUNTED_MAX_ROWS])
                    changed=True
                if changed:
                    _atomic_json_write(self.state_file, merged)
                self.state = merged
        return changed

    @staticmethod
    def _history_statistics_record(slot: dict[str, Any]) -> tuple[str, int, float, float] | None:
        if not isinstance(slot, dict) or str(slot.get("status") or "").casefold() != "completed":
            return None
        nzo_id = str(slot.get("nzo_id") or slot.get("id") or "").strip()
        if not nzo_id:
            return None
        downloaded = max(0, int(_num(slot.get("downloaded"), _num(slot.get("bytes"), 0))))
        download_time = max(0.0, _num(slot.get("download_time"), 0))
        completed_ts = max(0.0, _num(slot.get("completed"), 0))
        return nzo_id, downloaded, download_time, completed_ts

    def _account_history_statistics(self, slots: list[dict[str, Any]], *, source: str = "live") -> int:
        records = [record for record in (self._history_statistics_record(slot) for slot in slots) if record is not None]
        if not records:
            return 0
        added = 0
        now = time.time()
        def update(stats: dict[str, Any], accounted: dict[str, float]) -> bool:
            nonlocal added
            changed = False
            for nzo_id, downloaded, download_time, completed_ts in records:
                if nzo_id in accounted:
                    continue
                accounted[nzo_id] = completed_ts or now
                stats["sab_completed_files"] = max(0, int(_num(stats.get("sab_completed_files"), 0))) + 1
                if download_time > 0:
                    stats["sab_transfer_seconds"] = max(0.0, _num(stats.get("sab_transfer_seconds"), 0)) + download_time
                    stats["sab_timed_downloaded_bytes"] = max(0, int(_num(stats.get("sab_timed_downloaded_bytes"), 0))) + downloaded
                added += 1
                changed = True
            if changed:
                stats["statistics_last_reconciled_ts"] = max(_num(stats.get("statistics_last_reconciled_ts"), 0), now)
            return changed
        self._mutate_statistics(update)
        if added:
            self._event("info", "Accounted completed SAB downloads in durable statistics", source=source, jobs=added)
        return added

    def _observe_statistics_peak(self, speed_bps: int) -> None:
        candidate = max(0, int(speed_bps or 0))
        if candidate <= 0:
            return
        current = self._ensure_statistics_schema(self.state)
        if candidate <= max(int(_num(current.get("durable_peak_speed_bps"), 0)), int(_num(current.get("legacy_baseline_peak_speed_bps"), 0))):
            return
        now = time.time()
        def update(stats: dict[str, Any], _accounted: dict[str, float]) -> bool:
            previous = max(0, int(_num(stats.get("durable_peak_speed_bps"), 0)))
            if candidate <= previous:
                return False
            stats["durable_peak_speed_bps"] = candidate
            stats["statistics_last_reconciled_ts"] = max(_num(stats.get("statistics_last_reconciled_ts"), 0), now)
            return True
        self._mutate_statistics(update)

    def _refresh_sab_lifetime_total(self, *, force: bool = False) -> None:
        now = time.time()
        if not force and now - float(self._statistics_server_poll_ts or 0.0) < 30.0:
            return
        self._statistics_server_poll_ts = now
        try:
            payload = self._read_api_retry("server_stats", attempts=3, timeout=2.5)
        except Exception as exc:
            self._event("warning", "Could not refresh SAB lifetime download statistics", error=str(exc)[:300])
            return
        # mode=server_stats returns exact byte counters at the top level.
        total = max(0, int(_num(payload.get("total"), 0))) if isinstance(payload, dict) else 0
        if total <= 0:
            return
        def update(stats: dict[str, Any], _accounted: dict[str, float]) -> bool:
            changed = False
            if total > int(_num(stats.get("sab_total_downloaded_bytes"), 0)):
                stats["sab_total_downloaded_bytes"] = total
                changed = True
            if total > int(_num(stats.get("sab_server_total_observed_bytes"), 0)):
                stats["sab_server_total_observed_bytes"] = total
                changed = True
            if now > _num(stats.get("sab_server_total_observed_ts"), 0):
                stats["sab_server_total_observed_ts"] = now
                changed = True
            if changed:
                stats["statistics_last_reconciled_ts"] = max(_num(stats.get("statistics_last_reconciled_ts"), 0), now)
            return changed
        self._mutate_statistics(update)

    def _statistics_backfill_worker(self) -> None:
        """One-time bounded recovery of transfer time/completions from SAB History + Archive."""
        complete = True
        partial = False
        slots_seen = 0
        try:
            for archive in (0, 1):
                start = 0
                while start < 5000 and not self.shutdown_event.is_set():
                    payload = self._read_api_retry("history", attempts=3, timeout=4.0, start=start, limit=200, archive=archive)
                    root, slots = self._history_slots(payload)
                    if not slots:
                        break
                    slots_seen += len(slots)
                    self._account_history_statistics(slots, source="archive" if archive else "history-backfill")
                    start += len(slots)
                    total_slots = max(0, int(_num(root.get("noofslots"), 0)))
                    if len(slots) < 200 or (total_slots > 0 and start >= total_slots):
                        break
                    time.sleep(0.03)
                if start >= 5000:
                    partial = True
            now = time.time()
            def update(stats: dict[str, Any], _accounted: dict[str, float]) -> bool:
                stats["history_backfill_complete"] = 0 if partial else 1
                stats["history_backfill_partial"] = 1 if partial else 0
                stats["history_backfill_slots_seen"] = max(int(_num(stats.get("history_backfill_slots_seen"), 0)), slots_seen)
                stats["statistics_last_reconciled_ts"] = max(_num(stats.get("statistics_last_reconciled_ts"), 0), now)
                return True
            self._mutate_statistics(update)
            self._event("info", "Finished durable statistics history backfill", slots_seen=slots_seen, partial=partial)
        except Exception as exc:
            complete = False
            self._event("warning", "Durable statistics history backfill will retry", error=str(exc)[:300], slots_seen=slots_seen)
        finally:
            with self._statistics_backfill_lock:
                self._statistics_backfill_started = False
                if not complete:
                    self._statistics_backfill_thread = None

    def _maybe_start_statistics_backfill(self) -> None:
        stats = self._ensure_statistics_schema(self.state)
        if int(_num(stats.get("history_backfill_complete"), 0)) > 0 or int(_num(stats.get("history_backfill_partial"), 0)) > 0:
            return
        with self._statistics_backfill_lock:
            if self._statistics_backfill_started:
                return
            self._statistics_backfill_started = True
            thread = threading.Thread(target=self._statistics_backfill_worker, name="newzdeck-sab-statistics-backfill", daemon=True)
            self._statistics_backfill_thread = thread
            thread.start()

    def _reconcile_statistics(self, history_root: dict[str, Any], history_slots: list[dict[str, Any]], speed_bps: int) -> None:
        """Keep the public statistics ledger current without depending on visible History."""
        self._account_history_statistics(history_slots, source="live-history")
        self._observe_statistics_peak(speed_bps)
        # History total_size is formatted (for example ``678.1 G``). Use it as an
        # immediate fallback, then refresh SAB's exact server_stats byte counter.
        history_total = _sab_size_to_bytes(history_root.get("total_size")) if isinstance(history_root, dict) else 0
        if history_total > 0:
            now = time.time()
            def update(stats: dict[str, Any], _accounted: dict[str, float]) -> bool:
                if history_total <= int(_num(stats.get("sab_total_downloaded_bytes"), 0)):
                    return False
                stats["sab_total_downloaded_bytes"] = history_total
                stats["statistics_last_reconciled_ts"] = max(_num(stats.get("statistics_last_reconciled_ts"), 0), now)
                return True
            self._mutate_statistics(update)
        self._refresh_sab_lifetime_total(force=False)
        self._maybe_start_statistics_backfill()

    def _mark_removed_locked(self, nzo_id: str, reason: str = "user") -> None:
        removed = self.state.setdefault("removed_jobs", {})
        removed[str(nzo_id)] = time.time()
        reasons = self.state.setdefault("removed_job_reasons", {})
        reasons[str(nzo_id)] = str(reason or "user")

    @staticmethod
    def _sab_mutation_accepted(result: Any) -> bool:
        """Treat an explicit SAB status=false response as a failed mutation."""
        if not isinstance(result, dict):
            return True
        status = result.get("status")
        if status is False or str(status).strip().casefold() in {"false", "0", "no"}:
            return False
        return not bool(result.get("error"))

    @staticmethod
    def _slot_ids(slots: list[dict[str, Any]]) -> set[str]:
        return {
            str(x.get("nzo_id") or x.get("id") or "")
            for x in slots if isinstance(x, dict) and str(x.get("nzo_id") or x.get("id") or "")
        }

    def _delete_sab_job_verified(self, nzo_id: str, *, delete_files: bool = True) -> tuple[bool, str]:
        """Stop/delete one SAB job and prove a live transfer is gone before hiding it.

        v3.6.20 hardens terminal-history removal as well as live queue removal:
        transient localhost API reads are retried, a terminal Failed/Completed
        history record can prove that the job is no longer transferring when Queue
        itself is briefly unreadable, and history cleanup remains secondary to the
        safety invariant that a live queue job must not be hidden.
        """
        nzo_id = str(nzo_id or "").strip()
        if not nzo_id:
            return False, "Missing SAB job id"

        # Do not gate a verified Remove on the strict identity/auth ping. SAB's
        # NNTP transfer plane can remain healthy while one short localhost probe is
        # reset under load. Read the target Queue/History state directly and retry
        # those idempotent reads; terminal History or proven Queue absence is the
        # relevant safety evidence for removal.

        def read_slots(mode: str, attempts: int = 3) -> tuple[list[dict[str, Any]] | None, str]:
            last_error = ""
            for attempt in range(max(1, attempts)):
                try:
                    payload = self._read_api_retry(
                        mode, start=0, limit=10, nzo_ids=nzo_id, timeout=2.2, attempts=3
                    )
                    if mode == "queue":
                        _root, slots = self._queue_slots(payload)
                    else:
                        _root, slots = self._history_slots(payload)
                    return list(slots or []), ""
                except Exception as exc:
                    last_error = str(exc)
                    if attempt + 1 < max(1, attempts):
                        time.sleep(0.12 * (attempt + 1))
            return None, last_error

        qslots, queue_error = read_slots("queue", attempts=3)
        hslots, history_error = read_slots("history", attempts=2)
        history_slot = next(
            (x for x in (hslots or []) if str(x.get("nzo_id") or x.get("id") or "") == nzo_id),
            None,
        )
        history_status = str((history_slot or {}).get("status") or "").strip().casefold()
        terminal_history_proof = history_status in {"failed", "completed", "cancelled"}

        if qslots is None:
            # For a terminal SAB History entry, SAB itself has already declared the
            # transfer finished. That is sufficient safety proof to let the user
            # remove the failed/completed card even if Queue had one transient read
            # failure. Never use this shortcut for non-terminal state.
            if not terminal_history_proof:
                detail = f": {queue_error}" if queue_error else ""
                return False, f"Could not verify the SAB queue before removal{detail}"
            queue_present = False
            self._event(
                "warning",
                "Used terminal SAB history state to verify removal while Queue was temporarily unreadable",
                nzo_id=nzo_id,
                history_status=history_status,
                queue_error=queue_error[:300],
            )
        else:
            queue_present = nzo_id in self._slot_ids(qslots)

        if queue_present:
            last_error = ""
            for attempt in range(3):
                try:
                    result = self._api(
                        "queue", name="delete", value=nzo_id,
                        del_files=1 if delete_files else 0, timeout=4,
                    )
                    if not self._sab_mutation_accepted(result):
                        last_error = str(result.get("error") or result.get("status") or "SAB rejected queue deletion")
                    else:
                        last_error = ""
                except Exception as exc:
                    last_error = str(exc)

                deadline = time.monotonic() + 3.0
                while time.monotonic() < deadline:
                    verify_slots, verify_error = read_slots("queue", attempts=2)
                    if verify_slots is not None:
                        if nzo_id not in self._slot_ids(verify_slots):
                            queue_present = False
                            break
                    elif verify_error:
                        last_error = verify_error
                    time.sleep(0.18)
                if not queue_present:
                    break
                if attempt < 2:
                    time.sleep(0.20 * (attempt + 1))

            if queue_present:
                detail = f": {last_error}" if last_error else ""
                return False, f"SAB is still transferring this download after the remove request{detail}"

        # The live-transfer safety invariant is satisfied. History is presentation
        # state only, so cleanup is best-effort; a tombstone prevents an old history
        # row from being re-adopted if SAB rejects or delays that cleanup.
        if hslots is None and not terminal_history_proof:
            hslots, history_error = read_slots("history", attempts=2)
            history_slot = next(
                (x for x in (hslots or []) if str(x.get("nzo_id") or x.get("id") or "") == nzo_id),
                None,
            )

        if history_slot is not None:
            try:
                result = self._api(
                    "history", name="delete", value=nzo_id, archive=0,
                    del_files=1 if delete_files else 0, timeout=4,
                )
                if not self._sab_mutation_accepted(result):
                    self._event(
                        "warning", "SAB history cleanup was rejected after transfer stopped",
                        nzo_id=nzo_id,
                        error=str(result.get("error") or result.get("status") or "")[:300],
                    )
            except Exception as exc:
                self._event(
                    "warning", "SAB history cleanup failed after transfer stopped",
                    nzo_id=nzo_id, error=str(exc),
                )
        elif history_error:
            self._event(
                "warning", "Could not refresh SAB history during removal; live transfer was already proven absent",
                nzo_id=nzo_id, error=history_error[:300],
            )

        return True, ""

    def _enforce_removed_tombstones(self, qslots: list[dict[str, Any]]) -> list[str]:
        """Re-issue delete for legacy/user tombstones that SAB still exposes live.

        This repairs the pre-r3 failure mode on first poll: a card that was hidden by
        an older unverified Remove remains explicit user intent, so r3 stops the
        underlying SAB transfer instead of resurrecting the card and redownloading it.
        """
        live_ids = self._slot_ids(qslots)
        if not live_ids:
            return []
        now = time.time()
        with self.lock:
            removed = {
                str(k): _num(v, 0) for k, v in (self.state.get("removed_jobs") or {}).items()
                if _num(v, 0) >= now - 7 * 86400
            }
            reasons = {str(k): str(v or "") for k, v in (self.state.get("removed_job_reasons") or {}).items()}
        candidates = [
            nzo for nzo in live_ids
            if nzo in removed and reasons.get(nzo) and reasons.get(nzo) != 'completed_history_clear' and now - self._removed_cleanup_attempt_ts.get(nzo, 0.0) >= 4.0
        ]
        attempted: list[str] = []
        for nzo in candidates:
            self._removed_cleanup_attempt_ts[nzo] = now
            attempted.append(nzo)
            try:
                result = self._api("queue", name="delete", value=nzo, del_files=1, timeout=4)
                if not self._sab_mutation_accepted(result):
                    self._event("warning", "SAB rejected cleanup of a previously removed live job", nzo_id=nzo)
                    continue
                self._event("info", "Reissued stop for hidden SAB transfer left by an older unverified Remove/Cancel", nzo_id=nzo)
            except Exception as exc:
                self._event("warning", "Could not stop hidden SAB transfer for a removed job", nzo_id=nzo, error=str(exc))
        return attempted

    def _touch_job_locked(self, rec: dict[str, Any]) -> None:
        rec["_updated_ts"] = time.time()

    def set_media_automation(self, engine: Any) -> None:
        self.media_automation = engine

    def request_sync(self) -> None:
        self._last_sync_signature = ""
        self.sync_event.set()

    def _port_available(self, port: int) -> bool:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            sock.settimeout(0.2)
            return sock.connect_ex(("127.0.0.1", int(port))) != 0
        finally:
            sock.close()

    def _config_identity_from(self, path: Path) -> dict[str, Any]:
        """Read a private SAB identity from one config or config backup."""
        try:
            path = Path(path)
            if not path.exists() or not path.is_file() or path.stat().st_size <= 0:
                return {}
            cfg = configparser.ConfigParser(interpolation=None)
            cfg.optionxform = str
            cfg.read(path, encoding="utf-8")
            misc = cfg["misc"] if cfg.has_section("misc") else {}
            port = _clamp_int(misc.get("port"), 1025, 65535, 0)
            return {
                "port": port,
                "api_key": str(misc.get("api_key") or "").strip(),
                "nzb_key": str(misc.get("nzb_key") or "").strip(),
                "config_file": str(path),
                "source": "sab-config",
            }
        except Exception:
            return {}

    def _config_identity(self) -> dict[str, Any]:
        return self._config_identity_from(self.config_file)

    @staticmethod
    def _canonical_config_path(path: Path) -> Path:
        """Map sabnzbd.ini backup names back to the config file the process used."""
        path = Path(path)
        if path.name.casefold() != "sabnzbd.ini":
            candidate = path.parent / "sabnzbd.ini"
            if candidate.exists():
                return candidate
        return path

    @staticmethod
    def _runtime_path_size(path: Path) -> int:
        try:
            path = Path(path)
            if path.is_file():
                return int(path.stat().st_size)
            total = 0
            for child in path.rglob("*"):
                try:
                    if child.is_file():
                        total += int(child.stat().st_size)
                except OSError:
                    pass
            return total
        except OSError:
            return 0

    def _remove_runtime_path(self, path: Path) -> tuple[bool, int]:
        path = Path(path)
        if not path.exists():
            return False, 0
        size = self._runtime_path_size(path)
        try:
            if path.is_dir():
                shutil.rmtree(path)
            else:
                path.unlink()
            return True, size
        except OSError:
            return False, 0

    def _admin_generation_ports(self, directory: Path) -> set[int]:
        ports: set[int] = set()
        directory = Path(directory)
        try:
            directory_key = str(directory.resolve()).casefold()
        except OSError:
            directory_key = str(directory).casefold()
        try:
            candidates = [x for x in directory.glob("sabnzbd.ini*") if x.is_file()]
        except OSError:
            candidates = []
        for cfg_path in candidates:
            rec = self._config_identity_from(cfg_path)
            port = _clamp_int((rec or {}).get("port"), 1025, 65535, 0)
            if port:
                ports.add(port)
        # A damaged/partially cleaned old generation may have lost its readable INI
        # while engine-identities.json still retains the exact config path and port.
        # Use that bounded history as additional proof instead of deleting blindly.
        history = _json_read(self.identity_history_file, [])
        if isinstance(history, list):
            for rec in history:
                if not isinstance(rec, dict):
                    continue
                config_value = str(rec.get("config_file") or "").strip()
                if not config_value:
                    continue
                try:
                    parent_key = str(Path(config_value).parent.resolve()).casefold()
                except OSError:
                    parent_key = str(Path(config_value).parent).casefold()
                if parent_key != directory_key:
                    continue
                port = _clamp_int(rec.get("port"), 1025, 65535, 0)
                if port:
                    ports.add(port)
        return ports

    def _cleanup_obsolete_admin_generations(self, *, min_age_seconds: float = 300.0) -> dict[str, Any]:
        """Remove only proven-dead non-authoritative SAB admin generations."""
        current = _json_read(self.engine_state_file, {})
        current = current if isinstance(current, dict) else {}
        try:
            current_cfg = self._canonical_config_path(Path(str(current.get("config_file") or self.config_file)))
            current_dir = current_cfg.parent.resolve()
        except Exception:
            current_cfg = self.config_file
            current_dir = self.admin_dir.resolve()
        current_port = _clamp_int(current.get("port"), 1025, 65535, 0)
        now = time.time()
        removed = 0
        bytes_removed = 0
        preserved_busy = 0
        try:
            admins = sorted(x for x in self.root.glob("admin*") if x.is_dir())
        except OSError:
            admins = []
        for directory in admins:
            if not re.fullmatch(r"admin(?:-v\d+)?", directory.name, re.I):
                continue
            try:
                if directory.resolve() == current_dir:
                    continue
                age = max(0.0, now - directory.stat().st_mtime)
            except OSError:
                continue
            if age < max(0.0, float(min_age_seconds)):
                continue
            ports = self._admin_generation_ports(directory)
            if not ports:
                # Fail closed for non-empty generations with no readable identity.
                try:
                    if any(directory.iterdir()):
                        continue
                except OSError:
                    continue
            busy = any(port != current_port and not self._port_available(port) for port in ports)
            if busy:
                preserved_busy += 1
                continue
            ok, removed_bytes = self._remove_runtime_path(directory)
            if ok:
                removed += 1
                bytes_removed += removed_bytes
        return {"admin_dirs_removed": removed, "bytes_removed": bytes_removed, "admin_dirs_preserved_busy": preserved_busy}

    def _normalize_authoritative_admin_dir_offline(self) -> bool:
        """Move an offline active admin-vN generation back to canonical ``admin``."""
        ident = self._load_engine_identity()
        port = _clamp_int(ident.get("port"), 1025, 65535, 0)
        if not port or not self._port_available(port):
            return False
        try:
            current_cfg = self._canonical_config_path(Path(str(ident.get("config_file") or self.config_file)))
            source_dir = current_cfg.parent
            canonical_dir = self.root / "admin"
            if source_dir.resolve() == canonical_dir.resolve():
                return False
            if not re.fullmatch(r"admin-v\d+", source_dir.name, re.I) or not source_dir.exists():
                return False
        except Exception:
            return False

        # The old canonical folder is just another historical generation. Delete it
        # only if its recorded listener is proven dead; otherwise normalization waits.
        self._cleanup_obsolete_admin_generations(min_age_seconds=0.0)
        try:
            if canonical_dir.exists():
                if any(canonical_dir.iterdir()):
                    return False
                canonical_dir.rmdir()
            os.replace(source_dir, canonical_dir)
        except OSError:
            return False

        new_cfg = canonical_dir / current_cfg.name
        self.admin_dir = canonical_dir
        self.config_file = new_cfg
        ident = dict(ident)
        ident["config_file"] = str(new_cfg)
        self._save_engine_identity(ident, source="canonical-admin-normalize")
        self._event("info", "Normalized authoritative SAB admin generation to canonical admin folder", config_file=str(new_cfg), port=port)
        return True

    def _cleanup_runtime_storage(self, *, authoritative_healthy: bool = False, force: bool = False) -> dict[str, Any]:
        """Bound NewzDeck-owned SAB storage after the authoritative engine is healthy."""
        if not authoritative_healthy:
            return {"ok": False, "deferred": True}
        now = time.time()
        if not force and now - self._runtime_storage_cleanup_last_ts < 300.0:
            return {"ok": True, "skipped": True}
        self._runtime_storage_cleanup_last_ts = now
        result = self._cleanup_obsolete_admin_generations(min_age_seconds=300.0)
        files_removed = 0
        bytes_removed = int(result.get("bytes_removed") or 0)

        candidates: list[Path] = []
        if self._engine_exe():
            candidates.append(self.root / f"SABnzbd-{SAB_VERSION}-win64-bin.zip")
        candidates.append(self.root / "last-engine-state-repair.txt")
        try:
            candidates.extend(self.root.glob("engine-state-backup-v3.5.*"))
        except OSError:
            pass
        try:
            for stale in self.root.glob(f".{SAB_VERSION}-extract-*"):
                try:
                    if now - stale.stat().st_mtime >= 3600.0:
                        candidates.append(stale)
                except OSError:
                    pass
        except OSError:
            pass
        download_temp = self.root / f"SABnzbd-{SAB_VERSION}-win64-bin.download"
        try:
            if download_temp.exists() and now - download_temp.stat().st_mtime >= 3600.0:
                candidates.append(download_temp)
        except OSError:
            pass

        seen_paths: set[str] = set()
        for candidate in candidates:
            key = str(candidate).casefold()
            if key in seen_paths:
                continue
            seen_paths.add(key)
            try:
                if candidate.exists() and candidate.name not in {f"SABnzbd-{SAB_VERSION}-win64-bin.zip", "last-engine-state-repair.txt"} and not candidate.name.startswith("engine-state-backup-v3.5."):
                    if now - candidate.stat().st_mtime < 3600.0:
                        continue
            except OSError:
                continue
            ok, removed_bytes = self._remove_runtime_path(candidate)
            if ok:
                files_removed += 1
                bytes_removed += removed_bytes

        self._runtime_storage_admin_dirs_removed += int(result.get("admin_dirs_removed") or 0)
        self._runtime_storage_files_removed += files_removed
        self._runtime_storage_bytes_removed += bytes_removed
        summary = (f"Removed {int(result.get('admin_dirs_removed') or 0)} obsolete SAB admin generation(s) "
                   f"and {files_removed} redundant runtime artifact(s)")
        self._runtime_storage_last_summary = summary
        if int(result.get("admin_dirs_removed") or 0) or files_removed:
            self._event("info", "Cleaned redundant NewzDeck SAB runtime storage",
                        admin_dirs_removed=int(result.get("admin_dirs_removed") or 0),
                        files_removed=files_removed, bytes_removed=bytes_removed,
                        busy_generations_preserved=int(result.get("admin_dirs_preserved_busy") or 0))
        return {"ok": True, **result, "files_removed": files_removed, "bytes_removed": bytes_removed}

    def _identity_candidates(self) -> list[dict[str, Any]]:
        """Collect every private SAB identity NewzDeck has ever had enough data to prove.

        v3.5.2 could overwrite sabnzbd.ini with a new key while an older private SAB
        process was still running with the previous key in memory. SAB commonly leaves
        config backups, so those backups are valuable recovery credentials and must not
        be ignored during portable-version migration.
        """
        rows: list[dict[str, Any]] = []
        raw = _json_read(self.engine_state_file, {})
        if isinstance(raw, dict):
            rec = dict(raw)
            rec["source"] = "engine.json"
            if not rec.get("config_file"):
                rec["config_file"] = str(self.config_file)
            rows.append(rec)

        # Current config plus every SAB config backup in all NewzDeck-owned admin generations.
        paths: list[Path] = [self.config_file]
        try:
            for admin in sorted(self.root.glob("admin*")):
                if admin.is_dir():
                    paths.extend(sorted(x for x in admin.glob("sabnzbd.ini*") if x.is_file()))
        except OSError:
            pass
        seen_paths: set[str] = set()
        for cfg_path in paths:
            key = str(cfg_path).casefold()
            if key in seen_paths:
                continue
            seen_paths.add(key)
            rec = self._config_identity_from(cfg_path)
            if rec:
                rec["config_file"] = str(self._canonical_config_path(cfg_path))
                rec["source"] = f"config:{cfg_path.name}"
                rows.append(rec)

        hist = _json_read(self.identity_history_file, [])
        if isinstance(hist, list):
            for item in reversed(hist[-24:]):
                if isinstance(item, dict):
                    rec = dict(item)
                    rec["source"] = str(rec.get("source") or "identity-history")
                    rows.append(rec)

        out: list[dict[str, Any]] = []
        seen: set[tuple[int, str, str]] = set()
        for rec in rows:
            port = _clamp_int(rec.get("port"), 1025, 65535, 0)
            api_key = str(rec.get("api_key") or "").strip()
            nzb_key = str(rec.get("nzb_key") or "").strip()
            if not port:
                continue
            token = (port, api_key, nzb_key)
            if token in seen:
                continue
            seen.add(token)
            rec["port"] = port
            rec["api_key"] = api_key
            rec["nzb_key"] = nzb_key
            out.append(rec)
        return out


    def _authoritative_identity_candidates(self) -> list[dict[str, Any]]:
        """Return credentials belonging only to the current engine generation.

        Historical admin-vN folders are evidence for retiring stale NewzDeck SAB
        processes, not candidates for normal adoption. This is the key split-brain
        boundary: current control calls may repair the API key for the *current*
        generation, but must never jump to another generation or localhost port.
        """
        current = _json_read(self.engine_state_file, {})
        if not isinstance(current, dict):
            current = {}
        config_value = str(current.get("config_file") or self.config_file)
        try:
            current_cfg = self._canonical_config_path(Path(config_value))
        except Exception:
            current_cfg = self.config_file

        rows: list[dict[str, Any]] = []
        if current:
            rec = dict(current)
            rec["source"] = "engine.json"
            rec["config_file"] = str(current_cfg)
            rows.append(rec)

        try:
            candidates = [current_cfg]
            candidates.extend(sorted(x for x in current_cfg.parent.glob("sabnzbd.ini*") if x.is_file()))
        except OSError:
            candidates = [current_cfg]

        for cfg_path in candidates:
            rec = self._config_identity_from(cfg_path)
            if not rec:
                continue
            rec["config_file"] = str(current_cfg)
            rec["source"] = f"current-generation:{cfg_path.name}"
            rows.append(rec)

        current_port = _clamp_int(current.get("port"), 1025, 65535, 0)
        if not current_port:
            try:
                current_port = int(self._load_engine_identity()["port"])
            except Exception:
                current_port = 0

        out: list[dict[str, Any]] = []
        seen_keys: set[str] = set()
        for rec in rows:
            api_key = str(rec.get("api_key") or "").strip()
            if not api_key or api_key in seen_keys:
                continue
            if current_port:
                rec["port"] = current_port
            seen_keys.add(api_key)
            out.append(rec)
        return out

    def _historical_authenticated_identity_on_port(
        self,
        port: int,
        *,
        timeout: float = 0.7,
    ) -> tuple[dict[str, Any] | None, str]:
        """Prove a historical NewzDeck-owned SAB on one port without adopting it."""
        port = int(port or 0)
        if port <= 0 or not self._probe_version(port, timeout=timeout):
            return None, ""
        current = _json_read(self.engine_state_file, {})
        current_cfg = str((current or {}).get("config_file") or self.config_file).casefold()
        current_key = str((current or {}).get("api_key") or "")
        seen: set[str] = set()
        for rec in self._identity_candidates():
            if int(rec.get("port") or 0) != port:
                continue
            key = str(rec.get("api_key") or "").strip()
            if not key or key in seen:
                continue
            seen.add(key)
            rec_cfg = str(rec.get("config_file") or "").casefold()
            # Current-generation credentials belong to authoritative reconciliation,
            # not stale-engine quarantine.
            if key == current_key and (not rec_cfg or rec_cfg == current_cfg):
                continue
            if self._auth_kind(port, key, timeout=timeout) == "apikey":
                return dict(rec), key
        return None, ""

    def _quarantine_known_engine_on_port(
        self,
        port: int,
        *,
        reason: str,
        timeout: float = 0.8,
    ) -> dict[str, Any]:
        """Pause/shutdown a proven *historical* NewzDeck SAB without adopting it.

        If it still has queue work, Pause preserves the queue and incomplete bytes
        for forensic/manual recovery while stopping hidden duplicate transfers. If
        its queue is empty, shutdown releases the stale localhost port.
        """
        rec, key = self._historical_authenticated_identity_on_port(port, timeout=timeout)
        if not rec or not key:
            return {"authenticated": False, "port": int(port or 0), "slots": 0, "action": ""}

        slots: list[dict[str, Any]] = []
        try:
            payload = self._raw_api(int(port), "queue", timeout=1.8, api_key=key, start=0, limit=500)
            _root, slots = self._queue_slots(payload)
        except Exception as exc:
            self._event(
                "warning",
                "Authenticated stale NewzDeck SAB but could not inspect its queue",
                port=int(port), reason=reason, error=str(exc),
            )
            return {"authenticated": True, "port": int(port), "slots": -1, "action": "inspect-failed"}

        slot_count = len(slots)
        self._stale_engine_ports_seen += 1
        self._stale_engine_last_port = int(port)
        self._stale_engine_last_slots = slot_count
        names = [
            str(x.get("filename") or x.get("name") or "")[:180]
            for x in slots[:5] if isinstance(x, dict)
        ]
        if slot_count:
            try:
                self._raw_api(int(port), "pause", timeout=2.5, api_key=key)
                self._stale_engine_live_slots_paused += slot_count
                self._event(
                    "warning",
                    "Quarantined stale NewzDeck SAB with hidden queue work",
                    port=int(port), slots=slot_count, reason=reason, jobs=names,
                )
                return {"authenticated": True, "port": int(port), "slots": slot_count, "action": "paused"}
            except Exception as exc:
                self._event(
                    "warning",
                    "Could not pause stale NewzDeck SAB",
                    port=int(port), slots=slot_count, reason=reason, error=str(exc),
                )
                return {"authenticated": True, "port": int(port), "slots": slot_count, "action": "pause-failed"}

        try:
            self._raw_api(int(port), "shutdown", timeout=2.5, api_key=key)
            self._stale_engines_shutdown += 1
            self._event("warning", "Shut down empty stale NewzDeck SAB", port=int(port), reason=reason)
            deadline = time.monotonic() + 3.0
            while time.monotonic() < deadline and not self._port_available(int(port)):
                time.sleep(0.15)
            return {"authenticated": True, "port": int(port), "slots": 0, "action": "shutdown"}
        except Exception as exc:
            self._event(
                "warning",
                "Could not shut down empty stale NewzDeck SAB",
                port=int(port), reason=reason, error=str(exc),
            )
            return {"authenticated": True, "port": int(port), "slots": 0, "action": "shutdown-failed"}

    def _quarantine_stale_private_engines(self, *, force: bool = False) -> None:
        """Pause hidden historical SAB queues and retire empty old engines.

        This runs at a low cadence after the authoritative engine is healthy. It
        never changes engine.json and never adopts historical credentials.
        """
        now = time.time()
        if not force and now - self._stale_engine_quarantine_last_ts < 60.0:
            return
        self._stale_engine_quarantine_last_ts = now
        try:
            current = self._load_engine_identity()
            current_port = int(current.get("port") or 0)
        except Exception:
            return

        self._historical_sab_sweeps += 1
        ports: list[int] = []
        for rec in self._identity_candidates():
            port = _clamp_int(rec.get("port"), 1025, 65535, 0)
            if port and port != current_port and port not in ports:
                ports.append(port)
        for port in ports:
            if self.shutdown_event.is_set():
                return
            self._historical_sab_ports_considered += 1
            # A free localhost port cannot contain a stale SAB process. Avoid the
            # expensive HTTP fingerprint entirely; this also prevents a dead port
            # from replacing/closing the healthy authoritative keep-alive socket.
            if self._port_available(port):
                self._historical_sab_closed_port_skips += 1
                continue
            self._historical_sab_occupied_port_probes += 1
            result = self._quarantine_known_engine_on_port(
                port, reason="historical private SAB identity"
            )
            if bool((result or {}).get("authenticated")):
                self._historical_sab_authenticated += 1
        # Only after historical listeners have been inspected do we prune their
        # now-dead admin generations and redundant provisioning artifacts.
        self._cleanup_runtime_storage(authoritative_healthy=True)

    def _load_engine_identity(self) -> dict[str, Any]:
        """Load SAB identity without rotating credentials because of a transient file-read failure."""
        with self._identity_lock:
            with self._identity_file_guard():
                raw = _json_read_retry(self.engine_state_file, {}, strict_existing=True)
                if not isinstance(raw, dict):
                    raw = {}
                original = dict(raw)
                config_value = str(raw.get("config_file") or "").strip()
                if config_value:
                    try:
                        candidate = Path(config_value)
                        if candidate.resolve().is_relative_to(self.root.resolve()):
                            self.config_file = candidate
                            self.admin_dir = candidate.parent
                    except Exception:
                        pass
                config_ident = self._config_identity()
                if not raw.get("api_key") and config_ident.get("api_key"):
                    raw["api_key"] = config_ident["api_key"]
                if not raw.get("nzb_key") and config_ident.get("nzb_key"):
                    raw["nzb_key"] = config_ident["nzb_key"]
                if not raw.get("api_key"):
                    raw["api_key"] = uuid.uuid4().hex
                if not raw.get("nzb_key"):
                    raw["nzb_key"] = uuid.uuid4().hex
                port = _clamp_int(raw.get("port"), 1025, 65535, 0)
                if not port:
                    port = _clamp_int(config_ident.get("port"), 1025, 65535, 0)
                if not port:
                    for candidate in range(65433, 65520):
                        if self._port_available(candidate):
                            port = candidate
                            break
                if not port:
                    raise RuntimeError("NewzDeck could not reserve a private localhost port for its download engine")
                raw.update({
                    "version": SAB_VERSION,
                    "port": port,
                    "url": f"http://127.0.0.1:{port}",
                    "api_key": str(raw["api_key"]),
                    "nzb_key": str(raw["nzb_key"]),
                    "config_file": str(self.config_file),
                })
                if raw != original or not self.engine_state_file.exists():
                    _atomic_json_write(self.engine_state_file, raw)
                return raw

    def _record_identity(self, ident: dict[str, Any], source: str = "save") -> None:
        rec = {
            "port": _clamp_int(ident.get("port"), 1025, 65535, 0),
            "api_key": str(ident.get("api_key") or ""),
            "nzb_key": str(ident.get("nzb_key") or ""),
            "config_file": str(ident.get("config_file") or self.config_file),
            "source": str(source or "save"),
            "saved_ts": time.time(),
        }
        if not rec["port"]:
            return
        with self._identity_lock:
            with self._identity_file_guard():
                hist = _json_read_retry(self.identity_history_file, [], strict_existing=True)
                if not isinstance(hist, list):
                    hist = []
                hist = [x for x in hist if not (isinstance(x, dict) and int(x.get("port") or 0) == rec["port"]
                                                and str(x.get("api_key") or "") == rec["api_key"])]
                hist.append(rec)
                _atomic_json_write(self.identity_history_file, hist[-24:])

    def _save_engine_identity(self, ident: dict[str, Any], *, source: str = "save") -> dict[str, Any]:
        with self._identity_lock:
            normalized = dict(ident)
            port = _clamp_int(normalized.get("port"), 1025, 65535, 0)
            if not port:
                raise RuntimeError("Invalid private download-engine port")
            normalized.update({
                "version": SAB_VERSION,
                "port": port,
                "url": f"http://127.0.0.1:{port}",
                "config_file": str(normalized.get("config_file") or self.config_file),
            })
            with self._identity_file_guard():
                current = _json_read_retry(self.engine_state_file, {}, strict_existing=True)
                if not isinstance(current, dict) or current != normalized:
                    _atomic_json_write(self.engine_state_file, normalized)
            self._record_identity(normalized, source=source)
            return normalized

    def _api_base(self) -> tuple[str, str]:
        ident = self._load_engine_identity()
        return str(ident["url"]).rstrip("/") + "/api", str(ident["api_key"])

    @staticmethod
    def _decode_api_payload(raw: bytes) -> dict[str, Any]:
        try:
            data = json.loads(raw.decode("utf-8", errors="replace"))
        except Exception:
            return {}
        return data if isinstance(data, dict) else {"value": data}

    # The localhost SAB HTTP listener port must not be named ``port`` here.
    # SAB server configuration also has a query parameter named ``port``
    # (the provider NNTP port). Using the same Python argument name made
    # calls such as set_config(..., port=563) fail before any HTTP request.
    def _api_url(self, api_port: int, mode: str, *, api_key: str = "", include_key: bool = True, **params: Any) -> str:
        query: dict[str, Any] = {"mode": mode, "output": "json"}
        if include_key and api_key:
            query["apikey"] = api_key
        for k, v in params.items():
            if v is not None:
                query[k] = v
        return f"http://127.0.0.1:{int(api_port)}/api?" + urllib.parse.urlencode(query, doseq=True)

    def _close_sab_http_connection_locked(self) -> None:
        conn = self._sab_http_connection
        self._sab_http_connection = None
        self._sab_http_port = 0
        self._sab_http_opened_ts = 0.0
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass

    def _close_sab_http_connection(self) -> None:
        with self._sab_transport_lock:
            self._close_sab_http_connection_locked()

    def _sab_http_connection_locked(self, api_port: int, timeout: float) -> tuple[http.client.HTTPConnection, bool]:
        """Return the serialized persistent localhost SAB HTTP connection.

        The caller must hold ``_sab_transport_lock``. ``reused`` is true only when
        this request is actually using a connection retained from a prior request.
        """
        now = time.time()
        timeout = max(0.35, float(timeout))
        conn = self._sab_http_connection
        reused = bool(conn is not None and self._sab_http_port == int(api_port))
        if reused and self._sab_http_last_request_ts > 0 and now - self._sab_http_last_request_ts > self._sab_http_idle_reopen_seconds:
            self._sab_http_idle_reopens += 1
            self._close_sab_http_connection_locked()
            conn = None
            reused = False
        if conn is None or self._sab_http_port != int(api_port):
            if conn is not None:
                self._close_sab_http_connection_locked()
            conn = http.client.HTTPConnection('127.0.0.1', int(api_port), timeout=timeout)
            self._sab_http_connection = conn
            self._sab_http_port = int(api_port)
            self._sab_http_opened_ts = now
            self._sab_http_connections_opened += 1
            if self._sab_http_connections_opened > 1:
                self._sab_http_reconnects += 1
            reused = False
        else:
            self._sab_http_connections_reused += 1
        conn.timeout = timeout
        if conn.sock is not None:
            try:
                conn.sock.settimeout(timeout)
            except OSError:
                pass
        return conn, reused

    def _sab_http_transport_telemetry(self) -> dict[str, Any]:
        """Return transport diagnostics without waiting for the transport lock.

        v3.6.41 deliberately treats these fields as observational telemetry. The
        serialized SAB transport can be held by a legitimate long-running control
        request, and diagnostics must never block behind that lock merely to report
        connection counters. Scalar reads are safe as an approximate instantaneous
        view and are preferable to making the Downloads presentation path stall.
        """
        now = time.time()
        requests = int(self._sab_http_requests)
        reused = int(self._sab_http_connections_reused)
        try:
            conn = self._sab_http_connection
            active = bool(conn is not None and conn.sock is not None)
        except Exception:
            active = False
        opened_ts = float(self._sab_http_opened_ts or 0.0)
        last_request_ts = float(self._sab_http_last_request_ts or 0.0)
        try:
            by_mode = dict(sorted(self._sab_http_resets_by_mode.items()))
        except RuntimeError:
            by_mode = {}
        return {
            'sab_http_requests': requests,
            'sab_http_connections_opened': int(self._sab_http_connections_opened),
            'sab_http_connections_reused': reused,
            'sab_http_reuse_pct': round((reused * 100.0 / requests), 2) if requests > 0 else 0.0,
            'sab_http_reconnects': int(self._sab_http_reconnects),
            'sab_http_transport_resets': int(self._sab_http_transport_resets),
            'sab_http_server_closes': int(self._sab_http_server_closes),
            'sab_http_idle_reopens': int(self._sab_http_idle_reopens),
            'sab_http_last_reset_ts': float(self._sab_http_last_reset_ts or 0.0),
            'sab_http_last_reset_mode': str(self._sab_http_last_reset_mode or ''),
            'sab_http_resets_by_mode': by_mode,
            'sab_http_persistent_active': active,
            'sab_http_connection_age_seconds': max(0.0, now - opened_ts) if active and opened_ts > 0 else 0.0,
            'sab_http_idle_seconds': max(0.0, now - last_request_ts) if last_request_ts > 0 else 0.0,
            'sab_transport_busy_timeouts': int(self._sab_transport_busy_timeouts),
            'sab_transport_busy_last_ts': float(self._sab_transport_busy_last_ts or 0.0),
            'sab_transport_last_wait_ms': round(float(self._sab_transport_last_wait_ms or 0.0), 3),
            'sab_transport_max_wait_ms': round(float(self._sab_transport_max_wait_ms or 0.0), 3),
            'sab_transport_active_mode': str(self._sab_transport_active_mode or ''),
            'sab_transport_last_completed_mode': str(self._sab_transport_last_completed_mode or ''),
            'queue_history_busy_fallbacks': int(self._queue_history_busy_fallbacks),
            'queue_history_busy_last_ts': float(self._queue_history_busy_last_ts or 0.0),
            'queue_sampler_cycles': int(self._queue_sampler_cycles),
            'queue_sampler_successes': int(self._queue_sampler_successes),
            'queue_sampler_failures': int(self._queue_sampler_failures),
            'queue_sampler_last_success_ts': float(self._queue_sampler_last_success_ts or 0.0),
            'queue_sampler_sample_age_seconds': max(0.0, now - float(self._queue_sample_ts or 0.0)) if self._queue_sample_ts else 0.0,
            'queue_sampler_last_error': str(self._queue_sampler_last_error or ''),
            'queue_sampler_last_failure_error': str(self._queue_sampler_last_failure_error or ''),
            'queue_sampler_last_failure_ts': float(self._queue_sampler_last_failure_ts or 0.0),
            'queue_sampler_failure_reasons': dict(self._queue_sampler_failure_reasons),
            'queue_sample_consumers': int(self._queue_sample_consumers),
            'queue_sample_stale_consumers': int(self._queue_sample_stale_consumers),
            'queue_sample_bootstrap_fetches': int(self._queue_sample_bootstrap_fetches),
            'deferred_state_persist_pending': bool(self._deferred_state_persist_event.is_set()),
            'deferred_state_persist_requests': int(self._deferred_state_persist_requests),
            'deferred_state_persist_flushes': int(self._deferred_state_persist_flushes),
            'deferred_state_persist_failures': int(self._deferred_state_persist_failures),
            'deferred_state_persist_last_request_ts': float(self._deferred_state_persist_last_request_ts or 0.0),
            'deferred_state_persist_last_flush_ts': float(self._deferred_state_persist_last_flush_ts or 0.0),
            'engine_status_background_refreshes': int(self._engine_status_background_refreshes),
            'engine_status_background_failures': int(self._engine_status_background_failures),
            'engine_status_background_last_ts': float(self._engine_status_background_last_ts or 0.0),
            'sab_version_probes': int(self._sab_version_probes),
            'sab_version_probe_failures': int(self._sab_version_probe_failures),
            'sab_version_probe_last_ts': float(self._sab_version_probe_last_ts or 0.0),
            'sab_version_probe_cooldown_skips': int(self._sab_version_probe_cooldown_skips),
            'sab_version_current_recheck_seconds': float(self._sab_version_current_recheck_seconds),
            'sab_runtime_auth_probes': int(self._sab_runtime_auth_probes),
            'sab_runtime_auth_failures': int(self._sab_runtime_auth_failures),
            'sab_runtime_auth_last_ts': float(self._sab_runtime_auth_last_ts or 0.0),
            'sab_sync_noop_skips': int(self._sab_sync_noop_skips),
            'historical_sab_sweeps': int(self._historical_sab_sweeps),
            'historical_sab_ports_considered': int(self._historical_sab_ports_considered),
            'historical_sab_closed_port_skips': int(self._historical_sab_closed_port_skips),
            'historical_sab_occupied_port_probes': int(self._historical_sab_occupied_port_probes),
            'historical_sab_authenticated': int(self._historical_sab_authenticated),
            'historical_sab_last_sweep_ts': float(self._stale_engine_quarantine_last_ts or 0.0),
            'presentation_index_publishes': int(self._presentation_index_publishes),
            'presentation_index_last_ts': float(self._presentation_index_last_ts or 0.0),
            'presentation_index_active_jobs': int(len((self._presentation_index or {}).get("active_jobs") or {})),
            'presentation_index_tracked_total': int((self._presentation_index or {}).get("tracked_total") or 0),
            'terminal_history_schema': int(TERMINAL_HISTORY_VERSION),
            'terminal_history_rows': int(len((self._terminal_history or {}).get("rows") or {})),
            'terminal_history_writes': int(self._terminal_history_writes),
            'terminal_history_bootstrap_rows': int(self._terminal_history_bootstrap_rows),
            'terminal_history_pruned_rows': int(self._terminal_history_pruned_rows),
            'terminal_history_last_write_ts': float(self._terminal_history_last_write_ts or 0.0),
            'terminal_history_index_rebuilds': int(self._terminal_history_index_rebuilds),
            'terminal_history_sync_runs': int(self._terminal_history_sync_runs),
            'terminal_history_sync_noops': int(self._terminal_history_sync_noops),
            'terminal_history_sync_changed_rows': int(self._terminal_history_sync_changed_rows),
            'terminal_history_integrity_holds_normalized': int(self._terminal_history_integrity_holds_normalized),
            'terminal_history_integrity_hold_normalization_last_ts': float(self._terminal_history_integrity_hold_normalization_last_ts or 0.0),
            'terminal_history_index_rebuilds_avoided': int(self._terminal_history_sync_noops),
            'terminal_history_completed_index_rows': int(len(self._terminal_history_index.get("completed") or [])),
            'terminal_history_failed_index_rows': int(len(self._terminal_history_index.get("failed") or [])),
            'terminal_presentation_counts': self._terminal_counts(),
            'terminal_transfer_counts': self._terminal_transfer_counts(),
            'terminal_page_reads': int(self._terminal_page_reads),
            'terminal_page_rows_projected': int(self._terminal_page_rows_projected),
            'tracked_terminal_retired_jobs': int(self._tracked_terminal_retired_jobs),
            'tracked_terminal_retired_last_ts': float(self._tracked_terminal_retired_last_ts or 0.0),
        }

    def _raw_api(self, api_port: int, mode: str, *, timeout: float = 1.0, api_key: str = "",
                 include_key: bool = True, transport_wait_timeout: float | None = None,
                 **params: Any) -> dict[str, Any]:
        url = self._api_url(api_port, mode, api_key=api_key, include_key=include_key, **params)
        target = urllib.parse.urlsplit(url)
        request_target = target.path + (("?" + target.query) if target.query else "")
        headers = {
            "User-Agent": f"NewzDeck/{ADAPTER_VERSION}",
            "Accept": "application/json",
            "Connection": "keep-alive",
        }
        # Preserve v3.6.20+'s single-filed control plane, but reuse the underlying
        # HTTP/1.1 connection. v3.6.41 lets live presentation reads specify a short
        # transport wait budget so a legitimate long control request cannot stall
        # /api/downloads or diagnostics for the full control-operation duration.
        wait_started = time.monotonic()
        if transport_wait_timeout is None:
            acquired = self._sab_transport_lock.acquire()
        else:
            acquired = self._sab_transport_lock.acquire(
                timeout=max(0.0, float(transport_wait_timeout))
            )
        wait_ms = max(0.0, (time.monotonic() - wait_started) * 1000.0)
        self._sab_transport_last_wait_ms = wait_ms
        self._sab_transport_max_wait_ms = max(self._sab_transport_max_wait_ms, wait_ms)
        if not acquired:
            self._sab_transport_busy_timeouts += 1
            self._sab_transport_busy_last_ts = time.time()
            raise TimeoutError(
                f"Built-in SABnzbd control transport busy while reading {mode}"
            )
        self._sab_transport_active_mode = str(mode or "unknown")[:64]
        try:
            self._sab_http_requests += 1
            try:
                conn, _reused = self._sab_http_connection_locked(api_port, timeout)
                conn.request("GET", request_target, headers=headers)
                response = conn.getresponse()
                raw = response.read()
                status = int(response.status or 0)
                reason = str(response.reason or "")
                response_headers = response.headers
                will_close = bool(response.will_close)
                self._sab_http_last_request_ts = time.time()
                if will_close:
                    self._sab_http_server_closes += 1
                    self._close_sab_http_connection_locked()
                if status >= 400:
                    raise urllib.error.HTTPError(
                        url, status, reason, response_headers, io.BytesIO(raw)
                    )
                data = self._decode_api_payload(raw)
            except urllib.error.HTTPError:
                # HTTP auth/semantic failures are not transport resets. Keep the
                # existing _api() reconciliation behavior intact.
                raise
            except Exception as exc:
                transient = self._is_transient_control_error(exc) or isinstance(
                    exc, (http.client.HTTPException, OSError)
                )
                if transient:
                    self._sab_http_transport_resets += 1
                    self._sab_http_last_reset_ts = time.time()
                    self._sab_http_last_reset_mode = str(mode or "unknown")[:64]
                    key = self._sab_http_last_reset_mode or "unknown"
                    self._sab_http_resets_by_mode[key] = int(self._sab_http_resets_by_mode.get(key, 0)) + 1
                self._close_sab_http_connection_locked()
                raise
        finally:
            self._sab_transport_last_completed_mode = self._sab_transport_active_mode
            self._sab_transport_active_mode = ""
            self._sab_transport_lock.release()
        if isinstance(data, dict) and data.get("error"):
            raise RuntimeError(str(data.get("error")))
        return data

    def _probe_version(self, port: int, timeout: float = 0.6) -> str:
        """Fingerprint SAB without credentials at an explicit identity boundary.

        v3.6.30 intentionally keeps this as a real network fingerprint, but normal
        runtime health checks no longer call it. That preserves strong startup and
        recovery identity proof without sending a redundant ``mode=version`` request
        on every engine-loop/configuration pass.
        """
        self._sab_version_probes += 1
        self._sab_version_probe_last_ts = time.time()
        try:
            data = self._raw_api(port, "version", timeout=timeout, include_key=False)
            version = str(data.get("version") or data.get("value") or "").strip()
            if not version:
                self._sab_version_probe_failures += 1
            else:
                self._running_sab_version = version
            return version
        except Exception:
            self._sab_version_probe_failures += 1
            return ""

    def _auth_kind(self, port: int, candidate: str, timeout: float = 0.6) -> str:
        """Validate a candidate API/NZB key using SAB's key-free auth endpoint."""
        if not candidate:
            return ""
        try:
            data = self._raw_api(port, "auth", timeout=timeout, include_key=False, key=candidate)
            return str(data.get("auth") or data.get("value") or "").strip().casefold()
        except Exception:
            return ""

    def _adopt_identity(self, *, port: int, api_key: str, nzb_key: str = "", config_file: str = "", source: str = "reconcile") -> dict[str, Any]:
        current = _json_read(self.engine_state_file, {})
        if not isinstance(current, dict):
            current = {}
        if config_file:
            try:
                cfg_path = self._canonical_config_path(Path(config_file))
                if cfg_path.resolve().is_relative_to(self.root.resolve()):
                    self.config_file = cfg_path
                    self.admin_dir = cfg_path.parent
            except Exception:
                pass
        current["port"] = int(port)
        current["api_key"] = str(api_key)
        if nzb_key:
            current["nzb_key"] = str(nzb_key)
        if not current.get("nzb_key"):
            current["nzb_key"] = uuid.uuid4().hex
        current["config_file"] = str(self.config_file)
        adopted = self._save_engine_identity(current, source=source)
        self._last_error = ""
        self._event("info", "Reconciled private SAB API identity", port=int(port), source=source)
        return adopted

    def _reconcile_live_identity(self, *, timeout: float = 0.7) -> bool:
        """Repair only the authoritative current SAB generation.

        v3.6.19 and older scanned every admin-vN/history credential and could adopt
        any SAB they authenticated on any old localhost port. With multiple orphaned
        private SAB processes, a transient auth/control error could therefore switch
        the running adapter to a different queue. Historical identities are now
        retirement credentials only.
        """
        try:
            current = self._load_engine_identity()
        except Exception:
            return False
        port = int(current.get("port") or 0)
        if not port:
            return False
        version = self._probe_version(port, timeout=timeout)
        if not version:
            return False
        if version != SAB_VERSION:
            self._last_error = f"Private SABnzbd {version} is awaiting NewzDeck's managed upgrade to {SAB_VERSION}"
            return False

        candidates = self._authoritative_identity_candidates()
        current_key = str(current.get("api_key") or "").strip()
        current_cfg = str(current.get("config_file") or self.config_file)
        for rec in candidates:
            key = str(rec.get("api_key") or "").strip()
            if not key:
                continue
            if self._auth_kind(port, key, timeout=timeout) != "apikey":
                continue
            if key != current_key:
                repaired = dict(current)
                repaired["api_key"] = key
                nzb_key = str(rec.get("nzb_key") or "").strip()
                if nzb_key:
                    repaired["nzb_key"] = nzb_key
                repaired["config_file"] = current_cfg
                self._save_engine_identity(repaired, source="authoritative-key-repair")
                self._identity_authoritative_key_repairs += 1
                self._event(
                    "info",
                    "Repaired authoritative private SAB API key without changing engine generation",
                    port=port,
                )
            self._last_ready_ts = time.time()
            self._last_error = ""
            return True

        # Explicitly do NOT scan/adopt another port here.
        self._identity_cross_adoptions_blocked += 1
        self._last_error = (
            f"SABnzbd {version} is reachable on authoritative localhost:{port}, "
            "but the current generation API identity does not authenticate"
        )
        return False


    def _api(self, mode: str, *, timeout: float = 4.0, include_key: bool = True, _retry_auth: bool = True,
             transport_wait_timeout: float | None = None, **params: Any) -> dict[str, Any]:
        ident = self._load_engine_identity()
        port = int(ident["port"])
        key = str(ident.get("api_key") or "")
        try:
            result = self._raw_api(
                port, mode, timeout=timeout, api_key=key, include_key=include_key,
                transport_wait_timeout=transport_wait_timeout, **params
            )
            self._last_api_success_ts = time.time()
            self._last_ready_ts = self._last_api_success_ts
            return result
        except urllib.error.HTTPError as exc:
            # A stale identity should heal itself instead of surfacing raw 403 errors.
            if exc.code in {401, 403} and include_key and _retry_auth and self._reconcile_live_identity(timeout=0.8):
                return self._api(
                    mode, timeout=timeout, include_key=include_key, _retry_auth=False,
                    transport_wait_timeout=transport_wait_timeout, **params
                )
            body = ""
            try:
                body = exc.read().decode("utf-8", errors="replace").strip()
            except Exception:
                pass
            detail = body[:240] if body else str(exc.reason or "Forbidden")
            raise RuntimeError(f"Built-in SABnzbd API rejected {mode}: HTTP {exc.code} {detail}") from exc
        except RuntimeError as exc:
            # SAB normally reports a missing/incorrect API key as a JSON error with
            # HTTP 200, not necessarily 401/403. Treat that semantic error exactly
            # like an HTTP auth failure and reconcile historical identities once.
            message = str(exc)
            if include_key and _retry_auth and "api key" in message.casefold() and self._reconcile_live_identity(timeout=0.8):
                return self._api(
                    mode, timeout=timeout, include_key=include_key, _retry_auth=False,
                    transport_wait_timeout=transport_wait_timeout, **params
                )
            raise

    def _runtime_ping(self, timeout: float = 0.8) -> bool:
        """Prove the authoritative running SAB generation without a version probe.

        The current generation's private API key is already an authoritative runtime
        identity. SAB's key-free ``auth`` endpoint can prove that key belongs to the
        listener on the saved localhost port. A full key-free ``version`` fingerprint
        remains mandatory in startup/recovery paths, but is intentionally avoided for
        routine liveness because v3.6.29 production telemetry isolated virtually all
        residual resets to that redundant probe.
        """
        self._sab_runtime_auth_probes += 1
        self._sab_runtime_auth_last_ts = time.time()
        try:
            ident = self._load_engine_identity()
            port = int(ident["port"])
            key = str(ident.get("api_key") or "")
            if key and self._auth_kind(port, key, timeout=timeout) == "apikey":
                self._last_ready_ts = time.time()
                self._last_error = ""
                return True
        except Exception:
            pass
        self._sab_runtime_auth_failures += 1
        # Recovery is exceptional and deliberately restores the stronger full
        # version+credential proof before repairing the authoritative key.
        if self._reconcile_live_identity(timeout=timeout):
            self._last_ready_ts = time.time()
            self._last_error = ""
            return True
        return False

    def _ping(self, timeout: float = 0.8) -> bool:
        """Prove both SAB identity and a full API credential without mutating config."""
        try:
            ident = self._load_engine_identity()
            port = int(ident["port"])
            key = str(ident.get("api_key") or "")
            version = self._probe_version(port, timeout=timeout)
            if version == SAB_VERSION and key and self._auth_kind(port, key, timeout=timeout) == "apikey":
                self._last_ready_ts = time.time()
                self._last_error = ""
                return True
        except Exception:
            pass
        if self._reconcile_live_identity(timeout=timeout):
            self._last_ready_ts = time.time()
            self._last_error = ""
            return True
        return False

    def _engine_exe(self) -> Path | None:
        direct = self.engine_dir / "SABnzbd.exe"
        if direct.exists():
            return direct
        try:
            for p in self.engine_dir.rglob("SABnzbd.exe"):
                if p.is_file():
                    return p
        except OSError:
            pass
        return None

    def _acquire_bootstrap_lock(self) -> bool:
        try:
            if self.bootstrap_lock_file.exists() and time.time() - self.bootstrap_lock_file.stat().st_mtime > 300:
                self.bootstrap_lock_file.unlink(missing_ok=True)
            fd = os.open(str(self.bootstrap_lock_file), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            os.write(fd, f"{os.getpid()}\n".encode("ascii"))
            os.close(fd)
            return True
        except FileExistsError:
            return False

    def _release_bootstrap_lock(self) -> None:
        try:
            self.bootstrap_lock_file.unlink(missing_ok=True)
        except OSError:
            pass

    def _try_kernel_file_lock(self, path: Path):
        """Return a held one-byte OS lock, or None without waiting.

        Unlike the old create/delete launch marker, the operating system owns this
        lock. It cannot survive a crashed process and it does not require PID, token,
        mtime or heartbeat recovery heuristics.
        """
        path.parent.mkdir(parents=True, exist_ok=True)
        fh = path.open("a+b")
        try:
            fh.seek(0, os.SEEK_END)
            if fh.tell() <= 0:
                fh.write(b"0")
                fh.flush()
            fh.seek(0)
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            return fh
        except (OSError, BlockingIOError):
            fh.close()
            return None

    @staticmethod
    def _release_kernel_file_lock(fh) -> None:
        if fh is None:
            return
        try:
            fh.seek(0)
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl
                fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
        except OSError:
            pass
        finally:
            try:
                fh.close()
            except OSError:
                pass

    def _acquire_launch_lock(self) -> bool:
        """Cross-process guard used by desktop/service/tray startup races."""
        try:
            if self.launch_lock_file.exists() and time.time() - self.launch_lock_file.stat().st_mtime > 90:
                self.launch_lock_file.unlink(missing_ok=True)
            fd = os.open(str(self.launch_lock_file), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            os.write(fd, f"{os.getpid()}\n".encode("ascii"))
            os.close(fd)
            return True
        except FileExistsError:
            return False

    def _release_launch_lock(self) -> None:
        try:
            self.launch_lock_file.unlink(missing_ok=True)
        except OSError:
            pass

    def _wait_for_engine(self, seconds: float) -> bool:
        deadline = time.monotonic() + max(0.0, float(seconds))
        while time.monotonic() < deadline and not self.shutdown_event.is_set():
            if self._ping(timeout=0.6):
                return True
            time.sleep(0.5)
        return self._ping(timeout=0.7)

    def _fresh_engine_generation(self, *, reason: str = "private engine identity conflict") -> dict[str, Any]:
        """Create a clean SAB admin generation without touching an inaccessible old process."""
        old = _json_read(self.engine_state_file, {})
        if not isinstance(old, dict):
            old = {}
        try:
            self._record_identity(old, source="pre-generation-rotation")
        except Exception:
            pass

        chosen_dir: Path | None = None
        for generation in range(2, 50):
            candidate = self.root / f"admin-v{generation}"
            if not candidate.exists():
                chosen_dir = candidate
                break
        if chosen_dir is None:
            chosen_dir = self.root / f"admin-v{int(time.time())}"
        chosen_dir.mkdir(parents=True, exist_ok=True)
        self.admin_dir = chosen_dir
        self.config_file = chosen_dir / "sabnzbd.ini"

        port = 0
        for candidate in range(65433, 65520):
            if self._port_available(candidate):
                port = candidate
                break
        if not port:
            raise RuntimeError("NewzDeck could not find a free private localhost port for a fresh download engine")

        ident = {
            "version": SAB_VERSION,
            "port": port,
            "api_key": uuid.uuid4().hex,
            "nzb_key": uuid.uuid4().hex,
            "config_file": str(self.config_file),
            "generation_reason": str(reason),
            "generation_ts": time.time(),
        }
        ident = self._save_engine_identity(ident, source="fresh-engine-generation")
        self._last_sync_signature = ""
        self._event("warning", "Started a fresh isolated SAB engine generation", reason=reason, port=port,
                    config_file=str(self.config_file))
        return ident

    def _select_free_engine_port(self) -> dict[str, Any]:
        # Kept for callers, but an occupied port now gets a separate admin generation
        # too, so an inaccessible old SAB process can never overwrite the new config.
        return self._fresh_engine_generation(reason="saved SAB port was already occupied")

    def _download_official_engine(self, target: Path) -> None:
        temp = target.with_suffix(".download")
        temp.unlink(missing_ok=True)
        h = hashlib.sha256()
        total = 0
        self._download_progress = {"active": True, "bytes": 0, "total": 0, "started": time.time()}
        req = urllib.request.Request(SAB_WINDOWS_X64_URL, headers={"User-Agent": f"NewzDeck/{ADAPTER_VERSION} (+embedded SAB engine provisioner)"})
        try:
            with urllib.request.urlopen(req, timeout=30) as response, temp.open("wb") as out:
                try:
                    total = max(0, int(response.headers.get("Content-Length") or 0))
                except ValueError:
                    total = 0
                self._download_progress["total"] = total
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break
                    out.write(chunk)
                    h.update(chunk)
                    self._download_progress["bytes"] = int(self._download_progress.get("bytes", 0)) + len(chunk)
                out.flush()
                os.fsync(out.fileno())
            digest = h.hexdigest().lower()
            if digest != SAB_WINDOWS_X64_SHA256:
                temp.unlink(missing_ok=True)
                raise RuntimeError(f"SABnzbd engine checksum verification failed (received {digest})")
            os.replace(temp, target)
        finally:
            self._download_progress["active"] = False

    def _provision_engine(self) -> Path:
        existing = self._engine_exe()
        if existing:
            return existing
        if not self._acquire_bootstrap_lock():
            deadline = time.monotonic() + 180
            while time.monotonic() < deadline and not self.shutdown_event.is_set():
                existing = self._engine_exe()
                if existing:
                    return existing
                time.sleep(0.5)
            raise RuntimeError("Timed out waiting for the NewzDeck download engine to finish provisioning")
        self._provisioning = True
        try:
            self._event("info", f"Provisioning SABnzbd {SAB_VERSION} download engine")
            package = self.root / f"SABnzbd-{SAB_VERSION}-win64-bin.zip"
            if package.exists():
                try:
                    digest = hashlib.sha256(package.read_bytes()).hexdigest().lower()
                except OSError:
                    digest = ""
                if digest != SAB_WINDOWS_X64_SHA256:
                    package.unlink(missing_ok=True)
            if not package.exists():
                self._download_official_engine(package)
            staging = self.root / f".{SAB_VERSION}-extract-{os.getpid()}-{uuid.uuid4().hex[:8]}"
            shutil.rmtree(staging, ignore_errors=True)
            staging.mkdir(parents=True, exist_ok=True)
            with zipfile.ZipFile(package, "r") as zf:
                bad = zf.testzip()
                if bad:
                    raise RuntimeError(f"SABnzbd engine archive failed CRC validation at {bad}")
                for member in zf.infolist():
                    rel = Path(member.filename)
                    if rel.is_absolute() or ".." in rel.parts:
                        raise RuntimeError("SABnzbd engine archive contains an unsafe path")
                zf.extractall(staging)
            candidates = list(staging.rglob("SABnzbd.exe"))
            if not candidates:
                raise RuntimeError("Official SABnzbd portable archive did not contain SABnzbd.exe")
            src_root = candidates[0].parent
            if self.engine_dir.exists():
                shutil.rmtree(self.engine_dir, ignore_errors=True)
            try:
                os.replace(src_root, self.engine_dir)
            except OSError:
                shutil.copytree(src_root, self.engine_dir, dirs_exist_ok=True)
            shutil.rmtree(staging, ignore_errors=True)
            exe = self._engine_exe()
            if not exe:
                raise RuntimeError("SABnzbd engine provisioning completed without an executable")
            self._event("info", f"SABnzbd {SAB_VERSION} download engine provisioned", sha256=SAB_WINDOWS_X64_SHA256)
            try:
                package.unlink(missing_ok=True)
            except OSError:
                pass
            return exe
        finally:
            self._provisioning = False
            self._release_bootstrap_lock()

    def _write_initial_config(self) -> None:
        """Create/reconcile the config only after the final engine identity is known."""
        ident = self._load_engine_identity()
        self.admin_dir = self.config_file.parent
        self.admin_dir.mkdir(parents=True, exist_ok=True)
        cfg = configparser.ConfigParser(interpolation=None)
        cfg.optionxform = str
        if self.config_file.exists() and self.config_file.stat().st_size > 0:
            try:
                cfg.read(self.config_file, encoding="utf-8")
            except Exception:
                cfg = configparser.ConfigParser(interpolation=None)
                cfg.optionxform = str
        if not cfg.has_section("misc"):
            cfg.add_section("misc")
        misc = cfg["misc"]
        enforced = {
            "host": "127.0.0.1", "port": str(ident["port"]),
            "api_key": str(ident["api_key"]), "nzb_key": str(ident["nzb_key"]),
            "auto_browser": "0", "inet_exposure": "0", "enable_https": "0",
            "enable_broadcast": "0", "tray_icon": "0", "disable_api_key": "0",
        }
        for key, value in enforced.items():
            misc[key] = value
        settings = self.settings_getter() or {}
        defaults = {
            "username": "", "password": "", "language": "en", "web_dir": "Glitter",
            "check_new_rel": "0", "config_lock": "0", "start_paused": "0",
        }
        for key, value in defaults.items():
            if key not in misc:
                misc[key] = value
        # These are NewzDeck-owned runtime settings. They are written while SAB is
        # offline so the first live sync does not need to mutate them and recycle
        # the localhost control listener.
        misc["download_dir"] = str(self.incomplete_dir)
        misc["complete_dir"] = str(self.download_dir_getter())
        misc["direct_unpack"] = "1" if str(settings.get("direct_unpack_mode", "auto")).lower() != "off" else "0"
        misc["pause_on_post_processing"] = "0"
        if not cfg.has_section("acenter"):
            cfg.add_section("acenter")
        cfg["acenter"]["acenter_enable"] = "0"
        if not cfg.has_section("servers"):
            cfg.add_section("servers")
        with self.config_file.open("w", encoding="utf-8", newline="\n") as f:
            cfg.write(f)
        self._bootstrap_misc_authoritative = True

    def _upgrade_running_sab_if_needed(self) -> bool:
        """Gracefully hand a live older private SAB generation to the pinned version.

        Returns True only when the old listener was cleanly released and the caller
        should immediately launch/adopt the target version. Queue/admin/incomplete
        state stays in the same NewzDeck-owned directories; no process is force-killed.
        """
        now = time.time()
        if now < float(self._sab_version_upgrade_next_ts or 0.0):
            self._sab_version_probe_cooldown_skips += 1
            return False
        try:
            ident = self._load_engine_identity()
            port = int(ident.get("port") or 0)
            key = str(ident.get("api_key") or "")
        except Exception:
            return False
        if port <= 0 or self._port_available(port):
            return False
        version = self._probe_version(port, timeout=0.8)
        if not version or not key or self._auth_kind(port, key, timeout=0.8) != "apikey":
            return False
        self._running_sab_version = version
        if version == SAB_VERSION:
            self._sab_version_upgrade_next_ts = now + self._sab_version_current_recheck_seconds
            return False

        self._sab_version_upgrade_attempts += 1
        self._sab_version_upgrade_last_from = version
        self._event("warning", f"Upgrading private SABnzbd {version} to pinned {SAB_VERSION}", port=port)
        try:
            # Provision and SHA-256 verify the replacement before disturbing the
            # currently working queue process.
            self._provision_engine()
        except Exception as exc:
            self._sab_version_upgrade_deferred += 1
            self._sab_version_upgrade_next_ts = time.time() + 60.0
            self._event("warning", "Private SAB upgrade deferred because the replacement could not be provisioned", from_version=version, to_version=SAB_VERSION, error=str(exc))
            return False

        shutdown_error = ""
        try:
            self._api("shutdown", timeout=3.0)
        except Exception as exc:
            # A successful SAB shutdown commonly closes the HTTP connection before
            # the response is completely read. Port release below is authoritative.
            shutdown_error = str(exc)
        self._close_sab_http_connection()
        deadline = time.monotonic() + 12.0
        while time.monotonic() < deadline and not self.shutdown_event.is_set():
            if self._port_available(port):
                self._last_api_success_ts = 0.0
                self._last_ready_ts = 0.0
                self._running_sab_version = ""
                self._sab_version_upgrade_successes += 1
                self._sab_version_upgrade_next_ts = 0.0
                self._event("info", f"Private SABnzbd {version} stopped cleanly for managed {SAB_VERSION} upgrade", port=port, shutdown_warning=shutdown_error)
                return True
            time.sleep(0.2)

        self._sab_version_upgrade_deferred += 1
        self._sab_version_upgrade_next_ts = time.time() + 60.0
        self._running_sab_version = version
        self._event("warning", "Private SAB upgrade was deferred because the old localhost listener did not exit; queue process left intact", from_version=version, to_version=SAB_VERSION, port=port, shutdown_warning=shutdown_error)
        return False

    def _launch(self) -> None:
        """Start/adopt the private SAB engine with one clean-generation recovery.

        v3.5.47 keeps the proven v3.5.39 identity/adoption ordering, but fixes the
        persistent-state failure mode exposed after the v3.5.41-v3.5.45 acceptance
        cycle: a damaged sabnzbd.ini/admin generation could make every subsequent
        launch fail forever even after NewzDeck itself was downgraded/restored.

        The first launch attempt always uses the existing identity/config exactly as
        before.  Only if a SAB process that *we just launched* exits or never exposes
        a valid authenticated API do we preserve that generation, allocate a fresh
        admin directory/localhost port, and try once more.  NewzDeck's job ledger,
        incoming NZBs, incomplete data, statistics and provider settings are outside
        the rotated SAB admin generation and are therefore preserved.
        """
        # Never write sabnzbd.ini until we know whether the saved port belongs to an
        # already-running private engine. This ordering prevents the v3.5.2 key split.
        if self._ping(timeout=0.8):
            self._event("info", f"Adopted existing SABnzbd {SAB_VERSION} engine", port=self._load_engine_identity()["port"])
            return

        if not self._acquire_launch_lock():
            if self._wait_for_engine(12.0):
                self._event("info", f"Adopted SABnzbd {SAB_VERSION} engine started by another NewzDeck process",
                            port=self._load_engine_identity()["port"])
                return
            try:
                if self.launch_lock_file.exists() and time.time() - self.launch_lock_file.stat().st_mtime > 12:
                    self.launch_lock_file.unlink(missing_ok=True)
            except OSError:
                pass
            if not self._acquire_launch_lock():
                raise RuntimeError("Another NewzDeck runtime still owns the private SAB startup guard")

        try:
            self._normalize_authoritative_admin_dir_offline()
        except Exception as exc:
            self._event("warning", "Could not normalize the private SAB admin folder; continuing with the existing generation", error=str(exc))

        def stop_spawned_process() -> None:
            proc = self._process
            if proc is None or proc.poll() is not None:
                return
            try:
                proc.terminate()
                proc.wait(timeout=3)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
            finally:
                self._process = None

        def start_current_generation(*, recovery: bool) -> tuple[bool, str]:
            exe = self._provision_engine()
            ident = self._load_engine_identity()
            port = int(ident["port"])

            # Resolve occupancy BEFORE writing any SAB config. If a previous NewzDeck
            # SAB is alive and we know any historical key, reconcile/adopt it. If it is
            # SAB but the old key is irrecoverable, isolate a fresh admin generation
            # and free port rather than modifying the config underneath the old process.
            if not self._port_available(port):
                if self._reconcile_live_identity(timeout=0.9):
                    self._event("info", f"Adopted authoritative existing SABnzbd {SAB_VERSION} engine after port probe",
                                port=self._load_engine_identity()["port"])
                    return True, ""

                quarantined = self._quarantine_known_engine_on_port(
                    port, reason="authoritative localhost port occupied by historical NewzDeck SAB",
                )
                # An empty authenticated stale process may have shut down and freed
                # the desired authoritative port. A stale engine with queue work is
                # paused/preserved, so allocate a new generation on another port.
                if not self._port_available(port):
                    version = self._probe_version(port, timeout=0.7)
                    if quarantined.get("authenticated"):
                        reason = (
                            f"quarantined stale NewzDeck SAB on localhost:{port} "
                            f"with {int(quarantined.get('slots') or 0)} preserved queue slot(s)"
                        )
                    else:
                        reason = (f"unrecoverable legacy SAB {version} identity on localhost:{port}"
                                  if version else f"another process occupies localhost:{port}")
                    self._fresh_engine_generation(reason=reason)
                    ident = self._load_engine_identity()
                    port = int(ident["port"])

            self._write_initial_config()
            ident = self._load_engine_identity()
            pid_file = self.admin_dir / "sabnzbd.pid"
            try:
                if self._port_available(int(ident["port"])):
                    pid_file.unlink(missing_ok=True)
            except OSError:
                pass
            args = [str(exe), "-f", str(self.config_file), "-s", f"127.0.0.1:{ident['port']}",
                    "-b", "0", "--inet_exposure", "0", "--pidfile", str(pid_file)]
            creationflags = 0
            startupinfo = None
            if os.name == "nt":
                creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
                try:
                    startupinfo = subprocess.STARTUPINFO()
                    startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW
                    startupinfo.wShowWindow = 0
                except Exception:
                    startupinfo = None

            # Keep a small persistent startup log.  Previous builds sent stdout/stderr
            # to DEVNULL, which made a real SAB startup failure indistinguishable from
            # a generic "reconnecting" state in the UI.
            startup_log = self.root / "sab-startup.log"
            _rotate_bounded_log_file(startup_log, max_bytes=2_000_000, backups=2)
            try:
                with startup_log.open("ab") as log:
                    stamp = f"\n--- NewzDeck {ADAPTER_VERSION} SAB startup {time.strftime('%Y-%m-%d %H:%M:%S')} recovery={int(recovery)} config={self.config_file} port={ident['port']} service_mode={int(os.environ.get('NEWZDECK_SERVICE') == '1')} ---\n"
                    log.write(stamp.encode("utf-8", errors="replace"))
                    log.flush()
                    if os.name == "nt" and os.environ.get("NEWZDECK_SERVICE") == "1":
                        if not self.process_launcher:
                            return False, "NewzDeck background service has no signed-in user-session SAB launcher"
                        result = self.process_launcher(exe, args[1:], exe.parent, startup_log)
                        pid = int((result or {}).get("pid") or 0)
                        if pid <= 0:
                            return False, "NewzDeck tray did not return a valid private SAB process id"
                        self._process = _ExternalWindowsProcess(pid)
                    else:
                        self._process = subprocess.Popen(args, cwd=str(exe.parent), stdin=subprocess.DEVNULL,
                                                         stdout=log, stderr=subprocess.STDOUT,
                                                         creationflags=creationflags, startupinfo=startupinfo)
            except Exception as exc:
                return False, f"Could not start the built-in SABnzbd engine: {exc}"

            deadline = time.monotonic() + (22.0 if recovery else 16.0)
            while time.monotonic() < deadline and not self.shutdown_event.is_set():
                if self._ping(timeout=0.8):
                    self._event("info", f"SABnzbd {SAB_VERSION} engine ready",
                                port=self._load_engine_identity()["port"], recovery_generation=bool(recovery))
                    return True, ""
                if self._process and self._process.poll() is not None:
                    code = self._process.returncode
                    self._process = None
                    return False, f"Built-in SABnzbd engine exited during startup (code {code})"
                time.sleep(0.35)
            stop_spawned_process()
            return False, "Built-in SABnzbd engine did not expose a healthy localhost API before the startup deadline"

        try:
            if self._ping(timeout=0.8):
                return

            ok, first_error = start_current_generation(recovery=False)
            if ok:
                return

            # Preserve the failed admin generation in place and rotate engine.json to
            # a brand-new admin-vN + port.  This is deliberately a one-shot recovery:
            # if a clean generation cannot start either, the real error is surfaced
            # rather than creating endless admin generations every three seconds.
            # A fresh SAB admin generation can repair a damaged SAB config, but it
            # cannot repair an unavailable signed-in-user tray/session launcher. Older
            # builds rotated admin-vN even for that environmental failure, creating
            # dozens of unused generations. Fail in place for launcher/session errors.
            environmental_markers = (
                "tray helper is not running",
                "background service has no signed-in user-session sab launcher",
                "tray did not return a valid private sab process id",
                "another newzdeck runtime still owns the private sab startup guard",
            )
            first_error_low = str(first_error or "").casefold()
            if any(marker in first_error_low for marker in environmental_markers):
                self._event(
                    "warning",
                    "Private SAB startup failed without rotating admin generation",
                    error=first_error, config_file=str(self.config_file),
                )
                raise RuntimeError(f"Private SAB startup failed without clean-generation rotation ({first_error})")

            current_ident = self._load_engine_identity()
            previous_recovery = str(current_ident.get("generation_reason") or "").startswith("automatic startup recovery:")
            previous_recovery_ts = float(current_ident.get("generation_ts") or 0.0)
            if previous_recovery and time.time() - previous_recovery_ts < 600.0:
                raise RuntimeError(f"Private SAB startup still failing after the recent clean-generation recovery ({first_error})")

            self._event("warning", "Private SAB admin generation failed; retrying with a clean generation",
                        error=first_error, config_file=str(self.config_file))
            self._fresh_engine_generation(reason=f"automatic startup recovery: {first_error}")
            ok, recovery_error = start_current_generation(recovery=True)
            if ok:
                self._last_error = ""
                return
            raise RuntimeError(f"Private SAB startup failed ({first_error}); clean-generation recovery also failed ({recovery_error})")
        finally:
            self._release_launch_lock()

    def wait_ready_for_submit(self, timeout: float = 4.0) -> bool:
        """Compatibility helper retained for diagnostics; user Grabs are queued locally first."""
        try:
            return bool(self.ensure_running(blocking=True))
        except Exception:
            return False

    def _recent_transfer_work(self) -> bool:
        snap = self._last_snapshot if isinstance(self._last_snapshot, dict) else {}
        counts = snap.get("counts") if isinstance(snap.get("counts"), dict) else {}
        return bool(
            self._live_queue_ids
            or int(snap.get("remaining_bytes", 0) or 0) > 0
            or any(int(counts.get(k, 0) or 0) > 0 for k in ("downloading", "queued", "retry_wait", "cancelling"))
        )

    def ensure_running(self, *, blocking: bool = True) -> bool:
        """Keep SAB available without turning a transient HTTP miss into a restart.

        Previous builds reacted to one failed 0.8-second localhost ping by entering
        _launch() and then force-rewriting SAB/provider configuration. Those config
        writes can recycle SAB's HTTP listener and NNTP workers, creating the very
        reconnect/pause/zero-socket windows NewzDeck then tried to repair.

        Any recent successful SAB API call proves the process/control plane is alive.
        If a real probe fails, wait non-destructively first. Only a sustained outage
        is allowed to enter launch recovery, and even then normal persisted config is
        reused unless a fresh generation explicitly invalidated the sync signature.
        """
        now = time.time()
        # Recent authenticated traffic can bypass the version boundary only after
        # this generation has already been proven as the pinned SAB version. An
        # unknown/older generation must still reach the strict upgrade boundary.
        if (self._last_api_success_ts > 0 and now - self._last_api_success_ts <= 5.0
                and self._running_sab_version == SAB_VERSION):
            self._ensure_probe_miss_since = 0.0
            self._ensure_probe_miss_count = 0
            return True
        if self._upgrade_running_sab_if_needed():
            self._launch()
            self._last_api_success_ts = time.time()
            self._ensure_probe_miss_since = 0.0
            self._ensure_probe_miss_count = 0
            return True

        if self._runtime_ping(timeout=0.9):
            self._last_api_success_ts = time.time()
            self._ensure_probe_miss_since = 0.0
            self._ensure_probe_miss_count = 0
            return True

        self._ensure_transient_probe_misses += 1
        self._ensure_probe_miss_count += 1
        if self._ensure_probe_miss_since <= 0:
            self._ensure_probe_miss_since = now

        if not blocking:
            self.sync_event.set()
            return False

        # Give SAB several seconds to finish a file/history/config handoff with no
        # mutation whatsoever.
        if self._wait_for_engine(4.0):
            self._last_api_success_ts = time.time()
            self._ensure_probe_miss_since = 0.0
            self._ensure_probe_miss_count = 0
            return True

        miss_age = max(0.0, time.time() - self._ensure_probe_miss_since)
        recently_healthy = bool(
            (self._last_ready_ts and time.time() - self._last_ready_ts <= 20.0)
            or self._recent_transfer_work()
        )
        if recently_healthy and miss_age < 15.0:
            self._ensure_recovery_deferred += 1
            raise RuntimeError(
                "Private SAB control channel is temporarily unavailable; "
                "NewzDeck is deferring disruptive engine recovery"
            )

        if time.time() < float(self._ensure_next_launch_after or 0.0):
            self._ensure_launch_cooldowns += 1
            wait_for=max(1,int(self._ensure_next_launch_after-time.time()))
            raise RuntimeError(f"Private SAB startup recovery is cooling down after a failed launch; retrying in about {wait_for}s")
        self._ensure_launch_recoveries += 1
        try:
            self._launch()
            self._ensure_next_launch_after = 0.0
        except Exception as exc:
            # A Windows service can beat the signed-in tray helper during normal
            # boot/session startup. That is an expected ordering race, not a broken
            # SAB generation, so retry it quickly instead of imposing the same
            # 90-second cooldown reserved for genuine engine-launch failures.
            message = str(exc or "").casefold()
            environmental_markers = (
                "tray helper is not running",
                "background service has no signed-in user-session sab launcher",
                "tray did not return a valid private sab process id",
                "another newzdeck runtime still owns the private sab startup guard",
            )
            environmental = any(marker in message for marker in environmental_markers)
            self._ensure_next_launch_after = time.time() + (8.0 if environmental else 90.0)
            if environmental:
                self._event("info", "Private SAB startup deferred until signed-in tray/session is ready")
            raise

        # Never force a full config rewrite merely because the control plane was
        # temporarily unavailable. A genuine fresh admin generation clears
        # _last_sync_signature itself, so normal sync still runs when actually needed.
        self._sync_configuration(force=False)
        self._ensure_probe_miss_since = 0.0
        self._ensure_probe_miss_count = 0
        return True

    def _provider_signature(self) -> str:
        providers = []
        for p in self.providers_getter():
            if not isinstance(p, dict):
                continue
            providers.append({k: p.get(k) for k in ("id", "name", "host", "port", "ssl", "username", "password_protected", "connections", "enabled", "role", "priority", "use_downloads", "use_browsing", "use_previews", "use_recovery")})
        settings = self.settings_getter() or {}
        payload = {
            "providers": providers,
            "complete": str(self.download_dir_getter()),
            "direct_unpack": str(settings.get("direct_unpack_mode", "auto")),
            "cleanup": bool(settings.get("cleanup_archives", False)),
        }
        return hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str).encode()).hexdigest()

    @staticmethod
    def _managed_server_capacity(provider: dict[str, Any]) -> tuple[bool, int]:
        role = str(provider.get('role') or 'primary').lower()
        recovery = role == 'recovery'
        downloads = bool(provider.get('use_downloads', not recovery))
        use_recovery = bool(provider.get('use_recovery', True if recovery else downloads))
        allowed = bool(use_recovery or downloads)
        configured = _clamp_int(provider.get('connections'), 1, 100, 20)
        needs_interactive_capacity = bool(provider.get('use_browsing', True) or provider.get('use_previews', True) or (recovery and allowed))
        reserve = min(3, configured - 1) if needs_interactive_capacity else 0
        return bool(provider.get('enabled', True) and allowed), max(1, configured - reserve)

    def _managed_server_expectations(self) -> dict[str, dict[str, Any]]:
        out: dict[str, dict[str, Any]] = {}
        for index, provider in enumerate(self.providers_getter()):
            if not isinstance(provider, dict) or not provider.get("host"):
                continue
            name = "NewzDeck-" + str(provider.get("id") or index)
            enabled, connections = self._managed_server_capacity(provider)
            out[name] = {
                "enabled": enabled,
                "display_name": str(provider.get("name") or provider.get("host") or name),
                "host": str(provider.get("host") or ""),
                "connections": connections,
            }
        return out

    def _total_managed_download_capacity(self) -> int:
        total = 0
        for provider in self.providers_getter():
            if not isinstance(provider, dict):
                continue
            enabled, connections = self._managed_server_capacity(provider)
            if enabled:
                total += connections
        return total

    @staticmethod
    def _status_root(payload: dict[str, Any]) -> dict[str, Any]:
        wrapped = payload.get("status") if isinstance(payload, dict) else None
        return wrapped if isinstance(wrapped, dict) else (payload if isinstance(payload, dict) else {})

    @staticmethod
    def _config_servers_root(payload: dict[str, Any]) -> list[dict[str, Any]]:
        """Normalize SAB get_config(section=servers) across API wrapper shapes.

        SAB 5.x commonly returns the server collection as a list of singleton
        dictionaries, e.g. ``[{"server-name": {...}}]``. Older NewzDeck
        parsing treated that wrapper itself as the server record, so the runtime
        worker could be present while Diagnostics incorrectly reported 0 configured
        providers. Flatten both that shape and the direct list/dict variants.
        """
        if not isinstance(payload, dict):
            return []
        raw: Any = payload.get("config")
        if not isinstance(raw, (dict, list)):
            raw = payload.get("value")
        if not isinstance(raw, (dict, list)):
            raw = payload
        if isinstance(raw, dict):
            raw = raw.get("servers", raw.get("server", raw))

        out: list[dict[str, Any]] = []
        if isinstance(raw, list):
            for entry in raw:
                if not isinstance(entry, dict):
                    continue
                # Direct server record.
                if any(k in entry for k in ("name", "servername", "displayname", "host", "serverhost")):
                    out.append(dict(entry))
                    continue
                # SAB 5.x nested shape: [{"server-name": {server fields...}}].
                for name, value in entry.items():
                    if not isinstance(value, dict):
                        continue
                    item = dict(value)
                    item.setdefault("name", str(name))
                    out.append(item)
            return out
        if isinstance(raw, dict):
            for name, value in raw.items():
                if not isinstance(value, dict):
                    continue
                item = dict(value)
                item.setdefault("name", str(name))
                out.append(item)
        return out

    def _configured_managed_servers(self, *, timeout: float = 2.5) -> dict[str, dict[str, Any]]:
        try:
            payload = self._read_api_retry("get_config", section="servers", timeout=timeout)
        except Exception:
            return {}
        out: dict[str, dict[str, Any]] = {}
        for item in self._config_servers_root(payload):
            name = str(item.get("name") or item.get("servername") or item.get("displayname") or "").strip()
            if name.startswith("NewzDeck-"):
                out[name] = dict(item)
        return out

    def _active_warnings(self, *, timeout: float = 1.5) -> list[str]:
        try:
            payload = self._api("warnings", timeout=timeout)
            raw = payload.get("warnings") if isinstance(payload, dict) else []
            if not isinstance(raw, list):
                return []
            out = [str(x.get("text") if isinstance(x, dict) else x).strip() for x in raw]
            return [x for x in out if x]
        except Exception:
            return []

    @staticmethod
    def _provider_warning_relevant(text: Any) -> bool:
        """Return True only for SAB warnings that plausibly describe NNTP/provider health."""
        low = str(text or "").strip().casefold()
        if not low:
            return False
        provider_terms = (
            "news server", "usenet server", "nntp", "server connection",
            "cannot connect to server", "failed to connect to server", "connection to server",
            "too many connections", "authentication failed", "authentication error",
            "invalid username", "invalid password", "server requires", "server is unavailable",
            "server timed out", "server timeout", "server disconnected", "server inactive",
        )
        return any(term in low for term in provider_terms)

    @staticmethod
    def _disk_warning(text: Any) -> bool:
        low = str(text or "").strip().casefold()
        return any(term in low for term in ("disk error", "disk full", "no space left", "not enough space"))

    @staticmethod
    def _engine_warning_informational(text: Any) -> bool:
        low=str(text or "").strip().casefold()
        return any(marker in low for marker in (
            "direct unpack was automatically enabled",
            "direct unpack automatically enabled",
        ))

    def _engine_warning_resolved_by_terminal_history(self, text: Any) -> bool:
        """Return True when warning text names a release now durably completed.

        SAB keeps historical warnings across NewzDeck service upgrades. A stale file
        cleanup warning must not remain the current engine warning after that exact
        release has completed successfully. Raw SAB logs remain untouched.
        """
        low=str(text or '').strip().casefold()
        if not low:
            return False
        with self._terminal_history_lock:
            keys=set(self._terminal_resolved_warning_keys)
        if not keys:
            return False
        # SAB file warnings normally include the release output directory as one
        # path segment. Exact segment matching avoids fuzzy title suppression.
        for segment in re.split(r'[\\/]+',low):
            candidate=segment.strip().strip('"\'')
            if candidate in keys:
                return True
        return False

    def _provider_health_cached_snapshot(self) -> dict[str, Any]:
        now=time.time()
        if self._provider_health_cache:
            result=dict(self._provider_health_cache)
            age=max(0.0,now-float(self._provider_health_ts or 0.0))
            result["cache_age_seconds"]=age
            result["cache_source"]="background"
            if age>15.0:
                # Do not let an old positive socket count suppress real stall recovery
                # indefinitely if the independent health worker stopped refreshing.
                result["runtime_state_known"]=False
                result["active_connections"]=0
                result["control_degraded"]=True
                result["control_error"]="Provider-health cache is stale"
            return result
        expectations=self._managed_server_expectations()
        enabled={name:value for name,value in expectations.items() if value.get("enabled")}
        return {
            "available":False,"runtime_state_known":False,"active_connections":0,
            "capacity":sum(int(x.get("connections") or 0) for x in enabled.values()),
            "servers":[],"errors":[],"warnings":[],"provider_warnings":[],
            "engine_warnings":[],"engine_notices":[],"resolved_engine_warnings":[],"resolved_engine_warning_count":0,"disk_error":"","summary":"",
            "expected_servers":len(enabled),"configured_servers":0,"runtime_servers":-1,
            "missing_config":[],"missing_runtime":[],"control_degraded":False,"control_error":"",
            "cache_age_seconds":0.0,"cache_source":"not-yet-refreshed",
        }

    def _provider_health(self, *, force: bool = False, timeout: float = 2.0) -> dict[str, Any]:
        """Read configured + runtime SAB NNTP state and always explain zero-worker states."""
        now = time.time()
        if not force and self._provider_health_cache and now - self._provider_health_ts < 3.0:
            return dict(self._provider_health_cache)
        expectations = self._managed_server_expectations()
        enabled_expected = {name: value for name, value in expectations.items() if value.get("enabled")}
        configured = self._configured_managed_servers(timeout=max(1.0, timeout))
        try:
            payload = self._api("status", skip_dashboard=1, timeout=timeout)
            root = self._status_root(payload)
            raw_servers = root.get("servers") if isinstance(root.get("servers"), list) else []
            servers: list[dict[str, Any]] = []
            active_connections = 0
            reported_capacity = 0
            errors: list[str] = []
            matched_names: set[str] = set()

            # Match exact managed name first. If SAB reports a display name instead,
            # fall back to the unique configured host so useful telemetry is not lost.
            host_to_name: dict[str, str] = {}
            for expected_name, expected in expectations.items():
                host = str(expected.get("host") or "").strip().casefold()
                if host and host not in host_to_name:
                    host_to_name[host] = expected_name

            for raw in raw_servers:
                if not isinstance(raw, dict):
                    continue
                reported_name = str(raw.get("servername") or raw.get("name") or raw.get("displayname") or "").strip()
                expected_name = reported_name if reported_name in expectations else ""
                if not expected_name:
                    raw_host = str(raw.get("host") or raw.get("serverhost") or "").strip().casefold()
                    expected_name = host_to_name.get(raw_host, "")
                if not expected_name:
                    continue
                expected = expectations[expected_name]
                matched_names.add(expected_name)
                conn_list = raw.get("serverconnections") if isinstance(raw.get("serverconnections"), list) else []
                active = max(_clamp_int(raw.get("serveractiveconn"), 0, 1000, 0), len(conn_list))
                capacity = max(_clamp_int(raw.get("servertotalconn"), 0, 1000, 0), int(expected.get("connections") or 0))
                error = str(raw.get("servererror") or "").strip()
                enabled = bool(expected.get("enabled"))
                server_active = bool(raw.get("serveractive", enabled))
                if enabled:
                    active_connections += active
                    reported_capacity += capacity
                    if error:
                        errors.append(f"{expected.get('display_name')}: {error}")
                    elif not server_active:
                        errors.append(f"{expected.get('display_name')}: server is inactive in SABnzbd")
                servers.append({
                    "name": expected_name,
                    "reported_name": reported_name,
                    "display_name": str(expected.get("display_name") or expected_name),
                    "host": str(expected.get("host") or ""),
                    "enabled": enabled,
                    "server_active": server_active,
                    "active_connections": active,
                    "capacity": capacity,
                    "error": error,
                })

            missing_config = [name for name in enabled_expected if name not in configured]
            missing_runtime = [name for name in enabled_expected if name not in matched_names]
            warnings = root.get("warnings") if isinstance(root.get("warnings"), list) else []
            warning_text = [str(x.get("text") if isinstance(x, dict) else x).strip() for x in warnings]
            warning_text = [x for x in warning_text if x]
            if not warning_text:
                warning_text = self._active_warnings(timeout=1.2)

            resolved_engine_warnings = [x for x in warning_text if self._engine_warning_resolved_by_terminal_history(x)]
            current_warning_text = [x for x in warning_text if x not in resolved_engine_warnings]
            provider_warnings = [x for x in current_warning_text if self._provider_warning_relevant(x)]
            engine_notices = [x for x in current_warning_text if x not in provider_warnings and self._engine_warning_informational(x)]
            engine_warnings = [x for x in current_warning_text if x not in provider_warnings and x not in engine_notices]
            disk_error = next((x for x in current_warning_text if self._disk_warning(x)), "")
            summary = errors[0] if errors else (provider_warnings[0] if provider_warnings else "")
            if not summary and enabled_expected and missing_config:
                names = ", ".join(str(enabled_expected[x].get("display_name") or x) for x in missing_config[:2])
                summary = f"SABnzbd does not have the NewzDeck provider configuration loaded ({names})."
            elif not summary and enabled_expected and missing_runtime:
                names = ", ".join(str(enabled_expected[x].get("display_name") or x) for x in missing_runtime[:2])
                summary = f"SABnzbd has no runtime NNTP worker loaded for {names}."
            elif not summary and not enabled_expected:
                summary = "No enabled NewzDeck provider is configured for downloads."

            result = {
                "available": True,
                "active_connections": active_connections,
                "capacity": reported_capacity or sum(int(x.get("connections") or 0) for x in enabled_expected.values()),
                "servers": servers,
                "errors": errors,
                "warnings": current_warning_text,
                "raw_warnings": warning_text,
                "provider_warnings": provider_warnings,
                "engine_warnings": engine_warnings,
                "engine_notices": engine_notices,
                "resolved_engine_warnings": resolved_engine_warnings[:10],
                "resolved_engine_warning_count": len(resolved_engine_warnings),
                "disk_error": disk_error,
                "summary": summary,
                "expected_servers": len(enabled_expected),
                "configured_servers": len([x for x in enabled_expected if x in configured]),
                "runtime_servers": len([x for x in enabled_expected if x in matched_names]),
                "runtime_state_known": True,
                "control_degraded": False,
                "control_error": "",
                "missing_config": missing_config,
                "missing_runtime": missing_runtime,
            }
            self._provider_health_success_ts = now
        except Exception as exc:
            # A failed localhost status request does not mean SAB lost its NNTP
            # runtime server. The r2 evidence showed all 52 Easynews connections
            # successfully established while this exact fallback reported 0/1
            # runtime. Preserve recent proven provider state or mark runtime UNKNOWN.
            if (self._is_transient_control_error(exc) and self._provider_health_cache
                    and now - self._provider_health_success_ts <= 15.0
                    and bool(self._provider_health_cache.get("available"))):
                result = dict(self._provider_health_cache)
                result["control_degraded"] = True
                result["control_error"] = str(exc)
                result["runtime_state_known"] = False
            else:
                result = {
                    "available": False,
                    "control_degraded": self._is_transient_control_error(exc),
                    "control_error": str(exc),
                    "runtime_state_known": False,
                    "active_connections": 0,
                    "capacity": sum(int(x.get("connections") or 0) for x in enabled_expected.values()),
                    "servers": [], "errors": [], "warnings": [],
                    "provider_warnings": [], "engine_warnings": [], "engine_notices": [], "resolved_engine_warnings": [], "resolved_engine_warning_count": 0, "disk_error": "",
                    "summary": "SAB status temporarily unavailable" if self._is_transient_control_error(exc) else str(exc),
                    "expected_servers": len(enabled_expected), "configured_servers": len(configured),
                    "runtime_servers": -1, "missing_config": [x for x in enabled_expected if x not in configured],
                    "missing_runtime": [],
                }
        # Keep the latest real connection-test result available to the Downloads
        # UI, but do not automatically promote a one-off diagnostic socket failure
        # into the provider summary. A provider can reset an individual TCP session
        # while SAB is already reconnecting normally; stall recovery decides whether
        # a failed probe is persistent enough to surface as an actual fault.
        if self._provider_probe_cache and now - self._provider_probe_ts < 45.0:
            probe = dict(self._provider_probe_cache)
            result["provider_test"] = probe
            result["provider_test_ok"] = bool(probe.get("ok"))
        self._provider_health_cache = dict(result)
        self._provider_health_ts = now
        return result

    def _test_managed_providers(self, *, force: bool = False) -> dict[str, Any]:
        """Ask SAB to open a real one-off connection using NewzDeck's provider values."""
        now = time.time()
        if not force and self._provider_probe_cache and now - self._provider_probe_ts < 12.0:
            return dict(self._provider_probe_cache)
        results: list[dict[str, Any]] = []
        failures: list[str] = []
        for index, provider in enumerate(self.providers_getter()):
            if not isinstance(provider, dict) or not provider.get("host"):
                continue
            if not self._managed_server_capacity(provider)[0]:
                continue
            label = str(provider.get("name") or provider.get("host") or f"Provider {index + 1}")
            protected = str(provider.get("password_protected") or "")
            password = ""
            if protected:
                try:
                    password = self.secret_unprotect(protected)
                    if not password:
                        raise RuntimeError("saved password decrypted to an empty value")
                except Exception as exc:
                    message = f"{label}: NewzDeck could not decrypt the saved provider password ({exc})"
                    failures.append(message)
                    results.append({"name": label, "ok": False, "message": message})
                    continue
            args = {
                "host": str(provider.get("host") or ""),
                "port": str(_clamp_int(provider.get("port"), 1, 65535, 563)),
                "username": str(provider.get("username") or ""),
                "password": password,
                "connections": "1",
                "ssl": "1" if provider.get("ssl", True) else "0",
                "ssl_verify": "3",
            }
            try:
                payload = self._api("config", name="test_server", timeout=12, **args)
                value = payload.get("value") if isinstance(payload, dict) else None
                if not isinstance(value, dict):
                    value = payload if isinstance(payload, dict) else {}
                ok = bool(value.get("result", value.get("status", False)))
                message = str(value.get("message") or payload.get("error") or ("Connection successful" if ok else "Connection test failed")).strip()
                results.append({"name": label, "ok": ok, "message": message})
                if not ok:
                    failures.append(f"{label}: {message}")
            except Exception as exc:
                message = f"{label}: {exc}"
                failures.append(message)
                results.append({"name": label, "ok": False, "message": str(exc)})

        ok = bool(results) and not failures
        result = {
            "tested": bool(results),
            "ok": ok,
            "results": results,
            "summary": failures[0] if failures else (results[0].get("message", "") if results else "No enabled download provider could be tested."),
        }
        self._provider_probe_cache = dict(result)
        self._provider_probe_ts = now
        return result

    def _restart_private_engine_for_provider_recovery(self) -> bool:
        """Restart SAB once so persisted server config is rebuilt into Downloader workers."""
        if not self._engine_recovery_lock.acquire(blocking=False):
            return False
        try:
            self._event("warning", "Restarting built-in SABnzbd to reload Usenet provider workers")
            try:
                self._api("restart", timeout=3)
            except Exception as exc:
                # The HTTP socket can close while SAB accepts the restart. Log it and
                # still wait for the process to return before deciding it failed.
                self._event("info", f"SAB restart request returned while engine recycled: {exc}")
            deadline = time.monotonic() + 30.0
            saw_down = False
            while time.monotonic() < deadline and not self.shutdown_event.is_set():
                alive = self._ping(timeout=0.45)
                if not alive:
                    saw_down = True
                elif saw_down or time.monotonic() > deadline - 24.0:
                    self._provider_health_ts = 0.0
                    self._provider_probe_ts = 0.0
                    self._last_sync_signature = ""
                    self._sync_configuration(force=True)
                    if not bool(self.state.get("paused")):
                        try:
                            self._api("resume", timeout=3)
                        except Exception:
                            pass
                    self._event("info", "Built-in SABnzbd restarted and provider configuration reloaded")
                    return True
                time.sleep(0.5)
            self._event("warning", "Built-in SABnzbd did not return after provider recovery restart")
            return False
        finally:
            self._engine_recovery_lock.release()

    def _unblock_managed_servers(self, health: dict[str, Any] | None = None, *, force: bool = False) -> int:
        """Clear SAB's temporary server block after NewzDeck reapplies valid settings."""
        health = health or self._provider_health(force=True)
        now = time.time()
        unblocked = 0
        for server in health.get("servers") or []:
            if not isinstance(server, dict) or not server.get("enabled"):
                continue
            name = str(server.get("name") or "")
            error = str(server.get("error") or "").strip()
            if not name or not error:
                continue
            if not force and now < float(self._provider_unblock_after.get(name, 0.0) or 0.0):
                continue
            self._provider_unblock_after[name] = now + 20.0
            try:
                self._api("status", name="unblock_server", value=name, timeout=3)
                unblocked += 1
                self._event("info", "Requested SAB provider unblock", server=name, error=error)
            except Exception as exc:
                self._event("warning", f"Could not unblock SAB provider {name}: {exc}")
        if unblocked:
            self._provider_health_ts = 0.0
        return unblocked

    @staticmethod
    def _is_transient_control_error(exc: Exception) -> bool:
        """Return True for short-lived localhost SAB control-channel resets.

        SAB can recycle its HTTP listener while reloading configuration. On Windows
        that often surfaces as WinError 10054 even though the engine is healthy a
        fraction of a second later. These control-plane hiccups must not be presented
        as provider/download failures.
        """
        text = str(exc or "").casefold()
        markers = (
            "winerror 10054", "errno 10054", "forcibly closed", "connection reset",
            "connection aborted", "broken pipe", "remote end closed connection",
            "connection refused", "timed out", "timeout",
        )
        return isinstance(exc, (ConnectionResetError, ConnectionAbortedError, BrokenPipeError, TimeoutError)) or any(x in text for x in markers)

    def _config_api(self, mode: str, *, attempts: int = 3, timeout: float = 4.0, **params: Any) -> dict[str, Any]:
        """Run an idempotent SAB configuration call with bounded reconnect retry.

        A SAB config mutation can recycle its localhost HTTP listener. On Windows
        the request that *successfully applied* the setting can therefore end with
        WinError 10054. Give the listener time to come back before retrying instead
        of immediately stacking more config mutations onto the recycle window.
        """
        last: Exception | None = None
        for attempt in range(max(1, int(attempts))):
            try:
                return self._api(mode, timeout=timeout, **params)
            except Exception as exc:
                last = exc
                if not self._is_transient_control_error(exc) or attempt + 1 >= attempts:
                    raise
                time.sleep(0.35 * (attempt + 1))
                try:
                    self._wait_for_engine(min(3.5, 1.5 + attempt))
                except Exception:
                    pass
        if last is not None:
            raise last
        return {}

    @staticmethod
    def _tag_sab_payload(payload: dict[str, Any], section: str, *, fresh: bool, age: float = 0.0, error: str = "") -> dict[str, Any]:
        """Attach NewzDeck-only freshness metadata without mutating cached SAB data."""
        base = dict(payload or {})
        if isinstance(base.get(section), dict):
            root = dict(base.get(section) or {})
            root["_newzdeck_fresh"] = bool(fresh)
            root["_newzdeck_age_seconds"] = max(0.0, float(age or 0.0))
            root["_newzdeck_control_error"] = str(error or "")[:300]
            base[section] = root
            return base
        base["_newzdeck_fresh"] = bool(fresh)
        base["_newzdeck_age_seconds"] = max(0.0, float(age or 0.0))
        base["_newzdeck_control_error"] = str(error or "")[:300]
        return base

    def _read_api_retry(self, mode: str, *, attempts: int = 6, timeout: float = 4.0,
                        transport_wait_timeout: float | None = None, **params: Any) -> dict[str, Any]:
        """Retry read-only SAB API calls through a serialized localhost transport.

        The r2 anonymized SAB log proved SAB stayed alive and its NNTP downloader was
        healthy while individual NewzDeck HTTP reads saw WinError 10054. Reads are
        idempotent, so absorb several short resets before declaring the control plane
        unavailable.
        """
        last: Exception | None = None
        for attempt in range(max(1, int(attempts))):
            try:
                return self._api(
                    mode, timeout=timeout, transport_wait_timeout=transport_wait_timeout, **params
                )
            except Exception as exc:
                last = exc
                if not self._is_transient_control_error(exc) or attempt + 1 >= attempts:
                    raise
                self._sab_read_resets += 1
                time.sleep(min(0.8, 0.12 * (attempt + 1)))
        if last is not None:
            raise last
        return {}

    def _sync_configuration(self, force: bool = False) -> None:
        # v3.6.30: compute the local desired signature before any SAB heartbeat. The
        # engine loop already calls ensure_running() first, so when configuration is
        # unchanged there is nothing to synchronize and no reason to fingerprint the
        # same healthy listener again. This removes the periodic version-probe churn
        # measured in v3.6.29 without weakening real configuration changes.
        signature = self._provider_signature()
        now = time.time()
        if not force and signature == self._last_sync_signature:
            self._sab_sync_noop_skips += 1
            return
        if not force and now < float(getattr(self, "_config_sync_retry_after", 0.0) or 0.0):
            return
        if not self._runtime_ping():
            return
        self._config_sync_attempts += 1
        settings = self.settings_getter() or {}
        complete = Path(self.download_dir_getter())
        complete.mkdir(parents=True, exist_ok=True)
        self.incomplete_dir.mkdir(parents=True, exist_ok=True)
        sync_errors: list[str] = []

        # Provider configuration is the critical path. Apply it before any optional
        # live misc mutation so a listener recycle cannot strand a fresh SAB
        # generation with no NNTP server loaded.
        desired_names: set[str] = set()
        for index, provider in enumerate(self.providers_getter()):
            if not isinstance(provider, dict) or not provider.get("host"):
                continue
            name = "NewzDeck-" + str(provider.get("id") or index)
            desired_names.add(name)
            enabled, connections = self._managed_server_capacity(provider)
            protected = str(provider.get("password_protected") or "")
            password: str | None = ""
            if protected:
                try:
                    password = self.secret_unprotect(protected)
                    if password == "":
                        raise RuntimeError("saved provider password decrypted to an empty value")
                except Exception as exc:
                    password = None
                    message = f"Could not decrypt provider password for {provider.get('name') or provider.get('host')}: {exc}"
                    sync_errors.append(message)
                    self._event("warning", message)
            role = str(provider.get("role") or "primary").lower()
            role_base = {"primary": 0, "backup": 33, "recovery": 66}.get(role, 0)
            configured_priority = _clamp_int(provider.get("priority"), 1, 99, 10)
            sab_priority = min(99, role_base + min(32, configured_priority))
            recovery_only = role == "recovery" or (not bool(provider.get("use_downloads", True)) and bool(provider.get("use_recovery", True)))
            args: dict[str, Any] = {
                "section": "servers", "name": name,
                "host": str(provider.get("host") or ""),
                "port": str(_clamp_int(provider.get("port"), 1, 65535, 563)),
                "username": str(provider.get("username") or ""),
                "connections": str(connections),
                "ssl": "1" if provider.get("ssl", True) else "0",
                "enable": "1" if enabled else "0",
                "priority": str(sab_priority),
                "optional": "1" if recovery_only else "0",
            }
            if password is not None:
                args["password"] = password
            try:
                self._config_api("set_config", timeout=5, **args)
            except Exception as exc:
                message = f"Could not sync provider {provider.get('name') or provider.get('host')}: {exc}"
                sync_errors.append(message)
                self._event("warning", message)

        # Verify server persistence using the SAB 5.x nested response parser.
        missing: list[str] = []
        try:
            cfg = self._read_api_retry("get_config", section="servers", timeout=4)
            servers = self._config_servers_root(cfg)
            persisted_names: set[str] = set()
            for item in servers:
                name = str(item.get("name") or item.get("servername") or item.get("displayname") or "")
                if name.startswith("NewzDeck-"):
                    persisted_names.add(name)
                    if name not in desired_names:
                        try:
                            self._config_api("del_config", section="servers", keyword=name, timeout=3, attempts=2)
                        except Exception:
                            pass
            expected_enabled = set(self._managed_server_expectations()) & desired_names
            missing = [name for name in expected_enabled if name not in persisted_names]
            if missing:
                message = "SABnzbd did not persist managed provider configuration: " + ", ".join(missing[:3])
                sync_errors.append(message)
                self._event("warning", message)
        except Exception as exc:
            message = f"Could not verify SAB provider configuration: {exc}"
            sync_errors.append(message)
            self._event("warning", message)

        # A process that NewzDeck just launched already received these values in
        # sabnzbd.ini before startup. Do not immediately reapply them through the
        # live API: direct_unpack/pause_on_post_processing can recycle SAB's HTTP
        # listener and were the source of the r1 startup 10054 loop. Live changes
        # later in the session still flow through this block normally.
        bootstrap_misc_ready = bool(getattr(self, "_bootstrap_misc_authoritative", False))
        if bootstrap_misc_ready:
            self._bootstrap_misc_authoritative = False
        else:
            misc = {
                "download_dir": str(self.incomplete_dir),
                "complete_dir": str(complete),
                "direct_unpack": "1" if str(settings.get("direct_unpack_mode", "auto")).lower() != "off" else "0",
                "pause_on_post_processing": "0",
            }
            for keyword, value in misc.items():
                try:
                    self._config_api("set_config", section="misc", keyword=keyword, value=value, timeout=4, attempts=2)
                except Exception as exc:
                    message = f"Could not sync SAB setting {keyword}: {exc}"
                    sync_errors.append(message)
                    self._event("warning", message)
            try:
                self._config_api("set_config", section="acenter", keyword="acenter_enable", value="0", timeout=4, attempts=2)
            except Exception as exc:
                message = f"Could not disable SAB Windows notifications: {exc}"
                sync_errors.append(message)
                self._event("warning", message)

        self._provider_sync_errors = sync_errors[-8:]
        provider_persisted = not missing
        if sync_errors:
            self._config_sync_failures += 1
            self._config_sync_last_error_ts = time.time()
            # Missing provider persistence gets a bounded retry after the listener
            # has had time to settle. Do not enter the old three-second rewrite storm.
            if not provider_persisted:
                self._config_sync_retry_after = time.time() + 15.0
                self._last_sync_signature = ""
            else:
                self._config_sync_retry_after = 0.0
                self._last_sync_signature = signature
            self._config_retry_storms_suppressed += 1
            self._event(
                "warning",
                "SAB configuration reconciliation completed with non-fatal control errors",
                provider_persisted=provider_persisted, errors=sync_errors[-3:],
            )
        else:
            self._config_sync_retry_after = 0.0
            self._last_sync_signature = signature

        self._provider_health_ts = 0.0
        health = self._provider_health(force=True)
        self._unblock_managed_servers(health, force=True)
        if provider_persisted:
            self._event("info", "SABnzbd configuration synchronized", providers=len(desired_names), complete_dir=str(complete),
                        errors=len(sync_errors), active_connections=int(health.get("active_connections", 0) or 0))

    def _presentation_transfer_telemetry(self, *, raw_speed_bps: int, remaining_bytes: int,
                                         queue_active: bool, queue_paused: bool,
                                         live_connections: int) -> dict[str, Any]:
        """Return stable *presentation* speed/connection telemetry.

        SAB's queue API reports instantaneous values. It can briefly publish
        ``kbpersec=0`` and zero live sockets at an article/file boundary even though
        the remaining byte count keeps falling. NewzDeck should preserve that truth
        rather than making the page flash between transferring and blank.
        """
        now = time.time()
        raw_speed = max(0, int(raw_speed_bps or 0))
        remaining = max(0, int(remaining_bytes or 0))
        live = max(0, int(live_connections or 0))

        if queue_active and not queue_paused and remaining > 0:
            self._telemetry_active_until = now + 12.0
        presentation_active = bool(queue_active or (not queue_paused and remaining > 0 and now < self._telemetry_active_until))
        if not presentation_active or queue_paused or remaining <= 0:
            self._telemetry_last_sample_ts = now
            self._telemetry_last_remaining = remaining if remaining > 0 else None
            self._telemetry_smoothed_bps = 0.0
            self._telemetry_last_positive_ts = 0.0
            self._telemetry_active_until = 0.0
            return {"speed_bps": raw_speed, "connections": live, "estimated": False, "progress_bps": 0}

        progress_bps = 0.0
        if self._telemetry_last_sample_ts > 0 and self._telemetry_last_remaining is not None:
            dt = now - self._telemetry_last_sample_ts
            delta = self._telemetry_last_remaining - remaining
            if 0.35 <= dt <= 8.0 and delta > 0:
                candidate = float(delta) / dt
                # Reject impossible/coarse-poll spikes while allowing very fast LAN
                # or multi-gigabit Usenet connections.
                if 16 * 1024 <= candidate <= 2 * 1024 * 1024 * 1024:
                    progress_bps = candidate

        self._telemetry_last_sample_ts = now
        self._telemetry_last_remaining = remaining

        positive_sample = 0.0
        if raw_speed > 0 and progress_bps > 0:
            # SAB's own meter is responsive; byte progress damps one-poll drops/spikes.
            positive_sample = raw_speed * 0.65 + progress_bps * 0.35
        elif raw_speed > 0:
            positive_sample = float(raw_speed)
        elif progress_bps > 0:
            positive_sample = progress_bps

        if positive_sample > 0:
            if self._telemetry_smoothed_bps <= 0:
                self._telemetry_smoothed_bps = positive_sample
            else:
                self._telemetry_smoothed_bps = self._telemetry_smoothed_bps * 0.72 + positive_sample * 0.28
            self._telemetry_last_positive_ts = now
        elif self._telemetry_last_positive_ts and now - self._telemetry_last_positive_ts > 12.0:
            # A real extended idle should eventually show as idle rather than hiding
            # a genuine stall forever.
            self._telemetry_smoothed_bps = 0.0

        display_speed = raw_speed
        estimated = False
        if self._telemetry_smoothed_bps > 0 and (raw_speed > 0 or now - self._telemetry_last_positive_ts <= 12.0):
            display_speed = max(1, int(self._telemetry_smoothed_bps))
            estimated = raw_speed <= 0

        if live > 0:
            self._telemetry_last_live_connections = live
            self._telemetry_last_live_connections_ts = now
            display_connections = live
        elif (self._telemetry_last_live_connections > 0
              and now - self._telemetry_last_live_connections_ts <= 12.0
              and (display_speed > 0 or progress_bps > 0)):
            display_connections = self._telemetry_last_live_connections
        else:
            display_connections = 0

        return {
            "speed_bps": display_speed,
            "connections": display_connections,
            "estimated": estimated,
            "progress_bps": int(progress_bps),
        }

    @staticmethod
    def _transient_provider_reset(message: str) -> bool:
        low = str(message or "").casefold()
        return any(token in low for token in (
            "winerror 10054", "errno 10054", "connection reset", "forcibly closed by the remote host",
            "remote host closed", "connection aborted", "eof occurred in violation of protocol",
        ))

    def _recover_zero_socket_transfer(self, *, queue_active: bool, queue_paused: bool, total_speed: int,
                                      remaining_bytes: int = 0, health: dict[str,Any] | None = None) -> dict[str, Any]:
        """Recover only a *sustained no-progress* SAB stall.

        SAB normally reconnects individual NNTP sockets itself. Short zero-socket
        gaps happen at file/article boundaries and after a provider resets one TCP
        session. v3.5.7/v3.5.8 reacted after only three seconds and even issued SAB's
        global ``disconnect`` API, which could create the stop/start behavior it was
        trying to repair. v3.5.9+ leaves transient reconnects entirely to SAB and only
        intervenes after the queue has made no progress for a meaningful interval.
        """
        now = time.time()
        health = dict(health or self._provider_health_cached_snapshot())
        active_connections = int(health.get("active_connections", 0) or 0)
        remaining = max(0, int(remaining_bytes or 0))

        # Track real progress independently of SAB's instantaneous speed/socket
        # counters. mbleft decreasing is the strongest evidence that the transfer is
        # healthy even if one status poll lands during a reconnect window.
        if self._last_queue_remaining is None:
            self._last_queue_remaining = remaining if remaining > 0 else None
            self._last_queue_progress_ts = now
        elif remaining > 0 and self._last_queue_remaining > 0 and remaining < self._last_queue_remaining:
            self._last_queue_progress_ts = now
            self._last_queue_remaining = remaining
            self._provider_probe_fail_count = 0
            if self._provider_probe_cache and not bool(self._provider_probe_cache.get("ok")):
                self._provider_probe_cache = {}
                self._provider_probe_ts = 0.0
        elif remaining > 0:
            self._last_queue_remaining = remaining

        if not queue_active or queue_paused:
            self._zero_socket_since = 0.0
            self._last_queue_remaining = remaining if remaining > 0 else None
            self._last_queue_progress_ts = now
            health["stalled"] = False
            health["transient_idle"] = False
            return health

        # Any live traffic or socket activity proves SAB is doing useful work. Do
        # not run connection tests, resync the server, or disconnect/restart it.
        if total_speed > 0 or active_connections > 0:
            self._last_queue_progress_ts = now
            self._zero_socket_since = 0.0
            self._provider_probe_fail_count = 0
            if self._provider_probe_cache and not bool(self._provider_probe_cache.get("ok")):
                self._provider_probe_cache = {}
                self._provider_probe_ts = 0.0
            health["stalled"] = False
            health["transient_idle"] = False
            health["zero_socket_seconds"] = 0.0
            health["no_progress_seconds"] = 0.0
            return health

        if self._zero_socket_since <= 0:
            self._zero_socket_since = now
        zero_for = max(0.0, now - self._zero_socket_since)
        no_progress_for = max(0.0, now - self._last_queue_progress_ts)
        health["zero_socket_seconds"] = round(zero_for, 1)
        health["no_progress_seconds"] = round(no_progress_for, 1)

        # Twenty seconds is deliberately much longer than a normal SAB reconnect or
        # file-boundary handoff. During this grace period the UI stays calm and SAB
        # owns its reconnect policy. In particular, do NOT call the global disconnect
        # API and do NOT open an extra test_server connection.
        if no_progress_for < 20.0:
            health["stalled"] = False
            health["transient_idle"] = True
            if (int(health.get("configured_servers", 0) or 0) >= int(health.get("expected_servers", 0) or 0)
                    and not health.get("errors")):
                health["summary"] = ""
            return health

        health["stalled"] = True
        health["transient_idle"] = False

        # Stage 1 (20s): wake/unblock SAB. Only rewrite provider configuration if
        # SAB actually lost the persisted server entry. Reapplying a healthy server
        # configuration during an active transfer can itself recycle worker sockets.
        if now - self._last_stall_repair_ts >= 20.0:
            self._last_stall_repair_ts = now
            self._event("warning", "SAB queue has made no progress; beginning non-disruptive provider recovery",
                        stalled_seconds=round(no_progress_for, 1), provider_error=str(health.get("summary") or ""))
            expected = int(health.get("expected_servers", 0) or 0)
            configured = int(health.get("configured_servers", 0) or 0)
            if expected and configured < expected:
                try:
                    self._sync_configuration(force=True)
                except Exception as exc:
                    self._event("warning", f"Automatic SAB provider resync failed: {exc}")
            try:
                if not bool(self.state.get("paused")):
                    self._api("resume", timeout=3)
            except Exception:
                pass
            health = self._provider_health(force=True)
            self._unblock_managed_servers(health, force=True)
            health = self._provider_health(force=True)
            health["stalled"] = True
            health["zero_socket_seconds"] = round(zero_for, 1)
            health["no_progress_seconds"] = round(no_progress_for, 1)

        # Stage 2 (35s): only now run a real provider login test. A single TCP reset
        # (WinError 10054) is treated as transient because the remote host can close
        # one diagnostic session while SAB is concurrently reconnecting its pool.
        probe: dict[str, Any] | None = None
        if no_progress_for >= 35.0:
            probe = self._test_managed_providers(force=(now - self._provider_probe_ts >= 12.0))
            health["provider_test"] = probe
            health["provider_test_ok"] = bool(probe.get("ok"))
            if probe.get("ok"):
                self._provider_probe_fail_count = 0
            else:
                self._provider_probe_fail_count += 1
                probe_summary = str(probe.get("summary") or "Unknown provider error")
                if self._transient_provider_reset(probe_summary) and self._provider_probe_fail_count < 2 and no_progress_for < 60.0:
                    health["summary"] = "Provider reset a diagnostic connection; SABnzbd is being allowed to reconnect normally."
                    health["provider_test_transient"] = True
                    self._provider_health_cache = dict(health)
                    self._provider_health_ts = time.time()
                    return health
                health["summary"] = "Provider test failed: " + probe_summary
                self._provider_health_cache = dict(health)
                self._provider_health_ts = time.time()
                return health

        # Stage 3 (90s+): do *not* recycle SAB while a real queue item is active.
        # v3.5.9 could still restart the private engine after a long-looking status
        # gap even though the download later proved healthy, which produced the
        # visible 0/0 + "reconnecting" periods. SAB owns socket reconnects; NewzDeck
        # limits itself to wake/unblock/test operations that preserve the process.
        if no_progress_for >= 90.0:
            probe = probe or self._test_managed_providers(force=False)
            if probe.get("ok") and int(health.get("active_connections", 0) or 0) <= 0:
                health["summary"] = "SABnzbd has not reported transfer progress, but the provider test succeeds. The engine is being left intact so completed data is preserved."
                health["non_disruptive_stall"] = True
                self._provider_health_cache = dict(health)
                self._provider_health_ts = time.time()
        return health

    def _engine_loop(self) -> None:
        # Provision asynchronously so NewzDeck UI startup is never blocked by a first-run download.
        while not self.shutdown_event.is_set():
            try:
                # v3.6.50: presentation/sampler-discovered bookkeeping is durable, but the
                # strict cross-process save happens here rather than on /api/downloads.
                if self._deferred_state_persist_event.is_set():
                    self._flush_deferred_state_persist()
                self.ensure_running(blocking=True)
                self._sync_configuration()
                # v3.6.49: refresh expensive provider config/status/warning evidence
                # here, outside the Downloads HTTP request path. Snapshots consume
                # this proven cache and only force new reads during real stall recovery.
                try:
                    self._provider_health(force=False)
                    self._provider_health_background_last_ts=time.time()
                except Exception:
                    pass
                try:
                    self.engine_status()
                    self._engine_status_background_refreshes += 1
                    self._engine_status_background_last_ts = time.time()
                except Exception:
                    self._engine_status_background_failures += 1
                self._quarantine_stale_private_engines()
                if self._resume_intent_event.is_set():
                    self._resume_intent_event.clear()
                    self._refresh_shared_state()
                    provider_fault = str((self._provider_health_cache or {}).get("summary") or "")
                    disk_fault = "disk error" in provider_fault.casefold()
                    if disk_fault:
                        self._engine_fault = provider_fault
                        self._engine_fault_last_ts = time.time()
                        if provider_fault != self._engine_fault_last_logged:
                            self._engine_fault_last_logged = provider_fault
                            self._event(
                                "error",
                                "Private SAB queue is paused by a disk error; automatic Resume suppressed",
                                error=provider_fault,
                            )
                    elif not bool(self.state.get("paused", False)):
                        try:
                            self._api("resume", timeout=3)
                            self._event("info", "Reasserted NewzDeck running queue intent after sustained SAB Pause")
                        except Exception as resume_exc:
                            self._event("warning", f"Could not reassert SAB queue running state: {resume_exc}")
                self._flush_pending_submissions(max_items=3)
                self.sync_event.wait(3.0)
                self.sync_event.clear()
            except Exception as exc:
                message = str(exc)
                self._last_error = message
                if "deferring disruptive engine recovery" not in message:
                    self._event("warning", f"Download engine unavailable: {exc}")
                self.sync_event.wait(3.0)
                self.sync_event.clear()

    def engine_status_cached(self) -> dict[str, Any]:
        """Return presentation engine health without SAB or engine-identity I/O."""
        now = time.time()
        if self._engine_status_cache:
            result = dict(self._engine_status_cache)
            result["cache_age_seconds"] = max(0.0, now - float(self._engine_status_ts or 0.0))
            result["cache_source"] = "background"
            return result
        # Startup-only fallback before the background coordinator has built its
        # first rich status. Use existing in-memory proof; never probe SAB here.
        recent_api = bool(self._last_api_success_ts and now - self._last_api_success_ts <= 5.0)
        ready = recent_api or bool(self._last_ready_ts and now - self._last_ready_ts <= self._engine_probe_grace_seconds)
        progress = dict(self._download_progress)
        return {
            "name": "SABnzbd", "version": self._running_sab_version or SAB_VERSION,
            "target_version": SAB_VERSION, "upgrade_pending": bool(self._running_sab_version and self._running_sab_version != SAB_VERSION),
            "adapter_version": ADAPTER_VERSION, "mode": "built-in", "ready": bool(ready),
            "probe_ready": bool(recent_api), "heartbeat_degraded": bool(ready and not recent_api),
            "heartbeat_gap_seconds": 0.0, "provisioned": False,
            "provisioning": bool(self._provisioning or progress.get("active")),
            "provision_bytes": int(progress.get("bytes", 0) or 0), "provision_total": int(progress.get("total", 0) or 0),
            "last_error": self._last_error, "localhost_only": True, "port": 0, "config_generation": "",
            "official_sha256": SAB_WINDOWS_X64_SHA256, "cache_age_seconds": 0.0, "cache_source": "memory-fallback",
            "legacy_compaction_jobs": int(self._legacy_compaction_jobs),
            "legacy_compaction_segments": int(self._legacy_compaction_segments),
            "legacy_compaction_bytes_before": int(self._legacy_compaction_bytes_before),
            "legacy_compaction_bytes_after": int(self._legacy_compaction_bytes_after),
        }

    def engine_status(self) -> dict[str, Any]:
        exe = self._engine_exe()
        now = time.time()
        if self._engine_status_cache and now - self._engine_status_ts < 2.5:
            return dict(self._engine_status_cache)
        recent_api = bool(self._last_api_success_ts and now - self._last_api_success_ts <= 3.0)
        probe_ready = recent_api or self._runtime_ping(timeout=0.7)
        if probe_ready:
            if not recent_api:
                self._last_api_success_ts = time.time()
            self._engine_unready_since = 0.0
            ready = True
        else:
            if self._engine_unready_since <= 0:
                self._engine_unready_since = now
            # SAB's localhost API can miss one short probe while it rotates files,
            # writes history, or performs post-processing. Treat that as a degraded
            # heartbeat, not an engine restart. snapshot() will validate the queue
            # API next and fall back to the last coherent snapshot if needed.
            ready = bool(self._last_ready_ts and now - self._last_ready_ts <= self._engine_probe_grace_seconds)
        progress = dict(self._download_progress)
        try:
            ident = self._load_engine_identity()
            port = int(ident.get("port") or 0)
            config_name = Path(str(ident.get("config_file") or self.config_file)).parent.name
        except Exception:
            port = 0
            config_name = ""
        result = {
            "name": "SABnzbd",
            "version": self._running_sab_version or SAB_VERSION,
            "target_version": SAB_VERSION,
            "upgrade_pending": bool(self._running_sab_version and self._running_sab_version != SAB_VERSION),
            "adapter_version": ADAPTER_VERSION,
            "mode": "built-in",
            "ready": ready,
            "probe_ready": probe_ready,
            "heartbeat_degraded": bool(ready and not probe_ready),
            "heartbeat_gap_seconds": max(0.0, now - self._engine_unready_since) if self._engine_unready_since > 0 else 0.0,
            "provisioned": bool(exe),
            "provisioning": bool(self._provisioning or progress.get("active")),
            "provision_bytes": int(progress.get("bytes", 0) or 0),
            "provision_total": int(progress.get("total", 0) or 0),
            "last_error": self._last_error,
            "localhost_only": True,
            "port": port,
            "config_generation": config_name,
            "official_sha256": SAB_WINDOWS_X64_SHA256,
            "version_upgrade_attempts": int(self._sab_version_upgrade_attempts),
            "version_upgrade_successes": int(self._sab_version_upgrade_successes),
            "version_upgrade_deferred": int(self._sab_version_upgrade_deferred),
            "version_upgrade_last_from": str(self._sab_version_upgrade_last_from or ""),
            "storage_cleanup_last_ts": float(self._runtime_storage_cleanup_last_ts or 0.0),
            "storage_cleanup_admin_dirs_removed": int(self._runtime_storage_admin_dirs_removed),
            "storage_cleanup_files_removed": int(self._runtime_storage_files_removed),
            "storage_cleanup_bytes_removed": int(self._runtime_storage_bytes_removed),
            "storage_cleanup_summary": str(self._runtime_storage_last_summary or ""),
            "legacy_compaction_jobs": int(self._legacy_compaction_jobs),
            "legacy_compaction_segments": int(self._legacy_compaction_segments),
            "legacy_compaction_bytes_before": int(self._legacy_compaction_bytes_before),
            "legacy_compaction_bytes_after": int(self._legacy_compaction_bytes_after),
        }
        self._engine_status_cache = dict(result)
        self._engine_status_ts = now
        return result

    def _tracked(self) -> dict[str, dict[str, Any]]:
        jobs = self.state.get("jobs")
        if not isinstance(jobs, dict):
            jobs = {}
            self.state["jobs"] = jobs
        return jobs

    @staticmethod
    def _terminal_status_from_meta(meta:dict[str,Any]) -> str:
        status=str(meta.get("terminal_status") or "").casefold()
        if status in {"completed","failed","cancelled"}: return status
        if bool(meta.get("imported")) or _num(meta.get("completed_ts"),0)>0: return "completed"
        if str(meta.get("import_status") or "").casefold()=="failed" and _num(meta.get("completed_ts"),0)>0: return "completed"
        return ""

    def _terminal_summary_from_meta(self, nzo_id:str, meta:dict[str,Any]) -> dict[str,Any] | None:
        status=self._terminal_status_from_meta(meta)
        if not status: return None
        repair=meta.get("repair_telemetry") if isinstance(meta.get("repair_telemetry"),dict) else {}
        import_status=str(meta.get("import_status") or "")
        post_status=str(meta.get("post_status") or "")
        if not post_status:
            if import_status.casefold()=="failed": post_status="failed"
            elif import_status.casefold() in {"queued","waiting","importing"}: post_status="importing"
            elif status=="completed": post_status="completed"
        expected=max(0,int(meta.get("expected_bytes") or 0))
        completed=float(_num(meta.get("completed_ts"),0) or _num(meta.get("_updated_ts"),0) or _num(meta.get("created_ts"),0))
        automation_context=dict(meta.get("automation_context") or {})
        automation_label,automation_release_title,automation_destination=_automation_identity(automation_context)
        source_filename=str(meta.get("source_name") or meta.get("name") or "")
        stage_log=[str(x)[:400] for x in list(repair.get("sab_stage_log") or [])[-40:] if str(x).strip()]
        row={
            "id":str(nzo_id),"identity":str(nzo_id),"collection_id":str(nzo_id),
            "collection_name":str(meta.get("name") or "NZB package"),"filename":str(meta.get("name") or "NZB package"),
            "status":status,"expected_bytes":expected,"downloaded_bytes":expected if status=="completed" else max(0,int(meta.get("downloaded_bytes") or 0)),
            "actual_size":max(expected,int(meta.get("actual_size") or 0)),"created_ts":float(_num(meta.get("created_ts"),0)),
            "completed_ts":completed,"started_ts":float(_num(meta.get("started_ts"),0)),"speed_bps":0,"eta_seconds":0,"connections_used":0,
            "post_status":post_status,"post_progress":100 if post_status in {"completed","not_needed"} else int(meta.get("import_progress") or 0),
            "post_message":str(meta.get("import_message") or meta.get("failure_reason") or "")[:600],
            "import_status":import_status,"import_progress":int(meta.get("import_progress") or 0),"imported":bool(meta.get("imported")),
            # Keep only the human-readable Automation identity required by compact
            # history rows. Full target metadata remains operational state only.
            "automation_source":str(automation_context.get("source") or ""),
            "automation_label":automation_label,"automation_release_title":automation_release_title,
            "automation_destination":automation_destination,
            "display_name":automation_label or str(meta.get("name") or "NZB package"),
            "source_filename":source_filename,
            "priority":str(meta.get("priority") or "normal"),
            "source":"nzb","provider_name":"SABnzbd engine","provider_id":str(meta.get("provider_id") or ""),
            "path":str(meta.get("import_destination") or meta.get("resolved_output") or meta.get("output_hint") or ""),
            "error":str(meta.get("failure_reason") or (meta.get("import_message") if import_status.casefold()=="failed" else "") or repair.get("sab_fail_message") or "")[:600],
            "release_failure_recorded":bool(meta.get("failure_feedback_recorded")),
            "release_failure_reason":str(meta.get("failure_reason") or "")[:600],
            "repair_outcome":str(repair.get("repair_outcome") or "not_observed"),"repair_summary":str(repair.get("repair_summary") or "")[:600],
            "failure_class":str(meta.get("import_failure_class") or repair.get("failure_class") or ""),"integrity_hold_fingerprint":str(meta.get("integrity_hold_fingerprint") or ""),
            "target_integrity_hold":bool(meta.get("target_integrity_hold")),"integrity_hold_distinct_releases":int(meta.get("integrity_hold_distinct_releases") or 0),"verification_observed":bool(repair.get("verification_observed")),
            "repair_attempted":bool(repair.get("repair_attempted")),"par2_fetch_observed":bool(repair.get("par2_fetch_observed")),
            "sab_fail_message":str(repair.get("sab_fail_message") or "")[:600],"sab_stage_log":stage_log,
            "postproc_seconds":int(repair.get("postproc_seconds") or 0),"recovery_blocks_reported":bool(repair.get("recovery_blocks_reported")),
            "details_loaded":False,"terminal_history_source":"newzdeck","_updated_ts":float(_num(meta.get("_updated_ts"),completed)),
        }
        return row

    def _normalize_legacy_integrity_hold_row(self, row:dict[str,Any]) -> tuple[dict[str,Any],bool]:
        """Classify only unmistakable historical duplicate-content Smart Import holds.

        Historical evidence and current Automation policy are intentionally separate:
        this migration changes the compact terminal row only. It does not reconstruct
        an active target hold, blacklist, fingerprint, or retry state that is not
        already present in the historical record.
        """
        if not isinstance(row,dict) or str(row.get('failure_class') or '').strip():
            return row,False
        evidence=' | '.join(str(row.get(k) or '') for k in ('post_message','error','release_failure_reason')).casefold()
        legacy=(
            'smart import' in evidence
            and 'held for review' in evidence
            and ('byte-identical' in evidence or 'byte identical' in evidence)
        )
        if not legacy:
            return row,False
        out=dict(row)
        out['failure_class']='import_integrity_hold'
        out['historical_integrity_hold_normalized']=True
        out['historical_integrity_hold_normalized_ts']=time.time()
        self._terminal_history_integrity_holds_normalized+=1
        self._terminal_history_integrity_hold_normalization_last_ts=time.time()
        return out,True

    @staticmethod
    def _terminal_history_scope_for_row(row:dict[str,Any]) -> str:
        status=str(row.get("status") or "").casefold(); post=str(row.get("post_status") or "").casefold()
        # Transfer completion is not Smart Import completion. A record with
        # pending/blocked post-processing belongs to the live Post-processing
        # view, not a clearable Completed history page. Keep it durably recorded.
        if status=="completed" and post in {"", "completed", "not_needed", "disabled"}:
            return "completed"
        if status in {"failed","cancelled"} or post in {"failed","needs_attention","needs_tool","blocked","cancelled"}:
            return "failed"
        return ""

    def _rebuild_terminal_history_indexes_locked(self) -> None:
        rows=self._terminal_history.get("rows") if isinstance(self._terminal_history,dict) else {}
        if not isinstance(rows,dict): rows={}
        completed=[]; failed=[]; counts={"completed":0,"failed":0,"cancelled":0}; transfer_counts={"completed":0,"failed":0,"cancelled":0}; resolved_warning_keys:set[str]=set()
        # rows are already stored newest-first; preserve that durable order.
        for raw_id,row in rows.items():
            if not isinstance(row,dict): continue
            nzo_id=str(raw_id or row.get("id") or "").strip()
            if not nzo_id: continue
            status=str(row.get("status") or "").casefold()
            if status in transfer_counts: transfer_counts[status]+=1
            scope=self._terminal_history_scope_for_row(row)
            if scope=="completed":
                completed.append(nzo_id); counts["completed"]+=1
                # A Completed terminal row is authoritative proof that an older SAB
                # warning naming this exact release is no longer current. Build exact
                # identifiers once with the history index rather than scanning rows
                # on each provider-health request.
                if status=="completed" and str(row.get("post_status") or "").casefold() not in {"failed","needs_attention","needs_tool","blocked","cancelled"}:
                    for raw_key in (row.get("collection_name"),row.get("filename"),row.get("automation_release_title")):
                        key=str(raw_key or "").strip().casefold()
                        if len(key)>=8: resolved_warning_keys.add(key)
            elif scope=="failed":
                failed.append(nzo_id)
                if status=="cancelled": counts["cancelled"]+=1
                else: counts["failed"]+=1
        self._terminal_history_index={"completed":completed,"failed":failed}
        self._terminal_status_counts=counts
        self._terminal_transfer_status_counts=transfer_counts
        self._terminal_resolved_warning_keys=resolved_warning_keys
        self._terminal_history_index_rebuilds+=1

    def _write_terminal_history(self) -> None:
        with self._terminal_history_lock:
            payload={"version":TERMINAL_HISTORY_VERSION,"updated_ts":time.time(),"rows":dict(self._terminal_history.get("rows") or {})}
            _atomic_json_write(self.terminal_history_file,payload)
            self._terminal_history=payload
            self._terminal_history_needs_normalization=False
            self._rebuild_terminal_history_indexes_locked()
            self._terminal_history_writes+=1
            self._terminal_history_last_write_ts=float(payload["updated_ts"])

    def _sync_terminal_history_from_state(self, *, persist:bool=True) -> int:
        """Merge terminal operational rows without rescanning unchanged durable history.

        The completion monitor calls this frequently. v3.6.54 still copied, sorted
        and rebuilt the full terminal index on every no-op pass. v3.6.55 compares
        only currently tracked operational jobs first and returns immediately when
        neither row updates nor one-time history maintenance is required.
        """
        self._terminal_history_sync_runs+=1
        with self.lock:
            tracked={str(k):dict(v) for k,v in self._tracked().items() if isinstance(v,dict)}

        changed=0
        with self._terminal_history_lock:
            current_rows=self._terminal_history.get("rows") if isinstance(self._terminal_history,dict) else {}
            if not isinstance(current_rows,dict):
                current_rows={}
            updates={}
            for nzo_id,meta in tracked.items():
                summary=self._terminal_summary_from_meta(nzo_id,meta)
                if summary is None: continue
                previous=current_rows.get(nzo_id)
                if previous!=summary:
                    if previous is None: self._terminal_history_bootstrap_rows+=1
                    updates[nzo_id]=summary

            needs_maintenance=bool(
                self._terminal_history_needs_normalization
                or int(_num((self._terminal_history or {}).get("version"),0))!=TERMINAL_HISTORY_VERSION
                or len(current_rows)>TERMINAL_HISTORY_MAX_ROWS
            )
            if not updates and not needs_maintenance:
                self._terminal_history_sync_noops+=1
                return 0

            rows=dict(current_rows)
            rows.update(updates)
            changed+=len(updates)
            if self._terminal_history_needs_normalization:
                # This flag also means the normalized form is not yet proven durable.
                # Count maintenance as pending work even if a prior failed write already
                # normalized the in-memory rows, so the next persistent sync retries it.
                changed+=1
            if int(_num((self._terminal_history or {}).get("version"),0))!=TERMINAL_HISTORY_VERSION:
                changed+=1

            ordered=sorted(rows.items(),key=lambda kv:(float(_num((kv[1] or {}).get("completed_ts"),0)),float(_num((kv[1] or {}).get("created_ts"),0)),kv[0]),reverse=True)
            if len(ordered)>TERMINAL_HISTORY_MAX_ROWS:
                self._terminal_history_pruned_rows+=len(ordered)-TERMINAL_HISTORY_MAX_ROWS
                ordered=ordered[:TERMINAL_HISTORY_MAX_ROWS]; changed+=1

            if self._terminal_history_needs_normalization:
                normalized=[]
                for nzo_id,row in ordered:
                    if isinstance(row,dict) and "automation_context" in row:
                        row=dict(row); ctx=dict(row.pop("automation_context",{}) or {})
                        label,release,destination=_automation_identity(ctx)
                        row.setdefault("automation_source",str(ctx.get("source") or ""))
                        row.setdefault("automation_label",label); row.setdefault("automation_release_title",release)
                        row.setdefault("automation_destination",destination)
                        row.setdefault("display_name",label or str(row.get("collection_name") or row.get("filename") or "NZB package"))
                        row.setdefault("source_filename",str(row.get("filename") or "")); changed+=1
                    if isinstance(row,dict):
                        row,hold_changed=self._normalize_legacy_integrity_hold_row(row)
                        if hold_changed: changed+=1
                    normalized.append((nzo_id,row))
                ordered=normalized

            self._terminal_history={"version":TERMINAL_HISTORY_VERSION,"rows":dict(ordered)}

        # Keep a pending normalization flag set until a persistent write actually
        # succeeds. If the atomic write raises, a later sync must retry instead of
        # silently treating the in-memory v2 normalization as durable.
        self._terminal_history_sync_changed_rows+=max(0,int(changed))
        if changed and persist:
            self._write_terminal_history()
        elif changed:
            with self._terminal_history_lock:
                self._rebuild_terminal_history_indexes_locked()
        return changed

    def _remove_terminal_history_ids(self, ids:list[str]) -> int:
        removed=0
        with self._terminal_history_lock:
            rows=dict(self._terminal_history.get("rows") or {})
            for raw_id in ids:
                if rows.pop(str(raw_id),None) is not None: removed+=1
            if removed:
                self._terminal_history={"version":TERMINAL_HISTORY_VERSION,"rows":rows}
        if removed:
            # _write_terminal_history owns the single rebuild for this mutation.
            self._write_terminal_history()
        self._publish_presentation_index()
        return removed

    def _terminal_history_snapshot(self) -> dict[str,dict[str,Any]]:
        # Diagnostics/compatibility path only. Page rendering uses the cached index.
        with self._terminal_history_lock:
            return {str(k):dict(v) for k,v in (self._terminal_history.get("rows") or {}).items() if isinstance(v,dict)}

    def _terminal_history_row(self,nzo_id:str) -> dict[str,Any] | None:
        with self._terminal_history_lock:
            row=(self._terminal_history.get("rows") or {}).get(str(nzo_id))
            return dict(row) if isinstance(row,dict) else None

    def _terminal_counts(self) -> dict[str,int]:
        with self._terminal_history_lock:
            return dict(self._terminal_status_counts)

    def _terminal_transfer_counts(self) -> dict[str,int]:
        with self._terminal_history_lock:
            return dict(self._terminal_transfer_status_counts)

    def _terminal_history_retention_snapshot(self) -> tuple[set[str],bool,tuple[float,float,str]]:
        with self._terminal_history_lock:
            rows=self._terminal_history.get("rows") or {}
            ids={str(x) for x in rows.keys()}
            full=len(rows)>=TERMINAL_HISTORY_MAX_ROWS
            oldest=(0.0,0.0,"")
            if rows:
                last_id,last_row=next(reversed(rows.items()))
                if isinstance(last_row,dict):
                    oldest=(float(_num(last_row.get("completed_ts"),0)),float(_num(last_row.get("created_ts"),0)),str(last_id))
            return ids,full,oldest

    def _terminal_history_ids_snapshot(self) -> set[str]:
        return self._terminal_history_retention_snapshot()[0]

    @staticmethod
    def _job_is_retirable_from_operational_ledger(meta:dict[str,Any]) -> bool:
        # Failed/cancelled/import-needs-attention rows remain actionable (Retry,
        # Retry Import, feedback), so only fully finalized Completed work can leave
        # the cross-runtime operational ledger.
        if SabDownloadManager._terminal_status_from_meta(meta)!="completed": return False
        post=str(meta.get("post_status") or "").casefold()
        import_status=str(meta.get("import_status") or "").casefold()
        actionable={"queued","waiting","verifying","repairing","extracting","importing","needs_password","needs_tool","needs_attention","blocked","failed","cancelled"}
        if post in actionable or import_status in actionable: return False
        if bool(meta.get("cleanup_pending")): return False
        if bool(meta.get("browser_flat_images")) and not bool(meta.get("browser_flattened")): return False
        if bool(meta.get("flat_output_requested")) and not bool(meta.get("flat_output_done")): return False
        context=meta.get("automation_context") if isinstance(meta.get("automation_context"),dict) else {}
        if _is_smart_import_context(context) and not (bool(meta.get("imported")) or import_status=="completed"):
            return False
        return True

    @staticmethod
    def _terminal_meta_order_key(nzo_id:str,meta:dict[str,Any]) -> tuple[float,float,str]:
        completed=float(_num(meta.get("completed_ts"),0) or _num(meta.get("_updated_ts"),0) or _num(meta.get("created_ts"),0))
        created=float(_num(meta.get("created_ts"),0))
        return completed,created,str(nzo_id)

    def _retirable_terminal_ids_locked(self,state:dict[str,Any]) -> list[str]:
        jobs=state.get("jobs") if isinstance(state,dict) else None
        if not isinstance(jobs,dict) or not jobs: return []
        durable_ids,history_full,oldest=self._terminal_history_retention_snapshot()
        retired=[]
        for raw_id,meta in jobs.items():
            nzo_id=str(raw_id)
            if not isinstance(meta,dict) or not self._job_is_retirable_from_operational_ledger(meta):
                continue
            # A finalized row is safe to retire when its durable summary exists. If
            # history is already at the 5,000-row retention cap, older finalized
            # rows are intentionally expired and must not linger in jobs.json merely
            # because their terminal summary fell beyond that bounded window.
            if nzo_id in durable_ids or (history_full and self._terminal_meta_order_key(nzo_id,meta)<=oldest):
                retired.append(nzo_id)
        return retired

    def _has_retirable_terminal_jobs_locked(self,state:dict[str,Any]) -> bool:
        return bool(self._retirable_terminal_ids_locked(state))

    def _retire_finalized_terminal_jobs_locked(self,state:dict[str,Any]) -> int:
        jobs=state.get("jobs") if isinstance(state,dict) else None
        if not isinstance(jobs,dict) or not jobs: return 0
        retired=self._retirable_terminal_ids_locked(state)
        for nzo_id in retired: jobs.pop(nzo_id,None)
        if retired:
            self._tracked_terminal_retired_jobs+=len(retired)
            self._tracked_terminal_retired_last_ts=time.time()
        return len(retired)

    def _build_presentation_index_value_locked(self) -> dict[str,Any]:
        active={}
        for nzo_id,meta in self._tracked().items():
            if not isinstance(meta,dict): continue
            status=self._terminal_status_from_meta(meta)
            post=str(meta.get("post_status") or meta.get("import_status") or "").casefold()
            if status and post not in {"queued","waiting","verifying","repairing","extracting","importing","needs_password","needs_tool","needs_attention","blocked","failed"}:
                continue
            active[str(nzo_id)]=dict(meta)
        return {
            "active_jobs":active,"terminal_counts":self._terminal_counts(),
            "removed_job_reasons":{str(k):str(v or "") for k,v in (self.state.get("removed_job_reasons") or {}).items()},
            "paused":bool(self.state.get("paused",False)),"tracked_total":len(self._tracked()),"updated_ts":time.time(),
        }

    def _publish_presentation_index_locked(self) -> None:
        self._presentation_index=self._build_presentation_index_value_locked()
        self._presentation_index_publishes+=1
        self._presentation_index_last_ts=time.time()

    def _publish_presentation_index(self) -> None:
        with self.lock: self._publish_presentation_index_locked()

    def _presentation_index_snapshot(self) -> dict[str,Any]:
        current=self._presentation_index or {}
        return {
            "active_jobs":dict(current.get("active_jobs") or {}),"terminal_counts":dict(current.get("terminal_counts") or {}),
            "removed_job_reasons":dict(current.get("removed_job_reasons") or {}),"paused":bool(current.get("paused",False)),
            "tracked_total":int(current.get("tracked_total") or 0),"updated_ts":float(current.get("updated_ts") or 0.0),
        }

    @staticmethod
    def _compact_terminal_page_row(row:dict[str,Any]) -> dict[str,Any]:
        # Stage-by-stage repair history is useful only after Details is expanded.
        # Keep it durable but out of routine Completed/Failed transport.
        compact=dict(row)
        compact.pop("automation_context",None)
        compact.pop("sab_stage_log",None)
        compact["details_loaded"]=False
        return compact

    def _terminal_history_page(self, mode:str, *, limit:int, offset:int) -> tuple[list[dict[str,Any]],int,list[str]]:
        mode="failed" if str(mode or "completed").casefold()=="failed" else "completed"
        start=max(0,int(offset or 0)); size=max(1,min(500,int(limit or 50)))
        with self._terminal_history_lock:
            ids=self._terminal_history_index.get(mode) or []
            total=len(ids)
            page_ids=ids[start:start+size]
            rows=self._terminal_history.get("rows") or {}
            page=[self._compact_terminal_page_row(rows[nzo_id]) for nzo_id in page_ids if isinstance(rows.get(nzo_id),dict)]
            # Only Failed needs a stable all-ID copy for Remove all failed. Completed
            # slices the cached index directly and never copies the 5,000-ID vector.
            matching_ids=list(ids) if mode=="failed" else []
        self._terminal_page_reads+=1; self._terminal_page_rows_projected+=len(page)
        return page,total,matching_ids

    def _terminal_detail_job(self, nzo_id:str) -> dict[str,Any] | None:
        nzo_id=str(nzo_id or "").strip()
        if not nzo_id: return None
        with self.lock:
            meta=self._tracked().get(nzo_id)
            meta=dict(meta) if isinstance(meta,dict) else None
        if meta is None:
            row=self._terminal_history_row(nzo_id)
            return dict(row,details_loaded=True) if isinstance(row,dict) else None
        slot=None
        with self._queue_sample_lock:
            pair=self._queue_sample_pair
            if pair is not None:
                _qr,qs=self._queue_slots(pair[0]); _hr,hs=self._history_slots(pair[1])
                slot=next((x for x in hs+qs if str(x.get("nzo_id") or x.get("id") or "")==nzo_id),None)
        job=self._job_from_slot(nzo_id,meta,slot,history=True) if isinstance(slot,dict) else self._offline_job_from_meta(nzo_id,meta,time.time())
        job=dict(job); job["details_loaded"]=True; job["terminal_history_source"]="newzdeck"
        return job

    def _queue_snapshot_state_patch(self, nzo_id:str, action:str) -> None:
        self._snapshot_state_patch_queue.put((str(nzo_id),str(action)))
        self.sync_event.set()

    def _drain_snapshot_state_patches(self) -> int:
        patches=[]
        while True:
            try: patches.append(self._snapshot_state_patch_queue.get_nowait())
            except queue.Empty: break
        if not patches: return 0
        changed=0
        with self.lock:
            tracked=self._tracked()
            for nzo_id,action in patches:
                meta=tracked.get(nzo_id)
                if not isinstance(meta,dict): continue
                if action=="restore_ownership" and meta.get("ownership_released_ts"):
                    meta.pop("ownership_released_ts",None); meta.pop("ownership_released_reason",None); self._touch_job_locked(meta); changed+=1
                elif action=="release_ownership" and not meta.get("ownership_released_ts"):
                    meta["ownership_released_ts"]=time.time(); meta["ownership_released_reason"]="SAB no longer exposes this tracked non-terminal job"; self._touch_job_locked(meta); changed+=1
        if changed: self._save_state()
        return changed

    def _track_add(self, nzo_id: str, *, name: str, source_name: str, provider_id: str,
                   expected_bytes: int, file_count: int, automation_context: dict[str, Any] | None,
                   priority: str = "normal", browser_flat_images: bool = False,
                   browser_flat_filenames: list[str] | None = None, browser_flat_staging_name: str = "",
                   browser_group: str = "", flat_output_requested: bool = False) -> None:
        self._refresh_shared_state()
        with self.lock:
            tracked = self._tracked()
            tracked[nzo_id] = {
                "id": nzo_id,
                "name": _safe_name(name),
                "source_name": source_name,
                "provider_id": provider_id,
                "expected_bytes": max(0, int(expected_bytes)),
                "file_count": max(1, int(file_count or 1)),
                "automation_context": dict(automation_context or {}),
                "priority": priority if priority in {"high", "normal", "low"} else "normal",
                "created_ts": time.time(),
                "import_status": "",
                "import_message": "",
                "import_progress": 0,
                "imported": False,
                # Expected SAB completed-output location.  SAB can occasionally
                # report an empty/stale history ``storage`` field for direct-media
                # jobs, so keep NewzDeck's own deterministic hint as a second
                # source of truth for Smart Import.
                "output_hint": str(self.download_dir_getter() if browser_flat_images else self.download_dir_getter() / _safe_name(name)),
                "browser_flat_images": bool(browser_flat_images),
                "browser_flat_filenames": [Path(str(x)).name for x in (browser_flat_filenames or []) if Path(str(x)).name],
                "browser_flat_staging_name": _safe_name(browser_flat_staging_name, "") if browser_flat_staging_name else "",
                "browser_flattened": False,
                "flat_output_requested": bool(flat_output_requested and not browser_flat_images),
                "flat_output_done": False, "flat_output_plan": {},
                "post_status": "waiting" if flat_output_requested and not browser_flat_images else "",
                "browser_group": str(browser_group or ""),
                "filename_recovery_source": "",
                "filename_recovery_exact": False,
                "filename_recovery_hint": "",
                "filename_recovery_hint_source": "",
                "_updated_ts": time.time(),
            }
            self.state.setdefault("removed_jobs", {}).pop(str(nzo_id), None)
            self._save_state()

    @staticmethod
    def _browser_flat_destination(root: Path, filename: str, reserved: set[str]) -> Path:
        """Return a collision-safe file path directly under *root*."""
        base = Path(str(filename or "download.bin")).name or "download.bin"
        candidate = root / base
        stem, suffix = candidate.stem, candidate.suffix
        index = 2
        while candidate.exists() or str(candidate).casefold() in reserved:
            candidate = root / f"{stem} ({index}){suffix}"
            index += 1
        reserved.add(str(candidate).casefold())
        return candidate

    @staticmethod
    def _browser_final_loose_name(actual: str, expected: list[str], staging_name: str) -> str:
        """Restore a known image/video name only for this exact SAB staging token.

        SAB may use its internal NZB title as the decoded filename if the yEnc
        header does not identify a filename. Only a one-file loose-browser job
        with the exact matching 12-hex staging token and the SAME supported media
        extension may use its own known original name. Never guess across jobs.
        """
        actual_name = Path(str(actual or "").replace("\\", "/")).name
        staging = str(staging_name or "").strip()
        if len(expected) != 1 or not re.fullmatch(r"NewzDeck Loose [0-9a-f]{12}", staging, flags=re.I):
            return actual_name
        if not re.fullmatch(re.escape(staging) + r"(?: \(\d+\))?", Path(actual_name).stem, flags=re.I):
            return actual_name
        proposed = Path(str(expected[0] or "").replace("\\", "/")).name
        proposed = _safe_name(proposed, "")
        if not proposed or _browser_opaque_filename(proposed) or proposed.casefold() in {"file.bin", "download.bin"}:
            return actual_name
        if re.fullmatch(r"NewzDeck Loose [0-9a-f]{12}(?: \(\d+\))?", Path(proposed).stem, flags=re.I):
            return actual_name
        image_exts = {".jpg", ".jpeg", ".jpe", ".jfif", ".png", ".gif", ".webp", ".bmp", ".tif", ".tiff", ".avif", ".heic", ".heif", ".jxl"}
        # v3.7.22: browser_loose already covers BOTH images and videos. The
        # v3.7.17 suffix gate accidentally rejected videos during finalization,
        # allowing SAB's internal "NewzDeck Loose <token>.mkv/mp4" to remain.
        # Reuse the established Automation video extensions; do not broaden this
        # rule to archives, executables, or arbitrary files.
        permitted_media_exts = image_exts | AUTOMATION_MEDIA_EXTS
        if Path(actual_name).suffix.casefold() not in permitted_media_exts:
            return actual_name
        if Path(proposed).suffix.casefold() != Path(actual_name).suffix.casefold():
            return actual_name
        return proposed

    def _flatten_completed_browser_images(self, nzo_id: str, meta: dict[str, Any], slot: dict[str, Any]) -> bool:
        """Finalize direct loose Newsgroups media without per-job output folders.

        The legacy browser_flat_images marker is also set on browser_loose VIDEO
        jobs; changing that persisted field would break existing queued jobs.
        SAB stages the NZB under a unique internal NewzDeck Loose token. For a
        single matching media file, finalization restores the actual browser name.
        NZB imports, Automation and explicitly grouped packages do not use this.
        """
        if not bool(meta.get("browser_flat_images")):
            return False
        root = Path(self.download_dir_getter()).expanduser().resolve()
        root.mkdir(parents=True, exist_ok=True)
        if bool(meta.get("browser_flattened")):
            slot["storage"] = str(root)
            slot["path"] = str(root)
            return True

        expected = [Path(str(x)).name for x in (meta.get("browser_flat_filenames") or []) if Path(str(x)).name]
        if not expected:
            return False
        expected_folded = {x.casefold() for x in expected}
        staging_name = str(meta.get("browser_flat_staging_name") or "").strip()
        raw_storage = str(slot.get("storage") or slot.get("path") or "").strip()

        # Prefer the explicit r2 staging directory. SAB history occasionally reports
        # the complete root itself during the final rename window, so the internal
        # staging identity is the deterministic fallback rather than a guessed image
        # filename directory.
        source_candidates: list[Path] = []
        if staging_name:
            source_candidates.append(root / staging_name)
        if raw_storage:
            source_candidates.append(Path(raw_storage).expanduser())
        legacy_name = _safe_name(str(meta.get("name") or ""), "")
        if legacy_name:
            source_candidates.append(root / legacy_name)

        source: Path | None = None
        seen_paths: set[str] = set()
        for candidate in source_candidates:
            try:
                resolved = candidate.resolve()
                folded = str(resolved).casefold()
                if folded in seen_paths:
                    continue
                seen_paths.add(folded)
                resolved.relative_to(root)
            except (OSError, ValueError):
                continue
            if resolved.exists():
                source = resolved
                break
        if source is None:
            return False

        try:
            source.relative_to(root)
        except ValueError:
            self._event("warning", "Skipped loose-image flatten outside Download Folder", nzo_id=nzo_id, storage=str(source))
            return False

        image_suffixes = {
            ".jpg", ".jpeg", ".jpe", ".jfif", ".png", ".gif", ".webp", ".bmp",
            ".tif", ".tiff", ".avif", ".heic", ".heif", ".jxl",
        }

        # SAB can return a single completed file directly in the root. That is already
        # the desired layout; only normalize NewzDeck's bookkeeping.
        if source.is_file() and source.parent == root:
            if source.name.casefold() not in expected_folded and source.suffix.casefold() not in image_suffixes and not (str(meta.get("browser_group") or "") and len(expected) == 1):
                return False
            preferred = self._browser_final_loose_name(source.name, expected, staging_name)
            if preferred != source.name:
                target = self._browser_flat_destination(root, preferred, set())
                try:
                    source.rename(target)
                    self._event("info", "Restored original loose-media filename", nzo_id=nzo_id, filename=target.name)
                    source = target
                except OSError as exc:
                    self._event("warning", "Could not restore original loose-image filename", nzo_id=nzo_id, error=str(exc))
            moved_names = [source.name]
        else:
            if not source.is_dir():
                return False
            all_files = [x for x in source.rglob("*") if x.is_file()]
            if not all_files:
                return False

            # Exact decoded/header names are preferred. If SAB normalized a decoded
            # image filename, a fresh history storage directory is still job-specific,
            # so image payloads in that directory are safe to flatten as a fallback.
            by_name: dict[str, list[Path]] = {}
            for candidate in all_files:
                by_name.setdefault(candidate.name.casefold(), []).append(candidate)
            selected: list[Path] = []
            remaining: dict[str, int] = {}
            for filename in expected:
                key = filename.casefold()
                remaining[key] = remaining.get(key, 0) + 1
            exact_ok = True
            for key, count in remaining.items():
                matches = by_name.get(key, [])
                if len(matches) < count:
                    exact_ok = False
                    break
                selected.extend(matches[:count])
            if not exact_ok:
                selected = [x for x in all_files if x.suffix.casefold() in image_suffixes]
                if not selected and len(all_files) == len(expected):
                    # Last-resort compatibility for an image format whose extension
                    # NewzDeck does not yet know; this directory came from the fresh
                    # SAB history slot for an explicitly image-only job.
                    selected = list(all_files)
            if not selected:
                return False

            trusted_r2_staging = bool(
                staging_name
                and (staging_name.casefold().startswith("newzdeck images ") or staging_name.casefold().startswith("newzdeck loose "))
                and source.parent == root
                and source.name.casefold() == staging_name.casefold()
            )

            # Stage before deleting/renaming anything. This handles the old r1 shape
            # Download\photo.jpg\photo.jpg and the r2 internal staging directory while
            # preserving collision-safe root naming.
            stage = root / f".newzdeck-flat-{uuid.uuid4().hex}"
            stage.mkdir(parents=False, exist_ok=False)
            staged: list[tuple[Path, Path]] = []
            try:
                for index, candidate in enumerate(selected):
                    temp = stage / f"{index:06d}-{candidate.name}"
                    shutil.move(str(candidate), str(temp))
                    staged.append((candidate, temp))
            except Exception as exc:
                for original, temp in reversed(staged):
                    if not temp.exists() or original.exists():
                        continue
                    try:
                        original.parent.mkdir(parents=True, exist_ok=True)
                        shutil.move(str(temp), str(original))
                    except Exception:
                        pass
                shutil.rmtree(stage, ignore_errors=True)
                self._event("warning", "Could not stage completed loose-image job", nzo_id=nzo_id, error=str(exc))
                return False

            # r2's uniquely named directory is NewzDeck-owned staging for this exact
            # image-only job. Once its payload has been staged, remove it completely so
            # no empty/image-named/engine-residue folder is left behind. Legacy r1 jobs
            # use conservative empty-directory cleanup only.
            try:
                if trusted_r2_staging:
                    shutil.rmtree(source)
                else:
                    dirs = sorted((x for x in source.rglob("*") if x.is_dir()), key=lambda x: len(x.parts), reverse=True)
                    for directory in dirs:
                        try:
                            directory.rmdir()
                        except OSError:
                            pass
                    try:
                        source.rmdir()
                    except OSError:
                        pass
            except OSError as exc:
                # Files are still safely staged; continue to root finalization and let
                # the next completion pass retry directory cleanup if needed.
                self._event("warning", "Loose-image staging directory cleanup deferred", nzo_id=nzo_id, error=str(exc))

            reserved: set[str] = set()
            final_plan: list[tuple[Path, Path, Path]] = []
            for original, temp in staged:
                # Only a single verified synthetic SAB basename can be replaced.
                # All ordinary decoded names and multi-file packages remain intact.
                preferred = self._browser_final_loose_name(original.name, expected, staging_name) if len(staged) == 1 else original.name
                final_plan.append((original, temp, self._browser_flat_destination(root, preferred, reserved)))

            finalized: list[tuple[Path, Path, Path]] = []
            try:
                for original, temp, dest in final_plan:
                    shutil.move(str(temp), str(dest))
                    finalized.append((original, temp, dest))
            except Exception as exc:
                for original, temp, dest in reversed(finalized):
                    if not dest.exists() or original.exists():
                        continue
                    try:
                        original.parent.mkdir(parents=True, exist_ok=True)
                        shutil.move(str(dest), str(original))
                    except Exception:
                        pass
                for original, temp in staged:
                    if not temp.exists() or original.exists():
                        continue
                    try:
                        original.parent.mkdir(parents=True, exist_ok=True)
                        shutil.move(str(temp), str(original))
                    except Exception:
                        pass
                shutil.rmtree(stage, ignore_errors=True)
                self._event("warning", "Could not flatten completed loose-image job", nzo_id=nzo_id, error=str(exc))
                return False
            shutil.rmtree(stage, ignore_errors=True)
            moved_names = [dest.name for _, _, dest in final_plan]

            # If a transient Windows lock prevented deleting the r2 staging folder,
            # don't mark the cleanup final yet. Files are already flat, and the next
            # fresh Completed pass can remove the now-payload-free directory.
            if trusted_r2_staging and source.exists():
                try:
                    shutil.rmtree(source)
                except OSError:
                    return False

        with self.lock:
            live = self._tracked().get(str(nzo_id))
            if isinstance(live, dict):
                live["browser_flattened"] = True
                live["browser_flattened_files"] = list(moved_names)
                live["resolved_output"] = str(root)
                live["output_hint"] = str(root)
                self._touch_job_locked(live)
                meta.update(live)
                self._save_state()
        moved_names = self._browser_name_recovery_after_flatten(nzo_id, meta, root, list(moved_names))
        slot["storage"] = str(root)
        slot["path"] = str(root)
        self._event("info", "Placed completed loose Newsgroups files directly in Download Folder", nzo_id=nzo_id, files=len(moved_names))
        return True

    def _finalize_flat_completed_nzb(self, nzo_id: str, meta: dict[str, Any], slot: dict[str, Any]) -> bool:
        """Serialize a completed NZB's flat finalization across NewzDeck runtimes."""
        lock_name = "flat-output-" + hashlib.sha256(str(nzo_id).encode("utf-8")).hexdigest()[:32] + ".lock"
        claim = self._try_kernel_file_lock(self.admin_dir / lock_name)
        if claim is None:
            return False
        try:
            self._refresh_shared_state()
            with self.lock:
                latest = self._tracked().get(str(nzo_id))
                if not isinstance(latest, dict):
                    return False
                meta = dict(latest)
            return self._finalize_flat_completed_nzb_owned(nzo_id, meta, slot)
        finally:
            self._release_kernel_file_lock(claim)

    def _finalize_flat_completed_nzb_owned(self, nzo_id: str, meta: dict[str, Any], slot: dict[str, Any]) -> bool:
        """Finalize a completed non-Automation NZB into the configured root.

        SAB owns the per-NZB folder until transfer/repair/unpack finishes. The
        setting is sampled when the NZB is submitted, so existing jobs do not
        change layout after a settings edit. No unverified SAB output is moved.
        """
        if not bool(meta.get("flat_output_requested")) or bool(meta.get("flat_output_done")):
            return False
        if bool(meta.get("browser_flat_images")) or _is_smart_import_context(meta.get("automation_context")):
            return False
        root = Path(self.download_dir_getter()).expanduser().resolve()
        raw = str(slot.get("storage") or slot.get("path") or "").strip()
        if not raw:
            return False
        source = Path(raw).expanduser()
        if source.is_symlink() or source.is_junction():
            return False
        try:
            source = source.resolve(strict=False)
        except OSError:
            return False
        # A fresh SAB history slot is required, but never trust a stale pointer
        # into the Download Folder or a different NZB's completed output.
        expected = str(meta.get("output_hint") or "").strip()
        if source.parent != root or not expected or source != Path(expected).expanduser().resolve():
            self._event("warning", "Flat output deferred: SAB folder identity mismatch", nzo_id=nzo_id)
            return False
        plan = dict(meta.get("flat_output_plan") or {})
        def save_plan(updated: dict[str, str]) -> None:
            with self.lock:
                live = self._tracked().get(nzo_id)
                if not isinstance(live, dict):
                    raise RuntimeError("Completed job record is no longer available")
                live["flat_output_plan"] = dict(updated)
                self._touch_job_locked(live)
                self._save_state()
        try:
            finalized = flatten_completed_folder(source, root, plan, save_plan)
        except Exception as exc:
            self._event("warning", "Flat output deferred; completed NZB retained safely", nzo_id=nzo_id, error=str(exc)[:250])
            return False
        with self.lock:
            live = self._tracked().get(nzo_id)
            if isinstance(live, dict):
                live["flat_output_done"] = True
                live["post_status"] = "completed"
                live["flat_output_plan"] = dict(finalized)
                live["flat_output_files"] = sorted(finalized.values())
                live["resolved_output"] = str(root)
                self._touch_job_locked(live)
                meta.update(live)
                self._save_state()
        slot["storage"] = str(root)
        slot["path"] = str(root)
        self._event("info", "Placed completed NZB files directly in Download Folder", nzo_id=nzo_id, files=len(finalized))
        return True

    def _browser_recovery_catalog(self, meta: dict[str, Any]) -> list[dict[str, Any]]:
        provider_id = str(meta.get("provider_id") or "")
        group = str(meta.get("browser_group") or "")
        if not provider_id or not group:
            return []
        key = _browser_recovery_key(provider_id, group)
        with self.lock:
            raw = _json_read(self.browser_name_recovery_file, {"catalogs": {}})
        catalogs = raw.get("catalogs") if isinstance(raw, dict) and isinstance(raw.get("catalogs"), dict) else {}
        entry = catalogs.get(key) if isinstance(catalogs.get(key), dict) else {}
        return [dict(x) for x in (entry.get("descriptors") or []) if isinstance(x, dict)]

    def _store_browser_par2_catalog(self, meta: dict[str, Any], path: Path) -> int:
        descriptors = _browser_par2_descriptors(path)
        provider_id = str(meta.get("provider_id") or "")
        group = str(meta.get("browser_group") or "")
        if not descriptors or not provider_id or not group:
            return 0
        key = _browser_recovery_key(provider_id, group)
        with self.lock:
            raw = _json_read(self.browser_name_recovery_file, {"catalogs": {}})
            catalogs = raw.get("catalogs") if isinstance(raw, dict) and isinstance(raw.get("catalogs"), dict) else {}
            catalogs = dict(catalogs)
            current = catalogs.get(key) if isinstance(catalogs.get(key), dict) else {}
            merged = [dict(x) for x in (current.get("descriptors") or []) if isinstance(x, dict)]
            seen = {(str(x.get("filename") or "").casefold(), int(x.get("size", -1) or -1), str(x.get("md5") or "")) for x in merged}
            for row in descriptors:
                marker = (str(row.get("filename") or "").casefold(), int(row.get("size", -1) or -1), str(row.get("md5") or ""))
                if marker not in seen:
                    seen.add(marker); merged.append(dict(row))
            catalogs[key] = {"provider_id": provider_id, "group": group, "descriptors": merged[:1000], "updated_ts": time.time(), "source": path.name}
            _atomic_json_write(self.browser_name_recovery_file, {"version": 1, "catalogs": catalogs})
        self._event("info", "Loaded PAR2 filename recovery catalog", group=group, descriptors=len(descriptors), source=path.name)
        return len(descriptors)

    def _recover_flat_file_from_catalog(self, meta: dict[str, Any], root: Path, filename: str) -> str:
        current = root / Path(str(filename or "")).name
        if not current.exists() or not current.is_file() or not _browser_opaque_filename(current.name):
            return current.name if current.exists() else filename
        try:
            size = current.stat().st_size
        except OSError:
            return filename
        candidates = [x for x in self._browser_recovery_catalog(meta) if int(x.get("size", -1) or -1) == size and str(x.get("md5") or "")]
        if not candidates:
            return current.name
        try:
            digest = _browser_file_md5(current)
        except OSError:
            return current.name
        exact = [x for x in candidates if str(x.get("md5") or "").casefold() == digest.casefold()]
        names = {_safe_name(str(x.get("filename") or ""), "") for x in exact}
        names.discard("")
        names = {x for x in names if not _browser_opaque_filename(x)}
        if len(names) != 1:
            return current.name
        recovered = next(iter(names))
        reserved = {str(x).casefold() for x in root.iterdir() if x.exists() and x != current}
        target = self._browser_flat_destination(root, recovered, reserved)
        try:
            current.replace(target)
        except OSError:
            return current.name
        meta["filename_recovery_source"] = "PAR2 FileDesc"
        meta["filename_recovery_exact"] = True
        self._event("info", "Recovered exact obfuscated filename from PAR2 metadata", original=current.name, recovered=target.name, group=str(meta.get("browser_group") or ""))
        return target.name

    def _reconcile_browser_group_names(self, current_nzo_id: str, current_meta: dict[str, Any], root: Path) -> None:
        provider_id = str(current_meta.get("provider_id") or "")
        group = str(current_meta.get("browser_group") or "")
        if not provider_id or not group or not self._browser_recovery_catalog(current_meta):
            return
        with self.lock:
            peers = [(str(k), v) for k, v in self._tracked().items() if isinstance(v, dict) and str(v.get("provider_id") or "") == provider_id and str(v.get("browser_group") or "") == group and bool(v.get("browser_flattened"))]
        changed = False
        for nzo_id, peer in peers:
            names = [Path(str(x)).name for x in (peer.get("browser_flattened_files") or []) if Path(str(x)).name]
            if not names:
                continue
            updated = []
            for name in names:
                recovered = self._recover_flat_file_from_catalog(peer, root, name)
                updated.append(recovered)
                if recovered != name:
                    changed = True
            if updated != names:
                with self.lock:
                    live = self._tracked().get(nzo_id)
                    if isinstance(live, dict):
                        live["browser_flattened_files"] = updated
                        live["filename_recovery_source"] = str(peer.get("filename_recovery_source") or "PAR2 FileDesc")
                        live["filename_recovery_exact"] = bool(peer.get("filename_recovery_exact"))
                        live["resolved_output"] = str(root)
                        self._touch_job_locked(live)
        if changed:
            with self.lock:
                self._save_state()
            self._last_snapshot_ts = 0.0

    def _capture_browser_archive_hint(self, meta: dict[str, Any], root: Path, filename: str) -> None:
        path = root / Path(str(filename or "")).name
        if not path.exists() or not path.is_file() or not _browser_opaque_filename(path.name):
            return
        try:
            with path.open("rb") as src:
                head = src.read(16)
        except OSError:
            return
        names: list[str] = []
        source = ""
        if head.startswith((b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")):
            try:
                with zipfile.ZipFile(path, "r") as archive:
                    names = [Path(str(x)).name for x in archive.namelist() if Path(str(x)).name][:100]
                source = "ZIP contents"
            except Exception:
                names = []
        elif head.startswith((b"Rar!\x1a\x07\x00", b"Rar!\x1a\x07\x01\x00")):
            candidates = [
                self.engine_dir / "win" / "unrar" / "x64" / "UnRAR.exe",
                self.engine_dir / "win" / "unrar" / "UnRAR.exe",
                self.engine_dir / "UnRAR.exe",
            ]
            tool = next((x for x in candidates if x.exists()), None)
            if tool is not None:
                try:
                    kwargs: dict[str, Any] = {"capture_output": True, "text": True, "timeout": 8, "cwd": str(root), "errors": "replace"}
                    if os.name == "nt":
                        kwargs["creationflags"] = 0x08000000
                    proc = subprocess.run([str(tool), "lb", "-p-", str(path)], **kwargs)
                    names = [Path(line.strip()).name for line in str(proc.stdout or "").splitlines() if line.strip()][:100]
                    source = "RAR contents"
                except Exception:
                    names = []
        hint = _browser_title_hint(names)
        if not hint:
            return
        meta["filename_recovery_hint"] = hint
        meta["filename_recovery_hint_source"] = source
        self._event("info", "Recovered archive title hint for obfuscated download", hint=hint, source=source, group=str(meta.get("browser_group") or ""))

    def _browser_name_recovery_after_flatten(self, nzo_id: str, meta: dict[str, Any], root: Path, moved_names: list[str]) -> list[str]:
        if not str(meta.get("browser_group") or ""):
            return moved_names
        # A newly completed PAR2 may unlock exact names for payloads downloaded
        # earlier. Catalog first, then reconcile both old and new files.
        for name in list(moved_names):
            path = root / Path(str(name)).name
            try:
                with path.open("rb") as src:
                    is_par2 = src.read(16).startswith(b"PAR2\x00PKT")
            except OSError:
                is_par2 = False
            if is_par2:
                self._store_browser_par2_catalog(meta, path)
        updated = [self._recover_flat_file_from_catalog(meta, root, name) for name in moved_names]
        for name in updated:
            self._capture_browser_archive_hint(meta, root, name)
        if updated != moved_names:
            with self.lock:
                live = self._tracked().get(str(nzo_id))
                if isinstance(live, dict):
                    live["browser_flattened_files"] = updated
                    live["filename_recovery_source"] = str(meta.get("filename_recovery_source") or "PAR2 FileDesc")
                    live["filename_recovery_exact"] = bool(meta.get("filename_recovery_exact"))
                    self._touch_job_locked(live)
                    self._save_state()
            meta["browser_flattened_files"] = updated
        with self.lock:
            live = self._tracked().get(str(nzo_id))
            if isinstance(live, dict):
                if meta.get("filename_recovery_hint"):
                    live["filename_recovery_hint"] = str(meta.get("filename_recovery_hint") or "")
                    live["filename_recovery_hint_source"] = str(meta.get("filename_recovery_hint_source") or "")
                self._touch_job_locked(live)
                self._save_state()
        self._reconcile_browser_group_names(nzo_id, meta, root)
        return updated

    def _priority_value(self, priority: str) -> int:
        return {"high": 1, "normal": 0, "low": -1}.get(str(priority).lower(), 0)

    @staticmethod
    def _sab_slot_name(slot: dict[str, Any]) -> str:
        return str(slot.get("filename") or slot.get("name") or slot.get("nzb_name") or "").strip()

    def _sab_ids_for_name(self, name: str, *, timeout: float = 2.0) -> set[str] | None:
        """Return SAB queue/history IDs matching *name*, or None when SAB cannot be queried.

        This is used only around addlocalfile's ambiguous failure window.  A successful
        before/after comparison lets NewzDeck prove whether SAB accepted an NZB even
        when its localhost HTTP response was reset before urllib received it.
        """
        wanted = _safe_name(name).casefold()
        found: set[str] = set()
        try:
            queue_data = self._api("queue", start=0, limit=200, timeout=timeout)
            history_data = self._api("history", start=0, limit=200, timeout=timeout)
            _, qslots = self._queue_slots(queue_data)
            _, hslots = self._history_slots(history_data)
            for slot in qslots + hslots:
                if _safe_name(self._sab_slot_name(slot)).casefold() != wanted:
                    continue
                nzo_id = str(slot.get("nzo_id") or slot.get("id") or "").strip()
                if nzo_id:
                    found.add(nzo_id)
            return found
        except Exception:
            return None

    def _confirm_new_sab_submission(self, name: str, before: set[str] | None, *, wait_seconds: float = 2.4) -> str:
        if before is None:
            return ""
        deadline = time.time() + max(0.4, float(wait_seconds))
        while time.time() < deadline:
            current = self._sab_ids_for_name(name, timeout=1.2)
            if current is not None:
                added = sorted(current - before)
                if added:
                    return str(added[0])
            time.sleep(0.2)
        return ""

    @staticmethod
    def _friendly_submit_error(exc: Exception) -> str:
        text = str(exc or "").casefold()
        if any(x in text for x in ("winerror 10054", "errno 10054", "forcibly closed", "connection reset", "remote end closed", "connection aborted", "broken pipe")):
            return "The built-in download engine briefly reset its local connection while queueing this release."
        if any(x in text for x in ("winerror 10061", "errno 10061", "connection refused", "timed out", "timeout")):
            return "The built-in download engine was temporarily unavailable while queueing this release."
        return "The built-in download engine could not queue this release."

    def queue_nzb(self, provider_id: str, source_name: str, raw: bytes, automation_context: dict[str, Any] | None = None, *, job_name: str = "") -> dict[str, Any]:
        """Commit an NZB to NewzDeck immediately and hand it to SAB asynchronously.

        Interactive/Automation Grabs must never block an HTTP request on SAB startup.
        Persist the NZB and its Smart Import identity first, expose it as Queued, then
        let the normal background engine worker perform the SAB addlocalfile handoff.
        """
        parsed = self.parse_nzb(raw, source_name)
        files = list(parsed.get("files") or [])
        expected = sum(max(0, int(x.get("bytes", 0) or 0)) for x in files if isinstance(x, dict))
        passwords = list(parsed.get("passwords") or [])
        resolved_job_name = str(job_name or "").strip() or str(parsed.get("name") or Path(source_name).stem)
        if isinstance(automation_context, dict):
            release_name = str(automation_context.get("release_title") or "").strip()
            if release_name:
                resolved_job_name = release_name
        job_name = resolved_job_name
        ticket = "pending-" + uuid.uuid4().hex
        pending_path = self.incoming_dir / f"{ticket}.nzb"
        pending_path.write_bytes(raw)
        now = time.time()
        self._refresh_shared_state()
        with self.lock:
            self._tracked()[ticket] = {
                "id": ticket, "name": _safe_name(job_name), "source_name": source_name,
                "provider_id": provider_id, "expected_bytes": max(0, int(expected)),
                "file_count": max(1, len(files)), "automation_context": dict(automation_context or {}),
                "priority": "normal", "created_ts": now, "import_status": "", "import_message": "",
                "import_progress": 0, "imported": False, "pending_submit": True,
                "pending_path": str(pending_path), "pending_password": str(passwords[0]) if passwords else "",
                "pending_attempts": 0, "pending_next_ts": 0.0, "pending_last_error": "",
                "pending_before_ids": [], "pending_before_ids_known": False, "pending_ambiguous_since": 0.0,
                "output_hint": str(self.download_dir_getter() / _safe_name(job_name)), "_updated_ts": now,
                "flat_output_requested": bool(not (automation_context or {}).get("source")
                    and not bool((self.settings_getter() or {}).get("extract_subfolder", True))
                    and str((self.settings_getter() or {}).get("download_organization", "flat")) == "flat"),
            }
            self.state.setdefault("removed_jobs", {}).pop(ticket, None)
            self._save_state()
        self._last_snapshot_ts = 0.0
        self.start_background_threads()
        self.sync_event.set()
        self._event("info", f"Queued {job_name} for immediate SAB handoff", pending_id=ticket)
        return {
            "ok": True, "collection_id": ticket, "collection_name": _safe_name(job_name),
            "files": max(1, len(files)), "added": [{"id": ticket, "filename": _safe_name(job_name), "collection_id": ticket}],
            "duplicates": [], "skipped": [], "warnings": [],
            "folder": str(self.download_dir_getter() / _safe_name(job_name)),
            "engine": "SABnzbd", "engine_version": SAB_VERSION, "pending_engine_handoff": True,
        }

    def _flush_pending_submissions(self, max_items: int = 3) -> int:
        """Submit already-committed Grab tickets after SAB is ready.

        A per-ticket kernel lock prevents desktop and service runtimes from submitting
        the same NZB. Failures in the localhost control path remain queued and retry
        without asking the user to click Grab again.
        """
        self._refresh_shared_state()
        now = time.time()
        with self.lock:
            pending = [(str(k), dict(v)) for k, v in self._tracked().items()
                       if isinstance(v, dict) and v.get("pending_submit") and not v.get("terminal_status")
                       and float(v.get("pending_next_ts") or 0) <= now]
        pending.sort(key=lambda kv: float(kv[1].get("created_ts") or 0))
        completed = 0
        for ticket, meta in pending[:max(1, int(max_items))]:
            claim_path = self.incoming_dir / f".{ticket}.submit.lock"
            claim = self._try_kernel_file_lock(claim_path)
            if claim is None:
                continue
            try:
                self._refresh_shared_state()
                with self.lock:
                    live = self._tracked().get(ticket)
                    if not isinstance(live, dict) or not live.get("pending_submit"):
                        continue
                    meta = dict(live)

                # Record the matching SAB ids that existed before the first attempt.
                # If addlocalfile ever returns an ambiguous connection reset, this
                # baseline lets a later pass prove whether SAB accepted a new job
                # before NewzDeck considers another submission.
                if not bool(meta.get("pending_before_ids_known")):
                    before = self._sab_ids_for_name(str(meta.get("name") or ""), timeout=1.0)
                    with self.lock:
                        live = self._tracked().get(ticket)
                        if isinstance(live, dict):
                            if before is None or meta.get("pending_ambiguous_since"):
                                live["pending_next_ts"] = time.time() + 2.0
                            else:
                                live["pending_before_ids"] = sorted(before)
                                live["pending_before_ids_known"] = True
                            self._touch_job_locked(live)
                            self._save_state()
                            meta = dict(live)
                    if not meta.get("pending_before_ids_known"):
                        continue

                ambiguous_since = float(meta.get("pending_ambiguous_since") or 0.0)
                if ambiguous_since > 0:
                    current = self._sab_ids_for_name(str(meta.get("name") or ""), timeout=1.2)
                    if current is None or not bool(meta.get("pending_before_ids_known")):
                        with self.lock:
                            live = self._tracked().get(ticket)
                            if isinstance(live, dict):
                                live["pending_next_ts"] = time.time() + 2.0
                                self._touch_job_locked(live)
                                self._save_state()
                        continue
                    before = {str(x) for x in (meta.get("pending_before_ids") or [])}
                    added = sorted(set(current) - before)
                    if added:
                        real_id = str(added[0])
                        self._track_add(
                            real_id, name=str(meta.get("name") or "NZB package"),
                            source_name=str(meta.get("source_name") or "Queued Grab.nzb"),
                            provider_id=str(meta.get("provider_id") or ""),
                            expected_bytes=int(meta.get("expected_bytes") or 0),
                            file_count=int(meta.get("file_count") or 1),
                            automation_context=dict(meta.get("automation_context") or {}),
                            priority=str(meta.get("priority") or "normal"),
                        )
                        self._refresh_shared_state()
                        with self.lock:
                            self._tracked().pop(ticket, None)
                            self._mark_removed_locked(ticket, "handoff")
                            self._save_state()
                        try:
                            Path(str(meta.get("pending_path") or "")).unlink(missing_ok=True)
                        except OSError:
                            pass
                        self._last_snapshot_ts = 0.0
                        completed += 1
                        self._event("warning", "Recovered ambiguous queued SAB handoff without duplicate submission", pending_id=ticket, nzo_id=real_id)
                        continue
                    if time.time() - ambiguous_since < 8.0:
                        with self.lock:
                            live = self._tracked().get(ticket)
                            if isinstance(live, dict):
                                live["pending_next_ts"] = time.time() + 1.5
                                self._touch_job_locked(live)
                                self._save_state()
                        continue
                    # SAB has been queryable for multiple seconds and no id beyond
                    # the pre-submit baseline exists. A retry is now proven safe.
                    with self.lock:
                        live = self._tracked().get(ticket)
                        if isinstance(live, dict):
                            live["pending_ambiguous_since"] = 0.0
                            live["pending_next_ts"] = 0.0
                            self._touch_job_locked(live)
                            self._save_state()
                            meta = dict(live)

                path = Path(str(meta.get("pending_path") or ""))
                if not path.exists():
                    with self.lock:
                        live = self._tracked().get(ticket)
                        if isinstance(live, dict):
                            live["pending_submit"] = False
                            live["terminal_status"] = "failed"
                            live["pending_last_error"] = "The queued NZB staging file is missing."
                            self._touch_job_locked(live)
                            self._save_state()
                    continue
                raw = path.read_bytes()
                # Persist the uncertain interval before the request. A runtime
                # can exit after SAB accepts it but before it records the ID.
                with self.lock:
                    live = self._tracked().get(ticket)
                    if not isinstance(live, dict) or not live.get("pending_submit"):
                        continue
                    live["pending_ambiguous_since"] = time.time()
                    self._touch_job_locked(live)
                    self._save_state()
                try:
                    result = self._submit_nzb(
                        str(meta.get("provider_id") or ""), str(meta.get("source_name") or path.name), raw,
                        name=str(meta.get("name") or path.stem), expected_bytes=int(meta.get("expected_bytes") or 0),
                        file_count=int(meta.get("file_count") or 1),
                        automation_context=dict(meta.get("automation_context") or {}),
                        priority=str(meta.get("priority") or "normal"), password=str(meta.get("pending_password") or ""),
                        flat_output_requested=bool(meta.get("flat_output_requested", False)),
                    )
                    real_id = str(result.get("collection_id") or "")
                    self._refresh_shared_state()
                    with self.lock:
                        self._tracked().pop(ticket, None)
                        self._mark_removed_locked(ticket, "handoff")
                        self._save_state()
                    try:
                        path.unlink(missing_ok=True)
                    except OSError:
                        pass
                    self._last_snapshot_ts = 0.0
                    completed += 1
                    self._event("info", "Completed queued SAB handoff", pending_id=ticket, nzo_id=real_id)
                except Exception as exc:
                    attempts = int(meta.get("pending_attempts") or 0) + 1
                    ambiguous = isinstance(exc, SabSubmissionUncertain)
                    delay = 1.5 if ambiguous else min(15.0, 0.75 * (2 ** min(attempts - 1, 4)))
                    with self.lock:
                        live = self._tracked().get(ticket)
                        if isinstance(live, dict):
                            live["pending_attempts"] = attempts
                            live["pending_next_ts"] = time.time() + delay
                            live["pending_last_error"] = str(exc)[:500]
                            if not ambiguous:
                                live["pending_ambiguous_since"] = 0.0
                            self._touch_job_locked(live)
                            self._save_state()
                    self._last_snapshot_ts = 0.0
                    self._event("warning", "Queued SAB handoff will reconcile before retry" if ambiguous else "Queued SAB handoff will retry", pending_id=ticket, attempt=attempts, error=str(exc))
                    # Engine/control errors are shared across queued tickets; let the
                    # next engine-loop pass recover before trying additional entries.
                    break
            finally:
                self._release_kernel_file_lock(claim)
                try:
                    claim_path.unlink(missing_ok=True)
                except OSError:
                    pass
        return completed

    def _submit_nzb(self, provider_id: str, source_name: str, raw: bytes, *, name: str,
                    expected_bytes: int, file_count: int, automation_context: dict[str, Any] | None = None,
                    priority: str = "normal", password: str = "", browser_flat_images: bool = False,
                    browser_flat_filenames: list[str] | None = None, browser_group: str = "",
                    flat_output_requested: bool | None = None) -> dict[str, Any]:
        # Synchronous callers (ordinary NZB imports) may still ensure SAB is ready.
        # Interactive/Automation Grabs use queue_nzb() and therefore never block the
        # browser request on this startup/control path.
        self.start_background_threads()
        self.sync_event.set()
        self.ensure_running(blocking=True)

        safe_source = _safe_name(Path(source_name).stem, "NewzDeck") + ".nzb"
        path = self.incoming_dir / f"{int(time.time())}-{uuid.uuid4().hex[:10]}-{safe_source}"
        try:
            path.write_bytes(raw)
            settings = self.settings_getter() or {}
            if flat_output_requested is None:
                flat_output_requested = bool(
                    not bool(settings.get("extract_subfolder", True))
                    and str(settings.get("download_organization", "flat")) == "flat"
                    and not _is_smart_import_context(automation_context) and not browser_flat_images)
            # SAB pp=3 means +Repair/+Unpack/Delete; pp=2 retains archive parts.
            cleanup = bool(settings.get("cleanup_archives", False) or automation_context)
            pp = 3 if cleanup else 2

            # Direct loose-image selections need SAB for the proven transfer engine, but
            # SAB always completes an NZB inside a job-named directory. Give those jobs a
            # unique NewzDeck-owned internal name so completion cleanup can identify the
            # staging directory unambiguously without depending on decoded filenames.
            sab_job_name = _safe_name(name)
            if browser_flat_images:
                sab_job_name = _safe_name(f"NewzDeck Loose {uuid.uuid4().hex[:12]}")

            before_ids = self._sab_ids_for_name(sab_job_name, timeout=1.6)
            result: dict[str, Any] = {}
            try:
                result = self._api("addlocalfile", name=str(path), nzbname=sab_job_name, cat="*", script="Default",
                                   priority=self._priority_value(priority), pp=pp, password=password or None, timeout=12)
            except Exception as exc:
                if not self._is_transient_control_error(exc):
                    raise

                # addlocalfile is not blindly retried: the reset may have happened *after*
                # SAB accepted the NZB. First prove whether a new matching queue/history
                # ID appeared. This prevents duplicate jobs after an ambiguous HTTP reset.
                confirmed = self._confirm_new_sab_submission(sab_job_name, before_ids)
                if confirmed:
                    result = {"nzo_ids": [confirmed]}
                    self._event("warning", "Recovered SAB addlocalfile response after localhost connection reset", nzo_id=confirmed)
                else:
                    # If SAB can now be queried successfully and no new job exists, one
                    # retry is safe. If its state remains unknowable, fail closed with a
                    # human message rather than risking a duplicate submission.
                    current_ids = self._sab_ids_for_name(sab_job_name, timeout=1.6)
                    if before_ids is not None and current_ids is not None and not (current_ids - before_ids):
                        time.sleep(0.25)
                        try:
                            result = self._api("addlocalfile", name=str(path), nzbname=sab_job_name, cat="*", script="Default",
                                               priority=self._priority_value(priority), pp=pp, password=password or None, timeout=12)
                        except Exception as retry_exc:
                            if self._is_transient_control_error(retry_exc):
                                confirmed = self._confirm_new_sab_submission(sab_job_name, before_ids)
                                if confirmed:
                                    result = {"nzo_ids": [confirmed]}
                                else:
                                    raise SabSubmissionUncertain(self._friendly_submit_error(retry_exc) + " NewzDeck could not safely confirm whether SAB accepted it. Check Downloads before retrying.") from retry_exc
                            else:
                                raise
                    else:
                        raise SabSubmissionUncertain(self._friendly_submit_error(exc) + " NewzDeck could not safely confirm whether SAB accepted it, so it did not retry automatically. Check Downloads before trying Grab again.") from exc

            ids = result.get("nzo_ids") if isinstance(result.get("nzo_ids"), list) else []
            if not ids:
                # Some versions wrap this in result.
                wrapped = result.get("result") if isinstance(result.get("result"), dict) else {}
                ids = wrapped.get("nzo_ids") if isinstance(wrapped.get("nzo_ids"), list) else []
            if not ids:
                confirmed = self._confirm_new_sab_submission(sab_job_name, before_ids, wait_seconds=1.2)
                if confirmed:
                    ids = [confirmed]
            if not ids:
                if result.get("status") is False or result.get("error"):
                    raise RuntimeError(str(result.get("error") or "SABnzbd rejected the NZB"))
                raise SabSubmissionUncertain("SABnzbd did not return a job ID. NewzDeck could not safely confirm whether SAB accepted it. Check Downloads before retrying.")
            nzo_id = str(ids[0])
            try:
                self._track_add(nzo_id, name=name, source_name=source_name, provider_id=provider_id,
                                expected_bytes=expected_bytes, file_count=file_count, automation_context=automation_context,
                                priority=priority, browser_flat_images=browser_flat_images,
                                browser_flat_filenames=browser_flat_filenames,
                                browser_flat_staging_name=sab_job_name if browser_flat_images else "",
                                browser_group=browser_group, flat_output_requested=bool(flat_output_requested))
            except Exception as exc:
                raise SabSubmissionUncertain("SAB accepted the NZB, but NewzDeck could not save it to the local queue. Check Downloads before retrying.") from exc
            # Explicitly wake SAB after addlocalfile. This is idempotent when the queue is
            # already running and avoids leaving a newly-added job behind a stale internal
            # downloader pause after a service/engine hand-off.
            if not bool(self.state.get("paused")):
                try:
                    self._api("resume", timeout=3)
                except Exception:
                    pass
            self.sync_event.set()
            self._event("info", f"Submitted {name} to built-in SABnzbd", nzo_id=nzo_id)
            return {"ok": True, "collection_id": nzo_id, "collection_name": _safe_name(name),
                    "files": file_count, "added": [{"id": nzo_id, "filename": _safe_name(name), "collection_id": nzo_id}],
                    "duplicates": [], "skipped": [], "warnings": [],
                    "folder": str(self.download_dir_getter() if browser_flat_images else self.download_dir_getter() / _safe_name(name)),
                    "engine": "SABnzbd", "engine_version": SAB_VERSION}

        finally:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                pass

    def add_nzb(self, provider_id: str, source_name: str, raw: bytes, automation_context: dict[str, Any] | None = None) -> dict[str, Any]:
        parsed = self.parse_nzb(raw, source_name)
        files = list(parsed.get("files") or [])
        expected = sum(max(0, int(x.get("bytes", 0) or 0)) for x in files if isinstance(x, dict))
        passwords = list(parsed.get("passwords") or [])
        # Automation owns the human/release identity.  Some indexers deliberately
        # put an opaque payload filename in the NZB subject and parse_nzb() quite
        # reasonably exposes that as the package name.  Do not let that opaque name
        # become SAB's completed-folder identity: use the preserved indexer release
        # title for Automation jobs while leaving ordinary NZB imports unchanged.
        job_name = str(parsed.get("name") or Path(source_name).stem)
        if isinstance(automation_context, dict):
            release_name = str(automation_context.get("release_title") or "").strip()
            if release_name:
                job_name = release_name
        return self._submit_nzb(provider_id, source_name, raw, name=job_name,
                                expected_bytes=expected, file_count=max(1, len(files)), automation_context=automation_context,
                                password=str(passwords[0]) if passwords else "")

    def add_nzb_selection(self, provider_id: str, parsed: dict[str, Any], selected_indices: list[int] | None = None, collection_name: str = "") -> dict[str, Any]:
        files = list(parsed.get("files") or [])
        if selected_indices is None:
            selected = list(range(len(files)))
        else:
            selected = sorted({int(i) for i in selected_indices if str(i).isdigit() and 0 <= int(i) < len(files)})
        if not selected:
            raise ValueError("Select at least one NZB file")
        entries = [files[i] for i in selected]
        name = _safe_name(collection_name or str(parsed.get("name") or "Imported NZB"))
        passwords = list(parsed.get("passwords") or [])
        raw = build_nzb_bytes(name, entries, str(passwords[0]) if passwords else "")
        if parsed.get("archive_recovery"):
            return self.queue_nzb(provider_id, str(parsed.get("source_name") or name + ".nzb"), raw,
                                  automation_context=None, job_name=name)
        expected = sum(max(0, int(x.get("bytes", 0) or 0)) for x in entries if isinstance(x, dict))
        return self._submit_nzb(provider_id, str(parsed.get("source_name") or name + ".nzb"), raw, name=name,
                                expected_bytes=expected, file_count=len(entries), automation_context=parsed.get("automation_context") if isinstance(parsed.get("automation_context"), dict) else None,
                                password=str(passwords[0]) if passwords else "")

    def add(self, provider_id: str, group: str, items: list[dict[str, Any]]) -> dict[str, Any]:
        """Submit loose browser files as *individual* SAB jobs, not one NZB.

        Only explicitly identified browser_set collections remain bundled; this
        preserves PAR2/package post-processing, while unrelated selected images,
        videos and files appear as distinct queue items. Accepted submissions are
        returned even when a later item fails, so the UI can retain those failed
        selections for manual retry rather than lying about partial success.
        """
        if not group:
            raise ValueError("Newsgroup is required")
        if not isinstance(items, list) or not items:
            raise ValueError("Select at least one media item")
        if len(items) > 500:
            raise ValueError("Add up to 500 files to the queue at a time")
        batches: list[list[dict[str, Any]]] = []
        by_collection: dict[str, list[dict[str, Any]]] = {}
        for item in items:
            if not isinstance(item, dict) or not item.get("segments"):
                raise ValueError("Selected item has no downloadable segments")
            collection_id = str(item.get("collection_id") or "").strip()
            if str(item.get("source") or "") == "browser_set" and collection_id:
                if collection_id not in by_collection:
                    by_collection[collection_id] = []
                    batches.append(by_collection[collection_id])
                by_collection[collection_id].append(item)
            else:
                batches.append([item])

        added: list[dict[str, Any]] = []
        warnings: list[str] = []
        failed: list[dict[str, Any]] = []
        for batch in batches:
            first = batch[0]
            first_media = first.get("media") if isinstance(first.get("media"), dict) else {}
            name = _safe_name(str(first_media.get("filename") or first.get("raw_yenc_name") or first.get("subject") or "NewzDeck Download"))
            loose = len(batch) == 1 and str(first.get("source") or "").casefold() == "browser_loose"
            # Media without a recoverable filename keeps its existing generated
            # fallback. The caller already supplies that same bounded fallback.
            filename = Path(str(first_media.get("filename") or first.get("raw_yenc_name") or "file.bin").replace("\\", "/")).name or "file.bin"
            expected = sum(max(0, int(x.get("bytes", 0) or sum(int(s.get("bytes", 0) or 0) for s in (x.get("segments") or [])))) for x in batch)
            try:
                result = self._submit_nzb(provider_id, name + ".nzb", build_nzb_bytes(name, batch), name=name,
                                          expected_bytes=expected, file_count=len(batch), automation_context=None,
                                          browser_flat_images=loose, browser_flat_filenames=[filename] if loose else None,
                                          browser_group=group)
            except Exception as exc:
                for item in batch:
                    failed.append({"client_key": str(item.get("client_key") or ""), "filename": str((item.get("media") or {}).get("filename") or item.get("subject") or "")})
                warnings.append(f"Could not queue {name}: {exc}")
                continue
            ids = result.get("added") or []
            # Return one successful selection identity for each file in a grouped
            # NZB; SAB itself intentionally reports one job ID for that package.
            for item in batch:
                added.append({"id": str(ids[0].get("id") or "") if ids else "",
                              "filename": str((item.get("media") or {}).get("filename") or item.get("subject") or name),
                              "client_key": str(item.get("client_key") or ""),
                              "generated_name": bool((item.get("media") or {}).get("generated_name"))})
        if not added:
            raise RuntimeError(warnings[0] if warnings else "No selected files could be queued")
        return {"ok": not failed, "added": added, "duplicates": [], "failed": failed,
                "warnings": warnings, "engine": "SABnzbd", "engine_version": SAB_VERSION}

    def _publish_queue_sample(self, queue_data: dict[str, Any], history_data: dict[str, Any]) -> None:
        with self._queue_sample_lock:
            self._queue_sample_pair = (dict(queue_data), dict(history_data))
            self._queue_sample_ts = time.time()
            self._queue_sampler_successes += 1
            self._queue_sampler_last_success_ts = self._queue_sample_ts
            self._queue_sampler_last_error = ""

    def _queue_sampler_loop(self) -> None:
        """Continuously maintain the one authoritative routine Queue/History sample.

        Publish the fresh pair before any optional housekeeping so UI/completion
        readers never wait behind cleanup. Removed-tombstone/stale-duplicate cleanup
        is driven only from this freshly fetched pair; if it mutates SAB, refresh and
        republish before the next cycle.
        """
        delay = 0.05
        while not self.shutdown_event.wait(delay):
            self._queue_sampler_cycles += 1
            try:
                queue_data, history_data = self._queue_and_history_fetch(live=True)
                self._publish_queue_sample(queue_data, history_data)
                qroot, qslots = self._queue_slots(queue_data)
                queue_fresh = bool(qroot.get("_newzdeck_fresh", True))
                cleanup_changed = False
                if queue_fresh:
                    cleanup_ids = self._enforce_removed_tombstones(qslots)
                    duplicate_ids = self._cleanup_proven_stale_queue_duplicates(
                        qslots, refresh_shared=False, defer_persist=True,
                    )
                    cleanup_changed = bool(cleanup_ids or duplicate_ids)
                if cleanup_changed:
                    queue_data, history_data = self._queue_and_history_fetch(live=False)
                    self._publish_queue_sample(queue_data, history_data)
                    if cleanup_ids:
                        _qroot_after, qslots_after = self._queue_slots(queue_data)
                        remaining_live = self._slot_ids(qslots_after)
                        for cleaned_id in cleanup_ids:
                            if cleaned_id not in remaining_live:
                                self._orphan_removed_cleanup_count += 1
                                self._orphan_removed_cleanup_last_ts = time.time()
                                self._event("warning", "Stopped hidden SAB transfer left by an older unverified Remove/Cancel", nzo_id=cleaned_id)
                            else:
                                self._event("warning", "Hidden removed SAB transfer is still live after cleanup request", nzo_id=cleaned_id)
                delay = 0.40
            except Exception as exc:
                self._queue_sampler_failures += 1
                self._queue_sampler_last_error = str(exc)[:300]
                self._queue_sampler_last_failure_error = self._queue_sampler_last_error
                self._queue_sampler_last_failure_ts = time.time()
                reason=(type(exc).__name__ + ': ' + str(exc))[:160]
                self._queue_sampler_failure_reasons[reason]=int(self._queue_sampler_failure_reasons.get(reason) or 0)+1
                if len(self._queue_sampler_failure_reasons)>20:
                    self._queue_sampler_failure_reasons=dict(sorted(self._queue_sampler_failure_reasons.items(),key=lambda kv:kv[1],reverse=True)[:20])
                delay = 0.75

    def recently_idle(self) -> bool:
        """Like allows_speculative_connections, but a gap under 30 s keeps the last idle answer."""
        verdict = self._idle_verdict()
        if verdict is None:
            return time.time() - float(getattr(self, "_idle_confirmed_ts", 0.0)) <= 30.0
        self._idle_confirmed_ts = time.time() if verdict else 0.0
        return verdict

    def allows_speculative_connections(self) -> bool:
        """Permit optional NNTP work only when a fresh SAB sample shows an idle queue."""
        return self._idle_verdict() is True

    def _idle_verdict(self) -> bool | None:
        """True when idle, False when busy, None when the sample is missing or old."""
        with self._queue_sample_lock:
            pair = self._queue_sample_pair
            timestamp = float(self._queue_sample_ts or 0.0)
            if pair is None or not timestamp:
                return None
            old = time.time() - timestamp > 3.0
            queue_data = pair[0]
        root = queue_data.get("queue", queue_data)
        if not isinstance(root, dict) or root.get("slots") != []:
            return False
        if old or root.get("_newzdeck_fresh", True) is False:
            return None
        try:
            if int(root.get("noofslots_total", 0) or 0) > 0 or float(root.get("kbpersec", 0.0) or 0.0) > 1.0:
                return False
        except (TypeError, ValueError):
            pass
        status_text = str(root.get("status") or "").strip().casefold()
        if status_text in {"downloading", "fetching", "repairing", "verifying", "extracting", "quickcheck", "moving"}:
            return False
        lock = getattr(self, "lock", None)
        if lock is not None:
            with lock:
                tracked = self._tracked() if hasattr(self, "_tracked") else {}
                if any(isinstance(v, dict) and v.get("pending_submit") and not v.get("terminal_status") for v in tracked.values()):
                    return False
        health = getattr(self, "_provider_health_cache", None)
        health_ts = float(getattr(self, "_provider_health_ts", 0.0) or 0.0)
        if isinstance(health, dict) and health and health_ts and time.time() - health_ts <= 15.0:
            if int(health.get("active_connections", 0) or 0) > 0:
                return False
        return True

    def presentation_pulse(self, limit: int = 500) -> dict[str, Any]:
        """Bounded in-memory Queue progress without SAB control reads or reconciliation.

        This MUST NOT call snapshot(), _queue_and_history_fetch(), or write state;
        the background Queue/History sampler remains the only routine SAB reader.
        Stale samples are explicitly marked and must never be treated as fresh.
        """
        now = time.time()
        with self._queue_sample_lock:
            pair = self._queue_sample_pair
            timestamp = float(self._queue_sample_ts or 0.0)
            queue_data = pair[0] if pair is not None else None
        age = max(0.0, now - timestamp) if timestamp else 0.0
        if not isinstance(queue_data, dict):
            return {"ok": True, "ready": False, "fresh": False,
                    "sample_age_seconds": None, "jobs": [], "queue_total": 0}
        queue_root, slots = self._queue_slots(queue_data)
        fresh = bool(timestamp and age <= 3.0 and queue_root.get("_newzdeck_fresh", True))
        # Preserve queue ordering and a hard response bound. This is a presentation
        # supplement only; the full paginated snapshot retains authoritative jobs.
        bounded = max(1, min(500, int(limit or 200)))
        jobs: list[dict[str, Any]] = []
        if fresh:
            for slot in slots[:bounded]:
                job_id = str(slot.get("nzo_id") or "").strip()
                if not job_id:
                    continue
                jobs.append({
                    "id": job_id,
                    "status": str(slot.get("status") or ""),
                    "percent": max(0.0, min(100.0, _num(slot.get("percentage"), 0))),
                    "remaining_bytes": max(0, _mb_to_bytes(slot.get("mbleft"))),
                    "total_bytes": max(0, _mb_to_bytes(slot.get("mb"))),
                    "speed_bps": max(0, _kb_to_bps(slot.get("kbpersec"))),
                    "eta_seconds": max(0, _duration_seconds(slot.get("timeleft"))),
                })
        return {"ok": True, "ready": True, "fresh": fresh,
                "sample_age_seconds": round(age, 3), "jobs": jobs,
                "queue_total": len(slots), "truncated": len(slots) > bounded}

    def _queue_and_history(self, *, live: bool = False) -> tuple[dict[str, Any], dict[str, Any]]:
        """Return the background sample for routine readers; fetch for controls.

        ``live=True`` is presentation/completion-monitor traffic and must not start
        another routine SAB read when the sampler already has a recent pair.
        ``live=False`` remains the fresh authoritative path for explicit controls.
        """
        if not live:
            return self._queue_and_history_fetch(live=False)
        now = time.time()
        with self._queue_sample_lock:
            pair = self._queue_sample_pair
            sample_ts = float(self._queue_sample_ts or 0.0)
            if pair is not None:
                queue_data, history_data = dict(pair[0]), dict(pair[1])
            else:
                queue_data = history_data = None
        if queue_data is not None and history_data is not None:
            age = max(0.0, now - sample_ts)
            self._queue_sample_consumers += 1
            if age <= 2.5:
                return queue_data, history_data
            # Once a sample exists, routine consumers never bypass the sampler and
            # compete for SAB control traffic. An old sample is presentation-only
            # and explicitly stale until the sampler recovers.
            self._queue_sample_stale_consumers += 1
            return (
                self._tag_sab_payload(queue_data, "queue", fresh=False, age=age, error="Background Queue/History sample is stale"),
                self._tag_sab_payload(history_data, "history", fresh=False, age=age, error="Background Queue/History sample is stale"),
            )
        # Startup-only bootstrap before the sampler has produced its first pair.
        self._queue_sample_bootstrap_fetches += 1
        return self._queue_and_history_fetch(live=True)

    def _queue_and_history_fetch(self, *, live: bool = False) -> tuple[dict[str, Any], dict[str, Any]]:
        """Read one coherent SAB Queue/History pair through a shared reader.

        Snapshot polling and the Automation completion monitor used to issue their
        own concurrent Queue/History requests. The SAB log from the real r2 failure
        showed SAB itself remained alive, opened all 52 Easynews connections and
        processed jobs while NewzDeck saw localhost 10054 errors. Serialize these
        reads, share recent results, and explicitly mark short cached fallbacks stale
        so they can never drive Pause recovery as if they were current engine truth.

        v3.6.41 keeps authoritative/non-live callers fully serialized, but live UI
        callers get a bounded wait. If Automation owns this reader for reconciliation,
        the UI may reuse recent presentation data rather than queue behind it.
        """
        if live:
            acquired = self._queue_history_lock.acquire(timeout=0.12)
        else:
            acquired = self._queue_history_lock.acquire()
        if not acquired:
            now = time.time()
            queue_age = now - float(self._last_good_queue_ts or 0.0)
            if self._last_good_queue_payload is None or queue_age > 1.75:
                raise TimeoutError("SAB Queue/History reader is busy")
            self._queue_history_busy_fallbacks += 1
            self._queue_history_busy_last_ts = now
            self._sab_read_stale_uses += 1
            queue_data = self._tag_sab_payload(
                dict(self._last_good_queue_payload), "queue", fresh=False,
                age=max(0.0, queue_age), error="Queue/History reader busy",
            )
            history_payload = self._last_good_history_payload or self._live_history_payload or {}
            history_age = now - float(self._last_good_history_ts or 0.0) if self._last_good_history_ts else 0.0
            history_data = self._tag_sab_payload(
                dict(history_payload), "history", fresh=False,
                age=max(0.0, history_age), error="Queue/History reader busy",
            )
            return queue_data, history_data
        try:
            now = time.time()
            queue_fresh = True
            queue_error = ""
            queue_reuse = bool(live and self._live_queue_payload is not None and now - self._live_queue_fetch_ts < 1.0)
            try:
                if queue_reuse:
                    queue_data = dict(self._live_queue_payload or {})
                    self._live_queue_reuses += 1
                else:
                    queue_data = self._read_api_retry(
                        "queue", start=0, limit=200,
                        timeout=1.25 if live else 4.0, attempts=1 if live else 6,
                        transport_wait_timeout=0.25 if live else None,
                    )
                    self._live_queue_payload = dict(queue_data)
                    self._live_queue_fetch_ts = time.time()
                    self._live_queue_fetches += 1
                self._last_good_queue_payload = dict(queue_data)
                self._last_good_queue_ts = time.time()
            except Exception as exc:
                queue_error = str(exc)
                age = now - float(self._last_good_queue_ts or 0.0)
                if self._last_good_queue_payload is None or age > 1.75:
                    raise
                queue_data = dict(self._last_good_queue_payload)
                queue_fresh = False
                self._sab_read_stale_uses += 1

            queue_age = 0.0 if queue_fresh else max(0.0, now - self._last_good_queue_ts)
            queue_data = self._tag_sab_payload(
                queue_data, "queue", fresh=queue_fresh, age=queue_age, error=queue_error
            )
            _qroot, qslots = self._queue_slots(queue_data)
            current_ids = {
                str(x.get("nzo_id") or x.get("id") or "")
                for x in qslots if str(x.get("nzo_id") or x.get("id") or "")
            }

            # History is allowed a slightly longer fallback because it is terminal
            # state rather than live transfer telemetry. Queue->History handoffs still
            # force a fresh read whenever possible.
            queue_handoff = bool(self._live_queue_ids - current_ids) if queue_fresh else False
            cached_history_root, _cached_history_slots = self._history_slots(self._live_history_payload or {})
            cached_pp_active = int(_num(cached_history_root.get("ppslots"), 0) or 0) > 0
            history_interval = 0.75 if cached_pp_active else 1.5
            history_due = (
                not live
                or self._live_history_payload is None
                or now - self._live_history_fetch_ts >= history_interval
                or queue_handoff
            )

            history_fresh = True
            history_error = ""
            if history_due:
                try:
                    history_data = self._read_api_retry(
                        "history", start=0, limit=200,
                        timeout=1.5 if live else 4.0, attempts=1 if live else 6,
                        transport_wait_timeout=0.25 if live else None,
                    )
                    self._live_history_payload = dict(history_data)
                    self._live_history_fetch_ts = time.time()
                    self._last_good_history_payload = dict(history_data)
                    self._last_good_history_ts = time.time()
                except Exception as exc:
                    history_error = str(exc)
                    age = now - float(self._last_good_history_ts or 0.0)
                    if self._last_good_history_payload is None or age > 8.0:
                        raise
                    history_data = dict(self._last_good_history_payload)
                    history_fresh = False
                    self._sab_read_stale_uses += 1
            else:
                history_data = dict(self._live_history_payload or self._last_good_history_payload or {})
                history_fresh = False

            history_age = 0.0 if history_fresh else max(0.0, now - float(self._last_good_history_ts or 0.0))
            history_data = self._tag_sab_payload(
                history_data, "history", fresh=history_fresh, age=history_age, error=history_error
            )

            if queue_fresh:
                self._live_queue_ids = current_ids
            return queue_data, history_data
        finally:
            self._queue_history_lock.release()

    @staticmethod
    def _queue_slots(payload: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        q = payload.get("queue") if isinstance(payload.get("queue"), dict) else payload
        slots = q.get("slots") if isinstance(q, dict) and isinstance(q.get("slots"), list) else []
        return q if isinstance(q, dict) else {}, [x for x in slots if isinstance(x, dict)]

    @staticmethod
    def _history_slots(payload: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        h = payload.get("history") if isinstance(payload.get("history"), dict) else payload
        raw_slots = h.get("slots") if isinstance(h, dict) and isinstance(h.get("slots"), list) else []
        slots: list[dict[str, Any]] = []
        for rank, raw in enumerate(raw_slots):
            if not isinstance(raw, dict):
                continue
            slot = dict(raw)
            # SAB history is returned newest-first. Preserve that ordering only as
            # a fallback for old entries lacking the Unix ``completed`` timestamp.
            slot["_newzdeck_history_rank"] = rank
            slots.append(slot)
        return h if isinstance(h, dict) else {}, slots

    def _recover_automation_context_for_slot(self, nzo_id: str, slot: dict[str, Any]) -> dict[str, Any]:
        engine = self.media_automation
        if engine is None:
            return {}
        try:
            recover = getattr(engine, "recover_download_context", None)
            if recover is None:
                return {}
            name = str(slot.get("filename") or slot.get("name") or "")
            value = recover(str(nzo_id), name)
            return dict(value) if isinstance(value, dict) else {}
        except Exception as exc:
            self._event("warning", f"Could not recover Automation context for SAB job {nzo_id}: {exc}")
            return {}

    def _cleanup_proven_stale_queue_duplicates(self, queue_slots: list[dict[str, Any]], *, refresh_shared: bool = True, defer_persist: bool = False) -> set[str]:
        """Remove only queue entries that are *provably* stale duplicates.

        Safe cases:
        1. the exact SAB NZO id is already terminal=completed and imported in the
           NewzDeck ledger; or
        2. the SAB id is completely untracked and its exact normalized release name
           matches a completed/imported NewzDeck job.

        A tracked non-terminal re-download is never removed merely because its name
        matches an older completion.
        """
        if refresh_shared:
            self._refresh_shared_state()
        with self.lock:
            tracked = dict(self._tracked())

        terminal_ids: set[str] = set()
        completed_names: set[str] = set()
        for job_id, meta in tracked.items():
            if not isinstance(meta, dict):
                continue
            terminal = str(meta.get("terminal_status") or "").casefold()
            if terminal == "completed" and bool(meta.get("imported")):
                terminal_ids.add(str(job_id))
                name = _safe_name(str(meta.get("name") or "")).casefold()
                if name:
                    completed_names.add(name)

        cleaned: set[str] = set()
        for slot in queue_slots:
            if not isinstance(slot, dict):
                continue
            nzo_id = str(slot.get("nzo_id") or slot.get("id") or "").strip()
            if not nzo_id:
                continue
            slot_name = _safe_name(str(slot.get("filename") or slot.get("name") or "")).casefold()
            reason = ""
            delete_files = False
            if nzo_id in terminal_ids:
                reason = "completed/imported SAB job id reappeared in live Queue"
                delete_files = False
            elif nzo_id not in tracked and slot_name and slot_name in completed_names:
                reason = "untracked live Queue entry exactly duplicates an imported release"
                delete_files = True
            if not reason:
                continue
            try:
                result = self._api(
                    "queue", name="delete", value=nzo_id,
                    del_files=1 if delete_files else 0, timeout=4,
                )
                if not self._sab_mutation_accepted(result):
                    raise RuntimeError(str(result.get("error") or result.get("status") or "SAB rejected deletion"))
                cleaned.add(nzo_id)
                self._stale_duplicate_queue_cleanups += 1
                self._stale_duplicate_queue_last_ts = time.time()
                if nzo_id not in tracked:
                    with self.lock:
                        self._mark_removed_locked(nzo_id, "stale_duplicate")
                    if defer_persist:
                        self._request_deferred_state_persist()
                    else:
                        self._save_state()
                self._event(
                    "warning",
                    "Removed proven stale duplicate from authoritative SAB Queue",
                    nzo_id=nzo_id,
                    reason=reason,
                    name=str(slot.get("filename") or slot.get("name") or "")[:240],
                )
            except Exception as exc:
                self._event(
                    "warning",
                    "Could not remove proven stale duplicate from authoritative SAB Queue",
                    nzo_id=nzo_id, reason=reason, error=str(exc),
                )
        return cleaned

    def _adopt_untracked_slots(self, queue_slots: list[dict[str, Any]], history_slots: list[dict[str, Any]]) -> int:
        """Adopt SAB jobs created by another NewzDeck runtime into the shared ledger.

        SAB is a single private engine, but a desktop process and Windows service can
        overlap briefly. The process serving the UI must still display/import a job
        submitted by its sibling instead of showing only aggregate speed/remaining.
        """
        self._refresh_shared_state()
        additions: list[tuple[str, dict[str, Any], dict[str, Any], bool]] = []
        repairs: list[tuple[str, dict[str, Any]]] = []
        with self.lock:
            tracked_snapshot = dict(self._tracked())
            known = set(tracked_snapshot)
            # A Cancel/Remove action leaves a seven-day tombstone in the shared
            # ledger. SAB history can outlive the local card (especially when the
            # engine was reconnecting during deletion), so adoption must honor the
            # tombstone instead of resurrecting that exact NZO ID as post-processing.
            removed_snapshot = {
                str(k): _num(v, 0) for k, v in (self.state.get("removed_jobs") or {}).items()
                if _num(v, 0) >= time.time() - 7 * 86400
            }
            removed_reasons = {str(k): str(v or "") for k, v in (self.state.get("removed_job_reasons") or {}).items()}
        durable_terminal_ids=self._terminal_history_ids_snapshot()
        legacy_recovered: set[str] = set()
        for slot in queue_slots:
            nzo_id = str(slot.get("nzo_id") or slot.get("id") or "")
            if not nzo_id:
                continue
            if nzo_id in removed_snapshot:
                # v3.6.10 and older used the same tombstone for explicit Remove/Cancel
                # and for an automatic 12-second missing-slot prune. New reasoned
                # tombstones preserve explicit user intent; legacy reasonless tombstones
                # may be recovered when SAB proves the job is still in its live queue.
                if removed_reasons.get(nzo_id) and removed_reasons.get(nzo_id) != 'completed_history_clear':
                    continue
                legacy_recovered.add(nzo_id)
            if nzo_id in known:
                existing = tracked_snapshot.get(nzo_id) or {}
                if not isinstance(existing.get("automation_context"), dict) or not existing.get("automation_context"):
                    ctx = self._recover_automation_context_for_slot(nzo_id, slot)
                    if ctx: repairs.append((nzo_id, ctx))
                continue
            ctx = self._recover_automation_context_for_slot(nzo_id, slot)
            additions.append((nzo_id, slot, ctx, False))
            known.add(nzo_id)
        for slot in history_slots:
            nzo_id = str(slot.get("nzo_id") or slot.get("id") or "")
            if not nzo_id:
                continue
            if nzo_id in durable_terminal_ids:
                # Durable NewzDeck terminal history already owns this presentation
                # row. Do not repopulate the operational ledger from SAB's recent
                # History window after v3.6.54 compaction.
                continue
            if str(slot.get("status") or "").casefold() != "completed":
                continue
            completed_ts = _num(slot.get("completed"), 0)
            if completed_ts > 0 and time.time() - completed_ts > 48 * 3600:
                continue
            legacy_history_context: dict[str, Any] = {}
            if nzo_id in removed_snapshot:
                if removed_reasons.get(nzo_id):
                    continue
                # Only revive an old reasonless tombstone from completed history when
                # Automation can independently recover the target and completion occurred
                # after the tombstone. This repairs the historical auto-prune bug without
                # broadly resurrecting old manually-cleared history.
                legacy_history_context = self._recover_automation_context_for_slot(nzo_id, slot)
                if not legacy_history_context or completed_ts <= removed_snapshot.get(nzo_id, 0):
                    continue
                legacy_recovered.add(nzo_id)
            if nzo_id in known:
                existing = tracked_snapshot.get(nzo_id) or {}
                if not isinstance(existing.get("automation_context"), dict) or not existing.get("automation_context"):
                    ctx = self._recover_automation_context_for_slot(nzo_id, slot)
                    if ctx: repairs.append((nzo_id, ctx))
                continue
            ctx = legacy_history_context or self._recover_automation_context_for_slot(nzo_id, slot)
            if not ctx:
                continue
            additions.append((nzo_id, slot, ctx, True))
            known.add(nzo_id)
        if not additions and not repairs:
            return 0
        now = time.time()
        with self.lock:
            tracked = self._tracked()
            for nzo_id, context in repairs:
                live = tracked.get(nzo_id)
                if isinstance(live, dict) and not live.get("automation_context"):
                    live["automation_context"] = dict(context)
                    live["context_recovered_ts"] = now
                    self._touch_job_locked(live)
            for nzo_id, slot, context, history in additions:
                expected = max(_mb_to_bytes(slot.get("mb")), _mb_to_bytes(slot.get("mbleft")))
                name = _safe_name(str(slot.get("filename") or slot.get("name") or "Recovered SAB download"))
                tracked[nzo_id] = {
                    "id": nzo_id,
                    "name": name,
                    "source_name": name + ".nzb",
                    "provider_id": str(context.get("provider_id") or ""),
                    "expected_bytes": expected,
                    "file_count": max(1, _clamp_int(slot.get("nrof") or slot.get("files"), 1, 100000, 1)),
                    "automation_context": dict(context),
                    "priority": "normal",
                    "created_ts": _num(slot.get("time_added"), now),
                    "import_status": "",
                    "import_message": "",
                    "import_progress": 0,
                    "imported": False,
                    "output_hint": str(slot.get("storage") or slot.get("path") or (self.download_dir_getter() / name)),
                    "_updated_ts": now,
                    "adopted_from_sab": True,
                }
                # Do not clear a removal tombstone here. Only a genuinely new NZO ID
                # should be adopted, and tombstones deliberately suppress stale SAB history.
            self._save_state()
        for nzo_id, context in repairs:
            self._event("info", "Recovered Automation context for shared SAB job",
                        nzo_id=nzo_id, target_key=str(context.get("target_key") or ""))
        for nzo_id, slot, context, history in additions:
            message = "Recovered SAB job from legacy automatic-prune tombstone" if nzo_id in legacy_recovered else "Reconciled SAB job after submission/runtime handoff"
            self._event("info", message,
                        nzo_id=nzo_id, automation=bool(context), history=history,
                        name=str(slot.get("filename") or slot.get("name") or ""))
        self._last_snapshot_ts = 0
        return len(additions) + len(repairs)

    def _bridge_unexpected_sab_pause(
        self,
        qroot: dict[str, Any],
        engine: dict[str, Any],
        now: float,
        *,
        has_transfer_work: bool,
    ) -> dict[str, Any] | None:
        """Hold the last coherent live view through a transient SAB global pause.

        NewzDeck is the user-facing owner of Pause/Resume. If NewzDeck's durable
        state says the queue is running, but SAB briefly reports aggregate Paused
        immediately after a proven live snapshot, treat that first bounded interval
        as an internal engine handoff rather than a user pause. A real NewzDeck pause
        still wins immediately because ``self.state['paused']`` is set before the
        control response is rendered.

        After the grace window expires, the raw SAB pause is accepted so genuine
        engine/disk/provider problems are never hidden indefinitely.
        """
        local_paused = bool(self.state.get("paused", False))
        aggregate_status = str((qroot or {}).get("status") or "").strip().casefold()
        raw_paused = bool((qroot or {}).get("paused", False)) or aggregate_status == "paused"
        prior = self._last_snapshot if isinstance(self._last_snapshot, dict) else None
        prior_counts = (prior or {}).get("counts") if isinstance((prior or {}).get("counts"), dict) else {}
        prior_active = int(prior_counts.get("downloading", 0) or 0)
        prior_age = max(0.0, now - float(self._last_snapshot_ts or 0.0))

        if local_paused or not raw_paused or not has_transfer_work or prior_active <= 0 or prior is None:
            self._unexpected_sab_pause_since = 0.0
            self._unexpected_sab_pause_bridge_open = False
            return None

        # Do not bridge a very old remembered snapshot after a real idle/restart.
        if prior_age > max(20.0, self._active_continuity_seconds):
            self._unexpected_sab_pause_since = 0.0
            self._unexpected_sab_pause_bridge_open = False
            return None

        if self._unexpected_sab_pause_since <= 0:
            self._unexpected_sab_pause_since = now
        pause_age = max(0.0, now - self._unexpected_sab_pause_since)
        if pause_age > self._unexpected_sab_pause_grace_seconds:
            self._unexpected_sab_pause_bridge_open = False
            return None

        if not self._unexpected_sab_pause_bridge_open:
            self._unexpected_sab_pause_bridge_open = True
            self._unexpected_sab_pause_bridges += 1
            self._unexpected_sab_pause_last_ts = now
            self._event(
                "warning",
                "Bridging transient SAB global Pause while NewzDeck queue intent is running",
                active_jobs=prior_active,
                pause_age_seconds=round(pause_age, 2),
            )

        # Ask the background coordinator to reassert NewzDeck's running intent.
        # Never mutate SAB directly from the UI snapshot thread.
        if now - self._unexpected_sab_pause_last_resume_request_ts >= 2.5:
            self._unexpected_sab_pause_last_resume_request_ts = now
            self._resume_intent_event.set()
            self.sync_event.set()

        stale = dict(prior)
        stale["paused"] = False
        stale_engine = dict(stale.get("engine") or {})
        stale_engine.update({
            **dict(engine or {}),
            "unexpected_pause_bridge": True,
            "unexpected_pause_seconds": round(pause_age, 2),
        })
        stale["engine"] = stale_engine
        telemetry = dict(stale.get("telemetry") or {})
        telemetry["unexpected_sab_pause_bridges"] = int(self._unexpected_sab_pause_bridges)
        telemetry["unexpected_sab_pause_last_ts"] = float(self._unexpected_sab_pause_last_ts)
        telemetry["unexpected_sab_pause_active"] = True
        stale["telemetry"] = telemetry
        return stale

    def _observe_engine_pause_intent(
        self,
        qroot: dict[str, Any],
        now: float,
        *,
        has_transfer_work: bool,
    ) -> bool:
        """Expose/recover only a sustained SAB pause while real work is waiting."""
        local_paused = bool(self.state.get("paused", False))
        raw_status = str((qroot or {}).get("status") or "").strip().casefold()
        raw_paused = bool((qroot or {}).get("paused", False)) or raw_status == "paused"

        if not has_transfer_work or local_paused or not raw_paused:
            self._engine_pause_mismatch_since = 0.0
            return False

        if self._engine_pause_mismatch_since <= 0:
            self._engine_pause_mismatch_since = now
        pause_age = max(0.0, now - self._engine_pause_mismatch_since)

        # SAB can flip its aggregate queue state at file/article boundaries. Do not
        # flash the UI or mutate the engine for those short transitions.
        visible_mismatch = pause_age >= 4.0

        if pause_age >= 8.0 and now - self._unexpected_sab_pause_last_resume_request_ts >= 15.0:
            self._unexpected_sab_pause_last_resume_request_ts = now
            self._engine_pause_reassert_count += 1
            self._engine_pause_reassert_last_ts = now
            self._resume_intent_event.set()
            self.sync_event.set()

        return visible_mismatch

    def _active_continuity_allowed(self, nzo_id: str, now: float, *, prior_status: str,
                                   queue_paused: bool, foreground_id: str = "",
                                   slot_status: str = "") -> bool:
        """Keep a proven live SAB owner Active through bounded presentation gaps.

        This is intentionally stricter than an ordinary time-based card cache. The
        lease starts only after SAB positively identifies the job as downloading,
        fetching, foreground, or making byte progress. Explicit pause/propagation, a
        competing foreground job, or a terminal history record still wins immediately.
        """
        if str(prior_status or "").casefold() != "downloading" or queue_paused:
            return False
        if str(slot_status or "").casefold() in {"paused", "propagating"}:
            return False
        if foreground_id and foreground_id != nzo_id:
            return False
        confirmed = float(self._job_active_confirmed_ts.get(nzo_id, 0.0) or 0.0)
        return bool(confirmed > 0 and now - confirmed <= self._active_continuity_seconds)

    def _mark_active_bridge(self, nzo_id: str, now: float) -> None:
        if nzo_id not in self._active_bridge_open:
            self._active_bridge_open.add(nzo_id)
            self._active_continuity_bridges += 1
            self._active_continuity_last_ts = now

    def _confirm_active_owner(self, nzo_id: str, now: float) -> None:
        self._job_active_confirmed_ts[nzo_id] = now
        self._active_bridge_open.discard(nzo_id)

    def _mark_visibility_bridge(self, nzo_id: str, now: float, *, missing_since: float, prior_status: str) -> None:
        """Record one durable-card bridge without counting every UI poll as a new event."""
        if nzo_id not in self._visibility_bridge_open:
            self._visibility_bridge_open.add(nzo_id)
            self._visibility_bridges += 1
            if str(prior_status or "").casefold() == "queued":
                self._queued_visibility_bridges += 1
        self._visibility_last_ts = now
        gap_ms = max(0, int(round((now - float(missing_since or now)) * 1000.0)))
        self._visibility_longest_gap_ms = max(self._visibility_longest_gap_ms, gap_ms)

    def _close_visibility_bridge(self, nzo_id: str) -> None:
        self._visibility_bridge_open.discard(nzo_id)

    def _status_for_queue(self, status: str) -> tuple[str, str]:
        raw = str(status or "Queued")
        low = raw.casefold()
        if low == "downloading": return "downloading", ""
        if low == "paused": return "queued", ""
        if low == "propagating": return "retry_wait", ""
        if low == "fetching": return "downloading", "repairing"
        return "queued", ""

    def _status_for_history(self, status: str) -> tuple[str, str]:
        low = str(status or "").casefold()
        if low == "completed": return "completed", "completed"
        if low == "failed": return "failed", "failed"
        stages = {"queued": "queued", "quickcheck": "verifying", "verifying": "verifying", "repairing": "repairing",
                  "fetching": "repairing", "extracting": "extracting", "moving": "importing", "running": "importing"}
        return "completed", stages.get(low, "queued")

    def _job_from_slot(self, nzo_id: str, meta: dict[str, Any], slot: dict[str, Any], *, history: bool) -> dict[str, Any]:
        expected = max(int(meta.get("expected_bytes", 0) or 0), _mb_to_bytes(slot.get("mb")))
        remaining = _mb_to_bytes(slot.get("mbleft"))
        if history:
            status, post = self._status_for_history(str(slot.get("status") or ""))
            downloaded = expected if status == "completed" else max(0, expected - remaining)
            speed = 0
        else:
            status, post = self._status_for_queue(str(slot.get("status") or ""))
            downloaded = max(0, expected - remaining) if expected else _mb_to_bytes(slot.get("mb") or 0) - remaining
            speed = _kb_to_bps(slot.get("kbpersec"))
        paused = str(slot.get("status") or "").casefold() == "paused"
        pct = max(0.0, min(100.0, _num(slot.get("percentage"), 0)))
        if expected and downloaded <= 0 and pct > 0:
            downloaded = int(expected * pct / 100.0)
        storage = str(slot.get("storage") or slot.get("path") or "")
        if bool(meta.get("flat_output_done")) and meta.get("resolved_output"):
            storage = str(meta.get("resolved_output"))
        pp = str(slot.get("status") or "")
        sab_post_stage, sab_post_progress, sab_post_progress_known, sab_post_message = _sab_post_progress(slot, post)
        if sab_post_stage:
            post = sab_post_stage
        import_status = str(meta.get("import_status") or "")
        import_heartbeat_ts = _num(meta.get("import_heartbeat_ts"), _num(meta.get("import_claim_ts"), 0))
        import_heartbeat_age = max(0.0, time.time() - import_heartbeat_ts) if import_status == "importing" and import_heartbeat_ts > 0 else 0.0
        import_stalled = bool(import_status == "importing" and import_heartbeat_age >= 90.0)
        if import_status in {"queued", "waiting", "importing", "failed", "completed"}:
            post = import_status if import_status != "completed" else "completed"
            pp = str(meta.get("import_message") or pp)
            if import_stalled:
                pp = (pp + f" • no import progress for {int(import_heartbeat_age)}s").strip(" •")
        automation_context = dict(meta.get("automation_context") or {})
        automation_label, automation_release_title, automation_destination = _automation_identity(automation_context)
        created = _num(slot.get("time_added"), _num(meta.get("created_ts"), time.time()))
        completed_ts = max(_num(slot.get("completed"), 0), _num(meta.get("completed_ts"), 0))
        history_rank = int(_num(slot.get("_newzdeck_history_rank"), 10**9)) if history else 10**9
        eta_seconds = 0 if history else _duration_seconds(slot.get("timeleft"))
        if eta_seconds <= 0 and not history and speed > 0 and expected > downloaded:
            eta_seconds = int((expected - downloaded) / speed)
        flat_names = [Path(str(x)).name for x in (meta.get("browser_flattened_files") or []) if Path(str(x)).name]
        visible_filename = flat_names[0] if bool(meta.get("browser_flattened")) and len(flat_names) == 1 else str(slot.get("filename") or meta.get("name") or "NZB package")
        repair = _sab_repair_telemetry(slot)
        persisted_repair = meta.get("repair_telemetry") if isinstance(meta.get("repair_telemetry"), dict) else {}
        if repair.get("repair_outcome") == "not_observed" and persisted_repair:
            repair = dict(persisted_repair)
        elif persisted_repair:
            # Keep prior positive observations if a later SAB history view is terse.
            repair["verification_observed"] = bool(repair.get("verification_observed") or persisted_repair.get("verification_observed"))
            repair["repair_attempted"] = bool(repair.get("repair_attempted") or persisted_repair.get("repair_attempted"))
            repair["par2_fetch_observed"] = bool(repair.get("par2_fetch_observed") or persisted_repair.get("par2_fetch_observed"))
            if not repair.get("sab_stage_log"):
                repair["sab_stage_log"] = list(persisted_repair.get("sab_stage_log") or [])
        if status == "completed" and bool(meta.get("flat_output_requested")) and not bool(meta.get("flat_output_done")):
            post = "importing"
            pp = "Finalizing completed files into Download Folder; source folder preserved until safe"
        return {
            "id": nzo_id, "identity": nzo_id, "collection_id": nzo_id, "collection_name": str(meta.get("name") or slot.get("filename") or "NZB"),
            "provider_id": str(meta.get("provider_id") or ""), "provider_name": "SABnzbd engine", "origin_provider_id": str(meta.get("provider_id") or ""),
            "group": str(meta.get("browser_group") or ""), "filename": visible_filename, "kind": "file",
            "status": status, "expected_bytes": expected, "downloaded_bytes": max(0, downloaded), "actual_size": expected if status == "completed" else 0,
            "current_part": int(round(pct)), "processed_parts": int(round(pct)), "successful_parts": int(round(pct)), "failed_parts": 0,
            "total_parts": 100, "speed_bps": speed, "eta_seconds": eta_seconds, "connections_used": 0, "path": storage, "partial_path": str(slot.get("path") or ""),
            "error": str(meta.get("failure_reason") or meta.get("import_message") or "") if import_status == "failed" else (str(slot.get("fail_message") or "") if status == "failed" else ""), "created_ts": created, "started_ts": _num(meta.get("started_ts"), created),
            "completed_ts": completed_ts, "history_rank": history_rank, "recovered_parts": 0, "retry_count": 0, "priority": str(meta.get("priority") or "normal"), "paused": paused,
            "queue_order": _num(slot.get("index"), 0), "status_detail": sab_post_message or _sab_text(slot.get("stage_log")) or str(slot.get("status") or ""), "transfer_phase": "sabnzbd",
            "integrity_status": "healthy" if status == "completed" else "unknown", "post_status": post,
            "post_progress": int(meta.get("import_progress", 0) or 0) if import_status in {"queued", "waiting", "importing", "failed", "completed"} else sab_post_progress,
            "post_progress_known": bool(import_status == "importing" or (not import_status and sab_post_progress_known)),
            "post_indeterminate": bool(post in {"queued", "verifying", "repairing", "extracting", "importing"} and not (import_status == "importing" or (not import_status and sab_post_progress_known))),
            "post_message": str(meta.get("import_message") or sab_post_message or pp), "automation_context": automation_context, "source": "nzb",
            "flat_output_requested": bool(meta.get("flat_output_requested")), "flat_output_done": bool(meta.get("flat_output_done")),
            "automation_label": automation_label, "automation_release_title": automation_release_title,
            "automation_destination": automation_destination, "display_name": automation_label or (visible_filename if bool(meta.get("browser_flattened")) and len(flat_names) == 1 else str(slot.get("filename") or meta.get("name") or "NZB package")),
            "source_filename": str(slot.get("filename") or ""), "import_status": import_status,
            "imported": bool(meta.get("imported")),
            "import_heartbeat_age_seconds": float(import_heartbeat_age),
            "import_stalled": bool(import_stalled),
            "release_failure_recorded": bool(meta.get("failure_feedback_recorded")),
            "release_failure_reason": str(meta.get("failure_reason") or ""),
            "filename_recovery_source": str(meta.get("filename_recovery_source") or ""), "filename_recovery_exact": bool(meta.get("filename_recovery_exact")),
            "filename_recovery_hint": str(meta.get("filename_recovery_hint") or ""), "filename_recovery_hint_source": str(meta.get("filename_recovery_hint_source") or ""),
            "verification_observed": bool(repair.get("verification_observed")), "repair_attempted": bool(repair.get("repair_attempted")),
            "par2_fetch_observed": bool(repair.get("par2_fetch_observed")), "repair_outcome": str(repair.get("repair_outcome") or "not_observed"),
            "repair_summary": str(repair.get("repair_summary") or ""), "failure_class": str(meta.get("import_failure_class") or repair.get("failure_class") or ""),
            "integrity_hold_fingerprint": str(meta.get("integrity_hold_fingerprint") or ""), "target_integrity_hold": bool(meta.get("target_integrity_hold")), "integrity_hold_distinct_releases": int(meta.get("integrity_hold_distinct_releases") or 0),
            "sab_fail_message": str(repair.get("sab_fail_message") or ""), "sab_stage_log": list(repair.get("sab_stage_log") or []),
            "postproc_seconds": int(repair.get("postproc_seconds") or 0), "recovery_blocks_reported": bool(repair.get("recovery_blocks_reported")),
            "collection_role": "payload", "is_auxiliary": False, "optional_missing": False, "missing_bytes": 0, "resumed_parts": 0,
        }

    def _collection_from_job(self, job: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
        status = str(job.get("status") or "queued")
        post = str(job.get("post_status") or "")
        if status == "completed" and post in {"queued", "verifying", "repairing", "extracting", "importing"}:
            package_status = "completed"
        else:
            package_status = status
        file_count = max(1, int(meta.get("file_count", 1) or 1))
        expected = max(0, int(job.get("expected_bytes", 0) or 0))
        downloaded = max(0, int(job.get("downloaded_bytes", 0) or 0))
        automation_context = dict(meta.get("automation_context") or {})
        automation_label, automation_release_title, automation_destination = _automation_identity(automation_context)
        package_name = str(meta.get("name") or job.get("collection_name") or "NZB package")
        return {
            "id": str(job["id"]), "name": package_name, "display_name": automation_label or package_name, "status": package_status,
            "priority": str(meta.get("priority") or "normal"), "category": ("One-time Media" if str(automation_context.get("source") or "")=="manual_media_grab" else "Automation" if automation_context else ""),
            "automation_context": automation_context, "automation_source": str(automation_context.get("source") or ""),
            "automation_label": automation_label, "automation_release_title": automation_release_title,
            "automation_destination": automation_destination, "source_filename": str(job.get("source_filename") or job.get("filename") or ""),
            "job_ids": [str(job["id"])],
            "files": file_count, "payload_files": file_count, "optional_files": 0, "optional_skipped_files": 0, "recovery_files": 0,
            "completed_files": file_count if status == "completed" else 0, "failed_files": file_count if status == "failed" else 0,
            "queued_files": file_count if status == "queued" else 0, "active_files": file_count if status in {"downloading", "retry_wait"} else 0,
            "expected_bytes": expected, "downloaded_bytes": downloaded, "speed_bps": int(job.get("speed_bps", 0) or 0), "eta_seconds": int(job.get("eta_seconds", 0) or 0), "peak_speed_bps": 0,
            "connections_used": int(job.get("connections_used", 0) or 0), "retry_count": 0, "recovered_parts": 0, "failed_parts": 0,
            "post_status": str(job.get("post_status") or ""), "post_progress": int(job.get("post_progress", 0) or 0),
            "post_progress_known": bool(job.get("post_progress_known")), "post_indeterminate": bool(job.get("post_indeterminate")),
            "post_message": str(job.get("post_message") or ""),
            "import_status": str(job.get("import_status") or ""),
            "imported": bool(job.get("imported")),
            "import_heartbeat_age_seconds": float(job.get("import_heartbeat_age_seconds", 0) or 0),
            "import_stalled": bool(job.get("import_stalled")),
            "release_failure_recorded": bool(job.get("release_failure_recorded")),
            "release_failure_reason": str(job.get("release_failure_reason") or ""),
            "verification_observed": bool(job.get("verification_observed")), "repair_attempted": bool(job.get("repair_attempted")),
            "par2_fetch_observed": bool(job.get("par2_fetch_observed")), "repair_outcome": str(job.get("repair_outcome") or "not_observed"),
            "repair_summary": str(job.get("repair_summary") or ""), "failure_class": str(job.get("failure_class") or ""),
            "integrity_hold_fingerprint": str(job.get("integrity_hold_fingerprint") or ""), "target_integrity_hold": bool(job.get("target_integrity_hold")), "integrity_hold_distinct_releases": int(job.get("integrity_hold_distinct_releases") or 0),
            "sab_fail_message": str(job.get("sab_fail_message") or ""), "sab_stage_log": list(job.get("sab_stage_log") or []),
            "postproc_seconds": int(job.get("postproc_seconds") or 0), "recovery_blocks_reported": bool(job.get("recovery_blocks_reported")),
            "health": {"state": "needs_attention" if str(job.get("import_status") or "")=="failed" else ("healthy" if status not in {"failed"} else "incomplete"), "label": "Import needs attention" if str(job.get("import_status") or "")=="failed" else ("✓ HEALTHY" if status not in {"failed"} else "Needs attention"), "missing_articles": 0,
                       "missing_bytes": 0, "recovery_blocks_available": None, "recovery_blocks_queued": None, "recovery_blocks_deferred": None,
                       "recovery_blocks_reported": bool(job.get("recovery_blocks_reported")), "repair_outcome": str(job.get("repair_outcome") or "not_observed")},
            "created_ts": _num(job.get("created_ts"), time.time()), "started_ts": _num(job.get("started_ts"), 0), "completed_ts": _num(job.get("completed_ts"), 0),
            "history_rank": int(_num(job.get("history_rank"), 10**9)),
            "average_speed_bps": 0, "duration_seconds": 0, "folder": str(job.get("path") or self.download_dir_getter()),
            "deferred_recovery_files": 0, "direct_unpack_status": "active" if str(job.get("post_status")) == "extracting" else "", "direct_unpack_progress": int(job.get("post_progress", 0) or 0),
        }

    def _statistics(self, history_root: dict[str, Any]) -> dict[str, Any]:
        stats = self._ensure_statistics_schema(self.state)
        tracking = _num(stats.get("tracking_since_ts"), time.time())
        legacy_total = max(0, int(_num(stats.get("legacy_baseline_total_downloaded_bytes"), 0)))
        legacy_files = max(0, int(_num(stats.get("legacy_baseline_completed_files"), 0)))
        legacy_transfer = max(0.0, _num(stats.get("legacy_baseline_transfer_seconds"), 0))
        legacy_peak = max(0, int(_num(stats.get("legacy_baseline_peak_speed_bps"), 0)))
        sab_total = max(0, int(_num(stats.get("sab_total_downloaded_bytes"), 0)))
        # Keep the formatted History aggregate as a non-persistent display fallback
        # until the exact server_stats request has completed.
        sab_total = max(sab_total, _sab_size_to_bytes(history_root.get("total_size")) if isinstance(history_root, dict) else 0)
        sab_transfer = max(0.0, _num(stats.get("sab_transfer_seconds"), 0))
        sab_timed_bytes = max(0, int(_num(stats.get("sab_timed_downloaded_bytes"), 0)))
        total = legacy_total + sab_total
        transfer = legacy_transfer + sab_transfer
        timed_bytes = (legacy_total if legacy_transfer > 0 else 0) + sab_timed_bytes
        average = int(timed_bytes / transfer) if transfer > 0 and timed_bytes > 0 else 0
        peak = max(legacy_peak, max(0, int(_num(stats.get("durable_peak_speed_bps"), 0))))
        accounted = self.state.get("statistics_accounted_jobs") if isinstance(self.state.get("statistics_accounted_jobs"), dict) else {}
        coverage = (100.0 * timed_bytes / total) if total > 0 else 0.0
        return {
            "tracking_since_ts": tracking,
            "total_downloaded_bytes": total,
            "completed_files": legacy_files + max(0, int(_num(stats.get("sab_completed_files"), 0))),
            "transfer_seconds": transfer,
            "peak_speed_bps": peak,
            "recovered_blocks": max(0, int(_num(stats.get("legacy_baseline_recovered_blocks"), 0))),
            "average_speed_bps": average,
            # Diagnostic provenance for Copy Diagnostics / future support work.
            "statistics_source": "durable-sab-ledger",
            "legacy_baseline_downloaded_bytes": legacy_total,
            "sab_total_downloaded_bytes": sab_total,
            "sab_server_total_observed_bytes": max(0, int(_num(stats.get("sab_server_total_observed_bytes"), 0))),
            "sab_timed_downloaded_bytes": sab_timed_bytes,
            "timed_downloaded_bytes": timed_bytes,
            "average_coverage_percent": round(max(0.0, min(100.0, coverage)), 2),
            "history_accounted_jobs": len(accounted),
            "history_backfill_complete": bool(int(_num(stats.get("history_backfill_complete"), 0))),
            "history_backfill_partial": bool(int(_num(stats.get("history_backfill_partial"), 0))),
            "history_backfill_slots_seen": max(0, int(_num(stats.get("history_backfill_slots_seen"), 0))),
            "last_reconciled_ts": max(0.0, _num(stats.get("statistics_last_reconciled_ts"), 0)),
            "peak_speed_persistent": True,
        }

    @staticmethod
    def _display_order_key(item: dict[str, Any]) -> tuple[Any, ...]:
        """Keep live queue order intact while ordering terminal history newest-first."""
        status = str(item.get("status") or "queued")
        priority_rank = {"high": 0, "normal": 1, "low": 2}
        if status in {"downloading", "queued", "retry_wait", "cancelling", "post_processing", "repair_needed"}:
            queue_order = _num(item.get("queue_order"), _num(item.get("created_ts"), 0))
            return (0, priority_rank.get(str(item.get("priority") or "normal"), 1), queue_order)
        completed = _num(item.get("completed_ts"), 0)
        created = _num(item.get("created_ts"), 0)
        started = _num(item.get("started_ts"), 0)
        history_rank = int(_num(item.get("history_rank"), 10**9))
        if completed > 0:
            return (1, 0, -completed, -created, str(item.get("id") or ""))
        if history_rank < 10**9:
            return (1, 1, history_rank, -created, str(item.get("id") or ""))
        terminal_hint = max(started, created)
        return (1, 2, -terminal_hint, -created, str(item.get("id") or ""))

    def _record_snapshot_build_sample(self, value_ms: float) -> None:
        self._snapshot_build_samples_ms.append(max(0.0, float(value_ms or 0.0)))
        if len(self._snapshot_build_samples_ms) > self._snapshot_sample_limit:
            del self._snapshot_build_samples_ms[:-self._snapshot_sample_limit]

    def _snapshot_percentile_telemetry(self) -> dict[str, Any]:
        rows=sorted(self._snapshot_build_samples_ms)
        if not rows:
            return {"snapshot_sample_count":0,"snapshot_p50_ms":0.0,"snapshot_p90_ms":0.0,"snapshot_p95_ms":0.0,"snapshot_p99_ms":0.0}
        def pct(q: float) -> float:
            index=max(0,min(len(rows)-1,int(round((len(rows)-1)*q))))
            return round(float(rows[index]),3)
        return {
            "snapshot_sample_count":len(rows),
            "snapshot_p50_ms":pct(0.50),"snapshot_p90_ms":pct(0.90),
            "snapshot_p95_ms":pct(0.95),"snapshot_p99_ms":pct(0.99),
        }

    def snapshot(self, scope: str = "all") -> dict[str, Any]:
        scope_mode = "live" if str(scope or "all").strip().casefold() == "live" else "all"
        now = time.time()
        same_scope_cache = bool(self._last_snapshot is not None and self._last_snapshot_scope == scope_mode)
        if same_scope_cache and now - self._last_snapshot_ts < self._snapshot_cache_seconds:
            return self._last_snapshot

        # v3.6.41: once a coherent presentation exists, a second HTTP caller does
        # not wait behind an in-flight snapshot build. This keeps diagnostics and
        # /api/downloads responsive even when the builder is briefly waiting for
        # serialized SAB control traffic. The returned copy is presentation-only;
        # it never drives reconciliation or destructive queue decisions.
        wait_started = time.monotonic()
        if same_scope_cache:
            acquired = self._snapshot_lock.acquire(timeout=0.08)
        else:
            # A cached snapshot for another scope cannot safely satisfy this caller.
            # Scope changes are user-driven and infrequent, so wait for the current
            # builder once rather than returning the wrong category shape.
            acquired = self._snapshot_lock.acquire()
        lock_wait_ms = max(0.0, (time.monotonic() - wait_started) * 1000.0)
        if not acquired:
            self._snapshot_lock_busy_returns += 1
            self._snapshot_lock_busy_last_ts = time.time()
            stale = dict(self._last_snapshot or {})
            stale["snapshot_scope"] = scope_mode
            stale["snapshot_stale"] = True
            stale["snapshot_stale_reason"] = "snapshot-build-in-progress"
            stale["snapshot_stale_age_seconds"] = max(0.0, time.time() - float(self._last_snapshot_ts or 0.0))
            telemetry = dict(stale.get("telemetry") or {})
            telemetry.update({
                "snapshot_lock_busy_returns": int(self._snapshot_lock_busy_returns),
                "snapshot_lock_busy_last_ts": float(self._snapshot_lock_busy_last_ts or 0.0),
                "snapshot_lock_wait_ms": round(lock_wait_ms, 3),
                "snapshot_last_build_ms": round(float(self._snapshot_last_build_ms or 0.0), 3),
                "snapshot_max_build_ms": round(float(self._snapshot_max_build_ms or 0.0), 3),
                "snapshot_slow_builds": int(self._snapshot_slow_builds),
                "snapshot_cache_seconds": round(float(self._snapshot_cache_seconds or 0.0), 3),
                **self._snapshot_percentile_telemetry(),
                "snapshot_sab_reconcile_last_ms": round(float(self._snapshot_sab_reconcile_last_ms or 0.0), 3),
                "snapshot_sab_reconcile_max_ms": round(float(self._snapshot_sab_reconcile_max_ms or 0.0), 3),
                "snapshot_provider_health_last_ms": round(float(self._snapshot_provider_health_last_ms or 0.0), 3),
                "snapshot_provider_health_max_ms": round(float(self._snapshot_provider_health_max_ms or 0.0), 3),
                "snapshot_shared_state_last_ms": round(float(self._snapshot_shared_state_last_ms or 0.0), 3),
                "snapshot_shared_state_max_ms": round(float(self._snapshot_shared_state_max_ms or 0.0), 3),
                "snapshot_shared_state_lock_skips": int(self._snapshot_shared_state_lock_skips),
                "snapshot_shared_state_lock_skip_last_ts": float(self._snapshot_shared_state_lock_skip_last_ts or 0.0),
                "snapshot_engine_status_last_ms": round(float(self._snapshot_engine_status_last_ms or 0.0), 3),
                "snapshot_engine_status_max_ms": round(float(self._snapshot_engine_status_max_ms or 0.0), 3),
                "snapshot_projection_last_ms": round(float(self._snapshot_projection_last_ms or 0.0), 3),
                "snapshot_projection_max_ms": round(float(self._snapshot_projection_max_ms or 0.0), 3),
                "snapshot_worst_build_ts": float(self._snapshot_worst_build_ts or 0.0),
                "snapshot_worst_phase": str(self._snapshot_worst_phase or ""),
                "snapshot_worst_phase_ms": round(float(self._snapshot_worst_phase_ms or 0.0), 3),
                "snapshot_other_last_ms": round(max(0.0, float(self._snapshot_last_build_ms or 0.0) - float(self._snapshot_sab_reconcile_last_ms or 0.0) - float(self._snapshot_provider_health_last_ms or 0.0) - float(self._snapshot_shared_state_last_ms or 0.0) - float(self._snapshot_engine_status_last_ms or 0.0) - float(self._snapshot_projection_last_ms or 0.0)), 3),
            })
            stale["telemetry"] = telemetry
            return stale

        try:
            now = time.time()
            same_scope_cache = bool(self._last_snapshot is not None and self._last_snapshot_scope == scope_mode)
            if same_scope_cache and now - self._last_snapshot_ts < self._snapshot_cache_seconds:
                return self._last_snapshot
            build_started = time.monotonic()
            result = self._snapshot_uncached(scope_mode=scope_mode)
            build_ms = max(0.0, (time.monotonic() - build_started) * 1000.0)
            self._snapshot_last_build_ms = build_ms
            if build_ms > self._snapshot_max_build_ms:
                self._snapshot_max_build_ms = build_ms
                self._snapshot_worst_build_ts = time.time()
                phases = {
                    "shared-state": float(self._snapshot_shared_state_last_ms or 0.0),
                    "engine-status": float(self._snapshot_engine_status_last_ms or 0.0),
                    "sab-reconcile": float(self._snapshot_sab_reconcile_last_ms or 0.0),
                    "provider-health": float(self._snapshot_provider_health_last_ms or 0.0),
                    "projection": float(self._snapshot_projection_last_ms or 0.0),
                }
                phases["other"] = max(0.0, build_ms - sum(phases.values()))
                self._snapshot_worst_phase = max(phases, key=phases.get) if phases else ""
                self._snapshot_worst_phase_ms = float(phases.get(self._snapshot_worst_phase, 0.0))
            self._record_snapshot_build_sample(build_ms)
            if build_ms >= 1000.0:
                self._snapshot_slow_builds += 1
            # Sequence/timestamp let the browser reject genuinely older state even
            # if a slow HTTP response arrives after a newer request.
            decorated = dict(result)
            self._snapshot_sequence += 1
            decorated["snapshot_seq"] = self._snapshot_sequence
            decorated["snapshot_generated_ts"] = time.time()
            decorated["snapshot_stale"] = False
            decorated["snapshot_scope"] = scope_mode
            telemetry = dict(decorated.get("telemetry") or {})
            telemetry.update({
                "snapshot_lock_busy_returns": int(self._snapshot_lock_busy_returns),
                "snapshot_lock_busy_last_ts": float(self._snapshot_lock_busy_last_ts or 0.0),
                "snapshot_lock_wait_ms": round(lock_wait_ms, 3),
                "snapshot_last_build_ms": round(build_ms, 3),
                "snapshot_max_build_ms": round(float(self._snapshot_max_build_ms or 0.0), 3),
                "snapshot_slow_builds": int(self._snapshot_slow_builds),
                "snapshot_cache_seconds": round(float(self._snapshot_cache_seconds or 0.0), 3),
                **self._snapshot_percentile_telemetry(),
                "snapshot_sab_reconcile_last_ms": round(float(self._snapshot_sab_reconcile_last_ms or 0.0), 3),
                "snapshot_sab_reconcile_max_ms": round(float(self._snapshot_sab_reconcile_max_ms or 0.0), 3),
                "snapshot_provider_health_last_ms": round(float(self._snapshot_provider_health_last_ms or 0.0), 3),
                "snapshot_provider_health_max_ms": round(float(self._snapshot_provider_health_max_ms or 0.0), 3),
                "snapshot_shared_state_last_ms": round(float(self._snapshot_shared_state_last_ms or 0.0), 3),
                "snapshot_shared_state_max_ms": round(float(self._snapshot_shared_state_max_ms or 0.0), 3),
                "snapshot_shared_state_lock_skips": int(self._snapshot_shared_state_lock_skips),
                "snapshot_shared_state_lock_skip_last_ts": float(self._snapshot_shared_state_lock_skip_last_ts or 0.0),
                "snapshot_engine_status_last_ms": round(float(self._snapshot_engine_status_last_ms or 0.0), 3),
                "snapshot_engine_status_max_ms": round(float(self._snapshot_engine_status_max_ms or 0.0), 3),
                "snapshot_projection_last_ms": round(float(self._snapshot_projection_last_ms or 0.0), 3),
                "snapshot_projection_max_ms": round(float(self._snapshot_projection_max_ms or 0.0), 3),
                "snapshot_worst_build_ts": float(self._snapshot_worst_build_ts or 0.0),
                "snapshot_worst_phase": str(self._snapshot_worst_phase or ""),
                "snapshot_worst_phase_ms": round(float(self._snapshot_worst_phase_ms or 0.0), 3),
                "snapshot_other_last_ms": round(max(0.0, float(self._snapshot_last_build_ms or 0.0) - float(self._snapshot_sab_reconcile_last_ms or 0.0) - float(self._snapshot_provider_health_last_ms or 0.0) - float(self._snapshot_shared_state_last_ms or 0.0) - float(self._snapshot_engine_status_last_ms or 0.0) - float(self._snapshot_projection_last_ms or 0.0)), 3),
            })
            decorated["telemetry"] = telemetry
            self._last_snapshot = decorated
            self._last_snapshot_scope = scope_mode
            self._last_snapshot_ts = time.time()
            return decorated
        finally:
            self._snapshot_lock.release()

    def snapshot_view(self, scope: str = "all", *, limit: int = 50, offset: int = 0, detail_id: str = "") -> dict[str, Any]:
        """Return scope-native Live, durable terminal pages, or one lazy detail row."""
        mode=str(scope or "all").strip().casefold()
        if mode=="detail":
            detail=self._terminal_detail_job(detail_id)
            if detail is None: return {"ok":False,"error":"Download history item was not found","jobs":[],"collections":[],"view":{"scope":"detail","total":0}}
            return {"ok":True,"jobs":[detail],"collections":[],"view":{"scope":"detail","total":1,"returned":1,"id":str(detail_id)}}
        if mode in {"completed","failed"}:
            base=self.snapshot(scope="live")
            page,total,matching_ids=self._terminal_history_page(mode,limit=limit,offset=offset)
            result=dict(base)
            result["jobs"]=page; result["collections"]=[]
            counts=dict(result.get("counts") or {})
            terminal_counts=self._terminal_counts()
            counts["completed"]=int(terminal_counts.get("completed") or 0)
            counts["failed"]=int(terminal_counts.get("failed") or 0)
            counts["cancelled"]=int(terminal_counts.get("cancelled") or 0)
            result["counts"]=counts
            start=max(0,int(offset or 0)); size=max(1,min(500,int(limit or 50)))
            view={"scope":mode,"offset":start,"limit":size,"returned":len(page),"total":total,"has_more":start+len(page)<total,"history_source":"newzdeck-terminal-index-v2","lazy_details":True,"page_native":True}
            if mode=="failed": view["matching_ids"]=matching_ids
            result["view"]=view
            return result
        snap=self.snapshot(scope="live" if mode=="live" else "all")
        if mode in {"all","full"}:
            result=dict(snap); result["view"]={"scope":"all","offset":0,"limit":len(snap.get("jobs") or []),"total":len(snap.get("jobs") or []),"has_more":False}; return result
        jobs=list(snap.get("jobs") or [])
        if mode=="live":
            active_post={"queued","waiting","verifying","repairing","extracting","importing","needs_password","needs_tool","needs_attention","blocked"}
            jobs=[job for job in jobs if str(job.get("status") or "").casefold() in {"queued","downloading","retry_wait","cancelling"} or (str(job.get("status") or "").casefold() not in {"failed","cancelled"} and str(job.get("post_status") or "").casefold() in active_post)]
        start=max(0,int(offset or 0)); size=max(1,min(500,int(limit or 50))); page=jobs[start:start+size]
        ids={str(job.get("id") or "") for job in page}; collections=[row for row in list(snap.get("collections") or []) if str(row.get("id") or "") in ids]
        result=dict(snap); result["jobs"]=page; result["collections"]=collections
        result["view"]={"scope":mode,"offset":start,"limit":size,"returned":len(page),"total":len(jobs),"has_more":start+len(page)<len(jobs),"scope_native_projection":True,"matching_ids":[str(job.get("id") or "") for job in jobs if str(job.get("id") or "")]}
        return result

    def _offline_job_from_meta(self, nzo_id: str, meta: dict[str, Any], now: float) -> dict[str, Any]:
        """Reconstruct one persisted job while SAB is temporarily unavailable.

        A process restart clears the in-memory last-view cache, but the shared ledger
        survives.  Terminal jobs must remain terminal during that reconnect window;
        otherwise old completed/imported downloads are falsely presented as a live
        Queue and can consume Automation queue depth until SAB responds again.
        """
        prior = self._job_last_view.get(nzo_id)
        if prior is not None:
            job = dict(prior)
            if str(job.get("status") or "") not in {"completed", "failed", "cancelled"}:
                job["speed_bps"] = 0
                job["connections_used"] = 0
                job["status_detail"] = "Download engine reconnecting…"
            return job

        expected = max(0, int(meta.get("expected_bytes", 0) or 0))
        completed_ts = _num(meta.get("completed_ts"), 0)
        terminal_status = str(meta.get("terminal_status") or "").casefold()
        import_status = str(meta.get("import_status") or "").casefold()
        transfer_complete = bool(
            terminal_status in {"completed", "failed", "cancelled"}
            or completed_ts > 0
            or meta.get("imported")
            or import_status in {"queued", "waiting", "importing", "failed", "completed"}
        )
        if transfer_complete:
            sab_status = "Failed" if terminal_status == "failed" else "Completed"
            slot = {
                "nzo_id": nzo_id,
                "status": sab_status,
                "filename": str(meta.get("name") or "NZB package"),
                "time_added": _num(meta.get("created_ts"), now),
                "completed": completed_ts or _num(meta.get("_updated_ts"), now),
                "mb": expected / (1024 * 1024) if expected else 0,
                "mbleft": 0,
                "percentage": 100,
                "storage": str(meta.get("resolved_output") or meta.get("output_hint") or ""),
                "stage_log": "Download engine reconnecting…",
            }
            job = self._job_from_slot(nzo_id, meta, slot, history=True)
            job["speed_bps"] = 0
            job["connections_used"] = 0
            job["status_detail"] = "Download complete • download engine reconnecting…" if job.get("status") == "completed" else "Download engine reconnecting…"
            return job

        created = _num(meta.get("created_ts"), now)
        return {
            "id": nzo_id, "identity": nzo_id, "collection_id": nzo_id,
            "collection_name": str(meta.get("name") or "NZB package"),
            "provider_id": str(meta.get("provider_id") or ""), "provider_name": "SABnzbd engine",
            "origin_provider_id": str(meta.get("provider_id") or ""), "group": "",
            "filename": str(meta.get("name") or "NZB package"), "kind": "file",
            "status": "queued", "expected_bytes": expected, "downloaded_bytes": 0, "actual_size": 0,
            "current_part": 0, "processed_parts": 0, "successful_parts": 0, "failed_parts": 0, "total_parts": 100,
            "speed_bps": 0, "eta_seconds": 0, "connections_used": 0, "path": "", "partial_path": "", "error": "",
            "created_ts": created, "started_ts": 0, "completed_ts": 0, "recovered_parts": 0, "retry_count": 0,
            "priority": str(meta.get("priority") or "normal"), "paused": bool(self.state.get("paused")),
            "queue_order": 0, "status_detail": "Waiting for built-in download engine",
            "transfer_phase": "sabnzbd", "integrity_status": "unknown", "post_status": "", "post_progress": 0,
            "post_message": "", "automation_context": dict(meta.get("automation_context") or {}),
            "source": "nzb", "collection_role": "payload", "is_auxiliary": False,
            "optional_missing": False, "missing_bytes": 0, "resumed_parts": 0,
        }

    def _control_degraded_snapshot(self, engine: dict[str, Any], now: float, error: str) -> dict[str, Any]:
        """Render durable NewzDeck state when SAB Queue/History cannot be read.

        Never renew an old raw SAB snapshot indefinitely. The r2 failure showed a
        job had already failed in SAB while NewzDeck kept presenting an old Queued
        snapshot as if it were fresh, which also fed the false engine-pause warning.
        During a sustained localhost read outage, show durable jobs explicitly as
        control-state unknown and suppress transfer KPIs until a fresh Queue read
        returns.
        """
        self._sab_control_degraded_snapshots += 1
        with self.lock:
            tracked = dict(self._tracked())
        jobs: list[dict[str, Any]] = []
        collections: list[dict[str, Any]] = []
        counts = {"queued": 0, "downloading": 0, "retry_wait": 0, "cancelling": 0,
                  "completed": 0, "failed": 0, "cancelled": 0}
        for nzo_id, meta in tracked.items():
            job = self._offline_job_from_meta(str(nzo_id), meta, now)
            status = str(job.get("status") or "queued")
            if status not in {"completed", "failed", "cancelled"}:
                job["status"] = "queued"
                job["speed_bps"] = 0
                job["eta_seconds"] = 0
                job["connections_used"] = 0
                job["status_detail"] = "SAB control channel refreshing • transfer state temporarily unknown"
                status = "queued"
            jobs.append(job)
            collections.append(self._collection_from_job(job, meta))
            counts[status if status in counts else "queued"] += 1
        jobs.sort(key=self._display_order_key)
        collections.sort(key=self._display_order_key)
        configured_capacity = self._total_managed_download_capacity()
        telemetry = {
            "engine_label": f"SABnzbd {SAB_VERSION} • adapter {ADAPTER_VERSION} • control channel refreshing",
            "network_rate_bps": 0, "decode_rate_bps": 0, "disk_rate_bps": 0,
            "soft_misses": 0, "native_parts": 0, "slot_utilization_pct": 0,
            "sab_control_degraded": True, "sab_control_error": str(error or "")[:300],
            "sab_read_resets": int(self._sab_read_resets),
            "sab_read_stale_uses": int(self._sab_read_stale_uses),
            "sab_control_degraded_snapshots": int(self._sab_control_degraded_snapshots),
            "sab_stale_snapshot_suppressed": int(self._sab_stale_snapshot_suppressed),
            **self._sab_http_transport_telemetry(),
            "engine_pause_mismatch": False, "engine_idle_paused": False,
            "active_card_continuity_bridges": int(self._active_continuity_bridges),
            "active_card_continuity_last_ts": float(self._active_continuity_last_ts),
            "visibility_continuity_bridges": int(self._visibility_bridges),
            "queued_visibility_continuity_bridges": int(self._queued_visibility_bridges),
            "visibility_continuity_open": int(len(self._visibility_bridge_open)),
            "visibility_continuity_last_ts": float(self._visibility_last_ts),
            "visibility_continuity_longest_gap_ms": int(self._visibility_longest_gap_ms),
            "sab_job_omission_events": int(self._sab_job_omission_events),
            "sab_job_omission_last_ts": float(self._sab_job_omission_last_ts),
            "bandwidth": {"enabled": False, "active": False},
        }
        return {
            "paused": bool(self.state.get("paused", False)),
            "jobs": jobs, "collections": collections, "counts": counts,
            "concurrent_downloads": 1, "folder": str(self.download_dir_getter()),
            "total_speed_bps": 0, "average_speed_bps": 0,
            "remaining_bytes": 0, "remaining_unknown": True, "queue_eta_seconds": 0,
            "post_processing_active": 0,
            "connections": {"active": 0, "live_active": 0, "open": 0,
                            "effective_capacity": configured_capacity, "capacity": configured_capacity,
                            "configured": configured_capacity, "pools": [],
                            "yenc": {"available": True, "workers": 0}},
            "telemetry": telemetry, "statistics": self._statistics({}),
            "engine": {**dict(engine or {}), "last_error": str(error or ""), "control_degraded": True},
        }

    def _untracked_queue_handoff_state(self, nzo_id: str, *, tombstoned: bool, now: float) -> tuple[float, bool, bool]:
        """Return orphan age, grace state and whether one warning should be emitted."""
        key = str(nzo_id or "").strip()
        first_seen = self._untracked_queue_first_seen_ts.setdefault(key, now)
        age = max(0.0, now - first_seen)
        in_grace = bool(not tombstoned and age < self._untracked_queue_grace_seconds)
        emit_warning = False
        if not in_grace and key not in self._untracked_queue_warned:
            self._untracked_queue_warned.add(key)
            emit_warning = True
        return age, in_grace, emit_warning

    def _observe_multiple_active_condition(self, signature: str, now: float) -> None:
        """Count distinct multi-active overlap episodes instead of poll samples."""
        signature = str(signature or "").strip()
        if not signature:
            self._multiple_active_slot_condition = ""
            self._multiple_active_slot_condition_since = 0.0
            return
        self._multiple_active_slot_samples += 1
        if signature != self._multiple_active_slot_condition:
            self._multiple_active_slot_corrections += 1
            self._multiple_active_slot_condition = signature
            self._multiple_active_slot_last_signature = signature
            self._multiple_active_slot_condition_since = now
            self._multiple_active_slot_last_ts = now

    def _observe_raw_sab_active_overlap(self, active_ids:list[str], foreground_id:str, now:float) -> None:
        """Track raw SAB slot-status overlap without calling it a UI correction."""
        ids=[str(x or '').strip() for x in active_ids if str(x or '').strip()]
        count=len(ids)
        active=count>1
        self._raw_sab_active_slot_count=count
        self._raw_sab_active_slot_examples=ids[:3]
        self._raw_sab_foreground_id=str(foreground_id or '')
        if active:
            self._raw_sab_active_overlap_samples+=1
            if not self._raw_sab_active_overlap_active:
                self._raw_sab_active_overlap_episodes+=1
                self._raw_sab_active_overlap_since=now
            self._raw_sab_active_overlap_active=True
            self._raw_sab_active_overlap_last_ts=now
        else:
            self._raw_sab_active_overlap_active=False
            self._raw_sab_active_overlap_since=0.0

    def _snapshot_uncached(self, scope_mode: str = "all") -> dict[str, Any]:
        scope_mode = "live" if str(scope_mode or "all").strip().casefold() == "live" else "all"
        now = time.time()
        self._refresh_shared_state_for_snapshot(max_wait_seconds=0.0)
        engine_started = time.monotonic()
        engine = self.engine_status_cached()
        engine_ms = max(0.0, (time.monotonic() - engine_started) * 1000.0)
        self._snapshot_engine_status_last_ms = engine_ms
        self._snapshot_engine_status_max_ms = max(self._snapshot_engine_status_max_ms, engine_ms)
        if not engine.get("ready"):
            # Never show a queue badge with an empty Downloads page. If the private
            # engine is provisioning/reconnecting, render tracked NewzDeck jobs from
            # their last known view (or a queued placeholder) until SAB is reachable.
            if scope_mode == "live":
                presentation_index=self._presentation_index_snapshot()
                tracked=dict(presentation_index.get("active_jobs") or {})
            else:
                with self.lock:
                    tracked = dict(self._tracked())
            jobs: list[dict[str, Any]] = []
            collections: list[dict[str, Any]] = []
            counts = {"queued": 0, "downloading": 0, "retry_wait": 0, "cancelling": 0, "completed": 0, "failed": 0, "cancelled": 0}
            terminal_skips = 0
            terminal_counts = dict((presentation_index.get("terminal_counts") or {}) if scope_mode=="live" else {"completed": 0, "failed": 0, "cancelled": 0})
            for nzo_id, meta in tracked.items():
                prior = self._job_last_view.get(nzo_id) or {}
                terminal_hint = str(meta.get("terminal_status") or prior.get("status") or "").casefold()
                post_hint = str(meta.get("post_status") or prior.get("post_status") or "").casefold()
                if scope_mode == "live" and terminal_hint in terminal_counts and post_hint not in {"queued", "waiting", "verifying", "repairing", "extracting", "importing", "needs_password", "needs_tool", "needs_attention", "blocked", "failed", "cancelled"}:
                    terminal_counts[terminal_hint] += 1
                    terminal_skips += 1
                    continue
                # Reconstruct from durable ledger state.  A fresh process has no
                # _job_last_view yet, so completed/imported records must not fall
                # through to a synthetic Queued placeholder while SAB reconnects.
                job = self._offline_job_from_meta(nzo_id, meta, now)
                jobs.append(job)
                collections.append(self._collection_from_job(job, meta))
                status = str(job.get("status") or "queued")
                if not (scope_mode == "live" and status in {"completed","failed","cancelled"}):
                    counts[status if status in counts else "queued"] += 1
            jobs.sort(key=self._display_order_key)
            collections.sort(key=self._display_order_key)
            for terminal_status, terminal_count in terminal_counts.items():
                counts[terminal_status] += int(terminal_count)
            if scope_mode == "live":
                self._snapshot_scope_native_live_builds += 1
                self._snapshot_scope_native_terminal_skips += terminal_skips
                self._snapshot_scope_native_last_projected_jobs = len(jobs)
            configured_capacity = self._total_managed_download_capacity()
            result = {"paused": bool(self.state.get("paused")), "jobs": jobs, "counts": counts, "concurrent_downloads": 1,
                      "folder": str(self.download_dir_getter()), "total_speed_bps": 0, "average_speed_bps": 0,
                      "remaining_bytes": sum(max(0, int(j.get("expected_bytes", 0) or 0) - int(j.get("downloaded_bytes", 0) or 0)) for j in jobs if j.get("status") in {"queued", "downloading", "retry_wait"}),
                      "queue_eta_seconds": 0, "post_processing_active": 0,
                      "connections": {"active": 0, "live_active": 0, "open": 0, "effective_capacity": configured_capacity, "capacity": configured_capacity, "configured": configured_capacity, "pools": [], "yenc": {"available": True, "workers": 0}},
                      "collections": collections, "telemetry": {"engine_label": f"SABnzbd {SAB_VERSION} • adapter {ADAPTER_VERSION} • {'provisioning' if engine.get('provisioning') else 'reconnecting'}", "network_rate_bps": 0, "decode_rate_bps": 0, "disk_rate_bps": 0, "soft_misses": 0, "native_parts": 0, "slot_utilization_pct": 0, "active_card_continuity_bridges": int(self._active_continuity_bridges), "active_card_continuity_last_ts": float(self._active_continuity_last_ts), "visibility_continuity_bridges": int(self._visibility_bridges), "queued_visibility_continuity_bridges": int(self._queued_visibility_bridges), "visibility_continuity_open": int(len(self._visibility_bridge_open)), "visibility_continuity_last_ts": float(self._visibility_last_ts), "visibility_continuity_longest_gap_ms": int(self._visibility_longest_gap_ms), "sab_job_omission_events": int(self._sab_job_omission_events), "sab_job_omission_last_ts": float(self._sab_job_omission_last_ts), "unexpected_sab_pause_bridges": int(self._unexpected_sab_pause_bridges), "unexpected_sab_pause_last_ts": float(self._unexpected_sab_pause_last_ts), "unexpected_sab_pause_active": bool(self._unexpected_sab_pause_bridge_open), "removed_orphan_cleanup_count": int(self._orphan_removed_cleanup_count), "removed_orphan_cleanup_last_ts": float(self._orphan_removed_cleanup_last_ts), "sab_queue_fetches": int(self._live_queue_fetches), "sab_queue_reuses": int(self._live_queue_reuses), "import_progress_persist_writes": int(self._import_progress_persist_writes), "import_progress_persist_skips": int(self._import_progress_persist_skips), "unsafe_output_fallback_rejections": int(self._unsafe_output_fallback_rejections),
                                "multi_episode_output_rejections": int(self._multi_episode_output_rejections), "recovered_import_reconciliations": int(self._recovered_import_reconciliations), "recovered_import_last_ts": float(self._recovered_import_last_ts or 0.0), "recovered_pause_resumes": int(self._recovered_pause_resumes), "recovered_pause_resume_last_ts": float(self._recovered_pause_resume_last_ts or 0.0), "sab_launch_cooldowns": int(self._ensure_launch_cooldowns), **self._sab_http_transport_telemetry(), "bandwidth": {"enabled": False, "active": False}},
                      "statistics": self._statistics({}), "engine": engine}
            self._last_snapshot, self._last_snapshot_ts = result, now
            return result
        sab_reconcile_started = time.monotonic()
        try:
            queue_payload, history_payload = self._queue_and_history(live=True)
            qroot, qslots = self._queue_slots(queue_payload)
            hroot, hslots = self._history_slots(history_payload)
            queue_read_fresh = bool(qroot.get("_newzdeck_fresh", True))
            history_read_fresh = bool(hroot.get("_newzdeck_fresh", True))

            # v3.6.50 keeps presentation reconciliation non-destructive. The
            # background sampler owns fresh Queue cleanup, while the completion
            # worker owns adoption/import/failure/terminal persistence.

            sab_reconcile_ms = max(0.0, (time.monotonic() - sab_reconcile_started) * 1000.0)
            self._snapshot_sab_reconcile_last_ms = sab_reconcile_ms
            self._snapshot_sab_reconcile_max_ms = max(self._snapshot_sab_reconcile_max_ms, sab_reconcile_ms)
            # A bounded live-reader contention warning is transient. Once a fresh
            # Queue+History pair succeeds, do not keep presenting that recovered
            # condition as the engine's current last_error indefinitely.
            if queue_read_fresh and history_read_fresh and self._last_error == "SAB Queue/History reader is busy":
                self._last_error = ""
                engine = dict(engine)
                engine["last_error"] = ""
                engine["last_error_recovered"] = True

            bridge_remaining_hint = _mb_to_bytes(qroot.get("mbleft"))
            if bridge_remaining_hint <= 0:
                bridge_remaining_hint = sum(
                    _mb_to_bytes(x.get("mbleft")) for x in qslots if isinstance(x, dict)
                )
            # Cached queue data is presentation fallback only. It must never drive
            # Resume/engine-pause recovery as though it were current engine truth.
            if queue_read_fresh:
                bridged_pause = self._bridge_unexpected_sab_pause(
                    qroot, engine, now,
                    has_transfer_work=bool(qslots) or bridge_remaining_hint > 0,
                )
                if bridged_pause is not None:
                    return bridged_pause
                self._last_coherent_sab_snapshot_ts = now
        except Exception as exc:
            sab_reconcile_ms = max(0.0, (time.monotonic() - sab_reconcile_started) * 1000.0)
            self._snapshot_sab_reconcile_last_ms = sab_reconcile_ms
            self._snapshot_sab_reconcile_max_ms = max(self._snapshot_sab_reconcile_max_ms, sab_reconcile_ms)
            self._last_error = str(exc)
            coherent_age = now - float(self._last_coherent_sab_snapshot_ts or 0.0)
            if self._last_snapshot is not None and self._last_snapshot_scope == scope_mode and coherent_age <= 1.5:
                self._sab_read_stale_uses += 1
                stale = dict(self._last_snapshot)
                stale["paused"] = bool(self.state.get("paused", False))
                stale["engine"] = {**engine, "last_error": str(exc), "control_degraded": True}
                stale_tel = dict(stale.get("telemetry") or {})
                stale_tel["sab_control_degraded"] = True
                stale_tel["sab_control_error"] = str(exc)[:300]
                stale_tel["engine_pause_mismatch"] = False
                stale_tel["unexpected_sab_pause_active"] = False
                stale["telemetry"] = stale_tel
                return stale
            self._sab_stale_snapshot_suppressed += 1
            return self._control_degraded_snapshot(engine, now, str(exc))
        queue_by = {str(x.get("nzo_id") or x.get("id") or ""): x for x in qslots}
        hist_by = {str(x.get("nzo_id") or x.get("id") or ""): x for x in hslots}
        total_speed = _kb_to_bps(qroot.get("kbpersec"))
        aggregate_status = str(qroot.get("status") or "").casefold()
        queue_paused = bool(qroot.get("paused", False)) or aggregate_status == "paused"

        # SAB exposes both an aggregate queue state and per-slot state. During a
        # healthy transfer the aggregate queue can remain Downloading while the
        # foreground slot transiently says Queued between internal article/file
        # transitions. Resolve a single foreground package from the aggregate
        # signal so NewzDeck's Active tab stays stable.
        explicit_active_slots = sorted(
            [
                x for x in qslots
                if str(x.get("status") or "").casefold() in {"downloading", "fetching"}
                and str(x.get("nzo_id") or x.get("id") or "")
            ],
            key=lambda x: _num(x.get("index"), 10**9),
        )
        explicit_active_ids = [str(x.get("nzo_id") or x.get("id") or "") for x in explicit_active_slots]
        foreground_id = explicit_active_ids[0] if explicit_active_ids else ""
        self._observe_raw_sab_active_overlap(explicit_active_ids,foreground_id,now)
        visible_multi_active_signature = ""
        # Keep SAB's aggregate Downloading state as a recovery signal, but do not use
        # that aggregate flag alone to promote an arbitrary Queued slot to Active.
        # v3.5.6 could therefore render a false Active package with 0 B/s / 0 sockets.
        queue_active_signal = bool(foreground_id) or (not queue_paused and aggregate_status in {"downloading", "fetching"})
        queue_remaining_hint = _mb_to_bytes(qroot.get("mbleft"))
        if queue_remaining_hint <= 0:
            queue_remaining_hint = sum(_mb_to_bytes(x.get("mbleft")) for x in qslots if isinstance(x, dict))
        has_engine_transfer_work = bool(queue_read_fresh and (qslots or queue_remaining_hint > 0))
        engine_pause_mismatch = self._observe_engine_pause_intent(
            qroot, now, has_transfer_work=has_engine_transfer_work,
        )
        provider_health_started = time.monotonic()
        provider_health = self._provider_health_cached_snapshot()
        if queue_read_fresh:
            provider_health = self._recover_zero_socket_transfer(
                queue_active=queue_active_signal, queue_paused=queue_paused, total_speed=total_speed,
                remaining_bytes=queue_remaining_hint, health=provider_health,
            )
        # A cached Queue sample cannot prove a provider stall. The background
        # provider-health proof above is presentation-only until fresh Queue truth
        # permits the existing bounded recovery state machine to act.
        provider_health_ms = max(0.0, (time.monotonic() - provider_health_started) * 1000.0)
        self._snapshot_provider_health_last_ms = provider_health_ms
        self._snapshot_provider_health_max_ms = max(self._snapshot_provider_health_max_ms, provider_health_ms)
        projection_started = time.monotonic()
        actual_active_connections = int(provider_health.get("active_connections", 0) or 0)
        provider_summary = str(provider_health.get("summary") or "").strip()
        engine_warning_summary = str((provider_health.get("engine_warnings") or [""])[0] or "").strip()
        disk_error = str(provider_health.get("disk_error") or "").strip()
        disk_fault = bool(disk_error)
        if disk_fault:
            self._engine_fault = disk_error
            self._engine_fault_last_ts = now
            self._resume_intent_event.clear()
            engine_pause_mismatch = False
        elif self._engine_fault and now - self._engine_fault_last_ts > 15.0:
            self._engine_fault = ""
        presentation = self._presentation_transfer_telemetry(
            raw_speed_bps=total_speed, remaining_bytes=queue_remaining_hint,
            queue_active=queue_active_signal, queue_paused=queue_paused,
            live_connections=actual_active_connections,
        )
        display_speed = int(presentation.get("speed_bps", 0) or 0)
        display_connections = int(presentation.get("connections", 0) or 0)
        if not foreground_id and not queue_paused and (display_speed > 0 or display_connections > 0):
            ordered = sorted(qslots, key=lambda x: _num(x.get("index"), 10**9))
            for candidate in ordered:
                candidate_status = str(candidate.get("status") or "").casefold()
                candidate_id = str(candidate.get("nzo_id") or candidate.get("id") or "")
                if candidate_id and candidate_status not in {"paused", "propagating"}:
                    foreground_id = candidate_id
                    break

        jobs: list[dict[str, Any]] = []
        collections: list[dict[str, Any]] = []
        counts = {"queued": 0, "downloading": 0, "retry_wait": 0, "cancelling": 0, "completed": 0, "failed": 0, "cancelled": 0}
        terminal_skips = 0
        if scope_mode == "live":
            presentation_index=self._presentation_index_snapshot()
            tracked=dict(presentation_index.get("active_jobs") or {})
            terminal_counts={"completed":int((presentation_index.get("terminal_counts") or {}).get("completed") or 0),
                             "failed":int((presentation_index.get("terminal_counts") or {}).get("failed") or 0),
                             "cancelled":int((presentation_index.get("terminal_counts") or {}).get("cancelled") or 0)}
            terminal_skips=max(0,int(presentation_index.get("tracked_total") or 0)-len(tracked))
        else:
            terminal_counts = {"completed": 0, "failed": 0, "cancelled": 0}
            with self.lock:
                tracked = dict(self._tracked())

        # SAB can occasionally expose aggregate Downloading/speed/remaining while its
        # per-job slots list is temporarily empty during internal queue reshaping.
        # Choose one durable foreground owner from the last coherent NewzDeck view so
        # that aggregate activity never turns into "0 active" or destroys ownership.
        aggregate_live_signal = bool(
            not queue_paused and (
                aggregate_status in {"downloading", "fetching"}
                or total_speed > 0 or display_speed > 0
                or actual_active_connections > 0 or display_connections > 0
            )
        )
        aggregate_owner_id = str(foreground_id or "")
        if aggregate_live_signal and not aggregate_owner_id:
            candidates: list[tuple[tuple[Any, ...], str]] = []
            for candidate_id, candidate_meta in tracked.items():
                if not isinstance(candidate_meta, dict) or candidate_meta.get("pending_submit"):
                    continue
                if str(candidate_meta.get("terminal_status") or "").casefold() in {"completed", "failed", "cancelled"}:
                    continue
                prior = self._job_last_view.get(candidate_id) or {}
                prior_status = str(prior.get("status") or "").casefold()
                if prior_status in {"completed", "failed", "cancelled"}:
                    continue
                score = (
                    1 if prior_status == "downloading" else 0,
                    1 if self._active_latch_until.get(candidate_id, 0.0) > now else 0,
                    self._job_last_seen_ts.get(candidate_id, 0.0),
                    -_num(candidate_meta.get("created_ts"), now),
                )
                candidates.append((score, str(candidate_id)))
            if candidates:
                candidates.sort(reverse=True)
                aggregate_owner_id = candidates[0][1]

        for nzo_id, meta in tracked.items():
            queue_slot = queue_by.get(nzo_id)
            history_slot = hist_by.get(nzo_id)
            history_status = str((history_slot or {}).get("status") or "").casefold()
            prior = self._job_last_view.get(nzo_id) or {}
            prior_status_hint = str(prior.get("status") or "").casefold()
            terminal_hint = str(meta.get("terminal_status") or "").casefold()
            if not terminal_hint and history_status in terminal_counts:
                terminal_hint = history_status
            if not terminal_hint and prior_status_hint in terminal_counts:
                terminal_hint = prior_status_hint
            post_hint = str(meta.get("post_status") or prior.get("post_status") or "").casefold()
            active_post_hint = post_hint in {"queued", "waiting", "verifying", "repairing", "extracting", "importing", "needs_password", "needs_tool", "needs_attention", "blocked", "failed", "cancelled"}
            # v3.6.52 scope-native Live projection: terminal-only tracked history
            # does not build heavyweight job/collection dictionaries merely to be
            # thrown away by snapshot_view(). Global KPIs must still match the full
            # presentation, though: NewzDeck's durable ledger intentionally retains
            # older imported records after SAB History ages them out, and those retired
            # ledger-only records are not visible cards/counts in a healthy full view.
            # Count only a terminal SAB History row, or the existing brief Completed
            # continuity case where a prior visible Completed card bridges one History
            # omission. A live Queue echo or non-terminal History/post-processing state
            # always remains projected so visibility/cleanup invariants are preserved.
            terminal_history = history_status if history_status in terminal_counts else ""
            history_nonterminal = bool(history_slot is not None and not terminal_history)
            if scope_mode == "live" and queue_slot is None and not history_nonterminal and terminal_hint in terminal_counts and not active_post_hint:
                if terminal_history:
                    terminal_counts[terminal_history] += 1
                elif history_slot is None and terminal_hint == "completed" and prior_status_hint == "completed":
                    terminal_counts["completed"] += 1
                terminal_skips += 1
                continue
            if bool(meta.get("pending_submit")):
                job = self._offline_job_from_meta(nzo_id, meta, now)
                job["status"] = "queued"
                job["status_detail"] = "Queued • handing off to built-in download engine"
                jobs.append(job)
                collections.append(self._collection_from_job(job, meta))
                counts["queued"] += 1
                continue
            prior_status = str(prior.get("status") or "").casefold()

            # Completion is monotonic for a SAB NZO id. During SAB's queue→history
            # handoff the same id can transiently appear in both feeds, or a stale
            # queue slot can be observed one poll after history already says Completed.
            # Prefer terminal completion so the UI never resurrects it as Queued.
            meta_terminal = str(meta.get("terminal_status") or "").casefold()
            if queue_slot is not None and meta_terminal == "completed" and bool(meta.get("imported")):
                # This should have been removed by _cleanup_proven_stale_queue_duplicates.
                # If SAB rejected deletion, never hide live transfer bytes behind a
                # Completed card. Surface it as a stopping/corrupt duplicate.
                slot = queue_slot
                history = False
            elif history_slot is not None and history_status == "completed":
                slot = history_slot
                history = True
            elif prior_status == "completed" and history_slot is None:
                # If history itself is briefly omitted, keep the last completed view
                # rather than trusting a stale non-terminal queue echo for the same id.
                prior = self._job_last_view.get(nzo_id)
                if prior is not None:
                    job = dict(prior)
                    self._job_missing_since.pop(nzo_id, None)
                    self._job_fresh_missing_since.pop(nzo_id, None)
                    self._close_visibility_bridge(nzo_id)
                    jobs.append(job)
                    collections.append(self._collection_from_job(job, meta))
                    counts["completed"] += 1
                    continue
                slot = queue_slot
                history = False
            elif queue_slot is not None:
                slot = queue_slot
                history = False
            else:
                slot = history_slot
                history = slot is not None
            if slot is None:
                missing_since = self._job_missing_since.setdefault(nzo_id, now)
                # A slot can disappear from SAB while aggregate transfer telemetry keeps
                # proving that the queue is active. Never convert that observation gap
                # into lost ownership. Bridge the selected foreground package from the
                # last coherent view (or durable metadata) until SAB exposes its slot again.
                prior = self._job_last_view.get(nzo_id)
                prior_status = str((prior or {}).get("status") or "")
                aggregate_bridge = bool(aggregate_live_signal and nzo_id == aggregate_owner_id)
                continuity_bridge = self._active_continuity_allowed(
                    nzo_id, now, prior_status=prior_status, queue_paused=queue_paused,
                    foreground_id=foreground_id, slot_status="",
                )
                if aggregate_bridge or continuity_bridge:
                    self._job_fresh_missing_since.pop(nzo_id, None)
                    self._close_visibility_bridge(nzo_id)
                    job = dict(prior) if prior is not None else self._offline_job_from_meta(nzo_id, meta, now)
                    if str(job.get("status") or "").casefold() not in {"completed", "failed", "cancelled"}:
                        job["status"] = "downloading"
                        if continuity_bridge and not aggregate_bridge:
                            job["status_detail"] = "Downloading • holding Active through SAB queue handoff"
                            self._mark_active_bridge(nzo_id, now)
                        else:
                            job["status_detail"] = "Downloading • SAB is refreshing queue details"
                            # Aggregate speed/socket/Downloading telemetry is positive
                            # evidence that the selected durable owner is still live.
                            # Refresh the continuity lease so a long slot omission does
                            # not expire merely because SAB kept exposing only aggregate data.
                            self._confirm_active_owner(nzo_id, now)
                        if display_speed > 0:
                            job["speed_bps"] = display_speed
                        if display_connections > 0:
                            job["connections_used"] = display_connections
                        expected_for_job = max(0, int(job.get("expected_bytes", 0) or 0))
                        if expected_for_job > 0 and queue_remaining_hint > 0:
                            aggregate_done = max(0, expected_for_job - min(expected_for_job, queue_remaining_hint))
                            job["downloaded_bytes"] = max(int(job.get("downloaded_bytes", 0) or 0), aggregate_done)
                            if display_speed > 0:
                                job["eta_seconds"] = int(min(expected_for_job, queue_remaining_hint) / display_speed)
                        self._active_latch_until[nzo_id] = now + 8.0
                        self._job_last_seen_ts[nzo_id] = now
                        self._job_last_view[nzo_id] = dict(job)
                    jobs.append(job)
                    collections.append(self._collection_from_job(job, meta))
                    counts[job["status"] if job["status"] in counts else "queued"] += 1
                    continue

                # v3.6.28 durable visibility invariant: once NewzDeck owns a
                # non-terminal SAB job, one or many slot-omission observations may
                # change how certain the live status is, but may not make the card
                # disappear. Explicit user tombstones and terminal SAB history still
                # win immediately. Stale ownership is released only after the existing
                # retention window expires while *both* Queue and History are fresh.
                context = meta.get("automation_context") if isinstance(meta.get("automation_context"), dict) else {}
                retain_seconds = 48 * 3600 if _is_smart_import_context(context) else 120.0
                already_released = float(meta.get("ownership_released_ts", 0) or 0) > 0
                fresh_absence = bool(queue_read_fresh and history_read_fresh)
                if fresh_absence:
                    fresh_missing_since = self._job_fresh_missing_since.setdefault(nzo_id, now)
                else:
                    self._job_fresh_missing_since.pop(nzo_id, None)
                    fresh_missing_since = 0.0
                if already_released:
                    self._close_visibility_bridge(nzo_id)
                    self._job_fresh_missing_since.pop(nzo_id, None)
                    continue
                if fresh_absence and not aggregate_live_signal and fresh_missing_since > 0 and now - fresh_missing_since > retain_seconds:
                    if scope_mode == "live":
                        self._queue_snapshot_state_patch(nzo_id,"release_ownership")
                    else:
                        with self.lock:
                            live_meta=self._tracked().get(nzo_id)
                            if isinstance(live_meta,dict):
                                live_meta["ownership_released_ts"] = now
                                live_meta["ownership_released_reason"] = "missing from fresh SAB Queue/History after retention window"
                                self._touch_job_locked(live_meta)
                            self._request_deferred_state_persist()
                    self._job_last_view.pop(nzo_id, None)
                    self._job_last_seen_ts.pop(nzo_id, None)
                    self._job_fresh_missing_since.pop(nzo_id, None)
                    self._active_latch_until.pop(nzo_id, None)
                    self._job_active_confirmed_ts.pop(nzo_id, None)
                    self._active_bridge_open.discard(nzo_id)
                    self._close_visibility_bridge(nzo_id)
                    self._job_queued_observations.pop(nzo_id, None)
                    self._event("warning", "Released stale SAB ownership record without removal tombstone",
                                nzo_id=nzo_id, automation=bool(context), missing_seconds=int(now - missing_since))
                    continue

                bridge_job = dict(prior) if prior is not None else self._offline_job_from_meta(nzo_id, meta, now)
                bridge_status = str(bridge_job.get("status") or "queued").casefold()
                if bridge_status not in {"completed", "failed", "cancelled"}:
                    if nzo_id not in self._visibility_bridge_open:
                        self._sab_job_omission_events += 1
                        self._sab_job_omission_last_ts = now
                    # If the longer Active lease has expired, keep the package
                    # visible but do not pretend its transfer status is still proven.
                    if bridge_status == "downloading":
                        bridge_job["status"] = "queued"
                        bridge_status = "queued"
                    bridge_job["speed_bps"] = 0
                    bridge_job["eta_seconds"] = 0
                    bridge_job["connections_used"] = 0
                    if bridge_status == "cancelling":
                        bridge_job["status_detail"] = "Stopping • awaiting SAB confirmation"
                    elif bridge_status == "retry_wait":
                        bridge_job["status_detail"] = "Waiting • refreshing SAB status"
                    else:
                        bridge_job["status_detail"] = "Queued • refreshing SAB status"
                    self._mark_visibility_bridge(
                        nzo_id, now, missing_since=missing_since, prior_status=bridge_status
                    )
                    jobs.append(bridge_job)
                    collections.append(self._collection_from_job(bridge_job, meta))
                    counts[bridge_job["status"] if bridge_job["status"] in counts else "queued"] += 1
                continue
            self._job_missing_since.pop(nzo_id, None)
            self._job_fresh_missing_since.pop(nzo_id, None)
            self._close_visibility_bridge(nzo_id)
            if meta.get("ownership_released_ts"):
                if scope_mode == "live":
                    self._queue_snapshot_state_patch(nzo_id,"restore_ownership")
                else:
                    with self.lock:
                        live_meta=self._tracked().get(nzo_id)
                        if isinstance(live_meta,dict):
                            live_meta.pop("ownership_released_ts",None)
                            live_meta.pop("ownership_released_reason",None)
                            self._touch_job_locked(live_meta)
                            self._request_deferred_state_persist()
            job = self._job_from_slot(nzo_id, meta, slot, history=history)
            if not history and str(meta.get("terminal_status") or "").casefold() == "completed" and bool(meta.get("imported")):
                job["status"] = "cancelling"
                job["status_detail"] = "Stopping stale duplicate • this release was already imported"
                job["speed_bps"] = 0
                job["eta_seconds"] = 0
            if not history:
                slot_status = str(slot.get("status") or "").casefold()
                prior = self._job_last_view.get(nzo_id) or {}
                prior_was_active = str(prior.get("status") or "").casefold() == "downloading"
                prior_done = max(0, int(prior.get("downloaded_bytes", 0) or 0))
                current_done = max(0, int(job.get("downloaded_bytes", 0) or 0))
                expected_now = max(0, int(job.get("expected_bytes", 0) or 0))
                if prior_done > current_done and prior_was_active:
                    corrected_done = min(expected_now, prior_done) if expected_now > 0 else prior_done
                    if corrected_done > current_done:
                        job["downloaded_bytes"] = corrected_done
                        current_done = corrected_done
                        if expected_now > 0:
                            corrected_pct = max(0, min(100, int(round(corrected_done * 100.0 / expected_now))))
                            job["current_part"] = max(int(job.get("current_part", 0) or 0), corrected_pct)
                            job["processed_parts"] = max(int(job.get("processed_parts", 0) or 0), corrected_pct)
                            job["successful_parts"] = max(int(job.get("successful_parts", 0) or 0), corrected_pct)
                        self._progress_regression_corrections += 1
                        self._progress_regression_last_ts = now
                progress_advanced = current_done > prior_done
                # Queue mode is one package at a time. SAB can briefly echo multiple
                # slots as Downloading around internal handoffs; only the selected
                # queue-order foreground owner is Active. If SAB exposes no explicit
                # foreground, actual byte progress may identify one.
                direct_active = (nzo_id == foreground_id) or (not foreground_id and progress_advanced)
                if slot_status in {"downloading", "fetching"} and foreground_id and nzo_id != foreground_id:
                    job["status"] = "queued"
                    job["speed_bps"] = 0
                    job["eta_seconds"] = 0
                    job["connections_used"] = 0
                    job["status_detail"] = "Queued • waiting behind foreground package"
                continuity_active = False
                genuinely_active = direct_active
                if direct_active:
                    self._confirm_active_owner(nzo_id, now)
                    self._active_latch_until[nzo_id] = now + 8.0
                    self._job_queued_observations[nzo_id] = 0
                elif (job.get("status") == "queued" and prior_was_active and not queue_paused
                      and slot_status not in {"paused", "propagating"}
                      and (not foreground_id or foreground_id == nzo_id)):
                    observations = self._job_queued_observations.get(nzo_id, 0) + 1
                    self._job_queued_observations[nzo_id] = observations
                    continuity_active = self._active_continuity_allowed(
                        nzo_id, now, prior_status="downloading", queue_paused=queue_paused,
                        foreground_id=foreground_id, slot_status=slot_status,
                    )
                    # The original observation/latch gate remains as the fast path. The
                    # continuity lease handles the longer SAB file-boundary gaps that can
                    # outlive 8 seconds while the underlying transfer keeps progressing.
                    if observations < 4 or self._active_latch_until.get(nzo_id, 0.0) > now or continuity_active:
                        genuinely_active = True
                        if continuity_active:
                            self._mark_active_bridge(nzo_id, now)
                else:
                    self._job_queued_observations[nzo_id] = 0
                if genuinely_active and job.get("status") == "queued":
                    job["status"] = "downloading"
                    job["status_detail"] = (
                        "Downloading • holding Active through SAB queue handoff"
                        if continuity_active else str(slot.get("stage_log") or slot.get("status") or "Downloading")
                    )
                    if nzo_id == foreground_id and display_speed > 0:
                        job["speed_bps"] = display_speed
                    elif continuity_active and display_speed <= 0:
                        prior_speed = max(0, int(prior.get("speed_bps", 0) or 0))
                        confirmed = float(self._job_active_confirmed_ts.get(nzo_id, 0.0) or 0.0)
                        if prior_speed > 0 and now - confirmed <= 12.0:
                            job["speed_bps"] = prior_speed
                            remaining_for_job = max(0, int(job.get("expected_bytes", 0) or 0) - int(job.get("downloaded_bytes", 0) or 0))
                            if remaining_for_job > 0:
                                job["eta_seconds"] = int(remaining_for_job / prior_speed)
                if genuinely_active and nzo_id == foreground_id:
                    job["connections_used"] = display_connections
                    if display_speed > 0:
                        job["speed_bps"] = display_speed
                        remaining_for_job = max(0, int(job.get("expected_bytes", 0) or 0) - int(job.get("downloaded_bytes", 0) or 0))
                        if remaining_for_job > 0:
                            job["eta_seconds"] = int(remaining_for_job / display_speed)
                    if total_speed <= 0 and actual_active_connections <= 0:
                        if self._provider_sync_errors:
                            job["status_detail"] = self._provider_sync_errors[-1]
                        elif provider_summary:
                            job["status_detail"] = "Provider connection: " + provider_summary
                        elif bool(provider_health.get("transient_idle", False)):
                            job["status_detail"] = "Reconnecting to Usenet provider…"
                        else:
                            job["status_detail"] = "Connecting to Usenet provider…"
            else:
                self._active_latch_until.pop(nzo_id, None)
                self._job_active_confirmed_ts.pop(nzo_id, None)
                self._active_bridge_open.discard(nzo_id)
                self._close_visibility_bridge(nzo_id)
                self._job_queued_observations.pop(nzo_id, None)
            self._job_last_seen_ts[nzo_id] = now
            self._job_last_view[nzo_id] = dict(job)
            jobs.append(job)
            collections.append(self._collection_from_job(job, meta))
            counts[job["status"] if job["status"] in counts else "queued"] += 1
        # Fundamental Downloads invariant: every live SAB Queue slot must have a
        # NewzDeck-visible card. Normally the completion worker adopts shared SAB
        # jobs into the durable ledger.
        # If a cross-runtime race, explicit removal tombstone, or ledger problem
        # prevents adoption, surface a temporary card rather than hiding a live
        # transfer behind SAB aggregate Remaining/speed counters.
        represented_ids = {str(j.get("id") or "") for j in jobs}
        live_slot_ids = {str(x.get("nzo_id") or x.get("id") or "") for x in qslots if isinstance(x, dict)}
        # Clear handoff timers once ownership arrives or SAB no longer exposes the slot.
        for remembered_id in list(self._untracked_queue_first_seen_ts):
            if remembered_id in represented_ids or remembered_id not in live_slot_ids:
                self._untracked_queue_first_seen_ts.pop(remembered_id, None)
                self._untracked_queue_warned.discard(remembered_id)
        if scope_mode == "live":
            removed_reason_snapshot=dict(presentation_index.get("removed_job_reasons") or {})
        else:
            with self.lock:
                removed_reason_snapshot = {
                    str(k): str(v or "") for k, v in (self.state.get("removed_job_reasons") or {}).items()
                }
        for raw_slot in qslots:
            orphan_id = str(raw_slot.get("nzo_id") or raw_slot.get("id") or "")
            if not orphan_id or orphan_id in represented_ids:
                continue
            synthetic_meta = {
                "name": str(raw_slot.get("filename") or raw_slot.get("name") or "SAB download"),
                "expected_bytes": max(_mb_to_bytes(raw_slot.get("mb")), _mb_to_bytes(raw_slot.get("mbleft"))),
                "file_count": max(1, _clamp_int(raw_slot.get("nrof") or raw_slot.get("files"), 1, 100000, 1)),
                "priority": "normal",
                "created_ts": _num(raw_slot.get("time_added"), now),
                "automation_context": self._recover_automation_context_for_slot(orphan_id, raw_slot),
            }
            orphan_job = self._job_from_slot(orphan_id, synthetic_meta, raw_slot, history=False)
            tombstoned = bool(removed_reason_snapshot.get(orphan_id) and removed_reason_snapshot.get(orphan_id) != 'completed_history_clear')
            orphan_age, in_handoff_grace, emit_orphan_warning = self._untracked_queue_handoff_state(
                orphan_id, tombstoned=tombstoned, now=now,
            )
            if tombstoned:
                orphan_job["status"] = "cancelling"
                orphan_job["status_detail"] = "Stopping previously removed download • SAB still exposes the live job"
            elif in_handoff_grace:
                orphan_job["status_detail"] = "Finalizing NewzDeck ownership after SAB accepted the download"
                self._untracked_queue_grace_suppressions += 1
            else:
                orphan_job["status_detail"] = "Recovering NewzDeck ownership from the live SAB queue"
            self._job_last_seen_ts[orphan_id] = now
            self._job_last_view[orphan_id] = dict(orphan_job)
            jobs.append(orphan_job)
            collections.append(self._collection_from_job(orphan_job, synthetic_meta))
            represented_ids.add(orphan_id)
            if not in_handoff_grace:
                self._snapshot_consistency_mismatches += 1
                self._snapshot_consistency_last_ts = now
                if emit_orphan_warning:
                    self._event(
                        "warning",
                        "Surfaced SAB Queue job that was missing from the NewzDeck ledger",
                        nzo_id=orphan_id, tombstoned=tombstoned,
                        orphan_age_seconds=round(orphan_age, 3),
                        status=str(raw_slot.get("status") or ""),
                    )

        # Product invariant: queue mode is one package at a time. If transient SAB
        # state/continuity reconstruction still produced multiple Active cards, keep
        # exactly one foreground owner and demote the rest to Queued presentation.
        active_jobs_now = [j for j in jobs if str(j.get("status") or "") == "downloading"]
        if len(active_jobs_now) > 1:
            keep_id = str(foreground_id or "")
            if not keep_id or not any(str(j.get("id") or "") == keep_id for j in active_jobs_now):
                active_jobs_now.sort(key=lambda j: _num(j.get("queue_order"), _num(j.get("created_ts"), 10**9)))
                keep_id = str(active_jobs_now[0].get("id") or "")
            collection_by_id = {str(c.get("id") or ""): c for c in collections}
            for visible_job in active_jobs_now:
                visible_id = str(visible_job.get("id") or "")
                if visible_id == keep_id:
                    continue
                visible_job["status"] = "queued"
                visible_job["speed_bps"] = 0
                visible_job["eta_seconds"] = 0
                visible_job["connections_used"] = 0
                visible_job["status_detail"] = "Queued • waiting behind foreground package"
                c = collection_by_id.get(visible_id)
                if isinstance(c, dict):
                    c["status"] = "queued"
                    c["active_files"] = 0
                    c["queued_files"] = max(1, int(c.get("files", 1) or 1))
                    c["speed_bps"] = 0
                    c["eta_seconds"] = 0
                    c["connections_used"] = 0
            visible_ids=sorted(str(j.get("id") or "") for j in active_jobs_now if str(j.get("id") or ""))
            visible_multi_active_signature=f"visible:{len(visible_ids)}:{keep_id}:" + ",".join(visible_ids[:3])

        self._observe_multiple_active_condition(visible_multi_active_signature, now)

        # Completed history must be deterministic and reverse-chronological. SAB's
        # queue/history responses and NewzDeck's tracked dictionary are not a stable
        # user-facing history order, so normalize them before returning the snapshot.
        jobs.sort(key=self._display_order_key)
        collections.sort(key=self._display_order_key)

        # Canonicalize every KPI from the *same visible job set* used by the cards.
        # SAB's aggregate mbleft is diagnostic input only; it must never create a
        # "94 GB remaining / 0 Active / 0 Queued" contradiction.
        counts = {"queued": 0, "downloading": 0, "retry_wait": 0, "cancelling": 0, "completed": 0, "failed": 0, "cancelled": 0}
        for terminal_status, terminal_count in terminal_counts.items():
            counts[terminal_status] += int(terminal_count)
        for visible_job in jobs:
            visible_status = str(visible_job.get("status") or "queued")
            if scope_mode == "live" and visible_status in {"completed","failed","cancelled"}:
                # Durable terminal history already contributes this item globally.
                continue
            counts[visible_status if visible_status in counts else "queued"] += 1

        transfer_statuses = {"queued", "downloading", "retry_wait", "cancelling"}
        remaining = sum(
            max(0, int(j.get("expected_bytes", 0) or 0) - int(j.get("downloaded_bytes", 0) or 0))
            for j in jobs if str(j.get("status") or "") in transfer_statuses
        )
        total_speed = (
            display_speed or sum(int(j.get("speed_bps", 0) or 0) for j in jobs if str(j.get("status") or "") == "downloading")
        ) if counts.get("downloading", 0) > 0 else 0

        engine_remaining_gap = max(0, int(queue_remaining_hint or 0) - int(remaining or 0))
        if engine_remaining_gap >= 16 * 1024 * 1024:
            if now - self._snapshot_consistency_last_ts >= 5.0:
                self._snapshot_consistency_mismatches += 1
                self._snapshot_consistency_last_ts = now
                self._event(
                    "warning",
                    "Ignored SAB aggregate Remaining that was not represented by visible queue jobs",
                    engine_remaining_bytes=int(queue_remaining_hint or 0),
                    visible_remaining_bytes=int(remaining or 0),
                    gap_bytes=int(engine_remaining_gap),
                    queue_slots=len(qslots),
                    visible_transfer_jobs=sum(1 for j in jobs if str(j.get("status") or "") in transfer_statuses),
                )
        sab_eta = _duration_seconds(qroot.get("timeleft"))
        if sab_eta <= 0 and foreground_id:
            foreground_slot = queue_by.get(foreground_id) or {}
            sab_eta = _duration_seconds(foreground_slot.get("timeleft"))
        eta = sab_eta if sab_eta > 0 else (int(remaining / total_speed) if total_speed > 0 else 0)
        configured = self._total_managed_download_capacity()
        active_dl = counts.get("downloading", 0)
        reported_capacity = int(provider_health.get("capacity", 0) or 0)
        connection_capacity = max(configured, reported_capacity)
        connections = {"active": display_connections, "open": display_connections,
                       "live_active": actual_active_connections,
                       "effective_capacity": connection_capacity, "capacity": configured, "configured": configured,
                       "engine_reported_capacity": reported_capacity,
                       "provider_stalled": bool(provider_health.get("stalled", False)),
                       "provider_transient_idle": bool(provider_health.get("transient_idle", False)),
                       "provider_zero_socket_seconds": float(provider_health.get("zero_socket_seconds", 0.0) or 0.0),
                       "provider_no_progress_seconds": float(provider_health.get("no_progress_seconds", 0.0) or 0.0),
                       "provider_summary": provider_summary,
                       "engine_warning_summary": engine_warning_summary,
                       "provider_warnings": list(provider_health.get("provider_warnings") or [])[:10],
                       "engine_warnings": list(provider_health.get("engine_warnings") or [])[:10],
                       "engine_notices": list(provider_health.get("engine_notices") or [])[:10],
                       "resolved_engine_warnings": list(provider_health.get("resolved_engine_warnings") or [])[:10],
                       "resolved_engine_warning_count": int(provider_health.get("resolved_engine_warning_count", 0) or 0),
                       "provider_health_cache_age_seconds": float(provider_health.get("cache_age_seconds", 0.0) or 0.0),
                       "provider_health_cache_source": str(provider_health.get("cache_source") or ""),
                       "disk_error": disk_error,
                       "provider_test": dict(provider_health.get("provider_test") or {}),
                       "expected_servers": int(provider_health.get("expected_servers", 0) or 0),
                       "configured_servers": int(provider_health.get("configured_servers", 0) or 0),
                       "runtime_servers": int(provider_health.get("runtime_servers", 0) or 0),
                       "runtime_state_known": bool(provider_health.get("runtime_state_known", True)),
                       "provider_control_degraded": bool(provider_health.get("control_degraded", False)),
                       "provider_control_error": str(provider_health.get("control_error") or ""),
                       "server_errors": list(provider_health.get("errors") or []),
                       "servers": list(provider_health.get("servers") or []),
                       "pools": [{"name": "SABnzbd", "pipeline_depth": 1, "pipeline_enabled": False}] if configured else [],
                       "yenc": {"available": True, "workers": 0, "engine": "SABnzbd"}}
        statistics = self._statistics(hroot)
        post_active = sum(1 for j in jobs if str(j.get("post_status") or "") in {"queued", "verifying", "repairing", "extracting", "importing"})
        projection_ms = max(0.0, (time.monotonic() - projection_started) * 1000.0)
        self._snapshot_projection_last_ms = projection_ms
        self._snapshot_projection_max_ms = max(self._snapshot_projection_max_ms, projection_ms)
        if scope_mode == "live":
            self._snapshot_scope_native_live_builds += 1
            self._snapshot_scope_native_terminal_skips += terminal_skips
            self._snapshot_scope_native_last_projected_jobs = len(jobs)
        result = {"paused": bool(self.state.get("paused", False)), "jobs": jobs, "counts": counts, "concurrent_downloads": 1,
                  "folder": str(self.download_dir_getter()), "total_speed_bps": total_speed, "average_speed_bps": total_speed,
                  "remaining_bytes": remaining, "queue_eta_seconds": eta, "post_processing_active": post_active,
                  "connections": connections, "collections": collections,
                  "telemetry": {"engine_label": f"SABnzbd {SAB_VERSION} built-in engine • adapter {ADAPTER_VERSION}", "network_rate_bps": total_speed,
                                "snapshot_projection_scope": scope_mode,
                                "snapshot_scope_native_live": bool(scope_mode == "live"),
                                "snapshot_scope_native_live_builds": int(self._snapshot_scope_native_live_builds),
                                "snapshot_scope_native_terminal_skips": int(self._snapshot_scope_native_terminal_skips),
                                "snapshot_scope_native_last_projected_jobs": int(self._snapshot_scope_native_last_projected_jobs),
                                "raw_network_rate_bps": _kb_to_bps(qroot.get("kbpersec")),
                                "speed_estimated": bool(presentation.get("estimated", False)),
                                "progress_rate_bps": int(presentation.get("progress_bps", 0) or 0),
                                "decode_rate_bps": 0, "disk_rate_bps": 0, "soft_misses": 0, "native_parts": 0,
                                "active_card_continuity_bridges": int(self._active_continuity_bridges),
                                "active_card_continuity_last_ts": float(self._active_continuity_last_ts),
                                "visibility_continuity_bridges": int(self._visibility_bridges),
                                "queued_visibility_continuity_bridges": int(self._queued_visibility_bridges),
                                "visibility_continuity_open": int(len(self._visibility_bridge_open)),
                                "visibility_continuity_last_ts": float(self._visibility_last_ts),
                                "visibility_continuity_longest_gap_ms": int(self._visibility_longest_gap_ms),
                                "sab_job_omission_events": int(self._sab_job_omission_events),
                                "sab_job_omission_last_ts": float(self._sab_job_omission_last_ts),
                                "unexpected_sab_pause_bridges": int(self._unexpected_sab_pause_bridges),
                                "unexpected_sab_pause_last_ts": float(self._unexpected_sab_pause_last_ts),
                                "unexpected_sab_pause_active": bool(self._unexpected_sab_pause_bridge_open),
                                "sab_queue_fresh": bool(queue_read_fresh),
                                "sab_queue_age_seconds": float(qroot.get("_newzdeck_age_seconds", 0.0) or 0.0),
                                "sab_history_fresh": bool(history_read_fresh),
                                "sab_history_age_seconds": float(hroot.get("_newzdeck_age_seconds", 0.0) or 0.0),
                                "sab_control_degraded": not bool(queue_read_fresh),
                                "sab_read_resets": int(self._sab_read_resets),
                                "sab_read_stale_uses": int(self._sab_read_stale_uses),
                                "sab_control_degraded_snapshots": int(self._sab_control_degraded_snapshots),
                                "sab_stale_snapshot_suppressed": int(self._sab_stale_snapshot_suppressed),
                                **self._sab_http_transport_telemetry(),
                                "engine_queue_paused_raw": bool(queue_paused),
                                "engine_has_transfer_work": bool(has_engine_transfer_work),
                                "engine_idle_paused": bool(
                                    queue_paused
                                    and not has_engine_transfer_work
                                    and not self.state.get("paused", False)
                                ),
                                "engine_pause_mismatch": bool(engine_pause_mismatch),
                                "engine_pause_mismatch_seconds": max(0.0, now - self._engine_pause_mismatch_since) if self._engine_pause_mismatch_since > 0 else 0.0,
                                "engine_pause_reassert_count": int(self._engine_pause_reassert_count),
                                "engine_pause_reassert_last_ts": float(self._engine_pause_reassert_last_ts),
                                "engine_remaining_bytes_raw": int(queue_remaining_hint or 0),
                                "visible_remaining_bytes": int(remaining or 0),
                                "remaining_mismatch_bytes": int(engine_remaining_gap or 0),
                                "snapshot_consistency_mismatches": int(self._snapshot_consistency_mismatches),
                                "snapshot_consistency_last_ts": float(self._snapshot_consistency_last_ts),
                                "import_dead_owner_reclaims": int(self._import_dead_owner_reclaims),
                                "import_dead_owner_last_ts": float(self._import_dead_owner_last_ts),
                                "sab_api_success_age_seconds": max(0.0, now - self._last_api_success_ts) if self._last_api_success_ts > 0 else 0.0,
                                "engine_transient_probe_misses": int(self._ensure_transient_probe_misses),
                                "engine_recovery_deferred": int(self._ensure_recovery_deferred),
                                "engine_launch_recoveries": int(self._ensure_launch_recoveries),
                                "config_sync_attempts": int(self._config_sync_attempts),
                                "config_sync_failures": int(self._config_sync_failures),
                                "config_retry_storms_suppressed": int(self._config_retry_storms_suppressed),
                                "config_sync_last_error_ts": float(self._config_sync_last_error_ts),
                                "multiple_active_slot_corrections": int(self._multiple_active_slot_corrections),
                                "multiple_active_slot_samples": int(self._multiple_active_slot_samples),
                                "multiple_active_slot_active": bool(self._multiple_active_slot_condition),
                                "multiple_active_slot_condition_seconds": max(0.0, now - self._multiple_active_slot_condition_since) if self._multiple_active_slot_condition_since > 0 else 0.0,
                                "multiple_active_slot_last_ts": float(self._multiple_active_slot_last_ts),
                                "multiple_active_slot_current_signature": str(self._multiple_active_slot_condition or ""),
                                "multiple_active_slot_last_signature": str(self._multiple_active_slot_last_signature or ""),
                                "multiple_active_slot_current_has_sab_overlap": bool("sab:" in str(self._multiple_active_slot_condition or "")),
                                "multiple_active_slot_current_has_visible_correction": bool("visible:" in str(self._multiple_active_slot_condition or "")),
                                "raw_sab_active_overlap_episodes": int(self._raw_sab_active_overlap_episodes),
                                "raw_sab_active_overlap_samples": int(self._raw_sab_active_overlap_samples),
                                "raw_sab_active_overlap_active": bool(self._raw_sab_active_overlap_active),
                                "raw_sab_active_overlap_seconds": max(0.0, now - self._raw_sab_active_overlap_since) if self._raw_sab_active_overlap_since > 0 else 0.0,
                                "raw_sab_active_overlap_last_ts": float(self._raw_sab_active_overlap_last_ts),
                                "sab_slots_reporting_active": int(self._raw_sab_active_slot_count),
                                "sab_active_slot_examples": list(self._raw_sab_active_slot_examples[:3]),
                                "foreground_transfer_id": str(self._raw_sab_foreground_id or foreground_id or ""),
                                "visible_multi_active_corrections": int(self._multiple_active_slot_corrections),
                                "visible_multi_active_samples": int(self._multiple_active_slot_samples),
                                "visible_multi_active_active": bool(self._multiple_active_slot_condition),
                                "untracked_queue_grace_seconds": float(self._untracked_queue_grace_seconds),
                                "untracked_queue_grace_suppressions": int(self._untracked_queue_grace_suppressions),
                                "untracked_queue_pending": int(len(self._untracked_queue_first_seen_ts)),
                                "progress_regression_corrections": int(self._progress_regression_corrections),
                                "progress_regression_last_ts": float(self._progress_regression_last_ts),
                                "identity_cross_adoptions_blocked": int(self._identity_cross_adoptions_blocked),
                                "identity_authoritative_key_repairs": int(self._identity_authoritative_key_repairs),
                                "stale_engine_ports_seen": int(self._stale_engine_ports_seen),
                                "stale_engine_live_slots_paused": int(self._stale_engine_live_slots_paused),
                                "stale_engines_shutdown": int(self._stale_engines_shutdown),
                                "stale_engine_last_port": int(self._stale_engine_last_port),
                                "stale_engine_last_slots": int(self._stale_engine_last_slots),
                                "historical_sab_sweeps": int(self._historical_sab_sweeps),
                                "historical_sab_ports_considered": int(self._historical_sab_ports_considered),
                                "historical_sab_closed_port_skips": int(self._historical_sab_closed_port_skips),
                                "historical_sab_occupied_port_probes": int(self._historical_sab_occupied_port_probes),
                                "historical_sab_authenticated": int(self._historical_sab_authenticated),
                                "historical_sab_last_sweep_ts": float(self._stale_engine_quarantine_last_ts or 0.0),
                                "stale_duplicate_queue_cleanups": int(self._stale_duplicate_queue_cleanups),
                                "stale_duplicate_queue_last_ts": float(self._stale_duplicate_queue_last_ts),
                                "completion_control_failures": int(self._completion_control_failures),
                                "completion_backoff_seconds": float(self._completion_backoff_seconds),
                                "sab_queue_fetches": int(self._live_queue_fetches),
                                "sab_queue_reuses": int(self._live_queue_reuses),
                                "import_progress_persist_writes": int(self._import_progress_persist_writes),
                                "import_progress_persist_skips": int(self._import_progress_persist_skips),
                                "unsafe_output_fallback_rejections": int(self._unsafe_output_fallback_rejections),
                                "sab_launch_cooldowns": int(self._ensure_launch_cooldowns),
                                "engine_fault": str(self._engine_fault or ""),
                                "engine_fault_last_ts": float(self._engine_fault_last_ts),
                                "removed_orphan_cleanup_count": int(self._orphan_removed_cleanup_count),
                                "removed_orphan_cleanup_last_ts": float(self._orphan_removed_cleanup_last_ts),
                                "slot_utilization_pct": (100.0 * actual_active_connections / configured) if active_dl and configured else 0, "inflight_articles": 0,
                                "rar_lanes_active": 0, "rar_lanes_target": 0, "bandwidth": {"enabled": False, "active": False}},
                  "statistics": statistics, "engine": engine}
        self._last_snapshot, self._last_snapshot_ts = result, now
        return result

    def _ids(self, job_id: str, job_ids: list[str] | None) -> list[str]:
        ids = [str(x) for x in (job_ids or []) if str(x)]
        if job_id and job_id not in ids:
            ids.append(job_id)
        return ids

    def _cancel_pending_ticket(self, ticket: str, action: str) -> str:
        if not re.fullmatch(r"pending-[0-9a-f]{32}", ticket):
            return "Invalid pending download ID. Refresh Downloads."
        claim_path = self.incoming_dir / f".{ticket}.submit.lock"
        claim = self._try_kernel_file_lock(claim_path)
        if claim is None:
            return "SAB is receiving this download. Refresh Downloads before trying again."
        try:
            self._refresh_shared_state()
            with self.lock:
                entry = self._tracked().get(ticket)
                if not isinstance(entry, dict) or entry.get("pending_ambiguous_since"):
                    return "The SAB handoff may have completed. Refresh Downloads and select the current transfer."
                self._tracked().pop(ticket, None)
                self._mark_removed_locked(ticket, reason=action)
                self._save_state()
                self._last_snapshot = None
                self._last_snapshot_ts = 0
            self._remove_terminal_history_ids([ticket])
            raw_path = str(entry.get("pending_path") or "")
            if raw_path:
                path = Path(raw_path)
                if path.parent == self.incoming_dir and path.name == f"{ticket}.nzb":
                    try:
                        path.unlink(missing_ok=True)
                    except OSError:
                        pass
            return ""
        finally:
            self._release_kernel_file_lock(claim)

    def control(self, action: str, job_id: str = "", value: Any = None, job_ids: list[str] | None = None) -> dict[str, Any]:
        self._refresh_shared_state()
        ids = self._ids(job_id, job_ids)
        if action in {"remove", "cancel"}:
            pending_ids = [nzo for nzo in ids if nzo.startswith("pending-")]
            if pending_ids:
                reasons = [reason for nzo in pending_ids if (reason := self._cancel_pending_ticket(nzo, action))]
                if reasons:
                    raise ValueError(reasons[0])
                ids = [nzo for nzo in ids if not nzo.startswith("pending-")]
                if not ids:
                    return self.snapshot()

        if action == "clear_completed":
            # v3.7.14: this is history cleanup, NEVER generic Remove. In particular,
            # do not call SAB queue deletion or pass del_files=1 to SAB History.
            # The index spans every Completed page; the browser need not load IDs.
            active_post = {"queued", "waiting", "verifying", "repairing", "extracting", "importing", "needs_password", "needs_tool", "needs_attention", "blocked", "failed", "cancelled"}
            with self._terminal_history_lock:
                completed_ids = list(self._terminal_history_index.get("completed") or [])
                rows = self._terminal_history.get("rows") or {}
                candidates = [nzo for nzo in completed_ids
                              if isinstance(rows.get(nzo), dict)
                              and str(rows[nzo].get("status") or "").casefold() == "completed"
                              and str(rows[nzo].get("post_status") or "").casefold() not in active_post]
            if not candidates:
                self._last_snapshot_ts = 0
                return {**self.snapshot(), "cleared_completed_count": 0, "retained_completed_count": len(completed_ids)}
            # A completed transfer can still have active Smart Import/cleanup. Never
            # erase its operational record or historical card while work is pending.
            with self.lock:
                safe_ids = [nzo for nzo in candidates if not isinstance(self._tracked().get(nzo), dict)
                            or self._job_is_retirable_from_operational_ledger(self._tracked()[nzo])]
                if safe_ids:
                    for nzo in safe_ids:
                        self._tracked().pop(nzo, None)
                        self._mark_removed_locked(nzo, reason="completed_history_clear")
                        self._job_last_view.pop(nzo, None)
                        self._job_last_seen_ts.pop(nzo, None)
                    self._save_state()
            if safe_ids:
                # Commit the local durable terminal ledger. Statistics and actual
                # downloaded/imported media remain untouched. The history-only
                # tombstone prevents stale SAB History from repopulating the cards.
                self._remove_terminal_history_ids(safe_ids)
                # Best-effort SAB *history only* cleanup; do not depend on SAB being
                # online to clear local history. Limit each query's URL length.
                for start in range(0, len(safe_ids), 100):
                    batch = safe_ids[start:start + 100]
                    try:
                        result = self._api("history", name="delete", value=",".join(batch), archive=0, del_files=0, timeout=3)
                        if not self._sab_mutation_accepted(result):
                            self._event("warning", "Completed SAB history-only cleanup rejected", count=len(batch))
                            break
                    except Exception as exc:
                        self._event("warning", "Completed SAB history-only cleanup deferred", error=str(exc)[:240])
                        break
                self._event("info", "Cleared completed download history without deleting media", count=len(safe_ids))
            self._last_snapshot = None
            self._last_snapshot_ts = 0
            return {**self.snapshot(), "cleared_completed_count": len(safe_ids),
                    "retained_completed_count": len(completed_ids) - len(safe_ids)}

        # r3: Remove is authoritative stop+delete, not a best-effort local hide.
        # Do not create a tombstone until SAB queue absence proves the transfer ended.
        if action == "remove":
            if not ids:
                raise ValueError("No downloads were selected")

            # v3.6.26: Failed-view bulk removal must actually be bulk at the SAB
            # control plane. The first v3.6.25 UI sent one NewzDeck request but this
            # backend still performed a full ping/Queue/History verification cycle
            # for every card, creating an avoidable localhost request storm. Probe
            # the requested IDs once. If a fresh Queue proves none is live, or SAB
            # History proves every target terminal, remove History in one mutation
            # and tombstone the whole set atomically. SAB officially accepts comma-
            # separated NZO IDs for Queue/History reads and History deletion.
            if len(ids) > 1:
                csv_ids = ",".join(ids)
                qslots = None
                hslots = None
                queue_error = ""
                history_error = ""
                try:
                    qpayload = self._read_api_retry("queue", start=0, limit=max(10, len(ids)), nzo_ids=csv_ids, timeout=2.4, attempts=4)
                    _qroot, qslots = self._queue_slots(qpayload)
                except Exception as exc:
                    queue_error = str(exc)
                try:
                    hpayload = self._read_api_retry("history", start=0, limit=max(10, len(ids)), nzo_ids=csv_ids, timeout=2.6, attempts=4)
                    _hroot, hslots = self._history_slots(hpayload)
                except Exception as exc:
                    history_error = str(exc)

                wanted = set(ids)
                live_ids = self._slot_ids(list(qslots or [])) & wanted if qslots is not None else set()
                terminal_history = {
                    str(x.get("nzo_id") or x.get("id") or "")
                    for x in (hslots or [])
                    if str(x.get("status") or "").strip().casefold() in {"failed", "completed", "cancelled"}
                } & wanted
                bulk_safe = (qslots is not None and not live_ids) or (qslots is None and terminal_history == wanted)
                if bulk_safe:
                    history_present = self._slot_ids(list(hslots or [])) & wanted if hslots is not None else set()
                    if history_present:
                        try:
                            result = self._api("history", name="delete", value=",".join(sorted(history_present)), archive=0, del_files=1, timeout=5)
                            if not self._sab_mutation_accepted(result):
                                self._event("warning", "Bulk SAB history cleanup was rejected after transfers were proven absent", ids=sorted(history_present)[:20])
                        except Exception as exc:
                            # Transfer safety is already proven. Local tombstones keep
                            # delayed SAB History from resurrecting removed cards.
                            self._event("warning", "Bulk SAB history cleanup failed after transfers were proven absent", error=str(exc), ids=sorted(history_present)[:20])
                    with self.lock:
                        for nzo in ids:
                            self._tracked().pop(nzo, None)
                            self._mark_removed_locked(nzo, reason="remove")
                            self._job_last_view.pop(nzo, None)
                            self._job_last_seen_ts.pop(nzo, None)
                            self._active_latch_until.pop(nzo, None)
                            self._job_active_confirmed_ts.pop(nzo, None)
                            self._active_bridge_open.discard(nzo)
                            self._close_visibility_bridge(nzo)
                            self._job_missing_since.pop(nzo, None)
                            self._job_fresh_missing_since.pop(nzo, None)
                            self._job_queued_observations.pop(nzo, None)
                        self._save_state()
                    self._remove_terminal_history_ids(ids)
                    self._event("info", "Bulk removed failed/terminal SAB downloads", count=len(ids), queue_read_ok=qslots is not None, history_terminal=len(terminal_history))
                    self._last_snapshot = None
                    self._last_snapshot_ts = 0
                    return self.snapshot()
                if qslots is None and hslots is None:
                    self.sync_event.set()
                    raise ValueError("Remove could not verify SAB state because the local control channel briefly reset. Downloads are still running; try Remove again in a moment. " + (queue_error or history_error)[:240])
            succeeded: list[str] = []
            failures: list[str] = []
            for nzo in ids:
                ok, message = self._delete_sab_job_verified(nzo, delete_files=True)
                if ok:
                    succeeded.append(nzo)
                else:
                    failures.append(f"{nzo}: {message}")
            if succeeded:
                with self.lock:
                    for nzo in succeeded:
                        self._tracked().pop(nzo, None)
                        self._mark_removed_locked(nzo, reason="remove")
                        self._job_last_view.pop(nzo, None)
                        self._job_last_seen_ts.pop(nzo, None)
                        self._active_latch_until.pop(nzo, None)
                        self._job_active_confirmed_ts.pop(nzo, None)
                        self._active_bridge_open.discard(nzo)
                        self._close_visibility_bridge(nzo)
                        self._job_missing_since.pop(nzo, None)
                        self._job_fresh_missing_since.pop(nzo, None)
                        self._job_queued_observations.pop(nzo, None)
                    self._save_state()
                self._remove_terminal_history_ids(succeeded)
            self._last_snapshot = None
            self._last_snapshot_ts = 0
            if failures:
                self._event("warning", "Remove could not be fully verified", failures=failures[:3])
                raise ValueError("Remove was not confirmed; NewzDeck kept the download visible. " + " | ".join(failures[:3]))
            return self.snapshot()

        # Cancel uses the same verified stop invariant. It may be presented differently
        # by the UI, but it must never create a hidden continuing SAB transfer.
        if action == "cancel":
            if not ids:
                raise ValueError("No downloads were selected")
            succeeded: list[str] = []
            failures: list[str] = []
            for nzo in ids:
                ok, message = self._delete_sab_job_verified(nzo, delete_files=True)
                if ok:
                    succeeded.append(nzo)
                else:
                    failures.append(f"{nzo}: {message}")
            if succeeded:
                with self.lock:
                    for nzo in succeeded:
                        self._tracked().pop(nzo, None)
                        self._mark_removed_locked(nzo, reason="cancel")
                        self._job_last_view.pop(nzo, None)
                        self._job_last_seen_ts.pop(nzo, None)
                        self._active_latch_until.pop(nzo, None)
                        self._job_active_confirmed_ts.pop(nzo, None)
                        self._active_bridge_open.discard(nzo)
                        self._close_visibility_bridge(nzo)
                        self._job_missing_since.pop(nzo, None)
                        self._job_fresh_missing_since.pop(nzo, None)
                        self._job_queued_observations.pop(nzo, None)
                    self._save_state()
                self._remove_terminal_history_ids(succeeded)
            self._last_snapshot = None
            self._last_snapshot_ts = 0
            if failures:
                self._event("warning", "Cancel could not be fully verified", failures=failures[:3])
                raise ValueError("Cancel was not confirmed; NewzDeck kept the download visible. " + " | ".join(failures[:3]))
            return self.snapshot()

        # Local Stop All must remain usable during an engine reconnect.
        if action == "hard_stop_all" and not self._runtime_ping(timeout=0.5):
            self.state["paused"] = True
            self.state["_paused_updated_ts"] = time.time()
            self._save_state()
            self._last_snapshot_ts = 0
            return self.snapshot()

        self.ensure_running(blocking=True)
        if action == "pause_all":
            self._unexpected_sab_pause_since = 0.0
            self._unexpected_sab_pause_bridge_open = False
            self._resume_intent_event.clear()
            self._api("pause", timeout=4)
            self.state["paused"] = True; self.state["_paused_updated_ts"] = time.time(); self._save_state()
        elif action == "resume_all":
            self._unexpected_sab_pause_since = 0.0
            self._unexpected_sab_pause_bridge_open = False
            self._resume_intent_event.clear()
            self._api("resume", timeout=4)
            self.state["paused"] = False; self.state["_paused_updated_ts"] = time.time(); self._save_state()
        elif action in {"pause", "resume"}:
            for nzo in ids:
                self._api("queue", name=action, value=nzo, timeout=4)
                with self.lock:
                    live = self._tracked().get(str(nzo))
                    if isinstance(live, dict):
                        live["user_paused"] = action == "pause"
                        self._touch_job_locked(live)
            self._save_state()
        elif action == "retry":
            for nzo in ids:
                self._api("retry", value=nzo, timeout=8)
                with self.lock:
                    live=self._tracked().get(str(nzo))
                    if isinstance(live,dict):
                        live.pop("terminal_status",None); live.pop("completed_ts",None); self._touch_job_locked(live)
            self._save_state()
            self._remove_terminal_history_ids(ids)
        elif action == "priority":
            priority = str(value or "normal").lower()
            if priority not in {"high", "normal", "low"}:
                raise ValueError("Priority must be High, Normal, or Low")
            for nzo in ids:
                self._api("queue", name="priority", value=nzo, value2=self._priority_value(priority), timeout=4)
                with self.lock:
                    if nzo in self._tracked():
                        self._tracked()[nzo]["priority"] = priority
                        self._touch_job_locked(self._tracked()[nzo])
            self._save_state()
        elif action in {"move_top", "move_bottom"}:
            q, _ = self._queue_and_history()
            _, slots = self._queue_slots(q)
            position = 0 if action == "move_top" else max(0, len(slots) - 1)
            for nzo in ids:
                self._api("switch", value=nzo, value2=position, timeout=4)
        elif action == "hard_stop_all":
            self._api("pause", timeout=4)
            self.state["paused"] = True; self.state["_paused_updated_ts"] = time.time(); self._save_state()
        elif action in {"fetch_recovery", "password"}:
            raise ValueError("SABnzbd manages PAR2 recovery and archive passwords automatically for Download Engine v2")
        else:
            raise ValueError("Unknown download action")
        self._last_snapshot_ts = 0
        return self.snapshot()

    def _remember_failed_automation_release(self, nzo_id: str, meta: dict[str, Any], slot: dict[str, Any]) -> None:
        """Persist exact-release failure feedback as soon as SAB marks a job Failed.

        Some bad/expired posts can move from addlocalfile to SAB history in less than
        one UI poll. The completion thread normally records that failure, but the
        Downloads snapshot can observe it first. Either path may call this helper; a
        per-job persisted flag plus Automation's collection-id de-duplication makes it
        safe and gives Interactive Search deterministic failed-post feedback.
        """
        nzo_id=str(nzo_id or '')
        if not nzo_id or self.media_automation is None:
            return
        if nzo_id in self._failed_release_feedback_seen or bool(meta.get('failure_feedback_recorded')):
            return
        context=meta.get('automation_context') if isinstance(meta.get('automation_context'),dict) else {}
        if not context or str(context.get('source') or '')!='automation_grab':
            return
        reason=str(slot.get('fail_message') or slot.get('stage_log') or slot.get('status') or 'SABnzbd could not complete this release')
        try:
            self.media_automation.record_release_failure(dict(context),reason,collection_id=nzo_id)
        except Exception as exc:
            self._event('warning',f'Could not remember failed Automation release: {exc}',nzo_id=nzo_id)
            return
        self._failed_release_feedback_seen.add(nzo_id)
        with self.lock:
            live=self._tracked().get(nzo_id)
            if isinstance(live,dict):
                live['failure_feedback_recorded']=True
                live['failure_reason']=reason[:600]
                self._touch_job_locked(live)
        self._save_state()
        self._event('info','Remembered failed Automation release for Interactive Search',nzo_id=nzo_id,reason=reason[:240])

    @staticmethod
    def _automation_import_rank(meta: dict[str, Any]) -> tuple[int, int, float]:
        context = meta.get("automation_context") if isinstance(meta.get("automation_context"), dict) else {}
        score = int(_num(context.get("release_score"), 0))
        quality = str(context.get("release_quality") or context.get("release_title") or "").casefold()
        resolution = 0
        for value in (4320, 2160, 1440, 1080, 720, 576, 480):
            if str(value) in quality:
                resolution = value
                break
        return score, resolution, _num(meta.get("created_ts"), 0)

    def _reconcile_recovered_completed_import(self, nzo_id: str, meta: dict[str, Any]) -> bool:
        """Reconcile a crash-recovered SAB History job already present in the library.

        A hard process/system loss can occur after Smart Import moved the media into
        the authoritative library but before NewzDeck persisted the final per-SAB-job
        ``imported`` marker. On restart SAB History still proves the download completed,
        but its original Completed Download Folder has already been intentionally
        cleaned. Re-running normal output discovery therefore finds no source and can
        falsely turn a successful historical import into IMPORT FAILED.

        Recovery is fail-closed: only an adopted SAB job with recovered Automation
        context may use this path, and Automation itself must prove that the exact
        target now has an equal-or-better on-disk library file. No media is moved or
        deleted here.
        """
        if self.media_automation is None:
            return False
        context = meta.get("automation_context") if isinstance(meta.get("automation_context"), dict) else {}
        if not bool(meta.get("adopted_from_sab")) or not bool(context.get("recovered_context")):
            return False
        if str(context.get("source") or "") != "automation_grab":
            return False
        try:
            result = self.media_automation.reconcile_recovered_completed_import(dict(context))
        except Exception as exc:
            self._event(
                "warning",
                "Could not reconcile recovered completed Smart Import",
                nzo_id=str(nzo_id), error=str(exc)[:300],
            )
            return False
        if not isinstance(result, dict) or not bool(result.get("ok")):
            return False

        destination = str(result.get("destination") or "").strip()
        quality = str(result.get("quality") or "").strip()
        with self.lock:
            live = self._tracked().get(str(nzo_id))
            if not isinstance(live, dict):
                return False
            live["imported"] = True
            live["import_status"] = "completed"
            live["import_progress"] = 100
            live["import_retry_count"] = 0
            live["import_retry_after"] = 0
            live["import_claim_pid"] = 0
            live["import_claim_ts"] = 0
            live["import_heartbeat_ts"] = 0
            live["import_destination"] = destination[:1000]
            live["imported_count"] = 0
            live["kept_existing_count"] = 1
            live["source_cleaned"] = True
            live["cleanup_pending"] = False
            live["cleanup_abandoned"] = False
            live["cleanup_message"] = "Recovered completed SAB history was already satisfied by the authoritative library"
            live["output_resolution"] = "Recovered completed SAB history; authoritative library already contains the exact media target"
            live["resolved_output"] = ""
            message = "Recovered completed Smart Import from authoritative library"
            if destination:
                message += f" • {destination}"
            if quality:
                message += f" • {quality}"
            live["import_message"] = message[:500]
            self._touch_job_locked(live)
            self._save_state()
        self._recovered_import_reconciliations += 1
        self._recovered_import_last_ts = time.time()
        self._last_snapshot_ts = 0
        self._event(
            "info",
            "Reconciled crash-recovered Smart Import from authoritative library",
            nzo_id=str(nzo_id), destination=destination[:500], quality=quality[:80],
            target_key=str(context.get("target_key") or ""),
        )
        return True

    def _recover_single_recovered_paused_queue_job(self, qroot: dict[str, Any],
                                                   queue_slots: list[dict[str, Any]]) -> None:
        """Resume one crash-recovered SAB job only when no user/global pause is proven.

        v3.6.37 could restart with the global NewzDeck queue unpaused while SAB kept
        the sole recovered Queue item individually Paused. That leaves 0 active
        downloads forever. This recovery is intentionally narrow: one live queue
        slot, adopted/recovered Automation ownership, no persisted user pause intent,
        and only one automatic resume attempt per process.
        """
        if bool(self.state.get("paused")) or bool((qroot or {}).get("paused")):
            return
        slots = [x for x in (queue_slots or []) if isinstance(x, dict)]
        if len(slots) != 1:
            return
        slot = slots[0]
        if str(slot.get("status") or "").strip().casefold() != "paused":
            return
        nzo_id = str(slot.get("nzo_id") or slot.get("id") or "").strip()
        if not nzo_id or nzo_id in self._recovered_pause_resume_attempted:
            return
        with self.lock:
            meta = self._tracked().get(nzo_id)
            if not isinstance(meta, dict):
                return
            context = meta.get("automation_context") if isinstance(meta.get("automation_context"), dict) else {}
            if not bool(meta.get("adopted_from_sab")) or not bool(context.get("recovered_context")):
                return
            if bool(meta.get("user_paused")):
                return
        self._recovered_pause_resume_attempted.add(nzo_id)
        try:
            self._api("queue", name="resume", value=nzo_id, timeout=4)
        except Exception as exc:
            self._event(
                "warning",
                "Could not resume sole crash-recovered paused SAB job",
                nzo_id=nzo_id, error=str(exc)[:300],
            )
            return
        self._recovered_pause_resumes += 1
        self._recovered_pause_resume_last_ts = time.time()
        self._last_snapshot_ts = 0
        self._event(
            "info",
            "Resumed sole crash-recovered SAB job after unclean restart",
            nzo_id=nzo_id,
        )

    def _completed_automation_candidates(self, queue_slots: list[dict[str, Any]],
                                         history_slots: list[dict[str, Any]]) -> list[tuple[str, dict[str, Any], dict[str, Any]]]:
        queue_by = {str(x.get("nzo_id") or x.get("id") or ""): x for x in queue_slots if isinstance(x, dict)}
        hist_by = {str(x.get("nzo_id") or x.get("id") or ""): x for x in history_slots if isinstance(x, dict)}
        with self.lock:
            tracked = dict(self._tracked())
        groups: dict[str, list[tuple[str, dict[str, Any]]]] = {}
        now = time.time()
        for nzo_id, meta in tracked.items():
            context = meta.get("automation_context") if isinstance(meta.get("automation_context"), dict) else {}
            if not _is_smart_import_context(context) or meta.get("imported"):
                continue
            import_status = str(meta.get("import_status") or "").casefold()
            # Terminal failed imports wait for explicit Retry Import. Do not even
            # feed them back through the claim/state-file path every completion tick.
            if import_status == "failed":
                continue
            if import_status == "waiting" and _num(meta.get("import_retry_after"), 0) > now:
                continue
            target = str(context.get("target_key") or "").strip() or f"job:{nzo_id}"
            groups.setdefault(target, []).append((str(nzo_id), meta))
        selected: list[tuple[str, dict[str, Any], dict[str, Any]]] = []
        for rows in groups.values():
            completed = []
            active = []
            for nzo_id, meta in rows:
                hslot = hist_by.get(nzo_id)
                qslot = queue_by.get(nzo_id)
                if hslot is not None and str(hslot.get("status") or "").casefold() == "completed":
                    completed.append((self._automation_import_rank(meta), nzo_id, meta, hslot))
                elif qslot is not None and str(qslot.get("status") or "").casefold() not in {"failed", "completed"}:
                    active.append((self._automation_import_rank(meta), nzo_id, meta, qslot))
            if not completed:
                continue
            completed.sort(key=lambda x: x[0], reverse=True)
            best = completed[0]
            if active:
                active.sort(key=lambda x: x[0], reverse=True)
                if active[0][0] > best[0]:
                    continue
            selected.append((best[1], best[2], best[3]))
        return selected

    def _process_completed_automation_slots(self, queue_slots: list[dict[str, Any]],
                                            history_slots: list[dict[str, Any]]) -> None:
        for nzo_id, meta, slot in self._completed_automation_candidates(queue_slots, history_slots):
            self._run_automation_import(nzo_id, meta, slot)

    def _kick_completed_automation_imports(self, queue_slots: list[dict[str, Any]],
                                           history_slots: list[dict[str, Any]]) -> None:
        if self.media_automation is None:
            return
        candidates = self._completed_automation_candidates(queue_slots, history_slots)
        if not candidates:
            return
        with self._import_kick_lock:
            chosen = [row for row in candidates if row[0] not in self._import_kick_inflight]
            for nzo_id, _meta, _slot in chosen:
                self._import_kick_inflight.add(nzo_id)
        if not chosen:
            return
        def worker(rows: list[tuple[str, dict[str, Any], dict[str, Any]]]) -> None:
            try:
                for nzo_id, meta, slot in rows:
                    try:
                        self._run_automation_import(nzo_id, meta, slot)
                    finally:
                        with self._import_kick_lock:
                            self._import_kick_inflight.discard(nzo_id)
            finally:
                self._last_snapshot_ts = 0
        threading.Thread(target=worker, args=(chosen,), name="newzdeck-sab-import-kick", daemon=True).start()

    def _persist_terminal_history_evidence(self, history_slots: list[dict[str, Any]]) -> int:
        """Persist terminal/PAR2 evidence on the background completion path."""
        changed = 0
        with self.lock:
            tracked = self._tracked()
            for slot in history_slots:
                if not isinstance(slot, dict):
                    continue
                raw_status = str(slot.get("status") or "").casefold()
                if raw_status not in {"completed", "failed"}:
                    continue
                nzo_id = str(slot.get("nzo_id") or slot.get("id") or "").strip()
                live_meta = tracked.get(nzo_id)
                if not isinstance(live_meta, dict):
                    continue
                terminal = "completed" if raw_status == "completed" else "failed"
                dirty = False
                if str(live_meta.get("terminal_status") or "") != terminal:
                    live_meta["terminal_status"] = terminal
                    dirty = True
                completed_value = _num(slot.get("completed"), 0)
                if completed_value > 0 and _num(live_meta.get("completed_ts"), 0) <= 0:
                    live_meta["completed_ts"] = completed_value
                    dirty = True
                repair = _sab_repair_telemetry(slot)
                repair_telemetry = {
                    "verification_observed": bool(repair.get("verification_observed")),
                    "repair_attempted": bool(repair.get("repair_attempted")),
                    "par2_fetch_observed": bool(repair.get("par2_fetch_observed")),
                    "repair_outcome": str(repair.get("repair_outcome") or "not_observed"),
                    "repair_summary": str(repair.get("repair_summary") or ""),
                    "failure_class": str(repair.get("failure_class") or ""),
                    "sab_fail_message": str(repair.get("sab_fail_message") or ""),
                    "sab_stage_log": list(repair.get("sab_stage_log") or [])[-16:],
                    "postproc_seconds": int(repair.get("postproc_seconds") or 0),
                    "recovery_blocks_reported": False,
                }
                if live_meta.get("repair_telemetry") != repair_telemetry:
                    live_meta["repair_telemetry"] = repair_telemetry
                    dirty = True
                if dirty:
                    self._touch_job_locked(live_meta)
                    changed += 1
        if changed:
            self._save_state()
        return changed

    def _completion_loop(self) -> None:
        delay = 2.0
        while not self.shutdown_event.wait(delay):
            try:
                queue_payload, history_payload = self._queue_and_history(live=True)
                qroot, qslots = self._queue_slots(queue_payload)
                hroot, hslots = self._history_slots(history_payload)
                # Statistics accounting belongs to the background completion path,
                # not only the Downloads page. This keeps lifetime counters current
                # even when the desktop UI is closed or the user never opens Downloads.
                self._reconcile_statistics(hroot, hslots, _kb_to_bps(qroot.get("kbpersec")))
                self._adopt_untracked_slots(qslots, hslots)
                self._refresh_shared_state()
                self._drain_snapshot_state_patches()
                if bool(hroot.get("_newzdeck_fresh", True)):
                    self._persist_terminal_history_evidence(hslots)
                self._recover_single_recovered_paused_queue_job(qroot, qslots)
                by_id = {str(x.get("nzo_id") or x.get("id") or ""): x for x in hslots}
                with self.lock:
                    tracked = dict(self._tracked())
                if bool(hroot.get("_newzdeck_fresh", True)):
                    for nzo_id, meta in tracked.items():
                        slot = by_id.get(nzo_id)
                        if slot is not None and str(slot.get("status") or "").casefold() == "completed":
                            if bool(meta.get("browser_flat_images")):
                                self._flatten_completed_browser_images(nzo_id, meta, slot)
                            elif bool(meta.get("flat_output_requested")):
                                self._finalize_flat_completed_nzb(nzo_id, meta, slot)
                if self.media_automation is not None:
                    for nzo_id, meta in tracked.items():
                        context = meta.get("automation_context") if isinstance(meta.get("automation_context"), dict) else {}
                        if not _is_smart_import_context(context) or meta.get("imported"):
                            continue
                        slot = by_id.get(nzo_id)
                        if slot is not None and str(slot.get("status") or "").casefold() == "failed":
                            self._remember_failed_automation_release(nzo_id, meta, slot)
                        elif (slot is not None and str(slot.get("status") or "").casefold() == "completed"
                              and str(meta.get("import_status") or "").casefold() == "failed"):
                            # Heal v3.6.37 false IMPORT FAILED cards created after a
                            # hard restart when the exact media was already imported
                            # and the SAB source folder had therefore been cleaned.
                            self._reconcile_recovered_completed_import(nzo_id, meta)
                    self._process_completed_automation_slots(qslots, hslots)
                    self._retry_pending_automation_cleanups()
                self._sync_terminal_history_from_state(persist=True)
                self._publish_presentation_index()
                delay = 2.0
                self._completion_backoff_seconds = delay
            except Exception as exc:
                self._completion_control_failures += 1
                if self._is_transient_control_error(exc):
                    delay = min(30.0, max(4.0, delay * 1.8))
                else:
                    delay = min(15.0, max(3.0, delay * 1.4))
                self._completion_backoff_seconds = delay
                now = time.time()
                if now - self._completion_last_warning_ts >= max(15.0, delay):
                    self._completion_last_warning_ts = now
                    self._event(
                        "warning",
                        f"SAB completion monitor failed; backing off {delay:.0f}s: {exc}",
                    )


    @staticmethod
    def _pid_is_alive(pid: int) -> bool:
        """Return whether a persisted import-owner PID still exists.

        Smart Import claims survive service/update handoffs. A dead owner must not
        strand a package in IMPORTING until the old ten-minute lease expires.
        """
        pid = int(pid or 0)
        if pid <= 0:
            return False
        if pid == os.getpid():
            return True
        if os.name == "nt":
            try:
                return _ExternalWindowsProcess(pid).poll() is None
            except Exception:
                return False
        try:
            os.kill(pid, 0)
            return True
        except PermissionError:
            return True
        except (ProcessLookupError, OSError):
            return False

    def _claim_automation_import(self, nzo_id: str) -> dict[str, Any] | None:
        """Atomically claim one completed Automation import across all runtimes.

        A live owner retains the claim. A dead runtime owner is reclaimed
        immediately rather than waiting for the historical 10-minute lease.
        """
        self._refresh_shared_state()
        now = time.time()
        with self.lock:
            with self._state_file_guard():
                disk = self._normalize_state_value(_json_read(self.state_file, {}))
                live = disk.get("jobs", {}).get(str(nzo_id))
                if not isinstance(live, dict):
                    return None
                if live.get("imported"):
                    self.state = self._merge_shared_states(disk, self.state)
                    return None
                retry_after = _num(live.get("import_retry_after"), 0)
                if retry_after > now:
                    self.state = self._merge_shared_states(disk, self.state)
                    return None
                status = str(live.get("import_status") or "").casefold()
                if status == "failed":
                    self.state = self._merge_shared_states(disk, self.state)
                    return None
                claim_ts = _num(live.get("import_claim_ts"), 0)
                claim_pid = int(_num(live.get("import_claim_pid"), 0))
                heartbeat_ts = _num(live.get("import_heartbeat_ts"), claim_ts)
                owner_alive = self._pid_is_alive(claim_pid)
                if status == "importing" and claim_ts > now - 600 and owner_alive:
                    self.state = self._merge_shared_states(disk, self.state)
                    return None
                if status == "importing" and claim_pid > 0 and not owner_alive:
                    self._import_dead_owner_reclaims += 1
                    self._import_dead_owner_last_ts = now
                    self._event(
                        "warning",
                        "Reclaiming Smart Import from a dead NewzDeck runtime",
                        nzo_id=str(nzo_id),
                        dead_pid=claim_pid,
                        last_progress_age_seconds=round(max(0.0, now - heartbeat_ts), 1) if heartbeat_ts else 0,
                    )
                live["import_status"] = "importing"
                live["import_progress"] = max(0, min(100, int(live.get("import_progress", 0) or 0))) if status == "importing" else 0
                live["import_message"] = "Smart Import • recovering interrupted import" if status == "importing" else "Smart Import • inspecting SABnzbd output"
                live["import_claim_ts"] = now
                live["import_heartbeat_ts"] = now
                live["import_claim_pid"] = os.getpid()
                live["_updated_ts"] = now
                disk["jobs"][str(nzo_id)] = live
                _atomic_json_write(self.state_file, disk)
                self.state = self._merge_shared_states(disk, self.state)
                return dict(live)

    @staticmethod
    def _output_alias(value: Any) -> str:
        """Normalize a SAB/job path or name for conservative output matching."""
        text = str(value or "").strip().replace("\\", "/").rstrip("/")
        if not text:
            return ""
        name = text.rsplit("/", 1)[-1]
        # Treat an NZB/media extension as decoration, not part of folder identity.
        low = name.casefold()
        for ext in (".nzb", ".mkv", ".mp4", ".m4v", ".avi", ".mov", ".wmv", ".ts", ".m2ts", ".webm", ".mpg", ".mpeg"):
            if low.endswith(ext):
                name = name[:-len(ext)]
                break
        return "".join(ch.casefold() for ch in name if ch.isalnum())

    @staticmethod
    def _automation_output_identity_alias(value: Any) -> str:
        text=str(value or "").strip().replace("\\","/").rstrip("/")
        if not text:
            return ""
        name=text.rsplit("/",1)[-1]
        # SAB uses these bounded staging prefixes around the same release identity.
        name=re.sub(r"(?i)^(?:_?UNPACK_|_?FAILED_|_?ADMIN_)+", "", name)
        return SabDownloadManager._output_alias(name)

    @staticmethod
    def _media_under(path: Path, *, max_depth: int = 4, max_files: int = 800) -> list[Path]:
        """Return media under one candidate SAB output without wandering the drive."""
        try:
            if path.is_file():
                return [path] if path.suffix.casefold() in AUTOMATION_MEDIA_EXTS else []
            if not path.is_dir():
                return []
        except OSError:
            return []
        base_depth = len(path.parts)
        out: list[Path] = []
        seen = 0
        try:
            for root, dirs, files in os.walk(path):
                root_path = Path(root)
                depth = len(root_path.parts) - base_depth
                if depth >= max_depth:
                    dirs[:] = []
                for name in files:
                    seen += 1
                    if seen > max_files:
                        return out
                    candidate = root_path / name
                    if candidate.suffix.casefold() in AUTOMATION_MEDIA_EXTS:
                        out.append(candidate)
        except OSError:
            pass
        return out

    def _resolve_automation_output(self, nzo_id: str, meta: dict[str, Any], slot: dict[str, Any]) -> tuple[list[Path], Path | None, str]:
        """Locate SAB's completed media even when history.storage is stale/empty.

        The v3.5.30 Import Inspector already knows how to rename an opaque feature
        safely from exact Automation context.  The remaining real-world failure was
        one layer earlier: SAB history can occasionally expose a blank, stale, or
        differently-normalized ``storage`` path for direct-media/obfuscated jobs.
        Smart Import then received *zero files* forever and could never reach the
        working identity/rename logic.

        Resolution is deliberately scoped to the configured Completed Download
        Folder and to this one SAB job. We trust explicit SAB/NewzDeck paths and
        exact job/release aliases only. Recency, approximate size, and unrelated
        ``_UNPACK_`` folders are never sufficient proof of job ownership.
        """
        complete = Path(self.download_dir_getter()).expanduser()
        context = dict(meta.get("automation_context") or {})
        raw_paths = [slot.get("storage"), slot.get("path"), meta.get("output_hint")]
        aliases = {
            self._automation_output_identity_alias(x) for x in (
                meta.get("name"), meta.get("source_name"),
                slot.get("filename"), slot.get("name"), slot.get("nzb_name"),
                context.get("release_title"),
            ) if self._automation_output_identity_alias(x)
        }

        explicit: list[Path] = []
        seen_paths: set[str] = set()
        for raw in raw_paths:
            text = str(raw or "").strip()
            if not text:
                continue
            p = Path(text).expanduser()
            if not p.is_absolute():
                p = complete / p
            key = str(p).casefold()
            if key not in seen_paths:
                explicit.append(p); seen_paths.add(key)
        for p in explicit:
            files = self._media_under(p)
            if files:
                stage = p if p.is_dir() else p.parent
                # v3.6.49: SAB history.storage is useful but not sufficient proof of
                # Automation ownership because an old/stale history path can name a
                # different completed job. Require the top-level output identity to
                # agree with the tracked job/release (allowing SAB _UNPACK_/_FAILED_
                # decoration) before Smart Import may consume it.
                stage_alias=self._automation_output_identity_alias(stage)
                file_alias=self._automation_output_identity_alias(p) if p.is_file() else ""
                if aliases and stage_alias not in aliases and file_alias not in aliases:
                    self._unsafe_output_fallback_rejections += 1
                    self._event("warning", "Rejected SAB completed path whose identity belongs to another Automation job",
                                nzo_id=nzo_id, path=str(p), output_alias=stage_alias, expected_aliases=sorted(aliases)[:8])
                    continue
                return files, stage, f"SAB history/output path: {p}"

        # SAB may sanitize/drop an extension when turning the NZB job name into its
        # completed folder.  Match only exact normalized aliases at the top level.
        exact_groups: list[tuple[Path, list[Path]]] = []
        try:
            if complete.is_dir():
                for child in complete.iterdir():
                    if self._automation_output_identity_alias(child.name) not in aliases:
                        continue
                    media = self._media_under(child)
                    if media:
                        exact_groups.append((child, media))
        except OSError:
            pass
        if len(exact_groups) == 1:
            group, files = exact_groups[0]
            return files, (group if group.is_dir() else group.parent), f"Matched SAB job/release folder: {group}"
        if len(exact_groups) > 1:
            # Prefer the group whose total media size most closely resembles this job.
            expected = max(int(meta.get("expected_bytes", 0) or 0), int(context.get("release_size", 0) or 0))
            if expected > 0:
                ranked = []
                for group, files in exact_groups:
                    total = 0
                    for f in files:
                        try: total += int(f.stat().st_size)
                        except OSError: pass
                    ranked.append((abs(total - expected), group, files))
                ranked.sort(key=lambda x: x[0])
                if len(ranked) == 1 or ranked[0][0] + max(64 * 1024 * 1024, int(expected * 0.08)) < ranked[1][0]:
                    _, group, files = ranked[0]
                    return files, (group if group.is_dir() else group.parent), f"Matched closest SAB job/release folder: {group}"

        # v3.6.25: never infer job ownership from recency/size alone. Under a
        # deep Automation backlog several completed folders can have similar size and
        # timestamps. The historical fallback could therefore hand a Love Island
        # _UNPACK_ folder to a Big Brother import. Explicit SAB paths and exact
        # job/release aliases above are safe; anything else must remain unresolved.
        self._unsafe_output_fallback_rejections += 1
        stage = next((p for p in explicit if p.exists() and p.is_dir()), None)
        return [], stage, "SAB completed the job but NewzDeck could not prove job-specific ownership of its media output"

    def _validate_automation_output_episode_identity(self, context:dict[str,Any], files:list[Path]) -> tuple[bool,str,dict[str,Any]]:
        """Refuse mixed explicit episode outputs for a single-episode Smart Import."""
        if str(context.get("kind") or "").casefold()!="tv" or bool(context.get("season_pack")):
            return True,"",{}
        if context.get("season") is None or context.get("episode") is None:
            return True,"",{}
        target=(int(context.get("season")),int(context.get("episode")))
        refs=set(); samples=[]
        episode_re=re.compile(r'(?i)(?<![A-Z0-9])S(\d{1,2})[ ._\-]*E(\d{1,3})(?:[ ._\-]*E(\d{1,3}))?')
        for path in files:
            name=Path(path).name
            found=False
            for m in episode_re.finditer(name):
                refs.add((int(m.group(1)),int(m.group(2)))); found=True
                if m.group(3): refs.add((int(m.group(1)),int(m.group(3))))
            if found and len(samples)<12: samples.append(name[:300])
        wrong=sorted(x for x in refs if x!=target)
        evidence={"target":{"season":target[0],"episode":target[1]},"episode_identities":[{"season":x[0],"episode":x[1]} for x in sorted(refs)],"samples":samples}
        if wrong:
            return False,(f"Smart Import stopped because this single-episode job contains explicit media for {len(refs)} episode identities, not only S{target[0]:02d}E{target[1]:02d}. The completed SAB output was preserved."),evidence
        return True,"",evidence

    def _cleanup_automation_output(self, nzo_id: str, staging_dir: Path | str | None, *, attempts: int = 6) -> tuple[bool, str]:
        """Remove one verified Automation job's completed SAB folder safely.

        v3.5.38 closes a long-standing split between the native post-processor and
        the private SAB engine path. Smart Import moves/keeps the media file, but
        SAB can legitimately leave .nfo/.sfv/.srr/.par2/artwork and other sidecars
        in its completed job directory. The previous SAB path only tried rmdir(),
        which can never remove those files, so raw release folders accumulated.

        Cleanup is allowed only for a child of NewzDeck's configured Completed
        Download Folder; the Completed Download Folder itself is never recursively
        removed. A few short retries absorb transient Windows Defender/Explorer/SAB
        file handles without turning a momentary sharing violation into permanent
        debris.
        """
        if not staging_dir:
            return False, "No completed job folder was available for cleanup"
        try:
            complete = Path(self.download_dir_getter()).expanduser().resolve()
            stage = Path(staging_dir).expanduser().resolve()
        except OSError as exc:
            return False, f"Could not resolve completed job folder: {exc}"
        try:
            relative = stage.relative_to(complete)
        except ValueError:
            return False, f"Refused cleanup outside the Completed Download Folder: {stage}"
        if not relative.parts:
            # Direct-media jobs can occasionally resolve to a file directly in the
            # Completed Download Folder. The media file itself is already moved by
            # Smart Import, but recursively deleting the shared root is forbidden.
            return False, "Completed media was stored directly in the shared Download Folder; root cleanup was intentionally skipped"

        # _resolve_automation_output is bounded to one job. If SAB/history points at
        # a nested media directory, remove the top-level job folder, not only the
        # innermost directory, so release sidecars beside that nested directory are
        # cleaned as well.
        owned = complete / relative.parts[0]
        delay = 0.15
        last_error = ""
        for attempt in range(max(1, int(attempts))):
            try:
                shutil.rmtree(owned)
                return True, f"Removed completed media staging folder: {owned}"
            except FileNotFoundError:
                return True, f"Completed media staging folder was already removed: {owned}"
            except OSError as exc:
                last_error = str(exc)
                if attempt + 1 >= max(1, int(attempts)):
                    break
                time.sleep(delay)
                delay = min(1.5, delay * 1.8)
        return False, f"Could not completely remove {owned}: {last_error or 'folder is still in use'}"

    def _retry_pending_automation_cleanups(self) -> None:
        """Retry successful imports whose SAB source folder hit a transient lock."""
        now = time.time()
        with self.lock:
            rows = []
            for nzo_id, meta in self._tracked().items():
                if not isinstance(meta, dict) or not meta.get("imported") or meta.get("source_cleaned") or meta.get("cleanup_abandoned"):
                    continue
                # Adopt successful v3.5.37 imports too. That release persisted
                # resolved_output + "Smart Import complete" but had no recursive
                # SAB-source cleanup state, which is why old .nfo/.sfv folders can
                # still be present when v3.5.38 first starts.
                context = meta.get("automation_context") if isinstance(meta.get("automation_context"), dict) else {}
                legacy_exact_target = bool(str(context.get("kind") or "") == "movie" or (str(context.get("kind") or "") == "tv" and context.get("season") is not None and context.get("episode") is not None and not bool(context.get("season_pack"))))
                legacy_success = legacy_exact_target and str(meta.get("import_status") or "") == "completed" and str(meta.get("import_message") or "").startswith("Smart Import complete")
                if not meta.get("cleanup_pending") and not legacy_success:
                    continue
                if _num(meta.get("cleanup_retry_after"), 0) > now:
                    continue
                stage = str(meta.get("resolved_output") or "").strip()
                if stage:
                    rows.append((str(nzo_id), stage))
        changed = False
        for nzo_id, stage in rows[:4]:
            cleaned, detail = self._cleanup_automation_output(nzo_id, stage, attempts=2)
            with self.lock:
                live = self._tracked().get(nzo_id)
                if not isinstance(live, dict):
                    continue
                count = int(live.get("cleanup_retry_count", 0) or 0) + 1
                live["cleanup_retry_count"] = count
                live["cleanup_message"] = detail[:500]
                terminal = ("intentionally skipped" in detail or "outside the Completed Download Folder" in detail or "No completed job folder" in detail)
                live["cleanup_retry_after"] = 0 if (cleaned or terminal) else time.time() + min(60.0, 5.0 + count * 2.0)
                live["cleanup_pending"] = not cleaned and not terminal
                live["cleanup_abandoned"] = bool(terminal)
                live["source_cleaned"] = bool(cleaned)
                self._touch_job_locked(live)
                changed = True
                if cleaned:
                    self._event("info", "Removed deferred media staging folder", nzo_id=nzo_id, path=stage)
            if cleaned:
                self._last_snapshot_ts = 0
        if changed:
            self._save_state()

    def _run_automation_import(self, nzo_id: str, meta: dict[str, Any], slot: dict[str, Any]) -> None:
        claimed = self._claim_automation_import(nzo_id)
        if not claimed:
            return
        meta = claimed
        candidates, staging_dir, resolution = self._resolve_automation_output(nzo_id, meta, slot)
        context=dict(meta.get("automation_context") or {})
        output_ok,output_reason,output_evidence=self._validate_automation_output_episode_identity(context,candidates)
        if not output_ok:
            self._multi_episode_output_rejections += 1
            with self.lock:
                live=self._tracked().get(nzo_id)
                if isinstance(live,dict):
                    live["imported"]=False; live["import_status"]="failed"; live["import_progress"]=0; live["import_retry_after"]=0
                    live["import_message"]=output_reason[:500]; live["output_identity_evidence"]=output_evidence
                    live["import_claim_pid"]=0; live["import_claim_ts"]=0; live["import_heartbeat_ts"]=0; self._touch_job_locked(live)
                    self._save_state()
            self._event("warning","Rejected mixed-episode Smart Import output",nzo_id=nzo_id,evidence=output_evidence)
            self._last_snapshot_ts=0
            return
        if not candidates and self._reconcile_recovered_completed_import(nzo_id, meta):
            return
        with self.lock:
            live = self._tracked().get(nzo_id)
            if live:
                live["output_resolution"] = resolution[:500]
                live["resolved_output"] = str(staging_dir or "")
                self._touch_job_locked(live)
                self._save_state()
        def progress(pct: float, message: str) -> None:
            now_progress = time.time()
            persist = False
            with self.lock:
                live = self._tracked().get(nzo_id)
                if not live: return
                live["import_progress"] = max(0, min(100, int(pct)))
                live["import_message"] = str(message)[:500]
                live["import_heartbeat_ts"] = now_progress
                self._touch_job_locked(live)
                last_persist = float(self._import_progress_persist_ts.get(nzo_id, 0.0) or 0.0)
                persist = bool(int(pct) >= 100 or now_progress - last_persist >= 5.0)
                if persist:
                    self._import_progress_persist_ts[nzo_id] = now_progress
                    self._import_progress_persist_writes += 1
                    self._save_state()
                else:
                    self._import_progress_persist_skips += 1
                self._last_snapshot_ts = 0
        try:
            result = self.media_automation.import_completed_download(dict(meta.get("automation_context") or {}), candidates,
                                                                     staging_dir=staging_dir,
                                                                     progress_callback=progress)
            ok = bool(result.get("ok")) if isinstance(result, dict) else False
            skipped = bool(result.get("skipped")) if isinstance(result, dict) else False
            retryable = bool(result.get("retryable")) if isinstance(result, dict) else False
            # v3.5.38 Movie imports are not allowed to finish silently unless the
            # reconciled final/kept-existing library file actually exists. This turns
            # any remaining Movie-specific path problem into an explicit Import needs
            # attention state while preserving the SAB output for diagnosis/retry.
            context = meta.get("automation_context") if isinstance(meta.get("automation_context"), dict) else {}
            if ok and str(context.get("kind") or "") == "movie":
                destination = str((result or {}).get("destination") or "").strip()
                if not destination or not Path(destination).is_file():
                    result = dict(result or {})
                    result.update({"ok": False, "needs_attention": True, "cleanup_safe": False, "reason": "Movie Smart Import did not produce or reconcile a verified library file; the completed SAB output was preserved for Retry Import."})
                    ok = False
                    skipped = False
                    retryable = False
            integrity_hold = bool((result or {}).get("integrity_hold")) if isinstance(result, dict) else False
            integrity_feedback: dict[str, Any] = {}
            if integrity_hold and self.media_automation is not None:
                try:
                    integrity_feedback = self.media_automation.record_import_integrity_hold(context, dict(result or {}), collection_id=nzo_id)
                    result = dict(result or {})
                    result["release_failure_recorded"] = bool(integrity_feedback.get("recorded"))
                    result["release_blacklisted"] = bool(integrity_feedback.get("blacklisted"))
                    result["target_integrity_hold"] = bool(integrity_feedback.get("target_integrity_hold"))
                    result["integrity_hold_distinct_releases"] = int(integrity_feedback.get("distinct_releases") or 0)
                except Exception as feedback_exc:
                    self._event("warning", "Could not persist Smart Import integrity-hold release feedback", nzo_id=nzo_id, error=str(feedback_exc)[:300])
            cleanup_safe = bool((result or {}).get("cleanup_safe", True)) if isinstance(result, dict) else False
            cleanup_attempted = bool(ok and cleanup_safe and staging_dir)
            cleanup_done = False
            cleanup_detail = ""
            if cleanup_attempted:
                cleanup_done, cleanup_detail = self._cleanup_automation_output(nzo_id, staging_dir, attempts=6)
                if isinstance(result, dict):
                    result = dict(result)
                    result["source_cleaned"] = bool(cleanup_done)
                    result["cleanup_message"] = cleanup_detail
            with self.lock:
                live = self._tracked().get(nzo_id)
                if live:
                    if retryable and not ok:
                        retry_count = int(live.get("import_retry_count", 0) or 0) + 1
                        live["import_retry_count"] = retry_count
                        live["imported"] = False
                        if retry_count >= 24:
                            live["import_status"] = "failed"
                            live["import_progress"] = 0
                            live["import_retry_after"] = 0
                        else:
                            live["import_status"] = "waiting"
                            live["import_progress"] = 0
                            live["import_retry_after"] = time.time() + 5.0
                    else:
                        live["import_retry_count"] = 0
                        live["imported"] = bool(ok or skipped)
                        live["import_status"] = "completed" if (ok or skipped) else "failed"
                        live["import_progress"] = 100 if (ok or skipped) else int(live.get("import_progress", 0) or 0)
                        live["import_retry_after"] = 0
                    if cleanup_attempted:
                        cleanup_terminal = ("intentionally skipped" in cleanup_detail or "outside the Completed Download Folder" in cleanup_detail or "No completed job folder" in cleanup_detail)
                        live["source_cleaned"] = bool(cleanup_done)
                        live["cleanup_pending"] = not bool(cleanup_done) and not cleanup_terminal
                        live["cleanup_abandoned"] = bool(cleanup_terminal)
                        live["cleanup_message"] = str(cleanup_detail)[:500]
                        live["cleanup_retry_count"] = 0
                        live["cleanup_retry_after"] = 0 if (cleanup_done or cleanup_terminal) else time.time() + 5.0
                    elif ok and not cleanup_safe:
                        live["source_cleaned"] = False
                        live["cleanup_pending"] = False
                        live["cleanup_message"] = "Source folder preserved because Import Inspector still has unresolved media"
                    if isinstance(result, dict):
                        live["import_destination"] = str(result.get("destination") or "")[:1000]
                        live["imported_count"] = int(result.get("imported_count", 0) or 0)
                        live["kept_existing_count"] = int(result.get("kept_existing", 0) or 0)
                    if integrity_hold:
                        hold_reason = str((result or {}).get("reason") or "Smart Import was held for review because incoming media conflicts with another episode")[:500]
                        live["import_failure_class"] = "import_integrity_hold"
                        live["import_integrity_hold"] = True
                        live["failure_reason"] = hold_reason
                        live["failure_feedback_recorded"] = bool((result or {}).get("release_failure_recorded"))
                        live["target_integrity_hold"] = bool((result or {}).get("target_integrity_hold"))
                        live["integrity_hold_distinct_releases"] = int((result or {}).get("integrity_hold_distinct_releases") or 0)
                        conflicts = [x for x in ((result or {}).get("fingerprint_conflicts") or []) if isinstance(x,dict)]
                        live["integrity_hold_fingerprint"] = str((conflicts[0] if conflicts else {}).get("fingerprint") or "")
                    elif ok or skipped:
                        live.pop("import_failure_class", None); live.pop("import_integrity_hold", None); live.pop("target_integrity_hold", None); live.pop("integrity_hold_distinct_releases", None); live.pop("integrity_hold_fingerprint", None)
                    live["import_claim_pid"] = 0
                    live["import_claim_ts"] = 0
                    live["import_heartbeat_ts"] = 0
                    self._import_progress_persist_ts.pop(nzo_id, None)
                    if retryable and not ok and int(live.get("import_retry_count", 0) or 0) >= 24:
                        message = f"Smart Import could not locate SAB's completed media after repeated checks. {resolution}. Download is preserved; use Retry Import after verifying the output folder."
                    elif retryable and not ok:
                        message = f"Smart Import is locating completed media • {resolution}"
                    else:
                        if ok:
                            dest = str((result or {}).get("destination") or "")
                            message = "Smart Import complete" + (f" • {dest}" if dest else "")
                            if cleanup_attempted:
                                message += " • source cleaned" if cleanup_done else " • source cleanup pending"
                        else:
                            message = str((result or {}).get("reason") or "Smart Import requires attention")
                    live["import_message"] = message[:500]
                    self._touch_job_locked(live)
                    self._save_state()
            if integrity_hold:
                self._event("warning", f"Smart Import held for review for {meta.get('name')}", result=result, failure_class="import_integrity_hold")
            else:
                self._event("info" if (ok or skipped or retryable) else "warning", f"Smart Import {'completed' if ok else ('deferred' if retryable else 'finished')} for {meta.get('name')}", result=result)
        except Exception as exc:
            winerror = getattr(exc, "winerror", None)
            errno_value = getattr(exc, "errno", None)
            transient_io = isinstance(exc, PermissionError) or winerror in {5, 32, 33} or (os.name == "nt" and errno_value in {13})
            with self.lock:
                live = self._tracked().get(nzo_id)
                if live:
                    if transient_io:
                        retry_count = int(live.get("import_retry_count", 0) or 0) + 1
                        live["import_retry_count"] = retry_count
                        live["imported"] = False
                        if retry_count >= 24:
                            live["import_status"] = "failed"
                            live["import_retry_after"] = 0
                            live["import_message"] = f"Smart Import failed after repeated file-access retries: {exc}. Download is preserved; use Retry Import."[:500]
                        else:
                            live["import_status"] = "waiting"
                            live["import_retry_after"] = time.time() + min(30.0, 3.0 + retry_count)
                            live["import_message"] = f"Smart Import is waiting for the completed media file to become available: {exc}"[:500]
                    else:
                        live["import_status"] = "failed"
                        live["import_retry_after"] = 0
                        live["import_message"] = f"Smart Import failed: {exc}"[:500]
                    live["import_claim_pid"] = 0
                    live["import_claim_ts"] = 0
                    live["import_heartbeat_ts"] = 0
                    self._import_progress_persist_ts.pop(nzo_id, None)
                    self._touch_job_locked(live)
                    self._save_state()
            self._event("warning" if transient_io else "error", f"Smart Import {'deferred' if transient_io else 'failed'} for {meta.get('name')}: {exc}")
        finally:
            self._last_snapshot_ts = 0

    def retry_automation_import(self, collection_id: str) -> dict[str, Any]:
        nzo_id = str(collection_id or "")
        self._refresh_shared_state()
        with self.lock:
            meta = self._tracked().get(nzo_id)
            if not meta:
                raise ValueError("Download package was not found")
            meta["imported"] = False
            meta["import_status"] = ""
            meta["import_message"] = ""
            meta["import_progress"] = 0
            meta["import_retry_after"] = 0
            meta["import_retry_count"] = 0
            meta.pop("import_failure_class", None); meta.pop("import_integrity_hold", None)
            meta["import_claim_pid"] = 0
            meta["import_claim_ts"] = 0
            meta["import_heartbeat_ts"] = 0
            self._touch_job_locked(meta)
            self._save_state()
        return self.snapshot()

    def stop(self) -> None:
        self.shutdown_event.set()
        self.sync_event.set()
        # Keep the engine alive only when NewzDeck's Windows background service is
        # actually available to own it. Otherwise a normal desktop exit should not
        # leave an invisible SAB process orphaned on the machine.
        keep_running = False
        try:
            keep_running = bool(self.keep_engine_running())
        except Exception:
            keep_running = False
        if not keep_running and self._runtime_ping(timeout=0.35):
            try:
                self._api("shutdown", timeout=2.0)
            except Exception:
                pass
        # The persistent control socket belongs to this NewzDeck process only.
        # Closing it never stops SAB when the background service is the owner.
        self._close_sab_http_connection()
