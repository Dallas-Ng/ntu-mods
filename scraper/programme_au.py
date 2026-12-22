"""
programme_au.py
===============

Reads NTU's "Summary of Academic Unit Requirements for Degree Programme at NTU"
PDF (one file per admission cohort, e.g. AY2026-27 for Year 1 students admitted
in 2026-2027) into ``src/data/api/programme-au/<cohort>.json`` and updates
``src/data/api/programme-au/cohorts.json``.

The PDF is a 66-page grid of programmes x years x AU buckets. LiteParse gives
each cell's positioned text (x, y, width, height), so columns are located from
the repeated header labels and every numeric cell is matched to the column
centre rather than by text order. The parser handles:

- all nine programme categories, including the extra USP Core / USP PE,
  T-Core / T-MPE and NGL-Core columns
- wrapped programme names, detached superscripts ``@``, ``^`` and flags
- composite AU cells: ``24/25*``, ``24 [3]``, ``85/86* [6]`` and ``[3]``
- groups (3-Year Business, 4-Year Business, double-degree groups, Individual
  Degree Requirements, NGL TBC groups)
- TBC placeholder rows on pp. 63-66
- cohort header, updated date and the @ / * / ^ / [] footnotes

A few genuine quirks exist in NTU's published AY2026-27 PDF and were verified
against the rendered pages:

- page 2: 4-Year Business · Finance prints its year-4 row number as "3"
- pp. 38-42: Individual Degree Requirements rows omit per-year Total cells
  (56 cells across 12 rows) and omit the BDE values in year rows; p. 39 also
  omits the year-5 Total for Chemical & Biomolecular Engineering (PI@)
- arithmetic slips in printed row/column totals on pp. 6, 8, 11, 13, 19, 27,
  38-42, 56 and 60 (e.g. p6 Mechanical Engineering (PI@), p8 Aerospace second
  major rows, p60 Actuarial Science total row); exact spots are in
  ``VERIFIED_SUM_QUIRKS`` and reported as WARN, not failing the check
- names: p. 59 prints "Artificial and Intelligence and Society" and p. 22
  prints "Robotics with Second Major in in Society & Urban Systems"; a literal
  "_" follows (PI@) in the Future Foods Track 2 names (cleaned to a space)
- p. 57-58 omit the "Year" header; pp. 65-66 use an "NTU Honours College"
  column instead of Care, Serve, Learn in the TBC placeholder section
- the ^ footnote's hyperlink extracts as "-website" on some pages (normalised)

All other mismatches are ``PROBLEM:`` and stop publishing.

    python3 programme_au.py --pdf file.pdf             # parse + check, write scratch JSON
    python3 programme_au.py --pdf file.pdf --upsync    # ...and publish to src/data/api/programme-au
    python3 programme_au.py --url https://... --upsync # download instead of a local PDF
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

SCRAPER_DIR = Path(__file__).resolve().parent
DATA_DIR = SCRAPER_DIR / "data"
API_DIR = SCRAPER_DIR.parent / "src" / "data" / "api" / "programme-au"
COHORTS_FILE = API_DIR / "cohorts.json"

#: Default NTU source PDF for Year 1 students admitted in 2026-2027.
DEFAULT_URL = (
    "https://www.ntu.edu.sg/media/docs/default-source/office-of-academic-services/"
    "programme-au-requirements_ay26-27_22jul2026.pdf?sfvrsn=89a80258_1"
)

CATEGORY_LABELS: dict[str, str] = {
    "single-major": "Single Degree (Single Major) Programmes",
    "second-major": "Single Degree with Second Major Programmes",
    "double-major": "Single Degree (Double Major) Programmes",
    "cn-yang": "Single Degree (CN Yang) Programmes",
    "double-degree": "Double Degree Programmes",
    "integrated": "Integrated Programmes",
    "usp": "University Scholars Programme (USP)",
    "taisp": "Turing AI Scholars Programme (TAISP)",
    "ngl": "NBS Global Leaders Programme (NGL)",
}

CATEGORY_ORDER = list(CATEGORY_LABELS)

#: Heading text on the page -> (category, subCategory, layout key).
CATEGORY_HEADINGS: dict[str, tuple[str, str | None, str]] = {
    "Single Degree (Single Major) Programmes": ("single-major", None, "standard"),
    "Single Degree with Second Major Programmes": ("second-major", None, "standard"),
    "Single Degree (Double Major) Programmes": ("double-major", None, "standard"),
    "Single Degree (CN Yang) Programmes": ("cn-yang", None, "standard"),
    "Double Degree Programmes": ("double-degree", None, "standard"),
    "Integrated Programmes": ("integrated", None, "standard"),
    "University Scholars Programme (USP)": ("usp", None, "usp"),
    "Double Major-USP Programme": ("usp", "Double Major-USP Programme", "usp"),
    "Second Major-USP Programme": ("usp", "Second Major-USP Programme", "usp"),
    "Double Degree-USP Programme": ("usp", "Double Degree-USP Programme", "usp"),
    "Turing AI Scholars Programme (TAISP)": ("taisp", None, "taisp"),
    "The NBS Global Leaders (NGL) Programme": ("ngl", None, "ngl"),
}

#: Bucket columns, in the order printed in the PDF, per page layout.
LAYOUT_BUCKETS: dict[str, list[str]] = {
    "standard": [
        "core", "majorPe", "iccCommonCore", "iccProfessional",
        "iccCareServeLearn", "bde",
    ],
    "usp": [
        "core", "majorPe", "uspCore", "uspPe", "iccCommonCore",
        "iccProfessional", "iccCareServeLearn", "bde",
    ],
    "taisp": [
        "core", "majorPe", "taispCore", "taispMpe", "iccCommonCore",
        "iccProfessional", "iccCareServeLearn", "bde",
    ],
    "ngl": [
        "core", "majorPe", "nglCore", "iccCommonCore", "iccProfessional",
        "iccCareServeLearn", "bde",
    ],
}

#: Header words used to locate the table header (bold text around "Programme").
HEADER_TOKENS = {
    "Programme", "Year", "of", "Study", "Number of Academic Units (AUs)",
    "Major Requirements", "Core", "Major PE", "USP Requirement", "USP Core",
    "USP PE", "TAISP Requirement", "T-Core", "T-MPE", "NGLP", "Requirement",
    "NGL-Core", "Interdisciplinary Collaborative Core",
    "Interdisciplinary Collaborative Curriculum", "Interdisciplinary Collaborative",
    "Common", "Common Core", "Professional", "Series", "Care, Serve,",
    "Learn", "Broadening", "Broadening &", "& Deepening", "Deepening",
    "&", "Electives", "Total", "NTU Honours", "College",
}

FOOTNOTE_MARKERS = ["@", "*", "^", "[]"]
FOOTNOTE_ALIASES = {"[ ]": "[]", "[]": "[]"}

COHORT_RE = re.compile(r"For Year 1 Students Admitted in (\d{4})-(\d{4})")
UPDATED_RE = re.compile(r"Last updated on (\d{1,2} [A-Za-z]+ \d{4})")
CELL_RE = re.compile(r"^(?:(\d+)(?:/(\d+)\*)?)?\s*(?:\[\s*(\d+)\s*\])?$")

# ---------------------------------------------------------------------------
# Verified quirks in NTU's published AY2026-27 PDF
#
# Every entry below was checked against the actual PDF pages. They are reported
# as warnings instead of failing the publish gate, and the printed data is kept
# as-is (except where noted: missing per-year totals are summed from the bucket
# values, and page 2's duplicated year number "3" is read as year 4 by position).
# ---------------------------------------------------------------------------

#: Cohort whose published PDF contains the verified quirks below.
QUIRKS_COHORT = "2026-2027"

#: (page, cleaned name, printed year) -> actual year row by position.
VERIFIED_YEAR_LABEL_QUIRKS = {
    (2, "Finance", 4): 3,  # 4-Year Business · Finance prints year 4 as "3"
}

#: (page, cleaned name, year) whose per-year Total cell is blank in the PDF.
VERIFIED_MISSING_YEAR_TOTALS = {
    (38, "Aerospace Engineering (PI)", 1), (38, "Aerospace Engineering (PI)", 2),
    (38, "Aerospace Engineering (PI)", 3), (38, "Aerospace Engineering (PI)", 4),
    (38, "Aerospace Engineering (PI)", 5),
    (38, "Economics", 1), (38, "Economics", 2), (38, "Economics", 3),
    (38, "Economics", 4), (38, "Economics", 5),
    (39, "Bioengineering", 1), (39, "Bioengineering", 2), (39, "Bioengineering", 3),
    (39, "Bioengineering", 4), (39, "Bioengineering", 5),
    (39, "Economics", 1), (39, "Economics", 2), (39, "Economics", 3),
    (39, "Economics", 4), (39, "Economics", 5),
    (39, "Chemical & Biomolecular Engineering (PI)", 5),
    (41, "Electrical & Electronic Engineering (PI)", 1),
    (41, "Electrical & Electronic Engineering (PI)", 2),
    (41, "Electrical & Electronic Engineering (PI)", 3),
    (41, "Electrical & Electronic Engineering (PI)", 4),
    (41, "Electrical & Electronic Engineering (PI)", 5),
    (41, "Economics", 1), (41, "Economics", 2), (41, "Economics", 3),
    (41, "Economics", 4), (41, "Economics", 5),
    (41, "Information Engineering & Media (PI)", 1),
    (41, "Information Engineering & Media (PI)", 2),
    (41, "Information Engineering & Media (PI)", 3),
    (41, "Information Engineering & Media (PI)", 4),
    (41, "Information Engineering & Media (PI)", 5),
    (42, "Mechanical Engineering (Mainstream) (PI)", 1),
    (42, "Mechanical Engineering (Mainstream) (PI)", 2),
    (42, "Mechanical Engineering (Mainstream) (PI)", 3),
    (42, "Mechanical Engineering (Mainstream) (PI)", 4),
    (42, "Mechanical Engineering (Mainstream) (PI)", 5),
    (42, "Economics", 1), (42, "Economics", 2), (42, "Economics", 3),
    (42, "Economics", 4), (42, "Economics", 5),
}

#: (page, cleaned name) -> allowed (kind, locator, field) arithmetic mismatches.
#: kind is "row" (per-year row sum), "col" (years column sum vs totals bucket)
#: or "total_row" (totals row sum). Every one was checked against the PDF.
VERIFIED_SUM_QUIRK_SPECS: dict[tuple[int, str], list[tuple[str, str, str]]] = {
    # p6: year 2 total 43 but buckets sum 38; common total 17 vs years 14.
    (6, "Mechanical Engineering (PI)"): [
        ("row", "2", "au"), ("col", "iccCommonCore", "au"),
        ("col", "total", "au"), ("col", "total", "noPhysicsAu"),
    ],
    # p8: year totals in the total column do not add up to the printed buckets
    # (Aerospace International Trading, Data Analytics, Sustainability).
    (8, "Aerospace Engineering with Second Major in Business (International Trading) (PI)"): [
        ("row", "2", "au"), ("row", "3", "au"), ("row", "4", "au"),
    ],
    (8, "Aerospace Engineering with Second Major in Data Analytics (PI)"): [
        ("row", "1", "au"), ("row", "1", "noPhysicsAu"), ("row", "2", "au"),
    ],
    (8, "Aerospace Engineering with Second Major in Sustainability (PI)"): [
        ("row", "3", "au"), ("row", "4", "au"),
    ],
    (11, "Bioengineering with Second Major in Business (International Trading) (PI)"): [
        ("row", "2", "au"), ("row", "4", "au"),
    ],
    (13, "Civil Engineering with Second Major in Data Analytics (PI)"): [
        ("row", "3", "au"), ("col", "total", "au"), ("col", "total", "noPhysicsAu"),
    ],
    (19, "Mechanical Engineering with Second Major in Data Analytics (PI)"): [
        ("row", "1", "au"), ("row", "1", "noPhysicsAu"), ("row", "2", "au"),
    ],
    (27, "Bioengineering (PA)"): [("row", "3", "au"), ("row", "4", "au")],
    # p38-42: double-degree rows' annual totals don't add up, and the
    # Individual Degree Requirements rows omit BDE values in year rows.
    (38, "Double Degree in Aerospace Engineering and Economics (PI)"): [
        ("row", "2", "au"), ("row", "4", "au"),
    ],
    (38, "Aerospace Engineering (PI)"): [
        ("col", "bde", "au"), ("col", "total", "au"), ("col", "total", "noPhysicsAu"),
    ],
    (38, "Economics"): [("col", "bde", "au"), ("col", "total", "au")],
    (39, "Bioengineering"): [
        ("col", "bde", "au"), ("col", "total", "au"), ("col", "total", "noPhysicsAu"),
    ],
    (39, "Economics"): [
        ("col", "bde", "au"), ("col", "total", "au"),
        ("row", "1", "au"), ("row", "2", "au"), ("row", "3", "au"), ("row", "4", "au"),
    ],
    (41, "Electrical & Electronic Engineering (PI)"): [
        ("col", "bde", "au"), ("col", "total", "au"), ("col", "total", "noPhysicsAu"),
    ],
    (41, "Economics"): [("col", "bde", "au"), ("col", "total", "au")],
    (41, "Information Engineering & Media (PI)"): [
        ("col", "bde", "au"), ("col", "total", "au"), ("col", "total", "noPhysicsAu"),
    ],
    (41, "Materials Engineering (PI)"): [
        ("col", "bde", "au"), ("col", "total", "au"), ("col", "total", "noPhysicsAu"),
    ],
    (42, "Double Degree in Mechanical Engineering and Economics (PI)"): [
        ("row", "2", "au"), ("row", "4", "au"),
    ],
    (42, "Mechanical Engineering (Mainstream) (PI)"): [
        ("col", "bde", "au"), ("col", "total", "au"), ("col", "total", "noPhysicsAu"),
    ],
    (42, "Economics"): [("col", "bde", "au"), ("col", "total", "au")],
    # p56: year 3 omits uspPe 3 (row total and uspPe total still include it).
    (56, "Physics with Second Major in Quantum Technologies - Pure Physics"): [
        ("row", "3", "au"), ("col", "uspPe", "au"),
    ],
    # p60: work-study row 1 omits CSL 3; Actuarial Science total row prints
    # professional series 5 instead of 13, making its total 149 instead of 157.
    (60, "Accountancy (Sustainability Management and Analytics) Work-Study in Y4"): [
        ("row", "1", "au"), ("col", "iccCareServeLearn", "au"),
    ],
    (60, "Actuarial Science"): [
        ("col", "iccProfessional", "au"), ("total_row", "Total", "au"),
    ],
}

VERIFIED_SUM_QUIRKS: set[tuple[str, int, str, str, str]] = {
    (kind, page, name, locator, field_name)
    for (page, name), specs in VERIFIED_SUM_QUIRK_SPECS.items()
    for kind, locator, field_name in specs
}


class ProgrammeAuError(Exception):
    """Unreadable or structurally invalid programme AU PDF."""


@dataclass
class Item:
    text: str
    x: float
    y: float
    w: float
    h: float
    bold: bool = False
    size: float = 0.0
    font: str = ""

    @property
    def cx(self) -> float:
        return self.x + self.w / 2

    @property
    def cy(self) -> float:
        return self.y + self.h / 2


@dataclass
class RawBlock:
    page: int
    category: str
    category_label: str
    sub_category: str | None
    layout: str
    cols: dict[str, float | None]
    year_rows: list[tuple[int, Item]]
    total_row: Item
    gap_text: str
    name_lines: list[str]
    items: list[Item]
    index: int = 0

    @property
    def raw_name(self) -> str:
        return _join_wrapped(self.name_lines)


@dataclass
class Parsed:
    cohort: str = ""
    academic_year: str = ""
    label: str = ""
    updated_on: str = ""
    source_url: str = ""
    footnotes: list[str] = field(default_factory=list)
    programmes: list[dict[str, Any]] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    problems: list[str] = field(default_factory=list)
    pages: int = 0

    def to_dict(self) -> dict[str, Any]:
        return {
            "cohort": self.cohort,
            "academicYear": self.academic_year,
            "label": self.label,
            "updatedOn": self.updated_on,
            "sourceUrl": self.source_url,
            "footnotes": self.footnotes,
            "programmes": self.programmes,
        }


# ---------------------------------------------------------------------------
# Small geometry/text helpers
# ---------------------------------------------------------------------------

def _join_wrapped(lines: list[str]) -> str:
    out = ""
    for line in lines:
        text = line.strip()
        if not text:
            continue
        if not out:
            out = text
        elif out.endswith("-") and not out.endswith(" -"):
            out += text
        else:
            out += " " + text
    return re.sub(r"\s+", " ", out).strip()


def _group_lines(items: list[Item], tolerance: float = 5.0) -> list[str]:
    """Visual lines of text items, sorted top to bottom and left to right."""
    lines: list[tuple[float, list[Item]]] = []
    for it in sorted(items, key=lambda t: t.cy):
        if lines and abs(lines[-1][0] - it.cy) <= tolerance:
            lines[-1][1].append(it)
        else:
            lines.append((it.cy, [it]))
    out: list[str] = []
    for _, line in lines:
        line.sort(key=lambda t: t.x)
        text = ""
        prev: Item | None = None
        for it in line:
            if prev is not None and it.x - (prev.x + prev.w) >= 1.5:
                text += " "
            text += it.text.strip()
            prev = it
        out.append(re.sub(r"\s+", " ", text).strip())
    return out


def _header_items(items: list[Item]) -> list[Item]:
    prog = next((t for t in items if t.bold and t.text == "Programme" and t.x < 100 and t.y < 400), None)
    if prog is None:
        raise ProgrammeAuError("no Programme table header on page")
    return [
        t for t in items
        if t.bold and t.text in HEADER_TOKENS and prog.y - 45 < t.y < prog.y + 32 and t.x > 40
    ]


def _find_centre(hdr: list[Item], texts: tuple[str, ...]) -> float | None:
    xs = [t.cx for t in hdr if t.text in texts]
    if not xs:
        return None
    # Combined labels on the same column share the same centre; return the median.
    xs.sort()
    return xs[len(xs) // 2]


def _core_centre(hdr: list[Item], major_pe: float | None) -> float | None:
    """Major Requirements Core column (not the ICC Common Core sublabel)."""
    xs = [
        t.cx for t in hdr
        if t.text == "Core" and (major_pe is None or t.cx < major_pe)
    ]
    if not xs:
        return None
    xs.sort()
    return xs[len(xs) // 2]


def _header_cols(items: list[Item], layout: str) -> dict[str, float | None]:
    hdr = _header_items(items)
    major_pe = _find_centre(hdr, ("Major PE",))
    common = _find_centre(hdr, ("Common", "Common Core"))
    care = _find_centre(hdr, ("Care, Serve,",))
    bde = _find_centre(hdr, ("Electives",))
    total = _find_centre(hdr, ("Total",))
    professional = _find_centre(hdr, ("Professional",))
    year = _find_centre(hdr, ("Year",))
    core = _core_centre(hdr, major_pe)
    cols: dict[str, float | None] = {
        "year": year, "core": core, "majorPe": major_pe,
        "iccCommonCore": common, "iccProfessional": professional,
        "iccCareServeLearn": care, "bde": bde, "total": total,
    }
    if layout == "usp":
        cols["uspCore"] = _find_centre(hdr, ("USP Core",))
        cols["uspPe"] = _find_centre(hdr, ("USP PE",))
    elif layout == "taisp":
        cols["taispCore"] = _find_centre(hdr, ("T-Core",))
        cols["taispMpe"] = _find_centre(hdr, ("T-MPE",))
    elif layout == "ngl":
        cols["nglCore"] = _find_centre(hdr, ("NGL-Core",))
    elif layout != "standard":
        raise ProgrammeAuError(f"unknown layout {layout!r}")
    # Keep PDF column order so JSON buckets render in the same order as the PDF.
    order = ["year", "core", "majorPe", "uspCore", "uspPe", "taispCore",
             "taispMpe", "nglCore", "iccCommonCore", "iccProfessional",
             "iccCareServeLearn", "bde", "total"]
    return {k: cols[k] for k in order if k in cols}

def _page_category(items: list[Item]) -> tuple[str, str, str | None, str]:
    prog = next((t for t in items if t.bold and t.text == "Programme" and t.x < 100 and t.y < 400), None)
    if prog is None:
        raise ProgrammeAuError("no Programme table header on page")
    matches = [
        t for t in items
        if t.bold and t.text in CATEGORY_HEADINGS and t.y < prog.y
    ]
    if not matches:
        raise ProgrammeAuError("no programme category heading above table")
    heading = max(matches, key=lambda t: t.y).text
    cat, sub, layout = CATEGORY_HEADINGS[heading]
    return cat, CATEGORY_LABELS[cat], sub, layout


# ---------------------------------------------------------------------------
# PDF loading and metadata
# ---------------------------------------------------------------------------

def load_pdf(pdf: bytes | str) -> list[list[Item]]:
    from liteparse import LiteParse  # imported here so the rest of the scraper does not need it

    data = Path(pdf).read_bytes() if isinstance(pdf, str) else pdf
    parser = LiteParse(
        ocr_enabled=False,
        extract_text_metadata=True,
        extract_vector_graphics=False,
        quiet=True,
    )
    try:
        result = parser.parse(data)
    finally:
        parser.close()
    if not result.pages:
        raise ProgrammeAuError("PDF has no pages")
    return [
        [
            Item(
                text=t.text.strip(),
                x=t.x, y=t.y, w=t.width, h=t.height,
                bold="Bold" in (t.font_name or ""),
                size=t.font_size or 0.0,
                font=(t.font_name or ""),
            )
            for t in page.text_items
            if t.text.strip()
        ]
        for page in result.pages
    ]


def parse_metadata(pages: list[list[Item]]) -> tuple[str, str, str, str]:
    cohort_ms = set()
    updated_iso = set()
    found_title = False
    for items in pages:
        for it in items:
            if it.text == "Summary of Academic Unit Requirements for Degree Programme at NTU":
                found_title = True
            m = COHORT_RE.search(it.text)
            if m:
                cohort_ms.add((int(m.group(1)), int(m.group(2))))
            m = UPDATED_RE.search(it.text)
            if m:
                try:
                    updated_iso.add(dt.datetime.strptime(m.group(1), "%d %B %Y").date().isoformat())
                except ValueError as exc:
                    raise ProgrammeAuError(f"unreadable updated date {m.group(1)!r}") from exc
    if not found_title:
        raise ProgrammeAuError("not an NTU programme AU requirements PDF (missing title)")
    if len(cohort_ms) != 1:
        raise ProgrammeAuError(f"expected one cohort header, found {sorted(cohort_ms)}")
    start, end = next(iter(cohort_ms))
    if end != start + 1:
        raise ProgrammeAuError(f"cohort years are not consecutive: {start}-{end}")
    if len(updated_iso) != 1:
        raise ProgrammeAuError(f"expected one 'Last updated' date, found {sorted(updated_iso)}")
    updated_on = next(iter(updated_iso))
    cohort = f"{start}-{end}"
    academic_year = f"AY{start}-{str(end)[2:]}"
    return cohort, academic_year, academic_year, updated_on


def extract_footnotes(pages: list[list[Item]]) -> list[str]:
    found: dict[str, str] = {}
    for items in pages:
        desc = next((t for t in items if t.text == "Description" and t.x < 150), None)
        if desc is None:
            continue
        foot = [
            t for t in items
            if t.y > desc.y + 1 and t.x < 540 and t.y < desc.y + 130
        ]
        # Group into visual lines, ignoring the last-updated footer.
        lines: list[tuple[float, list[Item]]] = []
        for it in sorted(foot, key=lambda t: t.cy):
            if it.y > 795:
                continue
            if lines and abs(lines[-1][0] - it.cy) <= 3.2:
                lines[-1][1].append(it)
            else:
                lines.append((it.cy, [it]))
        current: str | None = None
        in_note = False
        for _, line in lines:
            line.sort(key=lambda t: t.x)
            marker = None
            marker_item: Item | None = None
            for it in line:
                key = FOOTNOTE_ALIASES.get(it.text.strip(), it.text.strip())
                if key in FOOTNOTE_MARKERS and it.x < desc.x + 15:
                    marker = key
                    marker_item = it
                    break
            if in_note:
                continue
            body_items = [it for it in line if it is not marker_item]
            body = _join_line_items(body_items)
            if marker is not None:
                current = marker
                found[current] = body
                in_note = body.startswith("Note:")
            elif current is not None:
                if body.startswith("Note:"):
                    in_note = True
                    continue
                found[current] = _normalise_footnote(found[current] + " " + body)
        # pick up any normalisation after loop
        for k, v in list(found.items()):
            found[k] = _normalise_footnote(v)
    missing = [m for m in FOOTNOTE_MARKERS if m not in found]
    if missing:
        raise ProgrammeAuError(f"missing footnotes: {missing}")
    return [f"{m} {found[m]}".strip() for m in FOOTNOTE_MARKERS]


def _join_line_items(items: list[Item]) -> str:
    out = ""
    prev: Item | None = None
    for it in sorted(items, key=lambda t: t.x):
        if prev is not None and it.x - (prev.x + prev.w) >= 1.0:
            out += " "
        out += it.text.strip()
        prev = it
    return re.sub(r"\s+", " ", out).strip()


def _normalise_footnote(text: str) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    # Page 8 (and others) extract the hyperlink word as "-website".
    text = re.sub(r"\s*-\s*website\b", " website", text)
    return text


# ---------------------------------------------------------------------------
# AU cell parsing and name cleaning
# ---------------------------------------------------------------------------

def parse_au_cell(text: str) -> dict[str, int]:
    """Parse one printed AU cell into its AuValue object.

    Examples: ``24`` -> {au: 24}; ``24/25*`` -> {au: 24, noPhysicsAu: 25};
    ``24 [3]`` -> {au: 24, overlapAu: 3}; ``85/86* [6]`` -> all three;
    ``[3]`` -> {au: 0, overlapAu: 3} (used for an overlap-only Major PE cell).
    """
    s = re.sub(r"\s+", " ", text.strip())
    m = CELL_RE.fullmatch(s)
    if not m or not any(g is not None for g in m.groups()):
        raise ProgrammeAuError(f"unreadable AU cell {text!r}")
    au, no_physics, overlap = m.groups()
    value: dict[str, int] = {"au": int(au) if au is not None else 0}
    if no_physics is not None:
        value["noPhysicsAu"] = int(no_physics)
    if overlap is not None:
        value["overlapAu"] = int(overlap)
    return value


def slugify(text: str) -> str:
    s = text.lower().replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return re.sub(r"-+", "-", s).strip("-")


def clean_name(raw: str) -> tuple[str, dict[str, bool]]:
    """Normalise a programme name and derive its flags from printed marks."""
    original = raw
    name = raw.strip()
    name = re.sub(r"^[·•]\s*", "", name)
    had_caret = "^" in name
    had_at = "@" in name
    # literal "_" appears after (PI@) in three Future Foods rows
    name = re.sub(r"\s*_\s*", " ", name)
    name = name.replace("@", "").replace("^", "")
    name = re.sub(r"\s+", " ", name)
    name = re.sub(r"\(\s+", "(", name)
    name = re.sub(r"\s+\)", ")", name)
    name = re.sub(r"\s+([,;])", r"\1", name)
    name = name.strip()

    markers: dict[str, bool] = {
        "hasPi": bool(re.search(r"(?<![A-Za-z])PI(?![A-Za-z])", original)),
        "hasPa": bool(
            re.search(r"(?<![A-Za-z])PA(?![A-Za-z])", original)
            or "Professional Attachment" in original
        ),
        "hasOverlap": had_caret,
        "isWSDeg": "WSDeg" in original,
        "isAccelerated": "Accelerated" in original,
        "_hadAt": had_at,
    }
    return name, markers


def clean_group(text: str) -> str:
    text = re.sub(r"\s+", " ", text.replace("@", "").replace("^", "")).strip()
    return text


# ---------------------------------------------------------------------------
# Page -> raw blocks
# ---------------------------------------------------------------------------

def _row_cells(
    items: list[Item],
    cols: dict[str, float | None],
    layout: str,
    year_center: float,
    row_cy: float,
) -> tuple[dict[str, str], list[str]]:
    """Read one row's printed bucket cells keyed by bucket name."""
    keys = LAYOUT_BUCKETS[layout] + ["total"]
    out: dict[str, str] = {}
    unmatched: list[str] = []
    for it in items:
        if abs(it.cy - row_cy) > 5 or it.cx <= year_center + 8 or it.cx >= 545:
            continue
        best = None
        best_d = 999.0
        for key in keys:
            cx = cols.get(key)
            if cx is None:
                continue
            d = abs(it.cx - cx)
            if d < best_d:
                best_d = d
                best = key
        if best is None or best_d > 18:
            unmatched.append(f"{it.text!r}@{it.cx:.1f}")
            continue
        if best in out:
            raise ProgrammeAuError(f"duplicate {best} cell {it.text!r} on row y={row_cy:.1f}")
        out[best] = it.text.strip()
    return out, unmatched


def _raw_page_blocks(pages: list[list[Item]]) -> tuple[list[RawBlock], list[str]]:
    blocks: list[RawBlock] = []
    problems: list[str] = []
    for pageno, items in enumerate(pages, start=1):
        cat, cat_label, sub, layout = _page_category(items)
        cols = _header_cols(items, layout)
        hdr = _header_items(items)
        top_y = max(t.y + t.h for t in hdr)
        if cols.get("total") is None:
            raise ProgrammeAuError(f"page {pageno}: no Total column header")
        if cols.get("core") is None:
            raise ProgrammeAuError(f"page {pageno}: no Core column header")
        if cols.get("year") is None:
            core = cols["core"]
            assert core is not None
            ys = [
                t.cx for t in items
                if t.text in ("1", "2", "3", "4", "5") and t.cx < core - 8
                and top_y < t.cy < 790
            ]
            if not ys:
                raise ProgrammeAuError(f"page {pageno}: no Year column")
            cols["year"] = sorted(ys)[len(ys) // 2]
        year_center = cols["year"]
        assert year_center is not None

        desc = next((t for t in items if t.text == "Description" and t.x < 150 and t.y > top_y), None)
        desc_y = desc.y if desc else 800.0
        totals = [
            t for t in items
            if t.text == "Total" and t.bold and top_y < t.y < desc_y
            and abs(t.cx - year_center) < 15
        ]
        totals.sort(key=lambda t: t.cy)
        prev_bottom = top_y
        for index, tr in enumerate(totals):
            ty = tr.cy
            year_items = sorted(
                [
                    t for t in items
                    if t.text.isdigit() and len(t.text) <= 2
                    and abs(t.cx - year_center) < 10
                    and prev_bottom - 3 < t.cy < ty + 3
                ],
                key=lambda t: t.cy,
            )
            if not year_items:
                problems.append(f"page {pageno}: Total row at y={ty:.1f} has no year rows")
                prev_bottom = ty
                continue
            printed_years = [int(t.text) for t in year_items]
            assigned_years = list(range(1, len(year_items) + 1))
            if printed_years != assigned_years:
                # verify against our known PDF quirk list by name (computed below)
                pass  # handled after name extraction
            y1_top = min(t.y for t in year_items)
            label_items = [
                t for t in items
                if t.cx < year_center - 15
                and t.y >= y1_top - 6
                and t.cy <= ty - 3
                and not (t.text == "Total" and t.bold and abs(t.cy - ty) < 4)
            ]
            name_lines = _group_lines(label_items)
            gap_items = [
                t for t in items
                if prev_bottom + 2 < t.cy < y1_top - 3
                and t.y + t.h > prev_bottom + 2
            ]
            gap_text = " ".join(_group_lines(gap_items)).strip()
            blocks.append(
                RawBlock(
                    page=pageno,
                    category=cat,
                    category_label=cat_label,
                    sub_category=sub,
                    layout=layout,
                    cols=cols,
                    year_rows=list(zip(printed_years, year_items)),
                    total_row=tr,
                    gap_text=gap_text,
                    name_lines=name_lines,
                    items=items,
                    index=len(blocks),
                )
            )
            prev_bottom = ty
    return blocks, problems


# ---------------------------------------------------------------------------
# Raw blocks -> programme entries
# ---------------------------------------------------------------------------

def _extract_block_cells(
    block: RawBlock,
) -> tuple[list[tuple[int, dict[str, Any]]], dict[str, Any], dict[str, Any]]:
    """Return (years, totals, info) for one block, with missing totals synthesised."""
    cols = block.cols
    year_center = cols["year"]
    assert year_center is not None
    year_rows_out: list[tuple[int, dict[str, Any]]] = []
    is_tbc = True
    for year_no, (_, item) in enumerate(block.year_rows, start=1):
        raw, unmatched = _row_cells(block.items, cols, block.layout, year_center, item.cy)
        if unmatched:
            raise ProgrammeAuError(
                f"page {block.page}: unmatched cell(s) {unmatched} on {block.raw_name!r} year {year_no}"
            )
        parsed: dict[str, Any] = {}
        for key, text in raw.items():
            parsed[key] = parse_au_cell(text)
        if parsed:
            is_tbc = False
        year_rows_out.append((year_no, parsed))

    raw_total, unmatched = _row_cells(block.items, cols, block.layout, year_center, block.total_row.cy)
    if unmatched:
        raise ProgrammeAuError(
            f"page {block.page}: unmatched total cell(s) {unmatched} on {block.raw_name!r}"
        )
    total_parsed: dict[str, Any] = {k: parse_au_cell(v) for k, v in raw_total.items()}
    if total_parsed:
        is_tbc = False
    return year_rows_out, total_parsed, {"is_tbc": is_tbc}


def _sum_fields(buckets: dict[str, dict[str, int]], include_missing_no_physics: bool = True) -> dict[str, int]:
    au = sum(v["au"] for v in buckets.values())
    out: dict[str, int] = {"au": au}
    if any("noPhysicsAu" in v for v in buckets.values()):
        out["noPhysicsAu"] = sum(v.get("noPhysicsAu", v["au"]) for v in buckets.values())
    if any("overlapAu" in v for v in buckets.values()):
        out["overlapAu"] = sum(v.get("overlapAu", 0) for v in buckets.values())
    return out


def _order_buckets(layout: str, buckets: dict[str, Any]) -> dict[str, Any]:
    ordered: dict[str, Any] = {}
    for key in LAYOUT_BUCKETS[layout] + ["total"]:
        if key in buckets:
            ordered[key] = buckets[key]
    return ordered



BUSINESS_SPECIALISATIONS = {
    "Actuarial Data Science", "Banking & Finance", "Business Analytics",
    "Finance", "Accounting", "Human Resource Consulting", "Marketing",
    "Risk Analytics", "International Trading", "Entrepreneurship",
    "Sustainability",
}


def _is_business_double_major(name: str) -> bool:
    base = re.sub(r"\s*\([^)]*\)\s*$", "", name).strip()
    parts = re.split(r"\s+and\s+", base)
    return len(parts) >= 2 and all(p in BUSINESS_SPECIALISATIONS for p in parts)


def _is_group_child(block: RawBlock, top: str | None, bullet: bool, name: str) -> bool:
    if bullet:
        return True
    if top in ("3-Year Business", "4-Year Business"):
        if block.category == "second-major":
            return name.startswith("Business with") or name == "Business"
        if block.category == "double-major":
            return _is_business_double_major(name)
    return False


def build_programmes(
    pages: list[list[Item]],
    parsed: Parsed,
) -> None:
    blocks, block_problems = _raw_page_blocks(pages)
    parsed.problems.extend(block_problems)
    parsed.pages = len(pages)

    state = {
        "category": None,
        "sub": None,
        "top_group": None,
        "section": None,
        "last_top": None,
        "last_was_parent": False,
        "tbc_heading": False,
    }

    for block in blocks:
        if block.category != state["category"] or block.sub_category != state["sub"]:
            state.update({
                "category": block.category,
                "sub": block.sub_category,
                "top_group": None,
                "section": None,
                "last_top": None,
                "last_was_parent": False,
                "tbc_heading": False,
            })

        gap_group = clean_group(block.gap_text) if block.gap_text else ""
        new_heading = False
        if gap_group:
            new_heading = True
            low = gap_group.lower()
            if low == "individual degree requirements":
                if state["top_group"] is None:
                    state["top_group"] = state["last_top"]
                state["section"] = "individual"
                state["last_was_parent"] = False
            elif low == "business" and state["section"] in ("individual", "individual_business"):
                state["section"] = "individual_business"
                state["last_was_parent"] = False
            else:
                is_tbc = "to be confirmed" in low
                clean_g = gap_group
                if is_tbc:
                    clean_g = re.sub(r"\s*[-–—]\s*to be confirmed\s*$", "", clean_g, flags=re.I).strip()
                state["top_group"] = clean_g
                state["section"] = "bullets"
                state["tbc_heading"] = is_tbc
                state["last_was_parent"] = False

        # Parse cells and clean name before assigning group context.
        year_rows, total_parsed, info = _extract_block_cells(block)
        raw_name = block.raw_name
        name, markers = clean_name(raw_name)
        bullet = bool(re.match(r"^\s*[·•]", raw_name))
        is_parent = name.startswith("Double Degree in ") and not bullet

        if is_parent:
            state["top_group"] = name
            state["section"] = None
            state["last_was_parent"] = True
            state["tbc_heading"] = False
        else:
            if state["last_was_parent"] and state["section"] is None and not new_heading:
                state["top_group"] = state["last_top"]
                state["section"] = "individual"
            state["last_was_parent"] = False

        # Determine the group for this programme.
        group: str | None = None
        section = state["section"]
        top = state["top_group"]
        if section == "bullets":
            if _is_group_child(block, top, bullet, name):
                group = top
            else:
                group = None
                state["top_group"] = None
                state["section"] = None
                state["tbc_heading"] = False
        elif section == "individual":
            if top:
                group = f"{top}, Individual Degree Requirements"
            else:
                group = "Individual Degree Requirements"
        elif section == "individual_business":
            if top:
                group = f"{top}, Individual Degree Requirements (Business)"
            else:
                group = "Individual Degree Requirements (Business)"

        # Check printed year labels (page 2 has a verified typo).
        printed = [p for p, _ in block.year_rows]
        expected = list(range(1, len(block.year_rows) + 1))
        if printed != expected:
            key = (block.page, name, max(expected))
            if parsed.cohort != QUIRKS_COHORT or key not in VERIFIED_YEAR_LABEL_QUIRKS:
                parsed.problems.append(
                    f"page {block.page} {name!r}: year labels {printed} are not 1..{len(expected)}"
                )
            else:
                parsed.warnings.append(
                    f"page {block.page} {name!r}: year {max(expected)} is printed as "
                    f"{VERIFIED_YEAR_LABEL_QUIRKS[key]} in the PDF; read by row order"
                )

        is_tbc = bool(info["is_tbc"])
        base = f"{group} {name}" if group else name
        entry_id = f"{block.category}/{slugify(base)}"
        if is_tbc:
            entry = {
                "id": entry_id,
                "name": name,
                **({"group": group} if group else {}),
                "category": block.category,
                "categoryLabel": block.category_label,
                **({"subCategory": block.sub_category} if block.sub_category else {}),
                "durationYears": len(block.year_rows),
                "flags": {"isTbc": True},
                "years": [],
                "totals": {"total": {"au": 0}},
                "page": block.page,
            }
            parsed.programmes.append(entry)
            state["last_top"] = name
            continue

        # Build year entries, synthesising missing printed per-year totals.
        year_entries: list[dict[str, Any]] = []
        missing_total_years: list[int] = []
        for year_no, parsed_row in year_rows:
            buckets = {k: v for k, v in parsed_row.items() if k != "total"}
            if "total" in parsed_row:
                total_value = parsed_row["total"]
            else:
                total_value = _sum_fields(buckets)
                key = (block.page, name, year_no)
                if parsed.cohort == QUIRKS_COHORT and key in VERIFIED_MISSING_YEAR_TOTALS:
                    missing_total_years.append(year_no)
                else:
                    parsed.problems.append(
                        f"page {block.page} {name!r}: year {year_no} has no printed Total cell"
                    )
            row_obj: dict[str, Any] = {k: v for k, v in parsed_row.items() if k != "total"}
            row_obj["total"] = total_value
            row_obj["year"] = year_no
            # Put year first in JSON for readability.
            row_obj = {"year": year_no, **{k: v for k, v in row_obj.items() if k != "year"}}
            year_entries.append(row_obj)
        if missing_total_years:
            yrs = ", ".join(str(y) for y in missing_total_years)
            parsed.warnings.append(
                f"page {block.page} {name!r}: year {yrs} has no printed Total; summed from buckets"
            )

        totals_buckets = {k: v for k, v in total_parsed.items() if k != "total"}
        if "total" not in total_parsed:
            parsed.problems.append(f"page {block.page} {name!r}: Total row has no Total cell")
            total_value = _sum_fields(totals_buckets)
        else:
            total_value = total_parsed["total"]
        has_overlap = bool(markers.get("hasOverlap"))
        has_physics = False
        for row in [*year_entries, {"total": total_value, **totals_buckets}]:
            for key, val in row.items():
                if key == "year" or not isinstance(val, dict):
                    continue
                if "noPhysicsAu" in val:
                    has_physics = True
                if "overlapAu" in val:
                    has_overlap = True
        flags: dict[str, bool] = {}
        if has_physics:
            flags["hasPhysicsOption"] = True
        if has_overlap:
            flags["hasOverlap"] = True
        if markers.get("hasPi"):
            flags["hasPi"] = True
        if markers.get("hasPa"):
            flags["hasPa"] = True
        if markers.get("isWSDeg"):
            flags["isWSDeg"] = True
        if markers.get("isAccelerated"):
            flags["isAccelerated"] = True

        totals_obj = _order_buckets(block.layout, {**totals_buckets, "total": total_value})
        years_ordered: list[dict[str, Any]] = []
        for row in year_entries:
            ordered: dict[str, Any] = {"year": row["year"]}
            buckets = {k: v for k, v in row.items() if k not in ("year", "total")}
            ordered.update(_order_buckets(block.layout, {**buckets, "total": row["total"]}))
            years_ordered.append(ordered)

        entry = {
            "id": entry_id,
            "name": name,
            **({"group": group} if group else {}),
            "category": block.category,
            "categoryLabel": block.category_label,
            **({"subCategory": block.sub_category} if block.sub_category else {}),
            "durationYears": len(block.year_rows),
            "flags": flags,
            "years": years_ordered,
            "totals": totals_obj,
            "page": block.page,
        }
        parsed.programmes.append(entry)
        state["last_top"] = name


def parse_pdf(pdf: bytes | str, source_url: str = "") -> Parsed:
    pages = load_pdf(pdf)
    cohort, academic_year, label, updated_on = parse_metadata(pages)
    footnotes = extract_footnotes(pages)
    parsed = Parsed(
        cohort=cohort,
        academic_year=academic_year,
        label=label,
        updated_on=updated_on,
        source_url=source_url,
        footnotes=footnotes,
    )
    try:
        build_programmes(pages, parsed)
    except ProgrammeAuError as exc:
        parsed.problems.append(str(exc))
    return parsed


# ---------------------------------------------------------------------------
# Check gate
# ---------------------------------------------------------------------------

def _column_sum(years: list[dict[str, Any]], key: str, field_name: str) -> int:
    total = 0
    for row in years:
        val = row.get(key)
        if not isinstance(val, dict):
            continue
        if field_name == "au":
            total += val.get("au", 0)
        elif field_name == "noPhysicsAu":
            total += val.get("noPhysicsAu", val.get("au", 0))
        elif field_name == "overlapAu":
            total += val.get("overlapAu", 0)
    return total


def _quirk_allowed(cohort: str, kind: str, page: int, name: str, locator: str, field_name: str) -> bool:
    return cohort == QUIRKS_COHORT and (kind, page, name, locator, field_name) in VERIFIED_SUM_QUIRKS


def check_dataset(data: dict[str, Any]) -> tuple[list[str], list[str]]:
    """Check one cohort dataset; return (problems, warnings)."""
    problems: list[str] = []
    warnings: list[str] = []

    cohort = data.get("cohort")
    if not isinstance(cohort, str) or not re.fullmatch(r"\d{4}-\d{4}", cohort):
        problems.append(f"cohort header invalid: {cohort!r}")
    else:
        a, b = cohort.split("-")
        if int(b) != int(a) + 1:
            problems.append(f"cohort years not consecutive: {cohort!r}")
    if not isinstance(data.get("academicYear"), str) or not data["academicYear"]:
        problems.append("academicYear missing")
    if not isinstance(data.get("label"), str) or not data["label"]:
        problems.append("label missing")
    updated = data.get("updatedOn")
    try:
        dt.date.fromisoformat(updated)
    except Exception:
        problems.append(f"updatedOn invalid: {updated!r}")
    if not isinstance(data.get("sourceUrl"), str) or not data["sourceUrl"]:
        problems.append("sourceUrl missing")
    footnotes = data.get("footnotes")
    if not isinstance(footnotes, list) or len(footnotes) < 4:
        problems.append("footnotes missing")
    else:
        joined = " | ".join(str(f) for f in footnotes)
        for marker in ("@", "*", "^", "[]"):
            if marker not in joined:
                problems.append(f"footnote marker {marker!r} missing")

    programmes = data.get("programmes")
    if not isinstance(programmes, list):
        return problems + ["programmes missing"], warnings

    seen_ids: set[str] = set()
    populated = 0
    tbc = 0
    categories_present: set[str] = set()
    for idx, entry in enumerate(programmes):
        if not isinstance(entry, dict):
            problems.append(f"programme #{idx} is not an object")
            continue
        name = entry.get("name")
        pid = entry.get("id")
        cat = entry.get("category")
        page = entry.get("page", 0)
        label = f"p{page} {name!r}"
        if not isinstance(pid, str) or not pid:
            problems.append(f"{label}: missing id")
        elif pid in seen_ids:
            problems.append(f"{label}: duplicate id {pid!r}")
        else:
            seen_ids.add(pid)
        if not isinstance(name, str) or not name:
            problems.append(f"{label}: missing name")
        if cat not in CATEGORY_LABELS:
            problems.append(f"{label}: unknown category {cat!r}")
        else:
            if entry.get("categoryLabel") != CATEGORY_LABELS[cat]:
                problems.append(f"{label}: categoryLabel mismatch")
            categories_present.add(cat)
        if not isinstance(page, int) or page < 1:
            problems.append(f"{label}: bad page {page!r}")

        flags = entry.get("flags")
        if not isinstance(flags, dict):
            problems.append(f"{label}: flags missing")
            flags = {}
        is_tbc = bool(flags.get("isTbc"))
        years = entry.get("years")
        totals = entry.get("totals")
        if not isinstance(years, list) or not isinstance(totals, dict):
            problems.append(f"{label}: years/totals missing")
            continue
        if is_tbc:
            tbc += 1
            if years != []:
                problems.append(f"{label}: TBC entry has years")
            if totals != {"total": {"au": 0}}:
                problems.append(f"{label}: TBC entry totals must be {{total: {{au: 0}}}}")
            continue

        populated += 1
        if not years:
            problems.append(f"{label}: years empty")
            continue
        if entry.get("durationYears") != len(years):
            problems.append(f"{label}: durationYears {entry.get('durationYears')} != {len(years)} years")
        year_nums = [y.get("year") for y in years if isinstance(y, dict)]
        if year_nums != list(range(1, len(years) + 1)):
            problems.append(f"{label}: year numbers {year_nums}")

        total = totals.get("total")
        if not isinstance(total, dict) or not isinstance(total.get("au"), int):
            problems.append(f"{label}: totals.total.au missing")
        elif not 90 <= total["au"] <= 220:
            problems.append(f"{label}: totals.total.au {total['au']} out of range [90, 220]")

        # Row-sum invariant for each year and totals row.
        row_items: list[tuple[str, dict[str, Any]]] = [
            (str(y.get("year")), y) for y in years if isinstance(y, dict)
        ] + [("Total", totals)]
        for locator, row in row_items:
            row_total = row.get("total")
            if not isinstance(row_total, dict) or "au" not in row_total:
                problems.append(f"{label}: {locator} has no total")
                continue
            for field_name in ("au", "noPhysicsAu", "overlapAu"):
                buckets = {
                    k: v for k, v in row.items()
                    if k not in ("year", "total") and isinstance(v, dict)
                }
                if field_name == "au":
                    expected = sum(v.get("au", 0) for v in buckets.values())
                    actual = row_total.get("au", 0)
                elif field_name == "noPhysicsAu":
                    has_any = ("noPhysicsAu" in row_total) or any("noPhysicsAu" in v for v in buckets.values())
                    if not has_any:
                        continue
                    expected = sum(v.get("noPhysicsAu", v.get("au", 0)) for v in buckets.values())
                    actual = row_total.get("noPhysicsAu", row_total.get("au", 0))
                else:
                    has_any = ("overlapAu" in row_total) or any("overlapAu" in v for v in buckets.values())
                    if not has_any:
                        continue
                    expected = sum(v.get("overlapAu", 0) for v in buckets.values())
                    actual = row_total.get("overlapAu", 0)
                if expected != actual:
                    kind = "total_row" if locator == "Total" else "row"
                    if _quirk_allowed(str(cohort), kind, page, str(name), locator, field_name):
                        warnings.append(
                            f"PDF typo {label} {locator}: {field_name} sum {expected} != total {actual}"
                        )
                    else:
                        problems.append(
                            f"{label} {locator}: {field_name} row sum {expected} != total {actual}"
                        )

        # Column-sum invariant per bucket, including the total column.
        all_keys = set()
        for row in list(years) + [totals]:
            if isinstance(row, dict):
                all_keys.update(
                    k for k, v in row.items()
                    if k not in ("year",) and isinstance(v, dict)
                )
        for key in sorted(all_keys):
            total_bucket = totals.get(key, {}) if isinstance(totals.get(key), dict) else {}
            if not isinstance(totals.get(key), dict) and any(
                isinstance(y.get(key), dict) for y in years
            ):
                problems.append(f"{label}: bucket {key} missing from totals")
                continue
            fields = set(total_bucket.keys())
            for y in years:
                v = y.get(key)
                if isinstance(v, dict):
                    fields.update(v.keys())
            for field_name in sorted(fields):
                if field_name == "au":
                    expected = _column_sum(years, key, "au")
                    actual = total_bucket.get("au", 0)
                elif field_name == "noPhysicsAu":
                    if "noPhysicsAu" not in total_bucket and not any(
                        isinstance(y.get(key), dict) and "noPhysicsAu" in y[key] for y in years
                    ):
                        continue
                    expected = _column_sum(years, key, "noPhysicsAu")
                    actual = total_bucket.get("noPhysicsAu", total_bucket.get("au", 0))
                elif field_name == "overlapAu":
                    if "overlapAu" not in total_bucket and not any(
                        isinstance(y.get(key), dict) and "overlapAu" in y[key] for y in years
                    ):
                        continue
                    expected = _column_sum(years, key, "overlapAu")
                    actual = total_bucket.get("overlapAu", 0)
                else:
                    continue
                if expected != actual:
                    if _quirk_allowed(str(cohort), "col", page, str(name), key, field_name):
                        warnings.append(
                            f"PDF typo {label} column {key}.{field_name}: years sum {expected} != total {actual}"
                        )
                    else:
                        problems.append(
                            f"{label} column {key}.{field_name}: years sum {expected} != total {actual}"
                        )

    for cat in CATEGORY_ORDER:
        if cat not in categories_present:
            problems.append(f"category missing: {cat}")
    if populated < 400:
        problems.append(f"populated programme count {populated} < 400")
    if tbc == 0:
        warnings.append("no TBC placeholder rows found")
    return problems, warnings


# ---------------------------------------------------------------------------
# Publishing / upsync
# ---------------------------------------------------------------------------

def cohort_meta(data: dict[str, Any]) -> dict[str, Any]:
    programmes = data.get("programmes", [])
    return {
        "cohort": data["cohort"],
        "academicYear": data["academicYear"],
        "label": data["label"],
        "updatedOn": data["updatedOn"],
        "sourceUrl": data["sourceUrl"],
        "programmeCount": len(programmes),
        "tbcCount": sum(1 for p in programmes if isinstance(p, dict) and p.get("flags", {}).get("isTbc")),
    }


def _cohort_sort_key(meta: dict[str, Any]) -> tuple[int, str]:
    cohort = str(meta.get("cohort", ""))
    m = re.match(r"(\d{4})", cohort)
    return (int(m.group(1)) if m else 0, cohort)


def _load_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except json.JSONDecodeError as exc:
        raise ProgrammeAuError(f"invalid JSON in {path}: {exc}") from exc


def _populated_count(programmes: list[Any]) -> int:
    return sum(
        1 for p in programmes
        if isinstance(p, dict) and not p.get("flags", {}).get("isTbc")
    )


def check_upsync(data: dict[str, Any], force: bool = False) -> list[str]:
    """Historical and drop deadstops for publishing; returns problems."""
    problems: list[str] = []
    existing_list = _load_json(COHORTS_FILE)
    if existing_list is None:
        existing_list = []
    if not isinstance(existing_list, list):
        return [f"{COHORTS_FILE} is not a JSON array"]
    cohort = data["cohort"]
    existing_same_meta = next(
        (m for m in existing_list if isinstance(m, dict) and m.get("cohort") == cohort), None
    )
    existing_same_file = _load_json(API_DIR / f"{cohort}.json")
    if existing_same_file is not None:
        if not isinstance(existing_same_file, dict):
            return [f"{API_DIR / (cohort + '.json')} is not a JSON object"]
        if data.get("updatedOn", "") < existing_same_file.get("updatedOn", ""):
            problems.append(
                f"refusing to overwrite {cohort} with older updatedOn "
                f"{data.get('updatedOn')} < {existing_same_file.get('updatedOn')}"
            )
    if existing_same_meta is not None:
        if data.get("updatedOn", "") < existing_same_meta.get("updatedOn", ""):
            problems.append(
                f"refusing to overwrite {cohort} metadata with older updatedOn "
                f"{data.get('updatedOn')} < {existing_same_meta.get('updatedOn')}"
            )

    new_count = _populated_count(data.get("programmes", []))
    ref_counts: list[tuple[str, int]] = []
    if existing_same_meta is not None and isinstance(existing_same_meta.get("programmeCount"), int):
        tbc = existing_same_meta.get("tbcCount", 0)
        tbc_count = tbc if isinstance(tbc, int) else 0
        ref_counts.append((f"existing {cohort}", existing_same_meta["programmeCount"] - tbc_count))
    if existing_same_file is not None and isinstance(existing_same_file.get("programmes"), list):
        ref_counts.append((f"existing {cohort} file", _populated_count(existing_same_file["programmes"])))
    others = [
        m for m in existing_list
        if isinstance(m, dict) and m.get("cohort") != cohort and isinstance(m.get("programmeCount"), int)
    ]
    if others:
        prev = max(others, key=_cohort_sort_key)
        tbc = prev.get("tbcCount", 0)
        tbc_count = tbc if isinstance(tbc, int) else 0
        ref_counts.append((f"previous latest {prev.get('cohort')}", prev["programmeCount"] - tbc_count))
    for label, ref in ref_counts:
        if ref > 0 and new_count < ref * 0.85:
            problems.append(
                f"populated programme count dropped >15% vs {label}: {new_count} < {ref} * 0.85"
            )
    if problems and not force:
        return problems
    return problems


def upsync(data: dict[str, Any], dry_run: bool = False, force: bool = False) -> list[str]:
    problems = check_upsync(data, force=force)
    if problems and not force:
        return problems
    existing_list = _load_json(COHORTS_FILE) or []
    if not isinstance(existing_list, list):
        existing_list = []
    cohort = data["cohort"]
    meta = cohort_meta(data)
    merged = [
        m for m in existing_list
        if isinstance(m, dict) and m.get("cohort") != cohort
    ]
    merged.append(meta)
    merged.sort(key=_cohort_sort_key, reverse=True)
    cohort_path = API_DIR / f"{cohort}.json"
    if dry_run:
        print(f"[Upsync] would write {cohort_path} and update {COHORTS_FILE} (dry run)")
        return problems
    API_DIR.mkdir(parents=True, exist_ok=True)
    cohort_path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    COHORTS_FILE.write_text(json.dumps(merged, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[Upsync] wrote {cohort_path} and {COHORTS_FILE}")
    return problems


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--pdf", help="parse this local PDF instead of downloading")
    p.add_argument("--url", default=None, help="PDF URL to download when --pdf is not given")
    p.add_argument("--upsync", action="store_true", help="publish into src/data/api/programme-au after checking")
    p.add_argument("--dry-run", action="store_true", help="check and show what would change; write nothing")
    p.add_argument("--force", action="store_true", help="write/publish even if checks fail")
    a = p.parse_args()

    parsed: Parsed
    try:
        if a.pdf:
            pdf: bytes | str = str(Path(a.pdf).resolve())
            source_url = a.url or ""
        else:
            import portal
            source_url = a.url or DEFAULT_URL
            print(f"[Programme AU] downloading {source_url}")
            pdf = portal.fetch_bytes(source_url)
        parsed = parse_pdf(pdf, source_url=source_url)
        if a.pdf and not a.url and parsed.cohort == QUIRKS_COHORT:
            parsed.source_url = DEFAULT_URL
    except ProgrammeAuError as exc:
        parsed = Parsed(problems=[str(exc)], source_url=a.url or "")

    problems = list(parsed.problems)
    warnings = list(parsed.warnings)
    dataset: dict[str, Any] | None = None
    if parsed.programmes:
        dataset = parsed.to_dict()
        chk_problems, chk_warnings = check_dataset(dataset)
        problems.extend(chk_problems)
        warnings.extend(chk_warnings)
        if a.upsync:
            problems.extend(check_upsync(dataset, force=a.force))

    # De-duplicate warnings while preserving order.
    seen: set[str] = set()
    unique_warnings = []
    for w in warnings:
        if w not in seen:
            seen.add(w)
            unique_warnings.append(w)
    if dataset is not None:
        programmes = dataset.get("programmes", [])
        populated = sum(1 for p in programmes if not p.get("flags", {}).get("isTbc"))
        tbc = sum(1 for p in programmes if p.get("flags", {}).get("isTbc"))
        categories = len({p.get("category") for p in programmes})
        print(
            f"[Check] {dataset.get('cohort')}: {len(programmes)} programmes "
            f"({populated} populated, {tbc} TBC), {categories} categories, "
            f"updated {dataset.get('updatedOn')}"
        )
    for w in unique_warnings:
        print(f"WARN: {w}")
    for problem in problems:
        print(f"PROBLEM: {problem}")

    if problems and not a.force:
        print("[Check] FAILED — do not publish")
        sys.exit(1)
    print("[Check] OK — safe to publish" if not problems else "[Check] problems ignored (--force)")

    if dataset is None:
        return
    if a.upsync:
        if a.dry_run:
            print(
                f"[Upsync] would write src/data/api/programme-au/{dataset['cohort']}.json "
                "and update src/data/api/programme-au/cohorts.json (dry run)"
            )
            return
        up_problems = upsync(dataset, dry_run=False, force=a.force)
        if up_problems and not a.force:
            for problem in up_problems:
                print(f"PROBLEM: {problem}")
            print("[Check] FAILED — do not publish")
            sys.exit(1)
        if up_problems:
            for problem in up_problems:
                print(f"WARN: {problem}")
    else:
        out = DATA_DIR / f"07_programme_au_{dataset['cohort']}.json"
        if a.dry_run:
            print(f"[Programme AU] would write {out.relative_to(SCRAPER_DIR)} (dry run)")
            return
        DATA_DIR.mkdir(exist_ok=True)
        out.write_text(json.dumps(dataset, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"[Programme AU] wrote {out.relative_to(SCRAPER_DIR)}")


if __name__ == "__main__":
    main()
