#!/usr/bin/env python3
"""Build deterministic offline schedule/content fixtures from tracked 2026_2 data.

The generated markup is data-derived synthetic HTML, not captured NTU portal HTML.
Paths are resolved relative to this file so the generator works in any checkout.
"""
from __future__ import annotations

import argparse
import html
import json
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent.parent
METADATA_PATH = REPO_ROOT / "src/data/api/metadata/2026_2.json"
INDEXES_PATH = REPO_ROOT / "src/data/api/indexes/2026_2.json"

DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT"]
TYPES = ["LEC", "TUT", "LAB"]
VENUES = ["LT1", "LT2A", "TR+1", "NIE7-02-07", "SPMS-LT1", "SSS-LT2"]


def _escape(value) -> str:
    return html.escape(str(value), quote=True)


def _field_rows(course: dict) -> list[str]:
    out = []
    labels = [
        ("prerequisite", "Prerequisite"),
        ("mutuallyExclusiveWith", "Mutually Exclusive With"),
        ("notAvailableToProgramme", "Not available to Programme"),
        ("notAvailableToAllProgrammeWith", "Not available to All Programme With"),
        ("gradeType", "Grade Type"),
    ]
    for key, label in labels:
        if course.get(key):
            out.append(
                f"<tr><td>{_escape(label)}:</td><td>{_escape(course[key])}</td></tr>"
            )
    return out


def _schedule_html(codes: list[str], meta: dict, indexes: dict) -> str:
    parts = ["<html><body>"]
    for n, code in enumerate(codes):
        c = meta[code]
        parts.append('<table width="100%">')
        parts.append(
            f"<tr><td>{_escape(code)}</td><td>{_escape(c['title'])}*</td>"
            f"<td>{_escape(c.get('au', '3.0'))} AU</td></tr>"
        )
        parts.extend(_field_rows(c))
        parts.append("</table>")
        desc = c.get(
            "description",
            f"Course description for {code} (learning outcomes, syllabus and assessment).",
        )
        parts.append(f"<table><tr><td><p>{_escape(desc)}</p></td></tr></table>")
        parts.append('<table border="1">')
        parts.append(
            "<tr><th>INDEX</th><th>TYPE</th><th>GROUP</th><th>DAY</th><th>TIME</th>"
            "<th>VENUE</th><th>REMARK</th></tr>"
        )
        idx_entries = indexes.get(code, {})
        for j, (idx, entries) in enumerate(sorted(idx_entries.items())):
            for k, entry in enumerate(entries):
                t = entry.get("type", "LEC")
                if t not in TYPES:
                    t = "LEC"
                day = DAYS[entry.get("day", 1) % len(DAYS)]
                time = entry.get("time", "0830-0920")
                venue = entry.get("venue", VENUES[(n + j) % len(VENUES)]) or "TBA"
                idx_cell = idx if k == 0 else ""
                parts.append(
                    f"<tr><td>{_escape(idx_cell)}</td><td>{_escape(t)}</td>"
                    f"<td>{_escape(entry.get('group', '1'))}</td><td>{_escape(day)}</td>"
                    f"<td>{_escape(time)}</td><td>{_escape(venue)}</td>"
                    f"<td>{_escape(entry.get('remarks', ''))}</td></tr>"
                )
        parts.append("</table>")
    parts.append("</body></html>")
    return "\n".join(parts)


def _content_html(codes: list[str], meta: dict) -> str:
    parts = ["<html><body>"]
    for code in codes:
        c = meta[code]
        parts.append('<table width="100%">')
        parts.append(
            f"<tr><td>{_escape(code)}</td><td>{_escape(c['title'])}~</td>"
            f"<td>{_escape(c.get('au', '3.0'))} AU</td></tr>"
        )
        parts.extend(_field_rows(c))
        desc = c.get(
            "description",
            f"Course description for {code} (learning outcomes, syllabus and assessment).",
        )
        parts.append(f'<tr><td colspan="2">{_escape(desc)}</td></tr>')
        parts.append("</table>")
    parts.append("</body></html>")
    return "\n".join(parts)


def _dropdown(name: str, options: list[tuple[str, str]]) -> str:
    opts = "".join(
        f'<option value="{_escape(v)}">{_escape(label)}</option>' for v, label in options
    )
    return f'<html><body><select name="{name}">{opts}</select></body></html>'


def _write_text(path: Path, text: str) -> None:
    path.write_text(text, encoding="utf-8", newline="\n")


def generate_fixtures(out_dir: Path) -> dict:
    """Write deterministic 2026_2 synthetic fixtures into ``out_dir``."""
    out = Path(out_dir)
    meta = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
    indexes = json.loads(INDEXES_PATH.read_text(encoding="utf-8"))

    by_prog: defaultdict[str, list[str]] = defaultdict(list)
    for code in sorted(meta):
        course = meta[code]
        for prog in course.get("searchKeys", []):
            by_prog[prog].append(code)
    programmes = sorted(by_prog)

    (out / "schedule").mkdir(parents=True, exist_ok=True)
    (out / "content").mkdir(parents=True, exist_ok=True)
    # Safe filename per programme (searchKeys contain ';').
    for i, prog in enumerate(programmes):
        fn = f"{i:03d}"
        _write_text(
            out / "schedule" / f"{fn}.html",
            _schedule_html(by_prog[prog], meta, indexes),
        )
        _write_text(
            out / "content" / f"{fn}.html",
            _content_html(by_prog[prog], meta),
        )

    _write_text(
        out / "semesters.html",
        _dropdown(
            "acadsem",
            [("2026;2", "Acad Yr 2026 Semester 2"), ("2026;1", "Acad Yr 2026 Semester 1")],
        ),
    )
    _write_text(
        out / "programmes.html",
        _dropdown("r_course_yr", [(p, p) for p in programmes]),
    )
    _write_text(
        out / "manifest.json",
        json.dumps(
            {"programmes": programmes, "pairs": sum(len(v) for v in by_prog.values())}
        ),
    )

    schedule_files = list((out / "schedule").glob("*.html"))
    content_files = list((out / "content").glob("*.html"))
    return {
        "programmes": len(programmes),
        "pairs": sum(len(v) for v in by_prog.values()),
        "schedule_pages": len(schedule_files),
        "schedule_bytes": sum(p.stat().st_size for p in schedule_files),
        "content_pages": len(content_files),
        "content_bytes": sum(p.stat().st_size for p in content_files),
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Generate deterministic synthetic 2026_2 portal fixtures from tracked "
            "metadata/indexes. Synthetic markup only, not captured NTU HTML."
        )
    )
    parser.add_argument("out", help="output directory (created if missing)")
    args = parser.parse_args()
    stats = generate_fixtures(Path(args.out))
    print(
        f"programmes={stats['programmes']} pairs={stats['pairs']} "
        f"schedule={stats['schedule_pages']} pages/{stats['schedule_bytes']} bytes "
        f"content={stats['content_pages']} pages/{stats['content_bytes']} bytes"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
