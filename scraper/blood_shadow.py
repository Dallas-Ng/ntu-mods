"""
blood_shadow.py
===============

Optional non-blocking spool recorder and independent Blood parity watcher.

Recorder
--------
``portal.py`` calls :func:`record_page` after each authoritative BeautifulSoup
parse. When ``BLOOD_SHADOW_DIR`` is unset or empty this is effectively a no-op.
Otherwise the exact decoded HTML and the Python parser output are written as an
atomically renamed ``*.json`` record. Recorder failures are caught, converted
into a best-effort ``recorder-error-*.json`` sentinel for the sidecar, and never
propagate into the scraper.

Watcher
-------
Run independently from the scraper::

    python3 blood_shadow.py watch --spool DIR --done FILE --report FILE \\
        --expected FILE --blood-bin PATH_TO_PORTAL_BENCH

It launches ``<blood-bin> shadow`` once, feeds spool records over stdin as JSON
lines while waiting for the done file, compares each per-page canonical JSON
with the expected Python output, drains late records around the done file, and
writes a JSON report. Exit codes:

* ``0`` — parity: at least one page compared against the exact expected-page
  manifest, no mismatches, no errors, Blood exited 0 after EOF.
* ``1`` — parity mismatch between Python and Blood output.
* ``2`` — incomplete run or operational failure (missing/extra pages, missing
  manifest, Blood crash/nonzero EOF/malformed output, recorder error sentinel,
  malformed manifest/record, timeout, no records, ...).

Defaults may also be supplied through ``BLOOD_SHADOW_DIR``,
``BLOOD_SHADOW_DONE``, ``BLOOD_SHADOW_REPORT``, ``BLOOD_SHADOW_EXPECTED`` and
``BLOOD_SHADOW_BIN``. Importing this module never launches Blood; only
``watch`` does.
"""

from __future__ import annotations

import argparse
import collections
import dataclasses
import datetime as dt
import hashlib
import json
import os
import queue
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path
from typing import Any

CANONICAL_KW = {"ensure_ascii": False, "separators": (",", ":"), "sort_keys": True}
DEFAULT_GRACE = 0.5
DEFAULT_TIMEOUT = 3600.0
DEFAULT_REQUEST_TIMEOUT = 60.0
POLL_INTERVAL = 0.02

MAX_MISMATCH_DETAILS = 50
MAX_MANIFEST_ID_DETAILS = 50
MAX_SNIPPET_CHARS = 320
MAX_ERROR_DETAILS = 50
MAX_ERROR_MESSAGE_CHARS = 1200
STDERR_TAIL_CHARS = 2000
STDERR_TAIL_LINES = 60


# ---------------------------------------------------------------------------
# Canonical form / identities / atomic spool writer
# ---------------------------------------------------------------------------

def canonical_json(obj: Any) -> str:
    """Project canonical JSON: UTF-8, compact, sorted keys."""
    return json.dumps(obj, **CANONICAL_KW)


def page_id(kind: str, acadsem: str, programme: str) -> str:
    """Deterministic id for one logical page."""
    raw = f"{kind}\0{acadsem}\0{programme}".encode("utf-8")
    return f"{kind}/{hashlib.sha256(raw).hexdigest()}"


def _atomic_write_text(path: Path, text: str) -> None:
    """Write ``text`` to ``path`` via a temp file whose name is not ``*.json``."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.parent / f".tmp-{os.getpid()}-{uuid.uuid4().hex}.part"
    try:
        with tmp.open("w", encoding="utf-8", newline="\n") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, path)
    except Exception:
        try:
            tmp.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def _write_record(spool: str, record: dict[str, Any]) -> Path:
    kind, digest = record["id"].split("/", 1)
    target = Path(spool) / f"{kind}-{digest}.json"
    _atomic_write_text(target, canonical_json(record))
    return target


def _write_recorder_error(spool: str, message: str, context: dict[str, Any] | None = None) -> None:
    """Best-effort sidecar notification; never raises."""
    try:
        sentinel = {
            "kind": "recorder_error",
            "error": _clip(str(message), MAX_ERROR_MESSAGE_CHARS),
            "context": context or {},
            "created_at": _utc_now(),
        }
        target = Path(spool) / f"recorder-error-{uuid.uuid4().hex}.json"
        _atomic_write_text(target, canonical_json(sentinel))
    except Exception:
        pass


_EXPECTED_PAGES: dict[str, dict[str, str]] = {}
_EXPECTED_LOCK = threading.Lock()


def _expected_manifest_path() -> Path | None:
    explicit = os.environ.get("BLOOD_SHADOW_EXPECTED")
    if explicit:
        return Path(explicit)
    spool = os.environ.get("BLOOD_SHADOW_DIR")
    if spool:
        return Path(spool) / "expected.json"
    return None


def write_expected_manifest() -> None:
    """Write registered page identities for the sidecar watcher; never raises."""
    try:
        target = _expected_manifest_path()
        if target is None:
            return
        with _EXPECTED_LOCK:
            pages = [dict(_EXPECTED_PAGES[pid]) for pid in sorted(_EXPECTED_PAGES)]
        counts = {
            "total": len(pages),
            "schedule": sum(1 for page in pages if page["kind"] == "schedule"),
            "content": sum(1 for page in pages if page["kind"] == "content"),
        }
        manifest = {"pages": pages, "counts": counts}
        _atomic_write_text(target, canonical_json(manifest) + "\n")
    except Exception:  # noqa: BLE001 - recorder must never break the scraper
        return


def _reset_expected_pages() -> None:
    with _EXPECTED_LOCK:
        _EXPECTED_PAGES.clear()


def record_page(
    kind: str,
    acadsem: str,
    programme: str,
    html: str,
    expected: Any,
) -> None:
    """Spool one parsed page if ``BLOOD_SHADOW_DIR`` is enabled.

    Every logical page is registered in memory before any disk I/O so the
    completion manifest stays complete even if record/sentinel writes fail.
    Any failure is reported via a sentinel (best effort) and never raised to
    the scraper.
    """
    spool = os.environ.get("BLOOD_SHADOW_DIR")
    if not spool:
        return
    context = {"kind": kind, "acadsem": acadsem, "programme": programme}
    try:
        rid = page_id(kind, acadsem, programme)
        with _EXPECTED_LOCK:
            _EXPECTED_PAGES[rid] = {
                "id": rid,
                "kind": kind,
                "acadsem": acadsem,
                "programme": programme,
            }
        record = {
            "id": rid,
            "kind": kind,
            "acadsem": acadsem,
            "programme": programme,
            "html": html,
            "expected": expected,
        }
        _write_record(spool, record)
    except Exception as exc:  # noqa: BLE001 - recorder must never break scrape
        try:
            _write_recorder_error(spool, f"{type(exc).__name__}: {exc}", context)
        except Exception:
            pass


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def _utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


def _clip(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    marker = "...[truncated]"
    if limit <= len(marker):
        return text[:limit]
    return text[: limit - len(marker)] + marker


def _stderr_tail(text: str) -> str:
    if len(text) <= STDERR_TAIL_CHARS:
        return text
    return text[-STDERR_TAIL_CHARS:]


@dataclasses.dataclass
class SpoolRecord:
    id: str
    kind: str
    acadsem: str
    programme: str
    html: str
    expected: Any
    source: str


class RecordError(ValueError):
    """Malformed spool record."""


def _parse_record(obj: Any, source: str) -> SpoolRecord:
    if not isinstance(obj, dict):
        raise RecordError("record JSON is not an object")
    for key in ("id", "kind", "acadsem", "programme"):
        value = obj.get(key)
        if not isinstance(value, str) or not value:
            raise RecordError(f"record field {key!r} must be a non-empty string")
    if obj["kind"] not in ("schedule", "content"):
        raise RecordError(f"record kind {obj['kind']!r} is not 'schedule' or 'content'")
    if not isinstance(obj.get("html"), str):
        raise RecordError("record field 'html' must be a string")
    if "expected" not in obj:
        raise RecordError("record is missing 'expected'")
    return SpoolRecord(
        id=obj["id"],
        kind=obj["kind"],
        acadsem=obj["acadsem"],
        programme=obj["programme"],
        html=obj["html"],
        expected=obj["expected"],
        source=source,
    )


def _record_digest(record: SpoolRecord) -> str:
    return hashlib.sha256(
        canonical_json({
            "id": record.id,
            "kind": record.kind,
            "acadsem": record.acadsem,
            "programme": record.programme,
            "html": record.html,
            "expected": record.expected,
        }).encode("utf-8")
    ).hexdigest()


def _is_sentinel(obj: Any, path: Path) -> bool:
    if isinstance(obj, dict) and obj.get("kind") == "recorder_error":
        return True
    return path.name.startswith("recorder-error-")


def _is_sentinel_name(path: Path) -> bool:
    return path.name.startswith("recorder-error-") or path.name.startswith(".recorder-error-")


def _sentinel_entry(obj: Any, path: Path) -> dict[str, Any]:
    if isinstance(obj, dict):
        error = _clip(str(obj.get("error", "recorder reported an error")), MAX_ERROR_MESSAGE_CHARS)
        raw_context = obj.get("context")
        context = raw_context if isinstance(raw_context, dict) else {}
    else:
        error = "recorder error sentinel is not a JSON object"
        context = {}
    entry: dict[str, Any] = {
        "type": "recorder_error",
        "source": path.name,
        "error": error,
    }
    if context:
        entry["context"] = {
            str(k): _clip(str(v), 300) for k, v in list(context.items())[:10]
        }
    return entry


def _first_difference(expected: str, actual: str) -> int:
    limit = min(len(expected), len(actual))
    idx = 0
    while idx < limit and expected[idx] == actual[idx]:
        idx += 1
    return idx


def _bounded_excerpt(text: str, offset: int) -> tuple[int, str]:
    start = max(0, offset - MAX_SNIPPET_CHARS // 3)
    if start + MAX_SNIPPET_CHARS > len(text):
        start = max(0, len(text) - MAX_SNIPPET_CHARS)
    return start, text[start : start + MAX_SNIPPET_CHARS]


def _mismatch_detail(record: SpoolRecord, expected: str, actual: str) -> dict[str, Any]:
    offset = _first_difference(expected, actual)
    expected_start, expected_excerpt = _bounded_excerpt(expected, offset)
    actual_start, actual_excerpt = _bounded_excerpt(actual, offset)
    return {
        "id": record.id,
        "kind": record.kind,
        "acadsem": record.acadsem,
        "programme": record.programme,
        "source": record.source,
        "canonical_char_offset": offset,
        "expected_sha256": hashlib.sha256(expected.encode("utf-8")).hexdigest(),
        "actual_sha256": hashlib.sha256(actual.encode("utf-8")).hexdigest(),
        "expected_length": len(expected),
        "actual_length": len(actual),
        "expected_excerpt_start": expected_start,
        "expected_excerpt": expected_excerpt,
        "actual_excerpt_start": actual_start,
        "actual_excerpt": actual_excerpt,
        "message": (
            f"{record.kind} {record.acadsem} {record.programme}: canonical JSON differs "
            f"at character {offset}"
        ),
    }


# ---------------------------------------------------------------------------
# Persistent Blood process client
# ---------------------------------------------------------------------------

class BloodProcessError(RuntimeError):
    """Blood transport/protocol failure."""


_EOF = object()


class BloodClient:
    """One persistent ``portal_bench shadow`` process over stdin/stdout lines."""

    def __init__(self, binary: str):
        self.binary = binary
        self._events: queue.Queue[tuple[str, Any]] = queue.Queue()
        self._requests: queue.Queue[Any] = queue.Queue()
        self._stderr_lines: collections.deque[str] = collections.deque(maxlen=STDERR_TAIL_LINES)
        self._stderr_lock = threading.Lock()
        self._closed = False
        try:
            self.proc = subprocess.Popen(
                [binary, "shadow"],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                errors="replace",
                bufsize=1,
            )
        except OSError as exc:
            raise BloodProcessError(
                f"could not start Blood shadow process {binary!r}: {exc}"
            ) from exc
        self._stdout_thread = threading.Thread(target=self._read_stdout, daemon=True)
        self._stderr_thread = threading.Thread(target=self._read_stderr, daemon=True)
        self._writer_thread = threading.Thread(target=self._write_loop, daemon=True)
        self._stdout_thread.start()
        self._stderr_thread.start()
        self._writer_thread.start()

    def _read_stdout(self) -> None:
        try:
            stream = self.proc.stdout
            if stream is None:
                return
            for raw in stream:
                line = raw.rstrip("\r\n")
                if not line.strip():
                    continue
                self._events.put(("line", line))
        except Exception as exc:  # pragma: no cover - defensive thread path
            self._events.put(("read_error", exc))
        finally:
            self._events.put(("eof", None))

    def _read_stderr(self) -> None:
        try:
            stream = self.proc.stderr
            if stream is None:
                return
            for raw in stream:
                line = raw.rstrip("\r\n")
                with self._stderr_lock:
                    self._stderr_lines.append(line)
        except Exception:  # pragma: no cover - defensive thread path
            return

    def _write_loop(self) -> None:
        try:
            stream = self.proc.stdin
            if stream is None:
                return
            while True:
                item = self._requests.get()
                if item is None:
                    break
                try:
                    stream.write(item)
                    stream.flush()
                except Exception as exc:
                    self._events.put(("write_error", exc))
                    break
        finally:
            try:
                if self.proc.stdin is not None:
                    self.proc.stdin.close()
            except Exception:
                pass

    def poll(self) -> int | None:
        return self.proc.poll()

    def stderr_tail(self, wait: bool = False) -> str:
        if wait and self.proc.poll() is not None:
            self._stderr_thread.join(timeout=0.3)
        with self._stderr_lock:
            text = "\n".join(self._stderr_lines)
        return _stderr_tail(text)

    def _exit_context(self, prefix: str, wait_stderr: bool = False) -> str:
        parts = [prefix]
        rc = self.proc.poll()
        if rc is None and wait_stderr:
            try:
                rc = self.proc.wait(timeout=0.3)
            except subprocess.TimeoutExpired:
                rc = None
        if rc is not None:
            parts.append(f"exit code {rc}")
        tail = self.stderr_tail(wait=wait_stderr)
        if tail:
            parts.append(f"stderr: {tail}")
        return "; ".join(parts)

    def _handle_event(self, kind: str, value: Any, record_id: str, timeout: float) -> str:
        if kind == "line":
            return value
        if kind == "write_error":
            self.terminate()
            raise BloodProcessError(
                self._exit_context(
                    f"failed writing request for {record_id} to Blood stdin: {value}",
                    wait_stderr=True,
                )
            )
        if kind == "read_error":
            self.terminate()
            raise BloodProcessError(
                self._exit_context(
                    f"failed reading Blood stdout while waiting for {record_id}: {value}",
                    wait_stderr=True,
                )
            )
        # eof
        self.terminate()
        raise BloodProcessError(
            self._exit_context(
                f"Blood closed stdout before responding to {record_id} (timeout {timeout:g}s)",
                wait_stderr=True,
            )
        )

    def exchange(self, record: SpoolRecord, timeout: float) -> Any:
        """Send one page to Blood and return its parsed response payload."""
        rc = self.proc.poll()
        if rc is not None:
            raise BloodProcessError(
                self._exit_context(
                    f"Blood shadow process already exited before request {record.id}",
                    wait_stderr=True,
                )
            )
        request = canonical_json({
            "id": record.id,
            "kind": record.kind,
            "html": record.html,
        })
        self._requests.put(request + "\n")
        deadline = time.monotonic() + timeout
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                self.terminate()
                raise BloodProcessError(
                    f"timed out after {timeout:g}s waiting for Blood response to {record.id}"
                )
            try:
                kind, value = self._events.get(timeout=min(remaining, 0.2))
            except queue.Empty:
                if self.proc.poll() is not None:
                    # Let the stdout reader deliver EOF; avoid spinning forever
                    # if the pipe stayed open in an unusual child setup.
                    try:
                        kind, value = self._events.get(timeout=0.2)
                    except queue.Empty:
                        continue
                else:
                    continue
            line = self._handle_event(kind, value, record.id, timeout)
            break

        try:
            response = json.loads(line)
        except json.JSONDecodeError as exc:
            self.terminate()
            raise BloodProcessError(
                f"malformed JSON response from Blood for {record.id}: {exc}; "
                f"line={_clip(line, 300)!r}"
            ) from exc
        if not isinstance(response, dict):
            self.terminate()
            raise BloodProcessError(
                f"malformed Blood response for {record.id}: expected JSON object, "
                f"got {type(response).__name__}"
            )
        response_id = response.get("id")
        if response_id != record.id:
            self.terminate()
            raise BloodProcessError(
                f"Blood response id {response_id!r} does not match request id {record.id!r}"
            )
        response_kind = response.get("kind")
        if response_kind != record.kind:
            self.terminate()
            raise BloodProcessError(
                f"Blood response kind {response_kind!r} does not match request kind "
                f"{record.kind!r} for {record.id}"
            )
        if "courses" not in response:
            self.terminate()
            raise BloodProcessError(
                f"malformed Blood response for {record.id}: missing 'courses'"
            )
        return response["courses"]

    def terminate(self) -> None:
        if self.proc.poll() is None:
            try:
                self.proc.terminate()
            except OSError:
                pass
            try:
                self.proc.wait(timeout=1.0)
            except subprocess.TimeoutExpired:
                try:
                    self.proc.kill()
                except OSError:
                    pass
                try:
                    self.proc.wait(timeout=1.0)
                except subprocess.TimeoutExpired:
                    pass
        try:
            self._requests.put_nowait(None)
        except Exception:
            pass

    def close(self) -> int | None:
        """Close stdin, let Blood exit on EOF, and reap it."""
        if self._closed:
            return self.proc.poll()
        self._closed = True
        try:
            self._requests.put(None, timeout=1.0)
        except queue.Full:
            pass
        try:
            rc = self.proc.wait(timeout=5.0)
        except subprocess.TimeoutExpired:
            self.terminate()
            rc = self.proc.poll()
        for thread in (self._writer_thread, self._stdout_thread, self._stderr_thread):
            thread.join(timeout=0.2)
        return rc


# ---------------------------------------------------------------------------
# Watcher
# ---------------------------------------------------------------------------

def _safe_resolve(path: Path) -> Path:
    try:
        return path.resolve()
    except OSError:
        return path


def _scan_spool(spool: Path, ignored: set[Path]) -> list[Path]:
    try:
        entries = list(spool.iterdir())
    except FileNotFoundError:
        return []
    files: list[Path] = []
    for path in entries:
        try:
            if not path.is_file() or path.suffix != ".json" or path.name.startswith("."):
                continue
        except OSError:
            continue
        if _safe_resolve(path) in ignored:
            continue
        files.append(path)
    files.sort(key=lambda p: p.name)
    return files


def _load_expected_manifest(
    path: Path,
) -> tuple[str, list[dict[str, str]], dict[str, int], str]:
    """Return (state, pages, counts, message); state is ok/missing/malformed."""
    try:
        raw = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return "missing", [], {"total": 0, "schedule": 0, "content": 0}, (
            f"expected manifest not found: {path}"
        )
    except OSError as exc:
        return "malformed", [], {"total": 0, "schedule": 0, "content": 0}, (
            f"could not read expected manifest {path}: {type(exc).__name__}: {exc}"
        )
    try:
        obj = json.loads(raw)
    except Exception as exc:
        return "malformed", [], {"total": 0, "schedule": 0, "content": 0}, (
            f"expected manifest {path} is invalid JSON: {type(exc).__name__}: {exc}"
        )
    if not isinstance(obj, dict):
        return "malformed", [], {"total": 0, "schedule": 0, "content": 0}, (
            f"expected manifest {path} must be a JSON object"
        )
    raw_pages = obj.get("pages")
    if not isinstance(raw_pages, list):
        return "malformed", [], {"total": 0, "schedule": 0, "content": 0}, (
            f"expected manifest {path} field 'pages' must be a list"
        )
    entries: list[dict[str, str]] = []
    seen: set[str] = set()
    for index, item in enumerate(raw_pages):
        if not isinstance(item, dict):
            return "malformed", [], {"total": 0, "schedule": 0, "content": 0}, (
                f"expected manifest {path} pages[{index}] must be an object"
            )
        entry: dict[str, str] = {}
        for key in ("id", "kind", "acadsem", "programme"):
            value = item.get(key)
            if not isinstance(value, str) or not value:
                return "malformed", [], {"total": 0, "schedule": 0, "content": 0}, (
                    f"expected manifest {path} pages[{index}].{key} must be a "
                    "non-empty string"
                )
            entry[key] = value
        if entry["kind"] not in ("schedule", "content"):
            return "malformed", [], {"total": 0, "schedule": 0, "content": 0}, (
                f"expected manifest {path} pages[{index}].kind {entry['kind']!r} "
                "is not 'schedule' or 'content'"
            )
        if entry["id"] in seen:
            return "malformed", [], {"total": 0, "schedule": 0, "content": 0}, (
                f"expected manifest {path} has duplicate page id {entry['id']!r}"
            )
        seen.add(entry["id"])
        entries.append(entry)
    entries.sort(key=lambda page: page["id"])
    counts = {
        "total": len(entries),
        "schedule": sum(1 for page in entries if page["kind"] == "schedule"),
        "content": sum(1 for page in entries if page["kind"] == "content"),
    }
    raw_counts = obj.get("counts")
    if raw_counts is not None:
        if not isinstance(raw_counts, dict):
            return "malformed", [], counts, (
                f"expected manifest {path} field 'counts' must be an object"
            )
        for key in ("total", "schedule", "content"):
            if key in raw_counts:
                value = raw_counts[key]
                if (
                    not isinstance(value, int)
                    or isinstance(value, bool)
                    or value != counts[key]
                ):
                    return "malformed", [], counts, (
                        f"expected manifest {path} counts.{key} does not match "
                        f"pages ({value!r} != {counts[key]})"
                    )
    return "ok", entries, counts, ""


@dataclasses.dataclass
class PageResult:
    status: str  # "match" or "mismatch"
    kind: str
    digest: str
    detail: dict[str, Any] | None


def _error_entry(kind: str, message: str, context: dict[str, Any] | None = None) -> dict[str, Any]:
    entry: dict[str, Any] = {
        "type": kind,
        "message": _clip(message, MAX_ERROR_MESSAGE_CHARS),
    }
    if context:
        entry["context"] = {
            str(k): _clip(str(v), 300) for k, v in context.items() if v is not None
        }
    return entry


def run_watch(
    *,
    spool: str,
    done: str,
    report: str,
    blood_bin: str | None,
    expected: str | None = None,
    grace: float = DEFAULT_GRACE,
    timeout: float = DEFAULT_TIMEOUT,
    request_timeout: float = DEFAULT_REQUEST_TIMEOUT,
    max_mismatch_details: int = MAX_MISMATCH_DETAILS,
) -> int:
    started_at = _utc_now()
    started_mono = time.monotonic()
    spool_path = Path(spool)
    done_path = Path(done)
    report_path = Path(report)
    expected_path = Path(expected) if expected else spool_path / "expected.json"
    ignored = {
        _safe_resolve(report_path),
        _safe_resolve(done_path),
        _safe_resolve(expected_path),
    }

    errors: list[dict[str, Any]] = []
    recorder_errors: list[dict[str, Any]] = []
    incomplete_reasons: list[str] = []
    page_results: dict[str, PageResult] = {}
    seen_files: dict[Path, tuple[int, int, int]] = {}
    skipped_duplicates = 0
    replaced_duplicates = 0
    spool_updates = 0
    done_seen = False
    finished_reason = "unknown"
    blood_failed = False
    blood_eof_returncode: int | None = None
    client: BloodClient | None = None
    max_error_count = MAX_ERROR_DETAILS
    overall_deadline = (
        started_mono + timeout if timeout is not None else None
    )

    try:
        if not blood_bin:
            errors.append(_error_entry(
                "blood_unavailable",
                "No Blood shadow executable configured; pass --blood-bin, set "
                "BLOOD_SHADOW_BIN, or build scraper/blood/portal_bench.",
            ))
            blood_failed = True
        else:
            try:
                client = BloodClient(blood_bin)
            except BloodProcessError as exc:
                errors.append(_error_entry("blood_start", str(exc), {"binary": blood_bin}))
                blood_failed = True

        quiet_since: float | None = None
        while not blood_failed:
            now = time.monotonic()
            if overall_deadline is not None and now > overall_deadline:
                incomplete_reasons.append(
                    f"done file not observed before timeout ({timeout:g}s)"
                )
                finished_reason = "timeout"
                break
            if client is not None:
                rc = client.poll()
                if rc is not None:
                    msg = client._exit_context(
                        f"Blood shadow process exited unexpectedly (exit code {rc})",
                        wait_stderr=True,
                    )
                    errors.append(_error_entry(
                        "blood_exit",
                        msg,
                        {"binary": blood_bin},
                    ))
                    blood_failed = True
                    finished_reason = "blood_exit"
                    break

            try:
                files = _scan_spool(spool_path, ignored)
            except OSError as exc:
                errors.append(_error_entry(
                    "spool_scan",
                    f"could not read spool directory {spool_path}: {exc}",
                ))
                finished_reason = "spool_error"
                break

            new_activity = False
            for path in files:
                if blood_failed:
                    break
                try:
                    st = path.stat()
                except FileNotFoundError:
                    continue
                fingerprint = (st.st_ino, st.st_mtime_ns, st.st_size)
                if seen_files.get(path) == fingerprint:
                    continue
                seen_files[path] = fingerprint
                spool_updates += 1
                new_activity = True

                try:
                    raw = path.read_text(encoding="utf-8")
                    obj = json.loads(raw)
                except Exception as exc:
                    if _is_sentinel_name(path):
                        entry = {
                            "type": "recorder_error",
                            "source": path.name,
                            "error": _clip(
                                f"unreadable recorder error sentinel: {type(exc).__name__}: {exc}",
                                MAX_ERROR_MESSAGE_CHARS,
                            ),
                        }
                        recorder_errors.append(entry)
                    else:
                        errors.append(_error_entry(
                            "malformed_record",
                            f"{path.name}: invalid JSON: {type(exc).__name__}: {exc}",
                            {"source": path.name},
                        ))
                    continue

                if _is_sentinel(obj, path):
                    recorder_errors.append(_sentinel_entry(obj, path))
                    continue

                try:
                    record = _parse_record(obj, path.name)
                except RecordError as exc:
                    context = {"source": path.name}
                    if isinstance(obj, dict):
                        for key in ("id", "kind", "acadsem", "programme"):
                            if isinstance(obj.get(key), str):
                                context[key] = obj[key]
                    errors.append(_error_entry(
                        "malformed_record",
                        f"{path.name}: {exc}",
                        context,
                    ))
                    continue

                digest = _record_digest(record)
                previous = page_results.get(record.id)
                if previous is not None:
                    if previous.digest == digest:
                        skipped_duplicates += 1
                        continue
                    replaced_duplicates += 1

                assert client is not None
                page_timeout = request_timeout
                if overall_deadline is not None:
                    remaining_overall = overall_deadline - time.monotonic()
                    if remaining_overall <= 0:
                        incomplete_reasons.append(
                            f"done file not observed before timeout ({timeout:g}s)"
                        )
                        finished_reason = "timeout"
                        break
                    page_timeout = min(page_timeout, max(0.001, remaining_overall))
                try:
                    courses = client.exchange(record, page_timeout)
                except BloodProcessError as exc:
                    if overall_deadline is not None and time.monotonic() >= overall_deadline:
                        incomplete_reasons.append(
                            f"done file not observed before timeout ({timeout:g}s)"
                        )
                        finished_reason = "timeout"
                        break
                    errors.append(_error_entry(
                        "blood_error",
                        str(exc),
                        {
                            "id": record.id,
                            "kind": record.kind,
                            "acadsem": record.acadsem,
                            "programme": record.programme,
                            "source": record.source,
                        },
                    ))
                    blood_failed = True
                    finished_reason = "blood_error"
                    break

                expected_text = canonical_json(record.expected)
                actual_text = canonical_json(courses)
                if expected_text == actual_text:
                    page_results[record.id] = PageResult(
                        status="match", kind=record.kind, digest=digest, detail=None
                    )
                else:
                    page_results[record.id] = PageResult(
                        status="mismatch",
                        kind=record.kind,
                        digest=digest,
                        detail=_mismatch_detail(record, expected_text, actual_text),
                    )

            if blood_failed or finished_reason == "timeout":
                break

            if done_path.exists():
                done_seen = True

            if new_activity:
                quiet_since = None
            elif done_seen:
                if quiet_since is None:
                    quiet_since = time.monotonic()
                elif time.monotonic() - quiet_since >= grace:
                    finished_reason = "done"
                    break
            else:
                quiet_since = None

            sleep_for = POLL_INTERVAL
            if done_seen and quiet_since is not None:
                sleep_for = min(sleep_for, max(0.0, grace - (time.monotonic() - quiet_since)))
            if sleep_for > 0:
                time.sleep(sleep_for)

    except Exception as exc:  # noqa: BLE001 - always try to write a report
        errors.append(_error_entry(
            "internal_error",
            f"{type(exc).__name__}: {exc}",
        ))
        finished_reason = finished_reason if finished_reason != "unknown" else "internal_error"
    finally:
        if client is not None:
            if finished_reason == "done":
                try:
                    blood_eof_returncode = client.close()
                except Exception as exc:  # noqa: BLE001 - always produce a report
                    errors.append(_error_entry(
                        "blood_close",
                        f"failed closing Blood stdin/awaiting EOF: "
                        f"{type(exc).__name__}: {exc}",
                        {"binary": blood_bin},
                    ))
                    blood_failed = True
                    try:
                        client.terminate()
                    except Exception:
                        pass
                else:
                    if blood_eof_returncode is None:
                        blood_eof_returncode = client.poll()
                    if blood_eof_returncode != 0:
                        errors.append(_error_entry(
                            "blood_exit",
                            f"Blood shadow process exited with code "
                            f"{blood_eof_returncode!r} after EOF (expected 0)",
                            {
                                "binary": blood_bin,
                                "returncode": blood_eof_returncode,
                            },
                        ))
                        blood_failed = True
            else:
                try:
                    client.terminate()
                except Exception:
                    pass
                try:
                    blood_eof_returncode = client.poll()
                except Exception:
                    pass

    # Collect final diagnostics and report state.
    try:
        if not done_seen:
            done_seen = done_path.exists()
    except OSError:
        pass

    try:
        final_files = _scan_spool(spool_path, ignored)
    except OSError:
        final_files = []
    unprocessed_files = [p for p in final_files if p not in seen_files]

    try:
        manifest_state, expected_pages, expected_counts, manifest_message = (
            _load_expected_manifest(expected_path)
        )
    except Exception as exc:  # noqa: BLE001 - malformed manifest is sidecar failure
        manifest_state = "malformed"
        expected_pages = []
        expected_counts = {"total": 0, "schedule": 0, "content": 0}
        manifest_message = (
            f"expected manifest {expected_path} could not be validated: "
            f"{type(exc).__name__}: {exc}"
        )
    missing_expected_ids: list[str] = []
    extra_compared_ids: list[str] = []
    if manifest_state == "missing":
        incomplete_reasons.append(manifest_message)
    elif manifest_state == "malformed":
        errors.append(_error_entry(
            "expected_manifest",
            manifest_message,
            {"path": str(expected_path)},
        ))
    else:
        expected_ids = {page["id"] for page in expected_pages}
        compared_ids = set(page_results)
        missing_expected_ids = sorted(expected_ids - compared_ids)
        extra_compared_ids = sorted(compared_ids - expected_ids)
        if not expected_pages:
            incomplete_reasons.append("expected manifest contains no pages")
        if missing_expected_ids:
            incomplete_reasons.append(
                f"{len(missing_expected_ids)} expected page(s) were not compared"
            )
        if extra_compared_ids:
            incomplete_reasons.append(
                f"{len(extra_compared_ids)} compared page(s) were not in the "
                "expected manifest"
            )

    mismatches = [
        result.detail
        for result in page_results.values()
        if result.status == "mismatch" and result.detail is not None
    ]
    mismatches.sort(key=lambda item: (item["kind"], item["acadsem"], item["programme"], item["id"]))
    mismatch_count = len(mismatches)
    detailed_mismatches = mismatches[:max(0, max_mismatch_details)]
    mismatches_truncated = mismatch_count > len(detailed_mismatches)

    matched_count = sum(1 for result in page_results.values() if result.status == "match")
    compared_total = len(page_results)
    compared_by_kind = {
        "schedule": sum(1 for result in page_results.values() if result.kind == "schedule"),
        "content": sum(1 for result in page_results.values() if result.kind == "content"),
    }

    if not done_seen and finished_reason != "timeout":
        incomplete_reasons.append("done file was not observed")
    elif finished_reason == "timeout" and not done_seen:
        # Already recorded timeout reason; avoid duplicate wording.
        pass
    if compared_total == 0:
        incomplete_reasons.append("no spool records were compared")
    if unprocessed_files:
        incomplete_reasons.append(
            f"{len(unprocessed_files)} spool record file(s) remained unprocessed"
        )

    if errors or recorder_errors or blood_failed:
        status = "operational_failure"
        exit_code = 2
    elif incomplete_reasons:
        status = "incomplete"
        exit_code = 2
    elif mismatch_count:
        status = "mismatch"
        exit_code = 1
    else:
        status = "parity"
        exit_code = 0

    if status == "parity":
        summary = f"Blood parity: {compared_total} page(s) matched."
    elif status == "mismatch":
        summary = (
            f"Blood parity mismatch on {mismatch_count} of {compared_total} page(s); "
            "inspect mismatches for programme/acadsem and canonical JSON excerpts."
        )
    elif status == "incomplete":
        summary = "Blood shadow incomplete: " + "; ".join(incomplete_reasons)
    else:
        summary = (
            f"Blood shadow operational failure: {len(errors)} error(s), "
            f"{len(recorder_errors)} recorder error(s), {compared_total} page(s) compared."
        )

    blood_info: dict[str, Any] = {
        "binary": str(blood_bin) if blood_bin else None,
        "command": [str(blood_bin), "shadow"] if blood_bin else None,
        "started": client is not None,
        "returncode": client.poll() if client is not None else None,
        "eof_returncode": blood_eof_returncode,
        "stderr_tail": client.stderr_tail() if client is not None else "",
    }
    capped_missing_ids = missing_expected_ids[:MAX_MANIFEST_ID_DETAILS]
    capped_extra_ids = extra_compared_ids[:MAX_MANIFEST_ID_DETAILS]
    expected_info: dict[str, Any] = {
        "path": str(expected_path),
        "status": manifest_state,
        "valid": manifest_state == "ok",
        "counts": expected_counts,
        "missing_id_count": len(missing_expected_ids),
        "extra_id_count": len(extra_compared_ids),
        "missing_ids": [_clip(pid, 200) for pid in capped_missing_ids],
        "extra_ids": [_clip(pid, 200) for pid in capped_extra_ids],
        "ids_truncated": (
            len(missing_expected_ids) > len(capped_missing_ids)
            or len(extra_compared_ids) > len(capped_extra_ids)
        ),
    }
    if manifest_message and manifest_state != "ok":
        expected_info["message"] = _clip(manifest_message, MAX_ERROR_MESSAGE_CHARS)

    report_obj: dict[str, Any] = {
        "status": status,
        "exit_code": exit_code,
        "success": exit_code == 0,
        "summary": summary,
        "spool_dir": str(spool_path),
        "done_file": str(done_path),
        "report_file": str(report_path),
        "done_seen": done_seen,
        "finished_reason": finished_reason,
        "blood": blood_info,
        "expected": expected_info,
        "counts": {
            "spool_files_seen": len(seen_files),
            "spool_updates_seen": spool_updates,
            "compared": compared_total,
            "matched": matched_count,
            "mismatched": mismatch_count,
            "schedule": compared_by_kind["schedule"],
            "content": compared_by_kind["content"],
            "expected_total": expected_counts["total"],
            "expected_schedule": expected_counts["schedule"],
            "expected_content": expected_counts["content"],
            "duplicates_skipped": skipped_duplicates,
            "duplicates_replaced": replaced_duplicates,
            "unprocessed_files": len(unprocessed_files),
        },
        "mismatch_count": mismatch_count,
        "mismatches": detailed_mismatches,
        "mismatches_truncated": mismatches_truncated,
        "recorder_error_count": len(recorder_errors),
        "recorder_errors": recorder_errors[:max_error_count],
        "recorder_errors_truncated": len(recorder_errors) > max_error_count,
        "error_count": len(errors),
        "errors": errors[:max_error_count],
        "errors_truncated": len(errors) > max_error_count,
        "incomplete_reasons": incomplete_reasons,
        "started_at": started_at,
        "finished_at": _utc_now(),
        "duration_seconds": round(time.monotonic() - started_mono, 3),
        "grace_seconds": grace,
        "timeout_seconds": timeout,
        "request_timeout_seconds": request_timeout,
    }
    if unprocessed_files:
        report_obj["unprocessed_sources"] = [p.name for p in unprocessed_files[:20]]

    try:
        _atomic_write_text(
            report_path,
            json.dumps(report_obj, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        )
    except Exception as exc:
        print(f"blood_shadow.py: could not write report {report_path}: {exc}", file=sys.stderr)
        return 2
    return exit_code


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="blood_shadow.py",
        description="Non-blocking Blood shadow recorder/watcher for portal parsers.",
    )
    sub = parser.add_subparsers(dest="command", required=True)
    watch = sub.add_parser(
        "watch",
        help="watch a spool, run portal_bench shadow, compare per-page canonical JSON",
    )
    watch.add_argument(
        "paths",
        nargs="*",
        metavar="PATH",
        help="optional positional SPOOL DONE REPORT BLOOD_BIN (flags/env take precedence)",
    )
    watch.add_argument("--spool", "--spool-dir", "--dir", dest="spool", default=None, help="spool directory (default: BLOOD_SHADOW_DIR)")
    watch.add_argument("--done", "--done-file", dest="done", default=None, help="done marker file (default: BLOOD_SHADOW_DONE or SPOOL/done)")
    watch.add_argument("--report", "--report-file", "--report-path", dest="report", default=None, help="JSON report path (default: BLOOD_SHADOW_REPORT or SPOOL/report.json)")
    watch.add_argument("--expected", "--expected-manifest", dest="expected", default=None, help="expected-page manifest (default: BLOOD_SHADOW_EXPECTED or SPOOL/expected.json)")
    watch.add_argument("--blood-bin", "--blood", "--portal-bench", dest="blood_bin", default=None, help="portal_bench executable (default: BLOOD_SHADOW_BIN or scraper/blood/portal_bench)")
    watch.add_argument("--grace", "--drain-seconds", dest="grace", type=float, default=None, help="quiet seconds after done to catch late records")
    watch.add_argument("--timeout", type=float, default=None, help="overall watcher timeout in seconds")
    watch.add_argument("--request-timeout", type=float, default=None, help="per-page Blood response timeout in seconds")
    watch.add_argument("--max-mismatch-details", type=int, default=None, help="cap detailed mismatch entries in report")
    return parser


def _env_float(name: str, default: float) -> float:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    return float(raw)


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    return int(raw)


def _resolve_options(args: argparse.Namespace) -> dict[str, Any]:
    paths = args.paths or []
    if len(paths) > 4:
        raise ValueError("watch accepts at most four positional paths: SPOOL DONE REPORT BLOOD_BIN")
    spool = args.spool or os.environ.get("BLOOD_SHADOW_DIR") or (paths[0] if len(paths) > 0 else None)
    if not spool:
        raise ValueError("watch requires --spool, BLOOD_SHADOW_DIR, or a positional SPOOL path")
    done = args.done or os.environ.get("BLOOD_SHADOW_DONE") or (paths[1] if len(paths) > 1 else None)
    if not done:
        done = str(Path(spool) / "done")
    report = args.report or os.environ.get("BLOOD_SHADOW_REPORT") or (paths[2] if len(paths) > 2 else None)
    if not report:
        report = str(Path(spool) / "report.json")
    expected = args.expected or os.environ.get("BLOOD_SHADOW_EXPECTED") or str(Path(spool) / "expected.json")
    blood_bin = args.blood_bin or os.environ.get("BLOOD_SHADOW_BIN") or (paths[3] if len(paths) > 3 else None)
    if not blood_bin:
        default_bin = Path(__file__).resolve().parent / "blood" / "portal_bench"
        if default_bin.is_file():
            blood_bin = str(default_bin)
    grace = args.grace if args.grace is not None else _env_float("BLOOD_SHADOW_GRACE", DEFAULT_GRACE)
    timeout = args.timeout if args.timeout is not None else _env_float("BLOOD_SHADOW_TIMEOUT", DEFAULT_TIMEOUT)
    request_timeout = (
        args.request_timeout
        if args.request_timeout is not None
        else _env_float("BLOOD_SHADOW_REQUEST_TIMEOUT", DEFAULT_REQUEST_TIMEOUT)
    )
    max_mismatch_details = (
        args.max_mismatch_details
        if args.max_mismatch_details is not None
        else _env_int("BLOOD_SHADOW_MAX_MISMATCH_DETAILS", MAX_MISMATCH_DETAILS)
    )
    if grace < 0:
        raise ValueError("--grace must be >= 0")
    if timeout <= 0:
        raise ValueError("--timeout must be > 0")
    if request_timeout <= 0:
        raise ValueError("--request-timeout must be > 0")
    if max_mismatch_details < 0:
        raise ValueError("--max-mismatch-details must be >= 0")
    return {
        "spool": spool,
        "done": done,
        "report": report,
        "expected": expected,
        "blood_bin": blood_bin,
        "grace": grace,
        "timeout": timeout,
        "request_timeout": request_timeout,
        "max_mismatch_details": max_mismatch_details,
    }


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)
    if args.command == "watch":
        try:
            options = _resolve_options(args)
        except (ValueError, TypeError) as exc:
            print(f"blood_shadow.py: {exc}", file=sys.stderr)
            return 2
        return run_watch(**options)
    parser.print_help()
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
