"""
changelog_entry.py
==================

Writes the automated daily data update entry for a data refresh into
src/data/data-updates.json, from a fixed template filled in with what
changed in src/data/api against a git ref (default HEAD, the data on main).

One entry per run, titled after the newest changed semester and dated today
in Singapore. Each changed semester gets up to three items, one each for
courses, class timetables and exams, and an item only appears when that part
changed.

    python3 changelog_entry.py            # print the JSON entry
    python3 changelog_entry.py --write    # prepend it to src/data/data-updates.json
    python3 changelog_entry.py --base abc123 --head def456   # two commits, for testing

Run prettier on the file after --write; the data refresh workflow does.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from datetime import datetime, timedelta, timezone

from pr_summary import API, FILE_RE, KINDS, REPO_ROOT, changed_files, diff_keys, read, slot_fields

DATA_UPDATES = REPO_ROOT / "src" / "data" / "data-updates.json"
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


def today_sgt() -> tuple[str, str]:
    now = datetime.now(timezone(timedelta(hours=8)))
    return now.strftime("%Y-%m-%d"), f"{now.day} {now.strftime('%b %Y')}"


def plural(n: int, one: str, many: str | None = None) -> str:
    return f"{n:,} {one if n == 1 else (many or one + 's')}"


def join(parts: list[str]) -> str:
    """['a', 'b', 'c'] -> 'a, b and c'."""
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " and " + parts[-1]


def named(codes: list[str], meta: dict, with_title: bool) -> str:
    """Up to NAME_CAP courses, then 'and N more'."""
    shown = []
    for c in codes[:NAME_CAP]:
        title = meta.get(c, {}).get("title")
        shown.append(f"{c} ({title})" if with_title and title else c)
    if len(codes) > NAME_CAP:
        shown.append(f"{len(codes) - NAME_CAP:,} more")
    return join(shown)


def exam_date(e: dict) -> datetime | None:
    try:
        return datetime.strptime(e.get("date", ""), "%d %B %Y")
    except ValueError:
        return None


#: One course: the field with its article, as in "SC2005 has an updated AU".
FIELD_ONE = {
    "prerequisite": "updated prerequisites",
    "description": "an updated description",
    "searchKeys": "updated programmes",
    "title": "a new title",
    "au": "an updated AU",
    "gradeType": "updated grading",
    "mutuallyExclusiveWith": "updated mutually exclusive courses",
    "notAvailableToProgramme": "updated programme restrictions",
    "notAvailableToAll": "updated restrictions",
    "notAvailableWith": "updated restrictions",
}
#: Class attributes (pr_summary.slot_fields) as singular and plural nouns.
SLOT_NOUNS = {
    "day": ("day", "days"),
    "time": ("time", "times"),
    "venue": ("venue", "venues"),
    "group": ("group", "groups"),
    "type": ("class type", "class types"),
    "remarks": ("remark", "remarks"),
}


def is_new_semester(old: dict, new: dict) -> bool:
    """No courses on main yet, or so few that this refresh adds most of them."""
    added = set(new["metadata"]) - set(old["metadata"])
    return not old["metadata"] or len(added) > len(old["metadata"])


def changed_fields(old: dict, new: dict, codes: list[str]) -> list[str]:
    """Metadata fields that changed across these courses, most common first."""
    counts = Counter(
        f
        for c in codes
        for f in set(old[c]) | set(new[c])
        if old[c].get(f) != new[c].get(f)
    )
    return [f for f, _ in counts.most_common()]


def dedupe(codes: list[str]) -> list[str]:
    return list(dict.fromkeys(codes))


def courses_item(label: str, old: dict, new: dict, first: bool) -> dict | None:
    """Names the semester once, in the first sentence."""
    if first:
        n_idx = sum(len(v) for v in new["indexes"].values())
        return {
            "kind": "courses",
            "text": (
                f"{label} courses are out: {plural(len(new['metadata']), 'course')} and "
                f"{plural(n_idx, 'class index', 'class indexes')}, ready to plan on the timetable."
            ),
            "courses": [],
            "links": [{"label": "timetable", "href": "/timetable"}],
        }
    om, nm = old["metadata"], new["metadata"]
    added, removed, changed = diff_keys(om, nm)
    sentences: list[str] = []
    mentioned: list[str] = []
    in_label = lambda: "" if sentences else f" in {label}"  # noqa: E731
    of_label = lambda: "" if sentences else f"{label} "  # noqa: E731
    if added:
        sentences.append(f"{plural(len(added), 'new course')}{in_label()}: {named(added, nm, True)}.")
        mentioned.extend(added[:NAME_CAP])
    if removed:
        verb = "is" if len(removed) == 1 else "are"
        noun = plural(len(removed), of_label() + "course")
        sentences.append(f"{noun} {verb} no longer offered: {named(removed, om, False)}.")
    if changed:
        fields = changed_fields(om, nm, changed)
        if len(changed) <= NAME_CAP:
            who = join(changed)
            if len(changed) == 1:
                what = "has " + join(list(dict.fromkeys(FIELD_ONE.get(f, "other updated details") for f in fields))[:3])
            else:
                what = "have updated " + join(list(dict.fromkeys(FIELD_WORDS.get(f, "other details") for f in fields))[:3])
            lead = f"In {label}, " if not sentences else ""
            sentences.append(f"{lead}{who} {what}.")
            mentioned.extend(changed)
        else:
            words = join(list(dict.fromkeys(FIELD_WORDS.get(f, "other details") for f in fields))[:3])
            sentences.append(f"{plural(len(changed), of_label() + 'course')} have updated {words}.")
    if not sentences:
        return None
    return {
        "kind": "courses",
        "text": " ".join(sentences),
        "courses": dedupe(mentioned),
    }


def timetables_item(label: str, old: dict, new: dict) -> dict | None:
    added = removed = changed = 0
    nouns: set[str] = set()
    count_changed = False
    courses = []
    for code in sorted(set(old["indexes"]) | set(new["indexes"])):
        a, b = old["indexes"].get(code, {}), new["indexes"].get(code, {})
        if a == b or not a or not b:
            continue  # new and dropped courses are already in the courses item
        x, y, z = diff_keys(a, b)
        added, removed, changed = added + len(x), removed + len(y), changed + len(z)
        for i in z:
            for f in slot_fields(a[i], b[i]):
                if f in SLOT_NOUNS:
                    nouns.add(f)
                else:
                    count_changed = True
        courses.append(code)
    if not courses:
        return None
    # Specific while it stays short ("a new venue", "new times and venues"),
    # otherwise one plain phrase. No nouns at all is normal: indexes were only
    # added or removed.
    order = [f for f in SLOT_NOUNS if f in nouns]
    if len(order) + count_changed > 2 or bool(order) == count_changed:
        what = ["changed classes"]
    elif count_changed:
        what = ["classes added or removed"]
    elif changed == 1:
        what = ["a new " + join([SLOT_NOUNS[f][0] for f in order])]
    else:
        what = ["new " + join([SLOT_NOUNS[f][1] for f in order])]
    parts = [
        p
        for p in (
            f"{plural(added, 'index', 'indexes')} added" if added else "",
            f"{removed:,} removed" if removed else "",
            f"{plural(changed, 'index', 'indexes')} with {join(what)}" if changed else "",
        )
        if p
    ]
    mentioned = courses if len(courses) <= NAME_CAP else []
    where = f": {named(courses, new['metadata'], False)}" if mentioned else ""
    return {
        "kind": "timetables",
        "text": (
            f"Class timetables changed for {plural(len(courses), 'course')} in {label} "
            f"({join(parts)}){where}."
        ),
        "courses": mentioned,
    }


def exams_item(label: str, old: dict | None, new: dict) -> dict | None:
    o, n = (old or {}).get("exams", {}), new["exams"]
    links = [{"label": "exam schedule", "href": "/exams"}]
    if not o and n:
        dates = sorted(d for d in (exam_date(e) for e in n.values()) if d)
        span = ""
        if dates:
            first, last = dates[0], dates[-1]
            span = f", from {first.day} {first.strftime('%B')} to {last.day} {last.strftime('%B %Y')}"
        return {
            "kind": "exams",
            "text": f"The {label} exam timetable is out: {plural(len(n), 'paper')}{span}, on the exam schedule.",
            "courses": [],
            "links": links,
        }
    added, removed, changed = diff_keys(o, n)
    when = ("date", "start_time", "end_time")
    moved = [c for c in changed if any(o[c].get(f) != n[c].get(f) for f in when)]
    kinds = [(added, "added to"), (moved, "rescheduled on"), (removed, "removed from")]
    present = [(codes, verb) for codes, verb in kinds if codes]
    if not present:
        return None
    details = []
    mentioned: list[str] = []
    if moved and len(moved) <= 3:
        details = [
            f"{c} is now on {n[c].get('date')}, {n[c].get('start_time')}" for c in moved
        ]
        mentioned = list(moved)
    if len(present) == 1:
        codes, verb = present[0]
        be = "is" if len(codes) == 1 else "are"
        tail = ": " + "; ".join(details) if details else ""
        text = f"{plural(len(codes), label + ' exam')} {be} {verb} the exam schedule{tail}."
    else:
        parts = [f"{len(codes):,} {verb.split()[0]}" for codes, verb in present]
        tail = " " + " ".join(d + "." for d in details) if details else ""
        text = f"{label} exams on the exam schedule: {join(parts)}.{tail}"
    return {
        "kind": "exams",
        "text": text,
        "courses": mentioned,
        "links": links,
    }


def build(base: str, head: str | None) -> dict | None:
    semesters = sorted({FILE_RE.match(f).group(2, 3) for f in changed_files(base, head)}, reverse=True)
    items: list[dict] = []
    sem_codes: list[str] = []
    labels: list[str] = []
    for year, sem in semesters:
        key = f"{year}_{sem}"
        old = {k: read(f"{API}/{k}/{key}.json", base) for k in KINDS}
        new = {k: read(f"{API}/{k}/{key}.json", head) for k in KINDS}
        label = semester_label(year, sem)
        first = is_new_semester(old, new)
        made = [
            courses_item(label, old, new, first),
            None if first else timetables_item(label, old, new),  # "courses are out" covers it
            exams_item(label, None if first else old, new),
        ]
        made = [m for m in made if m]
        if made:
            sem_codes.append(f"{year};{sem}")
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
    iso_date, display_date = today_sgt()
    return {
        "date": iso_date,
        "displayDate": display_date,
        "title": title,
        "semesters": sem_codes,
        "semesterLabels": labels,
        "items": items,
    }


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--base", default="HEAD", help="git ref with the live data (default HEAD)")
    p.add_argument("--head", help="git ref with the new data (default: the working tree)")
    p.add_argument("--write", action="store_true", help="prepend the entry to src/data/data-updates.json")
    a = p.parse_args()

    entry = build(a.base, a.head)
    if not entry:
        print("No course, index or exam changes: no data update entry.")
        return
    if not a.write:
        print(json.dumps(entry, indent=2, ensure_ascii=False))
        return
    existing = json.loads(DATA_UPDATES.read_text()) if DATA_UPDATES.exists() else []
    key = (entry["date"], entry["title"])
    existing = [e for e in existing if (e.get("date"), e.get("title")) != key]
    existing.insert(0, entry)
    DATA_UPDATES.write_text(json.dumps(existing, indent=2, ensure_ascii=False) + "\n")
    print(f"Added data update entry: {entry['title']} ({entry['date']})")


if __name__ == "__main__":
    main()
