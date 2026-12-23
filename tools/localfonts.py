"""Google Fonts, served from this site: the same font files (from @fontsource), with the same families and weights."""
import hashlib
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FONTS = ROOT / "web" / "public" / "vendor" / "fonts"
FONTSOURCE = ROOT / "web" / "node_modules" / "@fontsource"
FAMILY_PKG = {"Inter": "inter", "Manrope": "manrope", "Poppins": "poppins", "Open Sans": "open-sans",
              "Source Code Pro": "source-code-pro"}


def local_font_css(url: str) -> str:
    """Writes one CSS file with exactly the families and weights in a Google Fonts URL; returns its address."""
    url = url.replace("&amp;", "&")
    name = "g-" + hashlib.sha1(url.encode()).hexdigest()[:10] + ".css"
    css = []
    for fam, weights in re.findall(r"family=([^:&]+):wght@([\d;]+)", url):
        fam = fam.replace("+", " ")
        pkg = FAMILY_PKG[fam]
        (FONTS / pkg).mkdir(parents=True, exist_ok=True)
        for w in weights.split(";"):
            t = (FONTSOURCE / pkg / f"{w}.css").read_text()
            for f in set(re.findall(r"url\(\./files/([^)]+)\)", t)):
                shutil.copy(FONTSOURCE / pkg / "files" / f, FONTS / pkg / f)
            css.append(t.replace("./files/", f"/vendor/fonts/{pkg}/"))
    (FONTS / name).write_text(f"/* Same fonts as {url} , served from this site */\n" + "\n".join(css), encoding="utf-8")
    return f"/vendor/fonts/{name}"
