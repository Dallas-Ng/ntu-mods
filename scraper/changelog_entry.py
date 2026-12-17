"""
changelog_entry.py
==================

Writes the changelog release for a data refresh into
src/config/changelog-data.tsx, from a fixed template filled in with what
changed in src/data/api against a git ref (default HEAD, the data on main).

One release per run, titled after the newest changed semester and dated today
in Singapore. Each changed semester gets up to three "Data" items, one each for
courses, class timetables and exams, and an item only appears when that part
changed.

    python3 changelog_entry.py            # print the release
    python3 changelog_entry.py --write    # insert it at the top of CHANGELOG
    python3 changelog_entry.py --base abc123 --head def456   # two commits, for testing

Run prettier on the file after --write; the data refresh workflow does.
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from datetime import datetime, timedelta, timezone

from pr_summary import API, FILE_RE, KINDS, REPO_ROOT, changed_files, diff_keys, read

CHANGELOG = REPO_ROOT / "src" / "config" / "changelog-data.tsx"
ANCHOR = 'const CHANGELOG_BASE: Omit<ChangelogRelease, "id">[] = [\n'
#: Courses named one by one before "and N more".
NAME_CAP = 4
#: What "updated details" means to a reader, for the fields that changed most.
FIELD_WORDS = {
    "prerequisite": "prerequisites",
    "description": "descriptions",
    "searchKeys": "programmes",
    "title": "titles",
    "au": "AUs",
    "gradeType": "grading",
    "mutuallyExclusiveWith": "mutually exclusive courses",
    "notAvailableToProgramme": "programme restrictions",
    "notAvailableToAll": "restrictions",
    "notAvailableWith": "restrictions",
}


def semester_label(year: str, sem: str) -> str:
    """'2026', '2' -> 'AY 2026/2027 Semester 2', as the changelog writes it."""
    ay = f"AY {year}/{int(year) + 1}"
    return f"{ay} Special Term {'I' if sem == 'S' else 'II'}" if sem in ("S", "T") else f"{ay} Semester {sem}"


def today_sgt() -> str:
    now = datetime.now(timezone(timedelta(hours=8)))
    return f"{now.day} {now.strftime('%b %Y')}"


def js(text: str) -> str:
    """Text as a JSX expression, so titles with &, {, < or quotes stay literal."""
    return "{" + json.dumps(text, ensure_ascii=False) + "}"


def link(href: str, text: str) -> str:
    return f'<ChangelogLink href="{href}">{text}</ChangelogLink>'


def course(code: str) -> str:
    return link(f"/mods/{code}", code)


def plural(n: int, one: str, many: str | None = None) -> str:
    return f"{n:,} {one if n == 1 else (many or one + 's')}"


def join(parts: list[str]) -> str:
    """['a', 'b', 'c'] -> 'a, b and c'."""
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " and " + parts[-1]


def named(codes: list[str], meta: dict, with_title: bool) -> str:
    """Up to NAME_CAP linked courses, then 'and N more'."""
    shown = []
    for c in codes[:NAME_CAP]:
        title = meta.get(c, {}).get("title")
        shown.append(f"{course(c)} {js(f'({title})')}" if with_title and title else course(c))
    if len(codes) > NAME_CAP:
        shown.append(f"{len(codes) - NAME_CAP:,} more")
    return join(shown)


def exam_date(e: dict) -> datetime | None:
    try:
        return datetime.strptime(e.get("date", ""), "%d %B %Y")
    except ValueError:
        return None


def courses_item(label: str, old: dict, new: dict) -> str | None:
    if not old:
        n_idx = sum(len(v) for v in new["indexes"].values())
        return (
            f"{label} courses are out: {plural(len(new['metadata']), 'course')} and "
            f"{plural(n_idx, 'class index', 'class indexes')}, ready to plan on the "
            f"{link('/timetable', 'timetable')}."
        )
    added, removed, changed = diff_keys(old["metadata"], new["metadata"])
    sentences = []
    if added:
        sentences.append(f"{plural(len(added), 'new course')} in {label}: {named(added, new['metadata'], True)}.")
    if removed:
        verb = "is" if len(removed) == 1 else "are"
        sentences.append(f"{plural(len(removed), 'course')} {verb} no longer offered: {named(removed, old['metadata'], False)}.")
    if changed:
        fields = Counter(
            f
            for c in changed
            for f in set(old["metadata"][c]) | set(new["metadata"][c])
            if old["metadata"][c].get(f) != new["metadata"][c].get(f)
        )
        words = list(dict.fromkeys(FIELD_WORDS.get(f, "other details") for f, _ in fields.most_common()))[:3]
        lead = f"{plural(len(changed), 'course')} {'has' if len(changed) == 1 else 'have'} updated {join(words)}"
        sentences.append(f"{lead}." if added or removed else f"{lead} in {label}.")
    return " ".join(sentences) or None


def timetables_item(label: str, old: dict, new: dict) -> str | None:
    if not old:
        return None  # covered by the "courses are out" item
    added = removed = changed = 0
    courses = []
    for code in sorted(set(old["indexes"]) | set(new["indexes"])):
        a, b = old["indexes"].get(code, {}), new["indexes"].get(code, {})
        if a == b or not a or not b:
            continue  # new and dropped courses are already in the courses item
        x, y, z = diff_keys(a, b)
        added, removed, changed = added + len(x), removed + len(y), changed + len(z)
        courses.append(code)
    if not courses:
        return None
    parts = [
        p
        for p in (
            f"{plural(added, 'index', 'indexes')} added" if added else "",
            f"{removed:,} removed" if removed else "",
            f"{changed:,} with new days, times, venues or groups" if changed else "",
        )
        if p
    ]
    where = f": {named(courses, new['metadata'], False)}" if len(courses) <= NAME_CAP else ""
    return (
        f"Class timetables changed for {plural(len(courses), 'course')} in {label} "
        f"({join(parts)}){where}."
    )


def exams_item(label: str, old: dict, new: dict) -> str | None:
    o, n = old.get("exams", {}) if old else {}, new["exams"]
    schedule = link("/exams", "exam schedule")
    if not o and n:
        dates = sorted(d for d in (exam_date(e) for e in n.values()) if d)
        span = ""
        if dates:
            first, last = dates[0], dates[-1]
            span = f", from {first.day} {first.strftime('%B')} to {last.day} {last.strftime('%B %Y')}"
        return f"The {label} exam timetable is out: {plural(len(n), 'paper')}{span}, on the {schedule}."
    added, removed, changed = diff_keys(o, n)
    when = ("date", "start_time", "end_time")
    moved = [c for c in changed if any(o[c].get(f) != n[c].get(f) for f in when)]
    if not (added or removed or moved):
        return None
    parts = [
        p
        for p in (
            f"{plural(len(added), 'exam')} added" if added else "",
            f"{len(moved):,} rescheduled" if moved else "",
            f"{len(removed):,} removed" if removed else "",
        )
        if p
    ]
    detail = ""
    if moved and len(moved) <= 3:
        detail = " " + " ".join(
            course(c) + " " + js("is now on %s, %s." % (n[c].get("date"), n[c].get("start_time"))) for c in moved
        )
    return f"{label} exams: {join(parts)} on the {schedule}.{detail}"


def build(base: str, head: str | None) -> str | None:
    semesters = sorted({FILE_RE.match(f).group(2, 3) for f in changed_files(base, head)}, reverse=True)
    items, labels = [], []
    for year, sem in semesters:
        key = f"{year}_{sem}"
        old = {k: read(f"{API}/{k}/{key}.json", base) for k in KINDS}
        new = {k: read(f"{API}/{k}/{key}.json", head) for k in KINDS}
        label = semester_label(year, sem)
        first = not old["metadata"]
        made = [
            courses_item(label, old, new),
            timetables_item(label, old, new),
            exams_item(label, None if first else old, new),
        ]
        made = [m for m in made if m]
        if made:
            labels.append(label)
            items += made
    if not items:
        return None
    years = {l.split(" Semester")[0].split(" Special")[0] for l in labels}
    if len(labels) == 1:
        title = f"{labels[0]} data update"
    elif len(years) == 1:
        title = f"{years.pop()} data update"
    else:
        title = "Course data update"
    body = "\n".join(
        f'      {{\n        category: "Data",\n        content: (\n          <>\n            {item}\n          </>\n        )\n      }},'
        for item in items
    ).rstrip(",")
    return (
        f"  {{\n    title: {json.dumps(title)},\n    date: {json.dumps(today_sgt())},\n"
        f"    items: [\n{body}\n    ]\n  }},\n"
    )


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--base", default="HEAD", help="git ref with the live data (default HEAD)")
    p.add_argument("--head", help="git ref with the new data (default: the working tree)")
    p.add_argument("--write", action="store_true", help="insert the release at the top of CHANGELOG")
    a = p.parse_args()

    release = build(a.base, a.head)
    if not release:
        print("No course, index or exam changes: no changelog entry.")
        return
    if not a.write:
        print(release)
        return
    text = CHANGELOG.read_text()
    if text.count(ANCHOR) != 1:
        raise SystemExit(f"Could not find the CHANGELOG_BASE opening line in {CHANGELOG}")
    CHANGELOG.write_text(text.replace(ANCHOR, ANCHOR + release, 1))
    print(f"Added changelog release: {re.search(r'title: (.*),', release).group(1)}")


if __name__ == "__main__":
    main()
