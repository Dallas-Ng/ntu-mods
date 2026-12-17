"""
pr_summary.py
=============

Markdown summary of what a data refresh changes, for the body of the daily
data PR. Compares src/data/api at a git ref (default HEAD, the live data on
main) with the working tree after ``main.py --upsync``.

    python3 pr_summary.py                          # HEAD vs working tree
    python3 pr_summary.py --base abc123 --head def456   # two commits, for testing

Prints nothing when no course, index or exam file changed.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
API = "src/data/api"
ARTICLES = "content/articles"
KINDS = ("metadata", "indexes", "exams")
FILE_RE = re.compile(rf"^{API}/(metadata|indexes|exams)/(\d{{4}})_([12ST])\.json$")
ARTICLE_RE = re.compile(r"^content/articles/[^/]+\.md$")
MODULE_RE = re.compile(r"/mods/([A-Z0-9]+)(?:/\d{4}/[12ST])?(?![A-Za-z0-9])")
#: Items shown per list before "and N more".
LIST_CAP = 60
#: Lists longer than this are folded into <details>.
FOLD_AT = 8
#: Metadata fields shown as "old -> new"; any other changed field is only named.
SHORT_FIELDS = ("title", "au", "gradeType")
FIELD_LABELS = {
    "au": "AU",
    "gradeType": "grade type",
    "searchKeys": "programmes",
    "prerequisite": "prerequisites",
    "notAvailableToProgramme": "not available to programme",
    "notAvailableToAll": "not available to all",
    "notAvailableWith": "not available with",
    "mutuallyExclusive": "mutually exclusive",
    "mutuallyExclusiveWith": "mutually exclusive with",
}


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=REPO_ROOT, check=True, capture_output=True, text=True).stdout


def changed_files(base: str, head: str | None) -> list[str]:
    paths = [f"{API}/{k}" for k in KINDS]
    if head:
        out = git("diff", "--name-only", base, head, "--", *paths)
    else:
        # Working tree, including files for a semester that is new (untracked).
        out = git("diff", "--name-only", base, "--", *paths)
        out += git("ls-files", "--others", "--exclude-standard", "--", *paths)
    return sorted({p for p in out.splitlines() if FILE_RE.match(p)})


def read(path: str, ref: str | None) -> dict:
    """The file at a git ref, or in the working tree when ref is None. Missing = {}."""
    if ref is None:
        p = REPO_ROOT / path
        return json.loads(p.read_text()) if p.exists() else {}
    try:
        return json.loads(git("show", f"{ref}:{path}"))
    except subprocess.CalledProcessError:
        return {}


def read_text(path: str, ref: str | None) -> str:
    """The text file at a git ref, or in the working tree when ref is None. Missing = ''."""
    if ref is None:
        p = REPO_ROOT / path
        return p.read_text() if p.exists() else ""
    try:
        return git("show", f"{ref}:{path}")
    except subprocess.CalledProcessError:
        return ""


def files_at(directory: str, ref: str | None) -> list[str]:
    """Files directly in a repo directory at a git ref, or in the working tree."""
    if ref is None:
        return sorted(f"{directory}/{p.name}" for p in (REPO_ROOT / directory).glob("*") if p.is_file())
    return sorted(git("ls-tree", "--name-only", ref, "--", f"{directory}/").splitlines())


def linked_codes(text: str) -> set[str]:
    """Course codes in /mods/<CODE> links, with or without a /year/sem suffix."""
    return set(MODULE_RE.findall(text))


def dropped_codes(base: str, head: str | None) -> set[str]:
    """Codes removed from a semester's metadata that no semester at head still lists."""
    removed: set[str] = set()
    for path in changed_files(base, head):
        match = FILE_RE.match(path)
        if match and match.group(1) == "metadata":
            removed.update(diff_keys(read(path, base), read(path, head))[1])
    if not removed:
        return set()
    present: set[str] = set()
    for path in files_at(f"{API}/metadata", head):
        if FILE_RE.match(path):
            present.update(read(path, head))
    return removed - present


def article_section(dropped: set[str], head: str | None) -> list[str]:
    """A heads-up listing articles that link to dropped courses."""
    if not dropped:
        return []
    rows = []
    for path in files_at(ARTICLES, head):
        if not ARTICLE_RE.match(path):
            continue
        codes = sorted(linked_codes(read_text(path, head)) & dropped)
        if codes:
            rows.append(f"- `{path}`: {', '.join(codes)}")
    if not rows:
        return []
    return [
        "### Articles linking dropped courses",
        "",
        (
            "These articles link to courses that no longer appear in any semester's data. "
            "Those links render as plain text automatically, so no action is needed before merging; "
            "the copy can be updated later."
        ),
        "",
        *rows,
        "",
    ]


def semester_label(year: str, sem: str) -> str:
    return f"AY{year} Special Term" if sem in ("S", "T") else f"AY{year} Semester {sem}"


def label(field: str) -> str:
    return FIELD_LABELS.get(field, field)


def bullets(items: list[str], noun: str) -> list[str]:
    """A bullet list, folded when long and capped at LIST_CAP."""
    if not items:
        return []
    shown = [f"- {i}" for i in items[:LIST_CAP]]
    if len(items) > LIST_CAP:
        shown.append(f"- and {len(items) - LIST_CAP} more")
    if len(items) <= FOLD_AT:
        return [f"**{noun} ({len(items)})**", "", *shown, ""]
    return ["<details>", f"<summary><b>{noun} ({len(items)})</b></summary>", "", *shown, "", "</details>", ""]


def course_name(code: str, *sources: dict) -> str:
    """The code, linked to its page on the live site, then the title."""
    linked = f"[`{code}`](https://ntumods.com/mods/{code})"
    for s in sources:
        if code in s and (s[code].get("title") or s[code].get("name")):
            return f"{linked} {s[code].get('title') or s[code].get('name')}"
    return linked


def diff_keys(old: dict, new: dict) -> tuple[list[str], list[str], list[str]]:
    added = sorted(set(new) - set(old))
    removed = sorted(set(old) - set(new))
    changed = sorted(k for k in set(old) & set(new) if old[k] != new[k])
    return added, removed, changed


def metadata_changes(old: dict, new: dict) -> list[str]:
    out = []
    for code in diff_keys(old, new)[2]:
        a, b = old[code], new[code]
        parts = []
        for f in sorted(set(a) | set(b), key=lambda f: (f not in SHORT_FIELDS, f)):
            if a.get(f) == b.get(f):
                continue
            if f in SHORT_FIELDS and a.get(f) and b.get(f):
                parts.append(f"{label(f)} {a[f]} → {b[f]}")
            elif isinstance(a.get(f), list) and isinstance(b.get(f), list) and f != "prerequisite":
                gained = len([x for x in b[f] if x not in a[f]])
                lost = len([x for x in a[f] if x not in b[f]])
                counts = ", ".join(c for c in (f"+{gained}" if gained else "", f"-{lost}" if lost else "") if c)
                parts.append(f"{label(f)} {counts or 'reordered'}")
            elif not a.get(f):
                parts.append(f"{label(f)} added")
            elif not b.get(f):
                parts.append(f"{label(f)} removed")
            else:
                parts.append(f"{label(f)} changed")
        out.append(f"{course_name(code, new)}: {', '.join(parts)}")
    return out


def slot_fields(a: list[dict], b: list[dict]) -> set[str]:
    """Which class attributes differ between two versions of one index."""
    if len(a) != len(b):
        return {"number of classes"}
    fields = set()
    for x, y in zip(a, b):
        for f in ("day", "time", "venue", "type", "group", "remarks"):
            if x.get(f) != y.get(f):
                fields.add("day" if f == "day" else f)
    return fields


def index_changes(old: dict, new: dict, meta: dict) -> tuple[list[str], dict[str, int], int]:
    """Per-course timetable lines for courses on both sides, the index totals
    (new and dropped courses included, for the table), and how many indexes
    belong to new or dropped courses, which the Courses section already lists."""
    lines = []
    totals = {"added": 0, "removed": 0, "changed": 0}
    whole_course = 0
    for code in sorted(set(old) | set(new)):
        a, b = old.get(code, {}), new.get(code, {})
        if a == b:
            continue
        added, removed, changed = diff_keys(a, b)
        totals["added"] += len(added)
        totals["removed"] += len(removed)
        totals["changed"] += len(changed)
        if not a or not b:
            whole_course += len(added) + len(removed)
            continue
        parts = []
        if added:
            parts.append("added " + ", ".join(added))
        if removed:
            parts.append("removed " + ", ".join(removed))
        if changed:
            fields = sorted(set().union(*(slot_fields(a[i], b[i]) for i in changed)))
            parts.append(f"{len(changed)} changed ({', '.join(fields)})")
        lines.append(f"{course_name(code, meta)}: {'; '.join(parts)}")
    return lines, totals, whole_course


def exam_when(e: dict) -> str:
    return f"{e.get('date', '?')}, {e.get('start_time', '?')} to {e.get('end_time', '?')}"


def exam_changes(old: dict, new: dict, meta: dict) -> tuple[list[str], list[str], list[str]]:
    added, removed, changed = diff_keys(old, new)
    when = ("date", "start_time", "end_time")
    moved = [c for c in changed if any(old[c].get(f) != new[c].get(f) for f in when)]
    other = [c for c in changed if c not in moved]
    return (
        [f"{course_name(c, meta, new)}: {exam_when(new[c])}" for c in added],
        [f"{course_name(c, meta, old)}: was {exam_when(old[c])}" for c in removed],
        [f"{course_name(c, meta, new)}: {exam_when(old[c])} → {exam_when(new[c])}" for c in moved]
        + [f"{course_name(c, meta, new)}: details changed, same time" for c in other],
    )


def summarise_semester(year: str, sem: str, base: str, head: str | None) -> list[str]:
    key = f"{year}_{sem}"
    old = {k: read(f"{API}/{k}/{key}.json", base) for k in KINDS}
    new = {k: read(f"{API}/{k}/{key}.json", head) for k in KINDS}
    first = not old["metadata"]

    m_add, m_rem, m_chg = diff_keys(old["metadata"], new["metadata"])
    meta = {**old["metadata"], **new["metadata"]}  # titles for dropped courses too
    idx_lines, idx, whole_course = index_changes(old["indexes"], new["indexes"], meta)
    e_add, e_rem, e_chg = exam_changes(old["exams"], new["exams"], meta)
    n_idx = lambda d: sum(len(v) for v in d.values())  # noqa: E731

    out = [f"### {semester_label(year, sem)} (`{year};{sem}`)", ""]
    if first:
        out += ["New semester: everything below is added.", ""]
    out += [
        "| | On main | This PR | Added | Removed | Changed |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
        f"| Courses | {len(old['metadata'])} | {len(new['metadata'])} | {len(m_add)} | {len(m_rem)} | {len(m_chg)} |",
        f"| Indexes | {n_idx(old['indexes'])} | {n_idx(new['indexes'])} | {idx['added']} | {idx['removed']} | {idx['changed']} |",
        f"| Exams | {len(old['exams'])} | {len(new['exams'])} | {len(e_add)} | {len(e_rem)} | {len(e_chg)} |",
        "",
    ]
    if first:
        return out

    out += ["#### Courses", ""] if m_add or m_rem or m_chg else []
    out += bullets([course_name(c, new["metadata"]) for c in m_add], "Added")
    out += bullets([course_name(c, old["metadata"]) for c in m_rem], "Removed")
    out += bullets(metadata_changes(old["metadata"], new["metadata"]), "Changed")
    if idx_lines or whole_course:
        out += ["#### Timetables (indexes and classes)", ""]
        out += bullets(idx_lines, "Courses with timetable changes")
        if whole_course:
            what = "index" if whole_course == 1 else "indexes"
            out += [f"Plus {whole_course:,} {what} from the new or dropped courses listed above.", ""]
    if e_add or e_rem or e_chg:
        out += ["#### Exams", ""]
        out += bullets(e_add, "Added")
        out += bullets(e_rem, "Removed")
        out += bullets(e_chg, "Rescheduled or changed")
    return out


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--base", default="HEAD", help="git ref with the live data (default HEAD)")
    p.add_argument("--head", help="git ref with the new data (default: the working tree)")
    a = p.parse_args()

    semesters = sorted({FILE_RE.match(f).group(2, 3) for f in changed_files(a.base, a.head)}, reverse=True)
    lines: list[str] = []
    for year, sem in semesters:
        lines += summarise_semester(year, sem, a.base, a.head)
    lines += article_section(dropped_codes(a.base, a.head), a.head)
    if lines:
        print("\n".join(lines).rstrip())


if __name__ == "__main__":
    main()
