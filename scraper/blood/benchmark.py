#!/usr/bin/env python3
"""Offline benchmark harness for the existing Python NTU portal scraper versus the
Blood prototype in this directory.

Parity scope is synthetic fixtures only: the fixtures are data-derived synthetic
markup, not captured NTU portal HTML. By default deterministic 2026_2 fixtures
are generated from tracked metadata/indexes into a temporary directory and
removed on exit. HTTP comparison uses a local loopback fixture server and sends
no NTU traffic. Blood HTTP is a minimal raw-socket loopback happy path, not
equivalent to production HTTP. Blood crypto/TLS are unaudited pre-alpha and not
production-safe.

Run from scraper/blood:
    python3 benchmark.py
    python3 benchmark.py --fixtures /path/to/fixtures
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import platform
import shutil
import statistics
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from fixtures import generate_fixtures

HERE = Path(__file__).resolve().parent
SCRAPER_DIR = HERE.parent


def canonical(obj) -> bytes:
    return json.dumps(
        obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True
    ).encode("utf-8")


def find_blood_exe(explicit: str | None) -> str:
    candidates = [
        explicit,
        os.environ.get("BLOOD_BIN"),
        str(Path.home() / ".blood/bin/blood"),
        shutil.which("blood"),
    ]
    for c in candidates:
        if c and Path(c).is_file():
            return c
    raise SystemExit(
        "blood compiler not found; pass --blood or set BLOOD_BIN "
        "(expected ~/.blood/bin/blood)"
    )


def build_blood_binary(blood_exe: str) -> tuple[str, Path]:
    tmp = Path(tempfile.mkdtemp(prefix="portal-blood-bench-"))
    binary = tmp / "portal_bench"
    store = tmp / ".blood-store"
    cmd = [
        blood_exe,
        "--db",
        str(store),
        "build",
        "--release",
        "-o",
        str(binary),
    ]
    proc = subprocess.run(
        cmd, cwd=str(HERE), capture_output=True, text=True
    )
    if proc.returncode != 0 or not binary.is_file():
        raise SystemExit(
            f"Blood release build failed:\n{' '.join(cmd)}\n"
            f"stdout:\n{proc.stdout}\nstderr:\n{proc.stderr}"
        )
    return str(binary), tmp


# ---------------------------------------------------------------------------
# Python parser benchmark (same protocol as W2 bench_parse.py)
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Blood parser benchmark (release binary; isolated temporary Blood store)
# ---------------------------------------------------------------------------

def run_blood_parse(
    binary: str, fixtures: Path, reps: int, kind: str
) -> list[dict]:
    cmd = [binary, "parse", kind, str(fixtures), str(reps)]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise SystemExit(
            f"Blood parse failed ({' '.join(cmd)}):\n"
            f"stdout:\n{proc.stdout}\nstderr:\n{proc.stderr}"
        )
    rows: list[dict] = []
    for line in proc.stdout.splitlines():
        line = line.strip()
        if not line:
            continue
        obj = json.loads(line)
        if obj.get("engine") != "blood" or obj.get("mode") != "parse":
            raise SystemExit(f"unexpected Blood parse output: {line}")
        rows.append(obj)
        print(
            f"  blood  {kind} rep {obj['rep'] + 1}/{reps}: "
            f"{obj['total_s']:.4f}s {obj['pages_per_s']:.2f} pages/s "
            f"sha {obj['sha256'][:16]}",
            flush=True,
        )
    if len(rows) != reps:
        raise SystemExit(
            f"Blood parse returned {len(rows)} reps, wanted {reps}"
        )
    return rows


# ---------------------------------------------------------------------------
# Local synthetic HTTP fixture server (loopback only)
# ---------------------------------------------------------------------------

class FixtureHttpServer:
    def __init__(self, fixtures: Path):
        self.fixtures = fixtures
        manifest = json.loads((fixtures / "manifest.json").read_text())
        self.programmes: list[str] = manifest["programmes"]
        self.prog_index = {p: f"{i:03d}" for i, p in enumerate(self.programmes)}
        self.files = {
            **{
                f"/sched/{i:03d}": (fixtures / "schedule" / f"{i:03d}.html").read_bytes()
                for i in range(len(self.programmes))
            },
            **{
                f"/cont/{i:03d}": (fixtures / "content" / f"{i:03d}.html").read_bytes()
                for i in range(len(self.programmes))
            },
        }
        self.semesters_html = (fixtures / "semesters.html").read_bytes()
        self.programmes_html = (fixtures / "programmes.html").read_bytes()
        self.expected_requests = len(self.programmes) * 2
        self.expected_bytes = sum(len(body) for body in self.files.values())
        self.lock = threading.Lock()
        self.stats = {"requests": 0, "connections": 0, "bytes": 0}
        self.server: ThreadingHTTPServer | None = None
        self.thread: threading.Thread | None = None

    def reset_stats(self) -> None:
        with self.lock:
            self.stats["requests"] = 0
            self.stats["connections"] = 0
            self.stats["bytes"] = 0

    def snapshot_stats(self) -> dict:
        with self.lock:
            return dict(self.stats)

    def start(self) -> int:
        outer = self

        class Server(ThreadingHTTPServer):
            daemon_threads = True
            request_queue_size = 256

            def get_request(self):
                conn, addr = super().get_request()
                with outer.lock:
                    outer.stats["connections"] += 1
                return conn, addr

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *args):
                pass

            def _send(self, body: bytes):
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                if self.headers.get("Connection", "").lower() == "close":
                    self.send_header("Connection", "close")
                    self.close_connection = True
                self.end_headers()
                self.wfile.write(body)
                with outer.lock:
                    outer.stats["requests"] += 1
                    outer.stats["bytes"] += len(body)

            def do_GET(self):
                if self.path == "/semesters":
                    self._send(outer.semesters_html)
                else:
                    self._send(outer.programmes_html)

            def do_POST(self):
                n = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(n).decode("utf-8")
                q = urllib.parse.parse_qs(raw)
                if self.path.startswith("/programmes"):
                    self._send(outer.programmes_html)
                    return
                prog = q.get("r_course_yr", [""])[0]
                idx = outer.prog_index.get(prog)
                if idx is None:
                    self.send_error(400)
                    return
                key = (
                    f"/sched/{idx}"
                    if "display1" in self.path and "schedule" in self.path
                    else f"/cont/{idx}"
                )
                self._send(outer.files[key])

        self.server = Server(("127.0.0.1", 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        return int(self.server.server_address[1])

    def stop(self) -> None:
        if self.server is not None:
            self.server.shutdown()
            self.server.server_close()
            self.server = None


def run_python_http(
    server: FixtureHttpServer,
    port: int,
    fixtures: Path,
    configs: list[tuple[int, bool]],
    reps: int,
) -> list[dict]:
    sys.path.insert(0, str(SCRAPER_DIR))
    import portal  # noqa: E402

    progs = server.programmes
    base = f"http://127.0.0.1:{port}"
    portal.SCHEDULE_MAIN_URL = f"{base}/semesters"
    portal.SCHEDULE_PROGRAMMES_URL = f"{base}/programmes"
    portal.SCHEDULE_DISPLAY_URL = f"{base}/schedule/display1"
    portal.CONTENT_DISPLAY_URL = f"{base}/content/display1"
    portal.EXAM_PLANS_URL = f"{base}/unused"
    portal.CALENDAR_PAGE_URL = f"{base}/unused"

    sem = "2026;2"
    schedule_payload = lambda p: [
        ("acadsem", sem),
        ("r_course_yr", p),
        ("r_subj_code", "Enter Keywords or Course Code"),
        ("r_search_type", "F"),
        ("boption", "CLoad"),
        ("acadsem", sem),
        ("staff_access", "false"),
    ]
    content_payload = lambda p: [
        ("acadsem", "2026_2"),
        ("r_course_yr", p),
        ("r_subj_code", "Enter Keywords or Course Code"),
        ("boption", "CLoad"),
        ("acad", "2026"),
        ("semester", "2"),
        ("acadsem", "2026_2"),
    ]
    jobs = [(portal.SCHEDULE_DISPLAY_URL, schedule_payload(p)) for p in progs]
    jobs += [(portal.CONTENT_DISPLAY_URL, content_payload(p)) for p in progs]

    orig_session = portal._session

    def set_close(close: bool) -> None:
        if close:

            def close_session():
                s = orig_session()
                s.headers["Connection"] = "close"
                return s

            portal._session = close_session
        else:
            portal._session = orig_session

    expected_requests = server.expected_requests
    expected_bytes = server.expected_bytes

    def run_once(workers: int):
        t0 = time.perf_counter()
        with ThreadPoolExecutor(max_workers=workers) as pool:
            texts = list(pool.map(lambda j: portal._fetch(*j), jobs))
        elapsed = time.perf_counter() - t0
        client_bytes = sum(len(t.encode("utf-8")) for t in texts)
        return elapsed, client_bytes

    # Control path works without live NTU traffic; then reset stats.
    set_close(False)
    assert portal.fetch_semesters()[0]["code"] == "2026;2"
    assert len(portal.fetch_programmes(sem)) == len(progs)

    results: list[dict] = []
    for workers, close in configs:
        set_close(close)
        conn_label = "close" if close else "keep-alive"
        expected_conns = expected_requests if close else workers
        for rep in range(reps):
            server.reset_stats()
            elapsed, client_bytes = run_once(workers)
            stats = server.snapshot_stats()
            if stats["requests"] != expected_requests:
                raise SystemExit(
                    f"Python HTTP server request count mismatch: {stats} "
                    f"want {expected_requests}"
                )
            if stats["bytes"] != expected_bytes or client_bytes != expected_bytes:
                raise SystemExit(
                    f"Python HTTP byte mismatch: server={stats['bytes']} "
                    f"client={client_bytes} want={expected_bytes}"
                )
            if stats["connections"] != expected_conns:
                raise SystemExit(
                    f"Python HTTP TCP connection mismatch: got {stats['connections']} "
                    f"want {expected_conns}"
                )
            row = {
                "engine": "python",
                "mode": "http",
                "parity_scope": "synthetic_local_fixture_server_only",
                "port": port,
                "workers": workers,
                "connection": conn_label,
                "rep": rep,
                "elapsed_s": elapsed,
                "req_per_s": expected_requests / elapsed,
                "mb_per_s": stats["bytes"] / 1e6 / elapsed,
                "requests": len(jobs),
                "server_requests": stats["requests"],
                "tcp_connections": stats["connections"],
                "bytes": stats["bytes"],
                "client_bytes": client_bytes,
            }
            results.append(row)
            print(
                f"  python http workers={workers} {conn_label} rep {rep + 1}/{reps}: "
                f"{elapsed:.4f}s {row['req_per_s']:.1f} req/s "
                f"conns={stats['connections']}",
                flush=True,
            )
        set_close(False)
    return results


def run_blood_http(
    binary: str,
    server: FixtureHttpServer,
    port: int,
    fixtures: Path,
    configs: list[tuple[int, bool]],
    reps: int,
) -> list[dict]:
    results: list[dict] = []
    expected_requests = server.expected_requests
    expected_bytes = server.expected_bytes
    for workers, close in configs:
        conn_label = "close" if close else "keep-alive"
        for rep in range(reps):
            server.reset_stats()
            cmd = [
                binary,
                "http",
                str(port),
                str(fixtures),
                str(workers),
                conn_label,
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True)
            if proc.returncode != 0:
                raise SystemExit(
                    f"Blood HTTP failed ({' '.join(cmd)}):\n"
                    f"stdout:\n{proc.stdout}\nstderr:\n{proc.stderr}"
                )
            lines = [ln for ln in proc.stdout.splitlines() if ln.strip()]
            if len(lines) != 1:
                raise SystemExit(f"unexpected Blood HTTP output: {proc.stdout!r}")
            obj = json.loads(lines[0])
            if obj.get("engine") != "blood" or obj.get("mode") != "http":
                raise SystemExit(f"unexpected Blood HTTP JSON: {obj}")
            stats = server.snapshot_stats()
            if obj["failures"] != 0:
                raise SystemExit(f"Blood HTTP reported failures: {obj}")
            if obj["requests"] != expected_requests:
                raise SystemExit(
                    f"Blood HTTP request count mismatch: {obj} want {expected_requests}"
                )
            if obj["bytes"] != expected_bytes or stats["bytes"] != expected_bytes:
                raise SystemExit(
                    f"Blood HTTP byte mismatch: client={obj['bytes']} "
                    f"server={stats['bytes']} want={expected_bytes}"
                )
            if stats["requests"] != obj["requests"]:
                raise SystemExit(
                    f"Blood HTTP server request mismatch: {stats} vs {obj}"
                )
            expected_conns = expected_requests if close else workers
            if stats["connections"] != expected_conns:
                raise SystemExit(
                    f"Blood HTTP TCP connection mismatch: got {stats['connections']} "
                    f"want {expected_conns}"
                )
            obj["server_requests"] = stats["requests"]
            obj["server_bytes"] = stats["bytes"]
            obj["tcp_connections"] = stats["connections"]
            obj["rep"] = rep
            results.append(obj)
            print(
                f"  blood  http workers={workers} {conn_label} rep {rep + 1}/{reps}: "
                f"{obj['elapsed_s']:.4f}s {obj['req_per_s']:.1f} req/s "
                f"conns={stats['connections']}",
                flush=True,
            )
    return results


# ---------------------------------------------------------------------------
# Validation, summaries, report
# ---------------------------------------------------------------------------

def validate_parse_parity(parse_rows: list[dict]) -> dict:
    parity: dict = {}
    for kind in ("schedule", "content"):
        rows = [r for r in parse_rows if r["kind"] == kind]
        if not rows:
            raise SystemExit(f"no parse results for {kind}")
        py = [r for r in rows if r["engine"] == "python"]
        blood = [r for r in rows if r["engine"] == "blood"]
        if not py or not blood:
            raise SystemExit(f"missing engine rows for {kind}")
        # Derive expectations from the current Python baseline run, not constants.
        expected = py[0]
        for row in rows:
            for key in (
                "pages",
                "raw_bytes",
                "courses",
                "schedules",
                "fields",
                "descs",
                "sha256",
            ):
                if row[key] != expected[key]:
                    raise SystemExit(
                        f"{row['engine']} {kind} rep {row['rep']} {key} "
                        f"mismatch: got {row[key]!r}, want {expected[key]!r}"
                    )
        if len({r["sha256"] for r in rows}) != 1:
            raise SystemExit(f"{kind} digests differ across engines/reps")
        parity[kind] = {
            "status": "PASS",
            "scope": "synthetic_fixtures_only",
            "counts": {k: expected[k] for k in (
                "pages", "raw_bytes", "courses", "schedules", "fields", "descs"
            )},
            "sha256": expected["sha256"],
            "python_reps": len(py),
            "blood_reps": len(blood),
        }
    return parity


def median_metric(rows: list[dict], key: str) -> float:
    return statistics.median(r[key] for r in rows)


def summarize_parse(rows: list[dict]) -> list[dict]:
    out: list[dict] = []
    for kind in ("schedule", "content"):
        for engine in ("python", "blood"):
            group = [r for r in rows if r["kind"] == kind and r["engine"] == engine]
            if not group:
                continue
            median_total = median_metric(group, "total_s")
            out.append(
                {
                    "kind": kind,
                    "engine": engine,
                    "reps": len(group),
                    "sha256": group[0]["sha256"],
                    "courses": group[0]["courses"],
                    "schedules": group[0]["schedules"],
                    "fields": group[0]["fields"],
                    "descs": group[0]["descs"],
                    "total_s_med": median_total,
                    "pages_per_s_med": median_metric(group, "pages_per_s"),
                    "mb_per_s_med": median_metric(group, "mb_per_s"),
                    "mean_ms_med": median_metric(group, "mean_ms"),
                    "median_ms_med": median_metric(group, "median_ms"),
                    "p95_ms_med": median_metric(group, "p95_ms"),
                    "max_ms_med": median_metric(group, "max_ms"),
                }
            )
    return out


def summarize_http(rows: list[dict], configs: list[tuple[int, bool]]) -> list[dict]:
    out: list[dict] = []
    for workers, close in configs:
        conn_label = "close" if close else "keep-alive"
        for engine in ("python", "blood"):
            group = [
                r
                for r in rows
                if r["engine"] == engine
                and r["workers"] == workers
                and r["connection"] == conn_label
            ]
            if not group:
                continue
            out.append(
                {
                    "engine": engine,
                    "workers": workers,
                    "connection": conn_label,
                    "reps": len(group),
                    "elapsed_s_med": median_metric(group, "elapsed_s"),
                    "req_per_s_med": median_metric(group, "req_per_s"),
                    "mb_per_s_med": median_metric(group, "mb_per_s"),
                    "requests": group[0]["requests"],
                    "bytes": group[0]["bytes"],
                    "server_requests": group[0]["server_requests"],
                    "tcp_connections": group[0]["tcp_connections"],
                }
            )
    return out


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Offline current Python vs Blood portal parser/local HTTP benchmark. "
            "Synthetic fixtures only; no NTU traffic."
        )
    )
    parser.add_argument(
        "--fixtures",
        default=None,
        help=(
            "explicit fixture directory with manifest.json (default: generate "
            "deterministic 2026_2 synthetic fixtures from tracked metadata/indexes "
            "into a temporary directory, removed on exit; BLOOD_FIXTURES is honored)"
        ),
    )
    parser.add_argument(
        "--blood",
        default=None,
        help="path to blood compiler (default: BLOOD_BIN, ~/.blood/bin/blood, PATH)",
    )
    parser.add_argument(
        "--blood-bin",
        default=None,
        help="prebuilt release portal_bench binary (skips release build)",
    )
    parser.add_argument(
        "--reps",
        type=int,
        default=3,
        help="repetitions per parse kind and HTTP config (default: 3)",
    )
    parser.add_argument(
        "--workers",
        default="1,4,8",
        help="comma-separated HTTP keep-alive worker counts (default: 1,4,8)",
    )
    parser.add_argument(
        "--no-close",
        action="store_true",
        help="skip the 1-worker Connection: close HTTP control config",
    )
    parser.add_argument(
        "--parse-only",
        action="store_true",
        help="run only Python/Blood offline parse benchmarks",
    )
    parser.add_argument(
        "--http-only",
        action="store_true",
        help="run only local HTTP fixture server benchmarks",
    )
    parser.add_argument(
        "--json-out",
        default=None,
        help="write full JSON results to this path (keep it outside git)",
    )
    args = parser.parse_args()

    if args.reps < 1:
        parser.error("--reps must be >= 1")
    if args.parse_only and args.http_only:
        parser.error("--parse-only and --http-only are mutually exclusive")
    try:
        keepalive_workers = [int(x) for x in args.workers.split(",") if x.strip()]
    except ValueError:
        parser.error("--workers must be comma-separated positive integers")
    if not keepalive_workers or any(w < 1 for w in keepalive_workers):
        parser.error("--workers must be comma-separated positive integers")
    configs = [(w, False) for w in keepalive_workers]
    if not args.no_close:
        configs.append((1, True))

    tmp_build: Path | None = None
    tmp_fixtures: Path | None = None
    fixture_stats: dict | None = None
    blood_version = "unknown"
    blood_exe = None
    binary = args.blood_bin
    fixtures_arg = args.fixtures or os.environ.get("BLOOD_FIXTURES")
    if fixtures_arg:
        fixtures = Path(fixtures_arg).expanduser().resolve()
        if not (fixtures / "manifest.json").is_file():
            parser.error(f"fixtures directory has no manifest.json: {fixtures}")
        fixtures_source = "explicit"
    else:
        tmp_fixtures = Path(tempfile.mkdtemp(prefix="portal-blood-fixtures-"))
        fixtures = tmp_fixtures
        fixtures_source = "generated_temp"
    try:
        if tmp_fixtures is not None:
            fixture_stats = generate_fixtures(tmp_fixtures)
            print(
                "Generated deterministic 2026_2 synthetic fixtures in a temporary "
                f"directory ({fixture_stats['programmes']} programmes, "
                f"schedule {fixture_stats['schedule_bytes']} bytes, "
                f"content {fixture_stats['content_bytes']} bytes; removed on exit).",
                flush=True,
            )
        if binary:
            if not Path(binary).is_file():
                parser.error(f"--blood-bin not found: {binary}")
        else:
            blood_exe = find_blood_exe(args.blood)
            vp = subprocess.run(
                [blood_exe, "--version"], capture_output=True, text=True
            )
            blood_version = (vp.stdout or vp.stderr).strip().splitlines()[0] if (vp.stdout or vp.stderr).strip() else "unknown"
            binary, tmp_build = build_blood_binary(blood_exe)
        if blood_version == "unknown" and args.blood_bin:
            blood_version = "prebuilt (version not queried)"

        parse_rows: list[dict] = []
        http_rows: list[dict] = []
        parity: dict = {}
        http_meta: dict = {}

        if not args.http_only:
            print("=== Synthetic fixture parse parity + timing (NOT real NTU portal parity) ===", flush=True)
            print(f"blood binary: {binary} ({blood_version})", flush=True)
            for kind in ("schedule", "content"):
                print(f"[python parse {kind}]", flush=True)
                parse_rows += run_python_parse_kind(fixtures, kind, args.reps)
                print(f"[blood parse {kind}]", flush=True)
                parse_rows += run_blood_parse(binary, fixtures, args.reps, kind)
            parity = validate_parse_parity(parse_rows)

        if not args.parse_only:
            print("=== Local HTTP/1.1 fixture server (loopback only; synthetic, no NTU traffic) ===", flush=True)
            server = FixtureHttpServer(fixtures)
            port = server.start()
            try:
                print("[python HTTP]", flush=True)
                http_rows += run_python_http(server, port, fixtures, configs, args.reps)
                print("[blood HTTP]", flush=True)
                http_rows += run_blood_http(
                    binary, server, port, fixtures, configs, args.reps
                )
            finally:
                server.stop()
            http_meta = {
                "scope": "synthetic_local_fixture_server_only",
                "host": "127.0.0.1",
                "port": port,
                "requests_per_run": server.expected_requests,
                "response_bytes_per_run": server.expected_bytes,
            }

        parse_summary = summarize_parse(parse_rows)
        http_summary = summarize_http(http_rows, configs)

        # Print compact result tables.
        if parse_summary:
            print("\nParse medians (warm fixtures in RAM, parser call only, release Blood):")
            print(
                "kind      engine  total_s   pages/s    MB/s    mean_ms med_ms  p95_ms  "
                "max_ms  sha256(16)"
            )
            for row in parse_summary:
                print(
                    f"{row['kind']:<9} {row['engine']:<6}  {row['total_s_med']:8.4f}  "
                    f"{row['pages_per_s_med']:9.2f} {row['mb_per_s_med']:7.2f}  "
                    f"{row['mean_ms_med']:7.3f} {row['median_ms_med']:6.3f}  "
                    f"{row['p95_ms_med']:6.3f}  {row['max_ms_med']:6.3f}  "
                    f"{row['sha256'][:16]}"
                )
            for kind in ("schedule", "content"):
                py = next(
                    (r for r in parse_summary if r["kind"] == kind and r["engine"] == "python"), None
                )
                blood = next(
                    (r for r in parse_summary if r["kind"] == kind and r["engine"] == "blood"), None
                )
                if py and blood:
                    speedup = py["total_s_med"] / blood["total_s_med"] if blood["total_s_med"] else 0.0
                    print(
                        f"  {kind}: Blood parse median is {speedup:.1f}x faster "
                        f"({blood['total_s_med']:.4f}s vs {py['total_s_med']:.4f}s)"
                    )

        if http_summary:
            print("\nLocal HTTP medians (loopback synthetic fixture server, keep-alive unless noted):")
            print(
                "engine  workers connection  elapsed_s  req/s    MB/s     requests bytes      "
                "srv_reqs tcp_conns"
            )
            for row in http_summary:
                print(
                    f"{row['engine']:<6}  {row['workers']:<7} {row['connection']:<11} "
                    f"{row['elapsed_s_med']:9.4f}  {row['req_per_s_med']:7.1f} "
                    f"{row['mb_per_s_med']:7.2f}  {row['requests']:>8} {row['bytes']:>10} "
                    f"{row['server_requests']:>8} {row['tcp_connections']:>9}"
                )
            for workers, close in configs:
                conn = "close" if close else "keep-alive"
                py = next(
                    (r for r in http_summary if r["engine"] == "python" and r["workers"] == workers and r["connection"] == conn),
                    None,
                )
                blood = next(
                    (r for r in http_summary if r["engine"] == "blood" and r["workers"] == workers and r["connection"] == conn),
                    None,
                )
                if py and blood:
                    speedup = py["elapsed_s_med"] / blood["elapsed_s_med"] if blood["elapsed_s_med"] else 0.0
                    print(
                        f"  workers={workers} {conn}: Blood median is {speedup:.1f}x faster "
                        f"({blood['elapsed_s_med']:.4f}s vs {py['elapsed_s_med']:.4f}s)"
                    )

        print("\nParity statement: SYNTHETIC FIXTURE PARITY ONLY, not real NTU portal HTML parity.")
        if args.http_only:
            print("  parse parity skipped (--http-only)")
        else:
            for kind in ("schedule", "content"):
                p = parity[kind]
                print(
                    f"  {kind}: {p['status']} counts={p['counts']} "
                    f"sha256={p['sha256']} (Python == Blood, derived dynamically)"
                )
        print(
            "HTTP statement: local synthetic loopback fixture server only; no NTU requests or D1 writes. "
            "Blood HTTP is a minimal raw-socket loopback happy path (no TLS, DNS, chunked encoding, "
            "redirects, cookies, retries, or per-read timeout), NOT equivalent to production HTTP. "
            "Loopback contention can mask concurrency gains; a production migration still faces the "
            "unaudited pre-alpha Blood TLS/crypto and real-portal HTML parity gaps."
        )
        if args.http_only:
            print("Parse benchmark skipped (--http-only).")
        if args.parse_only:
            print("HTTP benchmark skipped (--parse-only).")

        payload = {
            "metadata": {
                "generated_at_unix": time.time(),
                "platform": platform.platform(),
                "machine": platform.machine(),
                "processor": platform.processor(),
                "cpu_count": os.cpu_count(),
                "python_version": platform.python_version(),
                "blood_version": blood_version,
                "blood_binary": binary,
                "fixtures_source": fixtures_source,
                "fixtures": (
                    str(fixtures)
                    if fixtures_source == "explicit"
                    else "generated temporary directory (removed on exit)"
                ),
                "fixture_stats": fixture_stats,
                "reps": args.reps,
                "http_configs": configs,
                "scope": "synthetic fixtures + local loopback fixture server only; not real NTU portal parity",
                "blood_tls_crypto_warning": "unaudited pre-alpha, not production-safe",
                "notes": [
                    "Python read_text() normalizes CR/CRLF to LF; Blood load_pages replicates that.",
                    "Parse timing is parser call only; canonical JSON sorting/hashing is outside per-page timing.",
                    "HTTP request encoding/path matches the local fixture server contract, not NTU session semantics.",
                    "Blood local HTTP client implements only plain HTTP/1.1 POST with Content-Length buffered responses over loopback: no TLS, DNS, chunked encoding, redirects, cookies, retries, HTTP/2, or per-read timeout. Minimal happy path only, not equivalent to production HTTP.",
                    "Local HTTP happy-path only: Python requests/urllib3 retries and real NTU latency/TLS/session behavior are not exercised.",
                    "Python and Blood TCP connection counts are asserted: one per worker for keep-alive, one per request for close.",
                    "Blood TLS/crypto are unaudited pre-alpha and not production-safe; synthetic parity is not real portal parity.",
                ],
            },
            "parity": parity,
            "parse_runs": parse_rows,
            "parse_summary": parse_summary,
            "http_meta": http_meta,
            "http_runs": http_rows,
            "http_summary": http_summary,
        }
        if args.json_out:
            out_path = Path(args.json_out).expanduser()
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_text(json.dumps(payload, indent=2) + "\n")
            print(f"\nWrote JSON results to {out_path}")
        return 0
    finally:
        if tmp_build is not None:
            shutil.rmtree(tmp_build, ignore_errors=True)
        if tmp_fixtures is not None:
            shutil.rmtree(tmp_fixtures, ignore_errors=True)


def run_python_parse_kind(fixtures: Path, kind: str, reps: int) -> list[dict]:
    """Run Python parse for one kind; split out to keep output ordering tidy."""
    sys.path.insert(0, str(SCRAPER_DIR))
    import portal  # noqa: E402

    fn = portal.parse_schedule_html if kind == "schedule" else portal.parse_content_html
    files = sorted((fixtures / kind).glob("*.html"))
    texts = [p.read_text(encoding="utf-8") for p in files]
    raw_bytes = sum(len(t.encode("utf-8")) for t in texts)
    fn(texts[0])  # warmup, not reported
    results: list[dict] = []
    for rep in range(reps):
        per_page: list[float] = []
        h = hashlib.sha256()
        courses = schedules = fields = descs = 0
        for t in texts:
            t0 = time.perf_counter()
            out = fn(t)
            per_page.append(time.perf_counter() - t0)
            for c in out:
                courses += 1
                fields += len(c.get("fields", {}))
                schedules += len(c.get("schedules", []))
                descs += 1 if c.get("description") else 0
                h.update(canonical(c))
        total = sum(per_page)
        ordered = sorted(per_page)
        n = len(ordered)
        row = {
            "engine": "python",
            "mode": "parse",
            "parity_scope": "synthetic_fixtures_only",
            "kind": kind,
            "rep": rep,
            "pages": len(texts),
            "raw_bytes": raw_bytes,
            "total_s": total,
            "total_ns": round(total * 1e9),
            "pages_per_s": len(texts) / total if total else 0.0,
            "mb_per_s": raw_bytes / 1e6 / total if total else 0.0,
            "mean_ms": 1000.0 * total / n if n else 0.0,
            "median_ms": 1000.0 * statistics.median(per_page) if n else 0.0,
            "p95_ms": 1000.0 * ordered[int(0.95 * n) - 1] if n else 0.0,
            "max_ms": 1000.0 * max(per_page) if n else 0.0,
            "courses": courses,
            "schedules": schedules,
            "fields": fields,
            "descs": descs,
            "sha256": h.hexdigest(),
        }
        results.append(row)
        print(
            f"  python {kind} rep {rep + 1}/{reps}: "
            f"{row['total_s']:.4f}s {row['pages_per_s']:.2f} pages/s "
            f"sha {row['sha256'][:16]}",
            flush=True,
        )
    return results


if __name__ == "__main__":
    raise SystemExit(main())
