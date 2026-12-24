"""Copies old templates that the backend renders for real (with Jinja, like the old app did), into
backend/app/legacy/templates/<folder>/. Only CDN addresses change: the same files, served from this site
(Font Awesome 6.4.0, the Google fonts, PDF.js), exactly as tools/port_learner.py does for the learner pages.

    python tools/copy_templates.py <old templates folder> Parent [Teacher ...]
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from localfonts import local_font_css  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "backend" / "app" / "legacy" / "templates"
LOCAL = [
    ("https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css", "/vendor/fontawesome-6.4.0/css/all.min.css"),
    ("https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/css/all.min.css", "/vendor/fontawesome-6.0.0/css/all.min.css"),
    ("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", "/vendor/pdfjs-3.11.174/pdf.min.js"),
    ("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js", "/vendor/pdfjs-3.11.174/pdf.worker.min.js"),
]


def localise(html: str) -> str:
    for old, new in LOCAL:
        html = html.replace(old, new)
    html = re.sub(r'https://fonts\.googleapis\.com/css2\?[^"\']+', lambda m: local_font_css(m.group(0)), html)
    html = re.sub(r"\n\s*<link rel=\"preconnect\" href=\"https://fonts\.g[^>]*>", "", html)
    left = re.search(r".{0,60}(googleapis|cdnjs|jsdelivr|unpkg).{0,60}", html)
    if left:
        raise SystemExit("a CDN link is left: " + left.group(0))
    return html


if __name__ == "__main__":
    src = Path(sys.argv[1])
    for folder in sys.argv[2:]:
        if folder.endswith(".html"):  # one page, e.g. Learner/profile.html (with the layout it is built on)
            (OUT / folder).parent.mkdir(parents=True, exist_ok=True)
            (OUT / folder).write_text(localise((src / folder).read_text(encoding="utf-8")), encoding="utf-8")
            continue
        (OUT / folder).mkdir(parents=True, exist_ok=True)
        for f in sorted((src / folder).glob("*.html")):
            (OUT / folder / f.name).write_text(localise(f.read_text(encoding="utf-8")), encoding="utf-8")
            print("copied", f"{folder}/{f.name}")
