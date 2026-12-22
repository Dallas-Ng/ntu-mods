"""Tests for scraper/programme_au.py and the generated AY2026-27 dataset."""

from __future__ import annotations

import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

SCRAPER_DIR = Path(__file__).resolve().parents[1]
ROOT = SCRAPER_DIR.parent
API_DIR = ROOT / "src" / "data" / "api" / "programme-au"
DATASET_PATH = API_DIR / "2026-2027.json"
COHORTS_PATH = API_DIR / "cohorts.json"
sys.path.insert(0, str(SCRAPER_DIR))
import programme_au as pa  # noqa: E402


def load_dataset() -> dict:
    return json.loads(DATASET_PATH.read_text(encoding="utf-8"))


def make_dataset(cohort: str, updated_on: str, count: int = 100) -> dict:
    programmes = []
    for i in range(count):
        programmes.append({
            "id": f"single-major/p-{i}",
            "name": f"P{i}",
            "category": "single-major",
            "categoryLabel": pa.CATEGORY_LABELS["single-major"],
            "durationYears": 1,
            "flags": {},
            "years": [{"year": 1, "core": {"au": 100}, "total": {"au": 100}}],
            "totals": {"core": {"au": 100}, "total": {"au": 100}},
            "page": 1,
        })
    return {
        "cohort": cohort,
        "academicYear": "AY" + cohort[:4] + "-" + cohort[-2:],
        "label": "AY" + cohort[:4] + "-" + cohort[-2:],
        "updatedOn": updated_on,
        "sourceUrl": "https://example.test/programme-au.pdf",
        "footnotes": ["@ x", "* x", "^ x", "[] x"],
        "programmes": programmes,
    }


def cohort_meta_file(cohort: str, updated_on: str, count: int = 100) -> dict:
    return {
        "cohort": cohort,
        "academicYear": "AY" + cohort[:4] + "-" + cohort[-2:],
        "label": "AY" + cohort[:4] + "-" + cohort[-2:],
        "updatedOn": updated_on,
        "sourceUrl": "https://example.test/programme-au.pdf",
        "programmeCount": count,
        "tbcCount": 0,
    }


class CellParsingTests(unittest.TestCase):
    def test_composite_cells(self):
        self.assertEqual(pa.parse_au_cell("24"), {"au": 24})
        self.assertEqual(pa.parse_au_cell("24/25*"), {"au": 24, "noPhysicsAu": 25})
        self.assertEqual(pa.parse_au_cell("24 [3]"), {"au": 24, "overlapAu": 3})
        self.assertEqual(
            pa.parse_au_cell("85/86* [6]"),
            {"au": 85, "noPhysicsAu": 86, "overlapAu": 6},
        )
        self.assertEqual(pa.parse_au_cell("136/137*[12]"), {"au": 136, "noPhysicsAu": 137, "overlapAu": 12})
        self.assertEqual(pa.parse_au_cell("[3]"), {"au": 0, "overlapAu": 3})

    def test_invalid_cell_is_rejected(self):
        for bad in ("", "TBC", "24/", "abc", "24/xx*"):
            with self.subTest(bad=bad):
                with self.assertRaises(pa.ProgrammeAuError):
                    pa.parse_au_cell(bad)

    def test_clean_name_and_superscript_flags(self):
        name, flags = pa.clean_name("Bioengineering (PI@)^")
        self.assertEqual(name, "Bioengineering (PI)")
        self.assertTrue(flags["hasPi"])
        self.assertFalse(flags["hasPa"])
        self.assertTrue(flags["hasOverlap"])

        name, flags = pa.clean_name("· Finance^")
        self.assertEqual(name, "Finance")
        self.assertEqual([k for k, v in flags.items() if v and not k.startswith("_")], ["hasOverlap"])

        name, flags = pa.clean_name("Civil Engineering (PA@)")
        self.assertEqual(name, "Civil Engineering (PA)")
        self.assertTrue(flags["hasPa"])
        self.assertFalse(flags["hasPi"])

        name, flags = pa.clean_name("Biological Sciences (WSDeg - Specialisation in Laboratory Medicine)")
        self.assertTrue(flags["isWSDeg"])
        name, flags = pa.clean_name("Bioengineering (PI@) (Accelerated)")
        self.assertTrue(flags["isAccelerated"])

    def test_slugify(self):
        self.assertEqual(pa.slugify("3-Year Business Finance"), "3-year-business-finance")
        self.assertEqual(pa.slugify("Chemistry & Biological Chemistry"), "chemistry-and-biological-chemistry")


class DatasetValidationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = load_dataset()
        cls.cohorts = json.loads(COHORTS_PATH.read_text(encoding="utf-8"))

    def test_metadata_footnotes_and_cohorts_index(self):
        data = self.data
        self.assertEqual(data["cohort"], "2026-2027")
        self.assertEqual(data["updatedOn"], "2026-07-22")
        self.assertEqual(len(data["footnotes"]), 4)
        joined = " ".join(data["footnotes"])
        for marker in ("@", "*", "^", "[]"):
            self.assertIn(marker, joined)
        self.assertIn("PI - Professional Internship", joined)
        self.assertIn("PH1012", joined)
        self.assertIn("could be used to fulfil two requirements concurrently", joined)
        self.assertIn("Core/Major PE requirement", joined)

        self.assertIsInstance(self.cohorts, list)
        self.assertTrue(self.cohorts)
        meta = self.cohorts[0]
        self.assertEqual(meta["cohort"], "2026-2027")
        self.assertEqual(meta["updatedOn"], "2026-07-22")
        self.assertEqual(meta["programmeCount"], len(data["programmes"]))
        self.assertEqual(
            meta["tbcCount"],
            sum(1 for p in data["programmes"] if p["flags"].get("isTbc")),
        )

    def test_generated_dataset_passes_check(self):
        problems, warnings = pa.check_dataset(self.data)
        self.assertEqual(problems, [])
        self.assertTrue(any("PDF typo" in w for w in warnings))

    def test_all_nine_categories_and_populated_count(self):
        programmes = self.data["programmes"]
        categories = {p["category"] for p in programmes}
        self.assertEqual(categories, set(pa.CATEGORY_ORDER))
        populated = [p for p in programmes if not p["flags"].get("isTbc")]
        self.assertGreaterEqual(len(populated), 400)
        for category in pa.CATEGORY_ORDER:
            self.assertTrue(any(p["category"] == category and not p["flags"].get("isTbc") for p in programmes))

    def test_ids_are_unique_and_group_prefix_distinguishes_business_years(self):
        ids = [p["id"] for p in self.data["programmes"]]
        self.assertEqual(len(ids), len(set(ids)))
        three = next(p for p in self.data["programmes"] if p["id"] == "single-major/3-year-business-finance")
        four = next(p for p in self.data["programmes"] if p["id"] == "single-major/4-year-business-finance")
        self.assertEqual(three["group"], "3-Year Business")
        self.assertEqual(four["group"], "4-Year Business")
        self.assertNotEqual(three["id"], four["id"])

    def test_composite_cells_and_flags_in_dataset(self):
        entry = next(
            p for p in self.data["programmes"]
            if p["page"] == 8
            and p["name"] == "Aerospace Engineering with Second Major in Data Analytics (PI)"
        )
        self.assertTrue(entry["flags"]["hasPhysicsOption"])
        self.assertTrue(entry["flags"]["hasOverlap"])
        self.assertTrue(entry["flags"]["hasPi"])
        self.assertEqual(entry["years"][0]["core"], {"au": 24, "noPhysicsAu": 25, "overlapAu": 3})
        self.assertEqual(
            entry["years"][0]["total"],
            {"au": 36, "noPhysicsAu": 37, "overlapAu": 3},
        )
        self.assertEqual(entry["totals"]["core"], {"au": 85, "noPhysicsAu": 86, "overlapAu": 6})
        self.assertEqual(entry["totals"]["total"], {"au": 142, "noPhysicsAu": 143, "overlapAu": 6})

    def test_names_are_clean_and_tbc_placeholders(self):
        for p in self.data["programmes"]:
            self.assertFalse(any(ch in p["name"] for ch in "@^_·•*[]"), p["name"])
            self.assertEqual(p["name"], p["name"].strip())
            self.assertNotIn("  ", p["name"])
        tbc = [p for p in self.data["programmes"] if p["flags"].get("isTbc")]
        self.assertGreaterEqual(len(tbc), 1)
        self.assertEqual({p["category"] for p in tbc}, {"ngl"})
        self.assertTrue(all(63 <= p["page"] <= 66 for p in tbc))
        for p in tbc:
            self.assertEqual(p["years"], [])
            self.assertEqual(p["totals"], {"total": {"au": 0}})
            self.assertEqual(p["flags"], {"isTbc": True})
            self.assertTrue(p["id"].startswith("ngl/"))
            self.assertNotIn("to be confirmed", p.get("group", "").lower())

    def test_us_t_isp_and_ngl_columns_are_parsed(self):
        taisp = [p for p in self.data["programmes"] if p["category"] == "taisp"]
        self.assertEqual(len(taisp), 3)
        self.assertTrue(any("taispCore" in p["totals"] for p in taisp))
        self.assertTrue(any("taispMpe" in p["totals"] for p in taisp))

        usp = [p for p in self.data["programmes"] if p["category"] == "usp"]
        self.assertTrue(any("uspCore" in p["totals"] for p in usp))
        self.assertTrue(any("uspPe" in p["totals"] for p in usp))
        self.assertTrue(any(p.get("subCategory") == "Double Major-USP Programme" for p in usp))
        self.assertTrue(any(p.get("subCategory") == "Second Major-USP Programme" for p in usp))
        self.assertTrue(any(p.get("subCategory") == "Double Degree-USP Programme" for p in usp))

        ngl = [p for p in self.data["programmes"] if p["category"] == "ngl" and not p["flags"].get("isTbc")]
        self.assertTrue(any("nglCore" in p["totals"] for p in ngl))


class CheckGateDeadstopTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = load_dataset()

    def test_duplicate_id_rejected(self):
        data = copy.deepcopy(self.base)
        data["programmes"][1]["id"] = data["programmes"][0]["id"]
        problems, _ = pa.check_dataset(data)
        self.assertTrue(any("duplicate id" in p for p in problems))

    def test_bad_row_sum_rejected(self):
        data = copy.deepcopy(self.base)
        entry = next(
            p for p in data["programmes"]
            if p["category"] == "single-major" and p["name"].startswith("Accountancy (Group A)")
        )
        entry["years"][0]["total"]["au"] += 1
        problems, _ = pa.check_dataset(data)
        self.assertTrue(any("row sum" in p for p in problems))

    def test_bad_column_sum_rejected(self):
        data = copy.deepcopy(self.base)
        entry = next(
            p for p in data["programmes"]
            if p["category"] == "single-major" and p["name"].startswith("Accountancy (Group A)")
        )
        entry["years"][0]["core"]["au"] += 1
        problems, _ = pa.check_dataset(data)
        self.assertTrue(any("column core.au" in p for p in problems))

    def test_total_au_out_of_range_rejected(self):
        data = copy.deepcopy(self.base)
        entry = next(p for p in data["programmes"] if not p["flags"].get("isTbc"))
        entry["totals"]["total"]["au"] = 50
        problems, _ = pa.check_dataset(data)
        self.assertTrue(any("out of range" in p for p in problems))

    def test_missing_category_and_too_few_programmes_rejected(self):
        data = copy.deepcopy(self.base)
        data["programmes"] = [
            p for p in data["programmes"] if p["category"] != "taisp"
        ][:300]
        problems, _ = pa.check_dataset(data)
        self.assertTrue(any("category missing: taisp" in p for p in problems))
        self.assertTrue(any("populated programme count" in p for p in problems))


class UpsyncHistoricalTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmpdir.cleanup)
        self.orig_api_dir = pa.API_DIR
        self.orig_cohorts = pa.COHORTS_FILE
        pa.API_DIR = Path(self.tmpdir.name) / "programme-au"
        pa.COHORTS_FILE = pa.API_DIR / "cohorts.json"
        pa.API_DIR.mkdir(parents=True)
        self.addCleanup(self._restore)

    def _restore(self):
        pa.API_DIR = self.orig_api_dir
        pa.COHORTS_FILE = self.orig_cohorts

    def _seed_existing(self, metas: list[dict], files: dict[str, dict]):
        pa.COHORTS_FILE.write_text(json.dumps(metas, indent=2) + "\n", encoding="utf-8")
        for cohort, data in files.items():
            (pa.API_DIR / f"{cohort}.json").write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")

    def test_upsync_preserves_historical_cohorts_sorted_newest_first(self):
        old_meta_1 = cohort_meta_file("2024-2025", "2024-07-22")
        old_meta_2 = cohort_meta_file("2025-2026", "2025-07-22")
        old_file_1 = make_dataset("2024-2025", "2024-07-22")
        old_file_2 = make_dataset("2025-2026", "2025-07-22")
        self._seed_existing([old_meta_2, old_meta_1], {"2024-2025": old_file_1, "2025-2026": old_file_2})

        new_data = make_dataset("2026-2027", "2026-07-22")
        problems = pa.upsync(new_data, dry_run=False, force=False)
        self.assertEqual(problems, [])

        cohorts = json.loads(pa.COHORTS_FILE.read_text(encoding="utf-8"))
        self.assertEqual([c["cohort"] for c in cohorts], ["2026-2027", "2025-2026", "2024-2025"])
        self.assertEqual(cohorts[1], old_meta_2)
        self.assertEqual(cohorts[2], old_meta_1)
        self.assertEqual(json.loads((pa.API_DIR / "2025-2026.json").read_text()), old_file_2)
        self.assertEqual(json.loads((pa.API_DIR / "2024-2025.json").read_text()), old_file_1)
        self.assertEqual(json.loads((pa.API_DIR / "2026-2027.json").read_text()), new_data)

    def test_upsync_refuses_count_drop_over_15_percent_unless_forced(self):
        old_meta = cohort_meta_file("2025-2026", "2025-07-22", count=100)
        old_file = make_dataset("2025-2026", "2025-07-22", count=100)
        self._seed_existing([old_meta], {"2025-2026": old_file})
        before = pa.COHORTS_FILE.read_text()
        smaller = make_dataset("2026-2027", "2026-07-22", count=80)
        problems = pa.check_upsync(smaller)
        self.assertTrue(any("dropped >15%" in p for p in problems))
        returned = pa.upsync(smaller, dry_run=False, force=False)
        self.assertTrue(returned)
        self.assertFalse((pa.API_DIR / "2026-2027.json").exists())
        self.assertEqual(pa.COHORTS_FILE.read_text(), before)

        forced = pa.upsync(smaller, dry_run=False, force=True)
        self.assertTrue(forced)  # problems are still reported, but forced write succeeds
        self.assertTrue((pa.API_DIR / "2026-2027.json").exists())

    def test_upsync_refuses_older_updated_on_unless_forced(self):
        old_meta = cohort_meta_file("2026-2027", "2026-08-01", count=100)
        old_file = make_dataset("2026-2027", "2026-08-01", count=100)
        self._seed_existing([old_meta], {"2026-2027": old_file})
        older = make_dataset("2026-2027", "2026-07-22", count=100)
        problems = pa.check_upsync(older)
        self.assertTrue(any("older updatedOn" in p for p in problems))
        returned = pa.upsync(older, dry_run=False, force=False)
        self.assertTrue(returned)
        self.assertEqual(json.loads((pa.API_DIR / "2026-2027.json").read_text())["updatedOn"], "2026-08-01")

        pa.upsync(older, dry_run=False, force=True)
        self.assertEqual(json.loads((pa.API_DIR / "2026-2027.json").read_text())["updatedOn"], "2026-07-22")

    def test_upsync_refuses_drop_vs_same_cohort_existing_file(self):
        old_meta = cohort_meta_file("2026-2027", "2026-07-22", count=100)
        old_file = make_dataset("2026-2027", "2026-07-22", count=100)
        self._seed_existing([old_meta], {"2026-2027": old_file})
        smaller = make_dataset("2026-2027", "2026-08-01", count=50)
        problems = pa.check_upsync(smaller)
        self.assertTrue(any("existing 2026-2027" in p for p in problems))

    def test_upsync_refuses_when_populated_programmes_become_tbc(self):
        old_meta = cohort_meta_file("2026-2027", "2026-07-22", count=300)
        old_file = make_dataset("2026-2027", "2026-07-22", count=300)
        self._seed_existing([old_meta], {"2026-2027": old_file})

        degraded = make_dataset("2026-2027", "2026-08-01", count=300)
        for p in degraded["programmes"][:200]:
            p["flags"] = {"isTbc": True}
            p["years"] = []
            p["totals"] = {"total": {"au": 0}}

        problems = pa.check_upsync(degraded)
        self.assertTrue(any("populated programme count dropped >15%" in p for p in problems))
        returned = pa.upsync(degraded, dry_run=False, force=False)
        self.assertTrue(returned)
        self.assertEqual(
            json.loads((pa.API_DIR / "2026-2027.json").read_text())["updatedOn"],
            "2026-07-22",
        )

    def test_quirks_are_scoped_to_2026_2027(self):
        data = copy.deepcopy(load_dataset())
        data["cohort"] = "2027-2028"
        problems, warnings = pa.check_dataset(data)
        self.assertTrue(problems)
        self.assertFalse(any("PDF typo" in w for w in warnings))

    def test_dry_run_writes_nothing(self):
        data = make_dataset("2026-2027", "2026-07-22")
        problems = pa.upsync(data, dry_run=True, force=False)
        self.assertEqual(problems, [])
        self.assertFalse((pa.API_DIR / "2026-2027.json").exists())
        self.assertFalse(pa.COHORTS_FILE.exists())


if __name__ == "__main__":
    unittest.main()
