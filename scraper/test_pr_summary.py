"""Smallest check that fails if pr_summary.py link scanning breaks. Run: python3 test_pr_summary.py"""

import pr_summary

text = (
    "[a](/mods/BS3355) [b](/mods/BS3356/2025/2) [c](/mods/HC7006/2019/S) "
    "[d](/mods/BS4206) [e](/mods/BS3355extra) [f](/mods/CE1000/2025/T)"
)
assert pr_summary.linked_codes(text) == {"BS3355", "BS3356", "HC7006", "BS4206", "CE1000"}
assert pr_summary.MODULE_RE.findall("[x](/mods/BS3355/2025/2)") == ["BS3355"]
assert pr_summary.MODULE_RE.findall("[x](/mods/BS3355#top)") == ["BS3355"]
assert pr_summary.linked_codes("no links here") == set()
print("ok")
