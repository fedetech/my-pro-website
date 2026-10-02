# my-pro-website

Personal consulting site for **Federico Rodriguez**, fractional cloud architect and AI advisor (former Google Cloud Sr. Cloud Architect, Cloud AI & Infrastructure Modernization).

## Structure

| Path | What it is |
| --- | --- |
| `src/page.html` | Source of truth. Edit this file. |
| `build.py` | Wraps the source into a full HTML document. |
| `index.html` | Generated, ready-to-host site. Don't edit by hand. |

## Updating the site

1. Edit `src/page.html`.
2. Run `python3 build.py` to regenerate `index.html`.
3. Commit both files.

## Hosting

`index.html` is a single self-contained page (fonts load from Google Fonts), so it works on any static host. To use GitHub Pages: **Settings → Pages → Deploy from a branch → `main` / root**.
