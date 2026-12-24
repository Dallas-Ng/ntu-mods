"""Run from scraper/: python3 -m unittest test_blood_shadow"""

from __future__ import annotations

import contextlib
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
import uuid
from pathlib import Path
from unittest import mock

import blood_shadow
import main
import portal

SCRAPER_DIR = Path(__file__).resolve().parent
SCRIPT = SCRAPER_DIR / "blood_shadow.py"

SCHEDULE_HTML = """<html><body>
<table width="100%">
<tr><td>AB1001</td><td>Intro &amp; Applied*</td><td>3.0 AU</td></tr>
<tr><td>Prerequisite:</td><td>None</td></tr>
</table>
<table><tr><td><p>Line one &amp; more
Line two</p></td></tr></table>
<table border="1">
<tr><th>INDEX</th><th>TYPE</th><th>GROUP</th><th>DAY</th><th>TIME</th><th>VENUE</th><th>REMARK</th></tr>
<tr><td>10001</td><td>LEC</td><td>1</td><td>MON</td><td>0830-0920</td><td>LT1</td><td>Wk1</td></tr>
</table>
</body></html>
"""

CONTENT_HTML = """<html><body>
<table>
<tr><td>AB1001</td><td>Intro &amp; Applied~</td><td>3.0 AU</td></tr>
<tr><td>Prerequisite:</td><td>None</td></tr>
<tr><td colspan="2"><b>Not offered as</b></td></tr>
<tr><td colspan="2">Description text</td></tr>
</table>
</body></html>
"""

FAKE_BLOOD = r'''#!/usr/bin/env python3
import json
import os
import sys
import time

if sys.argv[1:] != ["shadow"]:
    sys.stderr.write("unexpected arguments: %r\n" % (sys.argv[1:],))
    sys.exit(64)

mode = os.environ.get("FAKE_BLOOD_MODE", "parity")
ready = os.environ.get("FAKE_BLOOD_READY")
marker = os.environ.get("FAKE_BLOOD_MARKER")
if ready:
    with open(ready, "a", encoding="utf-8") as fh:
        fh.write("ready\n")
if mode == "crash":
    sys.stderr.write("fake blood crash\n")
    sys.stderr.flush()
    sys.exit(3)

for raw in sys.stdin:
    raw = raw.strip()
    if not raw:
        continue
    req = json.loads(raw)
    if marker:
        with open(marker, "a", encoding="utf-8") as fh:
            fh.write(req["id"] + "\n")
    if mode == "malformed":
        sys.stdout.write("this is not json\n")
        sys.stdout.flush()
        continue
    if mode == "hang":
        time.sleep(60)
        continue
    if mode == "mismatch":
        courses = [{"course_code": "WRONG", "html": req["html"]}]
    else:
        courses = [{"html": req["html"]}]
    resp = {"kind": req["kind"], "id": req["id"], "courses": courses}
    sys.stdout.write(json.dumps(resp, ensure_ascii=False, sort_keys=False) + "\n")
    sys.stdout.flush()

if mode == "nonzero_eof":
    sys.exit(7)
'''


def atomic_spool_write(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.parent / f".tmp-test-{uuid.uuid4().hex}.part"
    text = payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False)
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


class WatchHarness:
    def __init__(self, root: Path):
        self.root = root
        self.spool = root / "spool"
        self.spool.mkdir(parents=True, exist_ok=True)
        self.done = root / "done"
        self.report = root / "report.json"
        self.fake = root / "fake_blood.py"
        self.fake.write_text(FAKE_BLOOD, encoding="utf-8")
        self.fake.chmod(0o755)
        self.env = os.environ.copy()
        for key in (
            "BLOOD_SHADOW_DIR",
            "BLOOD_SHADOW_DONE",
            "BLOOD_SHADOW_REPORT",
            "BLOOD_SHADOW_EXPECTED",
            "BLOOD_SHADOW_BIN",
            "BLOOD_SHADOW_GRACE",
            "BLOOD_SHADOW_TIMEOUT",
            "FAKE_BLOOD_MODE",
            "FAKE_BLOOD_READY",
            "FAKE_BLOOD_MARKER",
        ):
            self.env.pop(key, None)

    def make_record(
        self,
        *,
        kind: str = "schedule",
        acadsem: str = "2026;2",
        programme: str = "CSC;;1;F",
        html: str = "hello\nworld",
        expected=None,
        record_id: str | None = None,
        filename: str | None = None,
    ) -> tuple[dict, Path]:
        if expected is None:
            expected = [{"html": html}]
        rec_id = record_id or blood_shadow.page_id(kind, acadsem, programme)
        record = {
            "id": rec_id,
            "kind": kind,
            "acadsem": acadsem,
            "programme": programme,
            "html": html,
            "expected": expected,
        }
        name = filename or f"{kind}-{rec_id.split('/', 1)[-1]}.json"
        path = self.spool / name
        atomic_spool_write(path, record)
        return record, path

    def write_manifest(self, records, path: Path | None = None) -> Path:
        pages = [
            {key: rec[key] for key in ("id", "kind", "acadsem", "programme")}
            for rec in records
        ]
        pages.sort(key=lambda page: page["id"])
        counts = {
            "total": len(pages),
            "schedule": sum(1 for page in pages if page["kind"] == "schedule"),
            "content": sum(1 for page in pages if page["kind"] == "content"),
        }
        target = path or self.spool / "expected.json"
        atomic_spool_write(target, {"pages": pages, "counts": counts})
        return target

    def watch_cmd(self, *extra: str, report: Path | None = None, blood: str | None = None):
        return [
            sys.executable,
            str(SCRIPT),
            "watch",
            "--spool",
            str(self.spool),
            "--done",
            str(self.done),
            "--report",
            str(report or self.report),
            "--blood-bin",
            str(blood if blood is not None else self.fake),
            *extra,
        ]

    def run_watch(self, *extra: str, env=None, report: Path | None = None, blood: str | None = None, timeout: float = 15):
        return subprocess.run(
            self.watch_cmd(*extra, report=report, blood=blood),
            env={**self.env, **(env or {})},
            capture_output=True,
            text=True,
            timeout=timeout,
        )

    def read_report(self, path: Path | None = None) -> dict:
        return json.loads((path or self.report).read_text(encoding="utf-8"))


class RecorderTests(unittest.TestCase):
    def setUp(self):
        blood_shadow._reset_expected_pages()
        self.addCleanup(blood_shadow._reset_expected_pages)
        self._env = mock.patch.dict(os.environ, {}, clear=False)
        self._env.start()
        self.addCleanup(self._env.stop)
        os.environ.pop("BLOOD_SHADOW_DIR", None)
        os.environ.pop("BLOOD_SHADOW_EXPECTED", None)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.spool = self.root / "spool"

    def test_fetch_schedule_and_content_spool_after_python_parse(self):
        with mock.patch.object(
            portal, "_fetch", side_effect=[SCHEDULE_HTML, CONTENT_HTML]
        ) as fetch, mock.patch.object(blood_shadow.subprocess, "Popen") as popen, mock.patch.dict(
            os.environ, {"BLOOD_SHADOW_DIR": str(self.spool)}
        ):
            schedule = portal.fetch_schedule("2026;2", "CSC;;1;F")
            content = portal.fetch_content("2026;2", "CSC;;1;F")

        self.assertEqual(fetch.call_count, 2)
        popen.assert_not_called()
        self.assertEqual(schedule, portal.parse_schedule_html(SCHEDULE_HTML))
        self.assertEqual(content, portal.parse_content_html(CONTENT_HTML))

        files = sorted(self.spool.iterdir())
        self.assertEqual(len(files), 2)
        self.assertTrue(all(p.suffix == ".json" for p in files))
        self.assertFalse(any(p.name.startswith(".tmp") for p in files))

        by_kind = {}
        for path in files:
            obj = json.loads(path.read_text(encoding="utf-8"))
            by_kind[obj["kind"]] = obj
            self.assertEqual(
                obj["id"],
                blood_shadow.page_id(obj["kind"], obj["acadsem"], obj["programme"]),
            )
        self.assertEqual(by_kind["schedule"]["acadsem"], "2026;2")
        self.assertEqual(by_kind["schedule"]["programme"], "CSC;;1;F")
        self.assertEqual(by_kind["schedule"]["html"], SCHEDULE_HTML)
        self.assertEqual(by_kind["schedule"]["expected"], schedule)
        self.assertEqual(by_kind["content"]["html"], CONTENT_HTML)
        self.assertEqual(by_kind["content"]["expected"], content)

    def test_disabled_mode_is_a_no_op(self):
        with mock.patch.object(portal, "_fetch", return_value=SCHEDULE_HTML), mock.patch.object(
            blood_shadow, "page_id"
        ) as page_id_mock:
            with mock.patch.dict(os.environ, {}, clear=False):
                os.environ.pop("BLOOD_SHADOW_DIR", None)
                result = portal.fetch_schedule("2026;2", "CSC;;1;F")
        self.assertEqual(result, portal.parse_schedule_html(SCHEDULE_HTML))
        page_id_mock.assert_not_called()
        self.assertFalse(self.spool.exists())

    def test_recorder_exception_never_propagates_and_writes_sentinel(self):
        with mock.patch.object(portal, "_fetch", return_value=SCHEDULE_HTML), mock.patch.object(
            blood_shadow, "_write_record", side_effect=OSError("disk full")
        ), mock.patch.dict(os.environ, {"BLOOD_SHADOW_DIR": str(self.spool)}):
            result = portal.fetch_schedule("2026;2", "CSC;;1;F")

        self.assertEqual(result, portal.parse_schedule_html(SCHEDULE_HTML))
        sentinels = list(self.spool.glob("recorder-error-*.json"))
        self.assertEqual(len(sentinels), 1)
        sentinel = json.loads(sentinels[0].read_text(encoding="utf-8"))
        self.assertEqual(sentinel["kind"], "recorder_error")
        self.assertIn("disk full", sentinel["error"])
        self.assertEqual(sentinel["context"]["kind"], "schedule")
        self.assertEqual(sentinel["context"]["acadsem"], "2026;2")
        self.assertEqual(sentinel["context"]["programme"], "CSC;;1;F")
        self.assertFalse(any(p.name.endswith(".part") for p in self.spool.iterdir()))

    def test_recorder_failure_when_spool_unusable_does_not_propagate(self):
        bad_spool = self.root / "not_a_directory"
        bad_spool.write_text("x", encoding="utf-8")
        with mock.patch.object(portal, "_fetch", return_value=CONTENT_HTML), mock.patch.dict(
            os.environ, {"BLOOD_SHADOW_DIR": str(bad_spool)}
        ):
            result = portal.fetch_content("2026;2", "CSC;;1;F")
        self.assertEqual(result, portal.parse_content_html(CONTENT_HTML))

    def test_page_id_canonical_and_duplicate_record_overwrite(self):
        a = blood_shadow.page_id("schedule", "2026;2", "P1")
        self.assertEqual(a, blood_shadow.page_id("schedule", "2026;2", "P1"))
        self.assertNotEqual(a, blood_shadow.page_id("content", "2026;2", "P1"))
        self.assertNotEqual(a, blood_shadow.page_id("schedule", "2026;1", "P1"))
        self.assertNotEqual(a, blood_shadow.page_id("schedule", "2026;2", "P2"))
        self.assertEqual(
            blood_shadow.canonical_json({"b": 1, "a": "é"}),
            '{"a":"é","b":1}',
        )
        with mock.patch.dict(os.environ, {"BLOOD_SHADOW_DIR": str(self.spool)}):
            blood_shadow.record_page("schedule", "2026;2", "P1", "first", [{"v": 1}])
            blood_shadow.record_page("schedule", "2026;2", "P1", "second", [{"v": 2}])
            blood_shadow.write_expected_manifest()
        files = list(self.spool.iterdir())
        self.assertEqual(len(files), 2)
        record_files = [p for p in files if not p.name.startswith("expected")]
        self.assertEqual(len(record_files), 1)
        obj = json.loads(record_files[0].read_text(encoding="utf-8"))
        self.assertEqual(obj["html"], "second")
        self.assertEqual(obj["expected"], [{"v": 2}])

        manifest = json.loads((self.spool / "expected.json").read_text(encoding="utf-8"))
        expected_id = blood_shadow.page_id("schedule", "2026;2", "P1")
        self.assertEqual(
            manifest,
            {
                "pages": [{
                    "id": expected_id,
                    "kind": "schedule",
                    "acadsem": "2026;2",
                    "programme": "P1",
                }],
                "counts": {"total": 1, "schedule": 1, "content": 0},
            },
        )

    def test_recorder_write_and_sentinel_failure_still_listed_in_manifest(self):
        with mock.patch.dict(os.environ, {"BLOOD_SHADOW_DIR": str(self.spool)}), (
            mock.patch.object(
                blood_shadow, "_write_record", side_effect=OSError("disk full")
            )
        ), (
            mock.patch.object(
                blood_shadow, "_write_recorder_error", side_effect=OSError("sentinel failed")
            )
        ):
            blood_shadow.record_page(
                "schedule", "2026;2", "CSC;;1;F", "<html>", [{"x": 1}]
            )
            blood_shadow.write_expected_manifest()
        manifest = json.loads((self.spool / "expected.json").read_text(encoding="utf-8"))
        expected_id = blood_shadow.page_id("schedule", "2026;2", "CSC;;1;F")
        self.assertEqual(
            manifest["pages"],
            [{
                "id": expected_id,
                "kind": "schedule",
                "acadsem": "2026;2",
                "programme": "CSC;;1;F",
            }],
        )
        self.assertEqual(manifest["counts"], {"total": 1, "schedule": 1, "content": 0})
        self.assertFalse(list(self.spool.glob("schedule-*.json")))

    def test_manifest_sorted_unique_counts_and_expected_path_override(self):
        custom = self.root / "custom-expected.json"
        with mock.patch.dict(os.environ, {"BLOOD_SHADOW_DIR": str(self.spool)}):
            blood_shadow.record_page("schedule", "2026;2", "P2", "a", [])
            blood_shadow.record_page("content", "2026;2", "P1", "b", [])
            blood_shadow.record_page("schedule", "2026;2", "P2", "c", [])
        with mock.patch.dict(
            os.environ,
            {
                "BLOOD_SHADOW_DIR": str(self.spool),
                "BLOOD_SHADOW_EXPECTED": str(custom),
            },
        ):
            blood_shadow.write_expected_manifest()
        self.assertFalse((self.spool / "expected.json").exists())
        manifest = json.loads(custom.read_text(encoding="utf-8"))
        self.assertEqual([p["id"] for p in manifest["pages"]], sorted(p["id"] for p in manifest["pages"]))
        self.assertEqual(len(manifest["pages"]), 2)
        for page in manifest["pages"]:
            self.assertEqual(set(page), {"id", "kind", "acadsem", "programme"})
        self.assertEqual(manifest["counts"], {"total": 2, "schedule": 1, "content": 1})

    def test_manifest_write_failure_never_raises(self):
        with mock.patch.dict(os.environ, {"BLOOD_SHADOW_DIR": str(self.spool)}):
            blood_shadow.record_page("schedule", "2026;2", "P2", "a", [])
            with mock.patch.object(
                blood_shadow, "_atomic_write_text", side_effect=OSError("readonly")
            ):
                self.assertIsNone(blood_shadow.write_expected_manifest())


class WatchTests(unittest.TestCase):
    def setUp(self):
        blood_shadow._reset_expected_pages()
        self.addCleanup(blood_shadow._reset_expected_pages)
        self._env = mock.patch.dict(os.environ, {}, clear=False)
        self._env.start()
        self.addCleanup(self._env.stop)
        os.environ.pop("BLOOD_SHADOW_DIR", None)
        os.environ.pop("BLOOD_SHADOW_EXPECTED", None)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.h = WatchHarness(Path(self.tmp.name))

    def test_watch_parity_with_escaped_html_and_report_inside_spool(self):
        html = 'Line one\n"quoted" & <tag> café \t end'
        schedule, _ = self.h.make_record(html=html, programme="CSC;;1;F")
        content, _ = self.h.make_record(
            kind="content",
            programme="CSC;;1;F",
            html="content\nwith newline",
            expected=[{"html": "content\nwith newline"}],
        )
        self.h.write_manifest([schedule, content])
        self.h.done.write_text("done", encoding="utf-8")
        report_inside = self.h.spool / "report.json"
        report_inside.write_text('{"kind":"stale_report_not_a_record"}', encoding="utf-8")

        proc = self.h.run_watch(
            "--grace",
            "0.1",
            report=report_inside,
            env={"FAKE_BLOOD_MODE": "parity"},
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        report = self.h.read_report(report_inside)
        self.assertEqual(report["status"], "parity")
        self.assertEqual(report["exit_code"], 0)
        self.assertTrue(report["success"])
        self.assertTrue(report["done_seen"])
        self.assertEqual(report["counts"]["compared"], 2)
        self.assertEqual(report["counts"]["schedule"], 1)
        self.assertEqual(report["counts"]["content"], 1)
        self.assertEqual(report["counts"]["matched"], 2)
        self.assertEqual(report["counts"]["expected_total"], 2)
        self.assertEqual(report["counts"]["expected_schedule"], 1)
        self.assertEqual(report["counts"]["expected_content"], 1)
        self.assertEqual(report["expected"]["status"], "ok")
        self.assertTrue(report["expected"]["valid"])
        self.assertEqual(
            report["expected"]["counts"], {"total": 2, "schedule": 1, "content": 1}
        )
        self.assertEqual(report["expected"]["missing_id_count"], 0)
        self.assertEqual(report["expected"]["extra_id_count"], 0)
        self.assertEqual(report["blood"]["returncode"], 0)
        self.assertEqual(report["blood"]["eof_returncode"], 0)
        self.assertEqual(report["mismatch_count"], 0)

    def test_watch_mismatch_bounded_details_with_programme_context(self):
        records = []
        for idx in range(3):
            programme = f"P{idx + 1};;1;F"
            record, _ = self.h.make_record(
                programme=programme,
                html=("x" * 5000) + f"-{idx}",
                expected=[{"value": ("y" * 5000) + f"-{idx}"}],
            )
            records.append(record)
        self.h.write_manifest(records)
        self.h.done.write_text("done", encoding="utf-8")
        proc = self.h.run_watch(
            "--grace",
            "0.05",
            "--max-mismatch-details",
            "2",
            env={"FAKE_BLOOD_MODE": "mismatch"},
        )
        self.assertEqual(proc.returncode, 1, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "mismatch")
        self.assertEqual(report["exit_code"], 1)
        self.assertFalse(report["success"])
        self.assertEqual(report["mismatch_count"], 3)
        self.assertEqual(len(report["mismatches"]), 2)
        self.assertTrue(report["mismatches_truncated"])
        for detail in report["mismatches"]:
            self.assertEqual(detail["kind"], "schedule")
            self.assertEqual(detail["acadsem"], "2026;2")
            self.assertIn(detail["programme"], {"P1;;1;F", "P2;;1;F"})
            self.assertIn("expected_sha256", detail)
            self.assertIn("actual_sha256", detail)
            self.assertLessEqual(
                len(detail["expected_excerpt"]), blood_shadow.MAX_SNIPPET_CHARS
            )
            self.assertLessEqual(
                len(detail["actual_excerpt"]), blood_shadow.MAX_SNIPPET_CHARS
            )
        self.assertEqual(
            [d["programme"] for d in report["mismatches"]],
            ["P1;;1;F", "P2;;1;F"],
        )
        self.assertLess(self.h.report.stat().st_size, 20000)

    def test_watch_late_records_and_done_file_race(self):
        ready = self.h.root / "ready"
        marker = self.h.root / "marker"
        env = {
            **self.h.env,
            "FAKE_BLOOD_MODE": "parity",
            "FAKE_BLOOD_READY": str(ready),
            "FAKE_BLOOD_MARKER": str(marker),
        }
        proc = subprocess.Popen(
            self.h.watch_cmd("--grace", "0.3", "--timeout", "20"),
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        try:
            deadline = time.monotonic() + 5
            while not ready.exists() and time.monotonic() < deadline:
                time.sleep(0.01)
            self.assertTrue(ready.exists(), "fake Blood was not started")
            time.sleep(0.05)

            first, _ = self.h.make_record(programme="P1", html="late-one")
            deadline = time.monotonic() + 5
            while marker.exists() is False and time.monotonic() < deadline:
                time.sleep(0.01)
            self.assertTrue(marker.exists())
            second, _ = self.h.make_record(programme="P2", html="late-two")
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                lines = marker.read_text(encoding="utf-8").splitlines()
                if second["id"] in lines and first["id"] in lines:
                    break
                time.sleep(0.01)

            self.h.done.write_text("done", encoding="utf-8")
            time.sleep(0.08)
            third, _ = self.h.make_record(programme="P3", html="after-done-race")
            self.h.write_manifest([first, second, third])
            out, err = proc.communicate(timeout=10)
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait(timeout=5)

        self.assertEqual(proc.returncode, 0, err)
        report = self.h.read_report()
        self.assertEqual(report["status"], "parity")
        self.assertEqual(report["counts"]["compared"], 3)
        seen_ids = marker.read_text(encoding="utf-8").splitlines()
        for rec in (first, second, third):
            self.assertIn(rec["id"], seen_ids)

    def test_watch_no_records_is_incomplete_exit_2(self):
        self.h.write_manifest([])
        self.h.done.write_text("done", encoding="utf-8")
        proc = self.h.run_watch("--grace", "0.05", "--timeout", "5")
        self.assertEqual(proc.returncode, 2, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "incomplete")
        self.assertEqual(report["exit_code"], 2)
        self.assertEqual(report["counts"]["compared"], 0)
        self.assertTrue(any("no spool records" in r for r in report["incomplete_reasons"]))
        self.assertTrue(
            any("contains no pages" in r for r in report["incomplete_reasons"])
        )

    def test_watch_recorder_error_sentinel_reports_failure(self):
        record, _ = self.h.make_record(programme="P1", html="valid")
        self.h.write_manifest([record])
        blood_shadow._write_recorder_error(
            str(self.h.spool),
            "boom recorder failed",
            {"kind": "schedule", "acadsem": "2026;2", "programme": "P1"},
        )
        self.h.done.write_text("done", encoding="utf-8")
        proc = self.h.run_watch("--grace", "0.05", "--timeout", "5")
        self.assertEqual(proc.returncode, 2, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "operational_failure")
        self.assertEqual(report["exit_code"], 2)
        self.assertEqual(report["recorder_error_count"], 1)
        self.assertIn("boom recorder failed", report["recorder_errors"][0]["error"])
        self.assertEqual(report["recorder_errors"][0]["context"]["programme"], "P1")
        self.assertEqual(report["counts"]["compared"], 1)
        self.assertEqual(report["counts"]["matched"], 1)

    def test_watch_blood_crash_and_malformed_output_exit_2(self):
        record, _ = self.h.make_record(programme="P1", html="page")
        self.h.write_manifest([record])
        self.h.done.write_text("done", encoding="utf-8")

        crash = self.h.run_watch(
            "--grace", "0.05", "--timeout", "5", env={"FAKE_BLOOD_MODE": "crash"}
        )
        self.assertEqual(crash.returncode, 2, crash.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "operational_failure")
        self.assertTrue(report["errors"])
        combined = json.dumps(report)
        self.assertIn("fake blood crash", combined)
        self.assertEqual(report["counts"]["compared"], 0)

        malformed = self.h.run_watch(
            "--grace", "0.05", "--timeout", "5", env={"FAKE_BLOOD_MODE": "malformed"}
        )
        self.assertEqual(malformed.returncode, 2, malformed.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "operational_failure")
        self.assertTrue(any("malformed JSON" in e["message"] for e in report["errors"]))

    def test_watch_missing_blood_binary_exit_2(self):
        record, _ = self.h.make_record(programme="P1", html="page")
        self.h.write_manifest([record])
        self.h.done.write_text("done", encoding="utf-8")
        proc = self.h.run_watch(
            "--grace", "0.05",
            "--timeout", "5",
            blood=str(self.h.root / "missing_binary"),
        )
        self.assertEqual(proc.returncode, 2, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "operational_failure")
        self.assertTrue(any(e["type"] == "blood_start" for e in report["errors"]))

    def test_watch_timeout_without_done_does_not_hang(self):
        record, _ = self.h.make_record(programme="P1", html="page")
        self.h.write_manifest([record])
        proc = self.h.run_watch(
            "--grace", "0.05", "--timeout", "0.25", "--request-timeout", "5", timeout=10
        )
        self.assertEqual(proc.returncode, 2, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "incomplete")
        self.assertFalse(report["done_seen"])
        self.assertEqual(report["counts"]["compared"], 1)
        self.assertTrue(any("done file" in r for r in report["incomplete_reasons"]))

    def test_watch_unresponsive_blood_is_bounded_by_timeout(self):
        record, _ = self.h.make_record(programme="P1", html="page")
        self.h.write_manifest([record])
        start = time.monotonic()
        proc = self.h.run_watch(
            "--grace",
            "0.05",
            "--timeout",
            "0.3",
            "--request-timeout",
            "5",
            env={"FAKE_BLOOD_MODE": "hang"},
            timeout=8,
        )
        elapsed = time.monotonic() - start
        self.assertEqual(proc.returncode, 2, proc.stderr)
        self.assertLess(elapsed, 5.0)
        report = self.h.read_report()
        self.assertEqual(report["status"], "incomplete")
        self.assertTrue(any("timeout" in r for r in report["incomplete_reasons"]))

    def test_watch_duplicate_ids_and_malformed_record(self):
        record, _ = self.h.make_record(programme="P1", html="page")
        self.h.write_manifest([record])
        duplicate_path = self.h.spool / "duplicate-copy.json"
        atomic_spool_write(duplicate_path, record)
        self.h.done.write_text("done", encoding="utf-8")
        marker = self.h.root / "marker"
        proc = self.h.run_watch(
            "--grace",
            "0.05",
            "--timeout",
            "5",
            env={"FAKE_BLOOD_MARKER": str(marker)},
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["counts"]["compared"], 1)
        self.assertEqual(report["counts"]["duplicates_skipped"], 1)
        self.assertEqual(len(marker.read_text(encoding="utf-8").splitlines()), 1)

        atomic_spool_write(self.h.spool / "bad.json", {"kind": "schedule"})
        proc = self.h.run_watch(
            "--grace", "0.05", "--timeout", "5", env={"FAKE_BLOOD_MODE": "parity"}
        )
        self.assertEqual(proc.returncode, 2, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "operational_failure")
        self.assertTrue(any(e["type"] == "malformed_record" for e in report["errors"]))

    def test_watch_lost_record_is_incomplete_exit_2(self):
        present, _ = self.h.make_record(programme="P1", html="present")
        missing, missing_path = self.h.make_record(programme="P2", html="missing")
        self.h.write_manifest([present, missing])
        missing_path.unlink()
        self.h.done.write_text("done", encoding="utf-8")
        proc = self.h.run_watch("--grace", "0.05", "--timeout", "5")
        self.assertEqual(proc.returncode, 2, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "incomplete")
        self.assertEqual(report["exit_code"], 2)
        self.assertEqual(report["counts"]["compared"], 1)
        self.assertEqual(report["counts"]["matched"], 1)
        self.assertEqual(report["expected"]["missing_id_count"], 1)
        self.assertEqual(report["expected"]["missing_ids"], [missing["id"]])
        self.assertEqual(report["expected"]["extra_id_count"], 0)
        self.assertTrue(
            any("expected page(s) were not compared" in r for r in report["incomplete_reasons"])
        )

    def test_watch_extra_record_is_incomplete_exit_2(self):
        expected, _ = self.h.make_record(programme="P1", html="expected")
        extra, _ = self.h.make_record(programme="P2", html="extra")
        self.h.write_manifest([expected])
        self.h.done.write_text("done", encoding="utf-8")
        proc = self.h.run_watch("--grace", "0.05", "--timeout", "5")
        self.assertEqual(proc.returncode, 2, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "incomplete")
        self.assertEqual(report["exit_code"], 2)
        self.assertEqual(report["counts"]["compared"], 2)
        self.assertEqual(report["expected"]["missing_id_count"], 0)
        self.assertEqual(report["expected"]["extra_id_count"], 1)
        self.assertEqual(report["expected"]["extra_ids"], [extra["id"]])
        self.assertTrue(
            any("were not in the expected manifest" in r for r in report["incomplete_reasons"])
        )

    def test_watch_missing_manifest_is_incomplete_exit_2(self):
        self.h.make_record(programme="P1", html="page")
        self.h.done.write_text("done", encoding="utf-8")
        proc = self.h.run_watch("--grace", "0.05", "--timeout", "5")
        self.assertEqual(proc.returncode, 2, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "incomplete")
        self.assertEqual(report["exit_code"], 2)
        self.assertEqual(report["errors"], [])
        self.assertEqual(report["expected"]["status"], "missing")
        self.assertFalse(report["expected"]["valid"])
        self.assertTrue(
            any("expected manifest not found" in r for r in report["incomplete_reasons"])
        )

    def test_watch_missing_manifest_and_aborted_run_is_incomplete_exit_2(self):
        self.h.make_record(programme="P1", html="page")
        proc = self.h.run_watch(
            "--grace", "0.05", "--timeout", "0.25", "--request-timeout", "5", timeout=10
        )
        self.assertEqual(proc.returncode, 2, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "incomplete")
        self.assertFalse(report["done_seen"])
        self.assertEqual(report["expected"]["status"], "missing")
        self.assertTrue(
            any("expected manifest not found" in r for r in report["incomplete_reasons"])
        )
        self.assertTrue(any("done file" in r for r in report["incomplete_reasons"]))

    def test_watch_nonzero_blood_exit_after_eof_is_operational_exit_2(self):
        record, _ = self.h.make_record(programme="P1", html="page")
        self.h.write_manifest([record])
        self.h.done.write_text("done", encoding="utf-8")
        proc = self.h.run_watch(
            "--grace", "0.05", "--timeout", "5", env={"FAKE_BLOOD_MODE": "nonzero_eof"}
        )
        self.assertEqual(proc.returncode, 2, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "operational_failure")
        self.assertEqual(report["exit_code"], 2)
        self.assertEqual(report["counts"]["compared"], 1)
        self.assertEqual(report["counts"]["matched"], 1)
        self.assertEqual(report["blood"]["returncode"], 7)
        self.assertEqual(report["blood"]["eof_returncode"], 7)
        self.assertTrue(
            any(
                entry["type"] == "blood_exit" and "after EOF" in entry["message"]
                for entry in report["errors"]
            )
        )

    def test_watch_malformed_manifest_is_operational_exit_2(self):
        self.h.make_record(programme="P1", html="page")
        atomic_spool_write(self.h.spool / "expected.json", "{not json")
        self.h.done.write_text("done", encoding="utf-8")
        proc = self.h.run_watch("--grace", "0.05", "--timeout", "5")
        self.assertEqual(proc.returncode, 2, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "operational_failure")
        self.assertEqual(report["exit_code"], 2)
        self.assertEqual(report["expected"]["status"], "malformed")
        self.assertFalse(report["expected"]["valid"])
        self.assertTrue(any(e["type"] == "expected_manifest" for e in report["errors"]))

    def test_watch_expected_option_and_env_override(self):
        record, _ = self.h.make_record(programme="P1", html="page")
        custom = self.h.root / "nested" / "expected.json"
        self.h.write_manifest([record], path=custom)
        self.h.done.write_text("done", encoding="utf-8")
        by_flag = self.h.run_watch("--grace", "0.05", "--expected", str(custom))
        self.assertEqual(by_flag.returncode, 0, by_flag.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "parity")
        self.assertEqual(report["expected"]["path"], str(custom))
        by_env = self.h.run_watch(
            "--grace", "0.05", env={"BLOOD_SHADOW_EXPECTED": str(custom)}
        )
        self.assertEqual(by_env.returncode, 0, by_env.stderr)
        self.assertEqual(self.h.read_report()["status"], "parity")

    def test_watch_report_missing_extra_ids_are_bounded(self):
        records = []
        for idx in range(65):
            record, _ = self.h.make_record(programme=f"P{idx}", html=f"page-{idx}")
            records.append(record)
        manifest_records = records[:1]
        manifest_records += [
            {
                **records[1],
                "id": f"schedule/{idx:064x}",
                "programme": f"MISSING{idx}",
            }
            for idx in range(60)
        ]
        self.h.write_manifest(manifest_records)
        self.h.done.write_text("done", encoding="utf-8")
        proc = self.h.run_watch("--grace", "0.05", "--timeout", "10")
        self.assertEqual(proc.returncode, 2, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "incomplete")
        self.assertEqual(report["expected"]["missing_id_count"], 60)
        self.assertEqual(report["expected"]["extra_id_count"], 64)
        self.assertEqual(
            len(report["expected"]["missing_ids"]),
            blood_shadow.MAX_MANIFEST_ID_DETAILS,
        )
        self.assertEqual(
            len(report["expected"]["extra_ids"]),
            blood_shadow.MAX_MANIFEST_ID_DETAILS,
        )
        self.assertTrue(report["expected"]["ids_truncated"])
        self.assertLess(self.h.report.stat().st_size, 30000)


class MainManifestTests(unittest.TestCase):
    def setUp(self):
        blood_shadow._reset_expected_pages()
        self.addCleanup(blood_shadow._reset_expected_pages)
        self._env = mock.patch.dict(os.environ, {}, clear=False)
        self._env.start()
        self.addCleanup(self._env.stop)
        os.environ.pop("BLOOD_SHADOW_DIR", None)
        os.environ.pop("BLOOD_SHADOW_EXPECTED", None)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.spool = self.root / "spool"

    def _run_main(self, *, process_side_effect, extra_patches=()):
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(
            mock.patch.dict(os.environ, {"BLOOD_SHADOW_DIR": str(self.spool)})
        )
        stack.enter_context(
            mock.patch.object(
                main.portal,
                "fetch_semesters",
                return_value=[{"code": "2026;2"}, {"code": "2026;1"}],
            )
        )
        stack.enter_context(mock.patch.object(main, "write_json"))
        process_mock = stack.enter_context(
            mock.patch.object(main, "process", side_effect=process_side_effect)
        )
        stack.enter_context(mock.patch.object(sys, "argv", ["main.py", "-s", "all"]))
        for patch in extra_patches:
            stack.enter_context(patch)
        main.main()
        return process_mock

    def test_main_normal_completion_writes_manifest_before_pipeline_complete(self):
        manifest_path = self.spool / "expected.json"
        process_calls = []
        events = []
        original_write = blood_shadow.write_expected_manifest

        def fake_process(acadsem, args):
            process_calls.append(acadsem)
            blood_shadow.record_page("schedule", acadsem, "P1", "<html>", [])

        def wrapped_write():
            self.assertEqual(len(process_calls), 2)
            original_write()
            events.append(("manifest", manifest_path.exists()))

        def fake_print(*args, **kwargs):
            if args and "Pipeline complete" in str(args[0]):
                events.append(("complete", manifest_path.exists()))

        process_mock = self._run_main(
            process_side_effect=fake_process,
            extra_patches=[
                mock.patch.object(
                    blood_shadow, "write_expected_manifest", side_effect=wrapped_write
                ),
                mock.patch("builtins.print", side_effect=fake_print),
            ],
        )
        self.assertEqual(process_mock.call_count, 2)
        self.assertEqual(events, [("manifest", True), ("complete", True)])
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        self.assertEqual(len(manifest["pages"]), 2)
        self.assertEqual([p["acadsem"] for p in manifest["pages"]], ["2026;1", "2026;2"])
        self.assertEqual(manifest["counts"], {"total": 2, "schedule": 2, "content": 0})

    def test_main_aborted_run_does_not_write_manifest(self):
        def fake_process(acadsem, args):
            blood_shadow.record_page("schedule", acadsem, "P1", "<html>", [])
            raise SystemExit("scrape aborted")

        with self.assertRaises(SystemExit):
            self._run_main(process_side_effect=fake_process)
        self.assertFalse((self.spool / "expected.json").exists())

    def test_main_manifest_write_failure_never_breaks_completion(self):
        def fake_process(acadsem, args):
            blood_shadow.record_page("schedule", acadsem, "P1", "<html>", [])

        printed = []

        def fake_print(*args, **kwargs):
            printed.append(" ".join(str(a) for a in args))

        self._run_main(
            process_side_effect=fake_process,
            extra_patches=[
                mock.patch.object(
                    blood_shadow, "_atomic_write_text", side_effect=OSError("readonly")
                ),
                mock.patch("builtins.print", side_effect=fake_print),
            ],
        )
        self.assertTrue(any("Pipeline complete" in line for line in printed))
        self.assertFalse((self.spool / "expected.json").exists())


if __name__ == "__main__":
    unittest.main()
