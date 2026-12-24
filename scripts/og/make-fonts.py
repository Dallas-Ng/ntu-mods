#!/usr/bin/env python3
"""Make the TTFs the social cards are drawn with. Run by hand; output is committed.

    python3 scripts/og/make-fonts.py

Satori reads neither woff2 nor variable fonts, so this pins each source to the
weights the cards use. Inter is the site's own, and the Worker fetches it from
public/. JetBrains Mono (code) and Source Serif 4 (Claude's replies) are only for
cards drawn by the build, so they stay out of public/. So is Noto Sans KR, which
holds only the two letters Inter lacks on the language article's thumbnail.
Setup: pip install -r scripts/fonts/requirements.txt
"""

from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "scripts/fonts/source"
PUBLIC = ROOT / "public/og/fonts"
BUILD = ROOT / "scripts/og/fonts"

FONTS = [
    ("Inter-latin-wght.woff2", {"wght": 500}, PUBLIC / "inter-500.ttf"),
    ("Inter-latin-wght.woff2", {"wght": 700}, PUBLIC / "inter-700.ttf"),
    ("JetBrainsMono-latin-wght.woff2", {"wght": 500}, BUILD / "mono-500.ttf"),
    (
        "SourceSerif4-latin.woff2",
        {"wght": 400, "opsz": 24},
        BUILD / "serif-400.ttf",
    ),
    ("NotoSansKR-thumb-wght.woff2", {"wght": 700}, BUILD / "letters-700.ttf"),
]

for source, axes, out in FONTS:
    out.parent.mkdir(exist_ok=True)
    variable = TTFont(SOURCE / source, recalcTimestamp=False)
    font = instancer.instantiateVariableFont(variable, axes)
    font.flavor = None
    font.save(out)
