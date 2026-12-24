"""Smallest check that fails if the timetables item breaks. Run: python3 test_changelog_entry.py"""

from changelog_entry import timetables_item


def text(old: dict, new: dict) -> str:
    item = timetables_item("S", *({"indexes": {"AB1000": i}, "metadata": {}} for i in (old, new)))
    return item["text"]


A = {"day": "MON", "venue": "LT1"}
B = {"day": "MON", "venue": "LT2"}

# Indexes only added or only removed: no class attribute changed.
assert "(1 index added)" in text({"1": [A]}, {"1": [A], "2": [A]})
assert "(1 removed)" in text({"1": [A], "2": [A]}, {"1": [A]})
# A change in a field with no noun falls back to the plain phrase.
assert "with changed classes" in text({"1": [A]}, {"1": [{**A, "other": 1}]})
assert "with a new venue" in text({"1": [A]}, {"1": [B]})
assert "with classes added or removed" in text({"1": [A]}, {"1": [A, B]})
assert "with changed classes" in text({"1": [A], "2": [A]}, {"1": [B], "2": [A, B]})
print("ok")
