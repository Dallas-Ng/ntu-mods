"""Run from scraper/: python3 -m unittest test_blood_shadow"""

from __future__ import annotations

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
        files = list(self.spool.iterdir())
        self.assertEqual(len(files), 1)
        obj = json.loads(files[0].read_text(encoding="utf-8"))
        self.assertEqual(obj["html"], "second")
        self.assertEqual(obj["expected"], [{"v": 2}])


class WatchTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.h = WatchHarness(Path(self.tmp.name))

    def test_watch_parity_with_escaped_html_and_report_inside_spool(self):
        html = 'Line one\n"quoted" & <tag> café \t end'
        self.h.make_record(html=html, programme="CSC;;1;F")
        self.h.make_record(
            kind="content",
            programme="CSC;;1;F",
            html="content\nwith newline",
            expected=[{"html": "content\nwith newline"}],
        )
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
        self.assertEqual(report["mismatch_count"], 0)

    def test_watch_mismatch_bounded_details_with_programme_context(self):
        for idx in range(3):
            programme = f"P{idx + 1};;1;F"
            self.h.make_record(
                programme=programme,
                html=("x" * 5000) + f"-{idx}",
                expected=[{"value": ("y" * 5000) + f"-{idx}"}],
            )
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
        self.h.done.write_text("done", encoding="utf-8")
        proc = self.h.run_watch("--grace", "0.05", "--timeout", "5")
        self.assertEqual(proc.returncode, 2, proc.stderr)
        report = self.h.read_report()
        self.assertEqual(report["status"], "incomplete")
        self.assertEqual(report["exit_code"], 2)
        self.assertEqual(report["counts"]["compared"], 0)
        self.assertTrue(any("no spool records" in r for r in report["incomplete_reasons"]))

    def test_watch_recorder_error_sentinel_reports_failure(self):
        self.h.make_record(programme="P1", html="valid")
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
        self.h.make_record(programme="P1", html="page")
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
        self.h.make_record(programme="P1", html="page")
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
        self.h.make_record(programme="P1", html="page")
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
        self.h.make_record(programme="P1", html="page")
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


if __name__ == "__main__":
    unittest.main()
