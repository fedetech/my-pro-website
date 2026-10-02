#!/usr/bin/env python3
"""Build index.html from src/page.html.

src/page.html is the source of truth. It is written as a page fragment
(title, styles, then body content) so it can also be published as a
Claude artifact. This script wraps it in a full HTML document so the site
can be hosted anywhere, such as GitHub Pages.

Usage: python3 build.py
"""
from pathlib import Path

ROOT = Path(__file__).parent
SRC = ROOT / "src" / "page.html"
OUT = ROOT / "index.html"

DESCRIPTION = (
    "Federico Rodriguez — fractional cloud architect and AI advisor. "
    "Former Google Cloud Sr. Cloud Architect helping startups cut cloud spend, "
    "harden security, scale data platforms, and ship AI agents."
)


def main() -> None:
    src = SRC.read_text(encoding="utf-8")
    marker = "</style>"
    split = src.index(marker) + len(marker)
    head_part, body_part = src[:split], src[split:]

    html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="{DESCRIPTION}">
<meta property="og:title" content="Federico Rodriguez — Cloud &amp; AI Architecture Advisory">
<meta property="og:description" content="{DESCRIPTION}">
<meta property="og:type" content="website">
<style>html{{scroll-behavior:smooth}}body{{margin:0}}img{{max-width:100%}}[hidden]{{display:none!important}}</style>
{head_part.strip()}
</head>
<body>
{body_part.strip()}
</body>
</html>
"""
    OUT.write_text(html, encoding="utf-8")
    print(f"Built {OUT.relative_to(ROOT)} from {SRC.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
