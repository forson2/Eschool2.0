"""Serves Google Fonts and Font Awesome from local npm copies, so pages render
exactly as they do online even though those hosts are blocked here."""
import re
from pathlib import Path
from urllib.parse import parse_qs, urlparse

NM = Path(__import__("os").environ.get("FONT_ASSETS", "/tmp/assets/node_modules"))
FAMILIES = {
    "Poppins": "poppins", "Inter": "inter", "Manrope": "manrope",
    "Open Sans": "open-sans", "Source Code Pro": "source-code-pro",
}


def _google_css(url: str) -> str:
    q = parse_qs(urlparse(url).query)
    out = []
    for fam in q.get("family", []):
        name, _, spec = fam.partition(":")
        slug = FAMILIES.get(name)
        if not slug:
            continue
        weights = re.findall(r"\d{3}", spec.split("@")[-1]) if spec else ["400"]
        for w in weights:
            # every part of the font with its character range, as Google Fonts serves it (latin, latin-ext, math, ...)
            css = (NM / "@fontsource" / slug / f"{w}.css").read_text()
            for block in re.findall(r"@font-face\s*\{[^}]*\}", css):
                m = re.search(r"url\(\./files/([^)]+?\.woff2)\)", block)
                rng = re.search(r"unicode-range:\s*([^;]+);", block)
                if m and "-normal" in m.group(1):
                    out.append(
                        f"@font-face{{font-family:'{name}';font-style:normal;font-weight:{w};font-display:swap;"
                        f"src:url(https://fontlocal.test/@fontsource/{slug}/files/{m.group(1)}) format('woff2');"
                        + (f"unicode-range:{rng.group(1)};" if rng else "") + "}"
                    )
    return "\n".join(out)


def install(context):
    def handle(route):
        url = route.request.url
        host = urlparse(url).hostname or ""
        if host == "fonts.googleapis.com":
            return route.fulfill(status=200, content_type="text/css", body=_google_css(url),
                                 headers={"Access-Control-Allow-Origin": "*"})
        if host == "fontlocal.test":
            p = NM / urlparse(url).path.lstrip("/")
            return route.fulfill(status=200, path=str(p), content_type="font/woff2",
                                 headers={"Access-Control-Allow-Origin": "*"})
        if host == "cdnjs.cloudflare.com" and "font-awesome" in url:
            m = re.search(r"font-awesome/(\d+\.\d+\.\d+)/(.*)$", urlparse(url).path)
            pkg = {"6.4.0": "fa640", "6.0.0": "fa600"}.get(m.group(1), "fa640")
            p = NM / pkg / m.group(2)
            ctype = "text/css" if p.suffix == ".css" else "font/woff2" if p.suffix == ".woff2" else "font/ttf"
            return route.fulfill(status=200, path=str(p), content_type=ctype,
                                 headers={"Access-Control-Allow-Origin": "*"})
        if host in ("localhost", "127.0.0.1"):
            return route.continue_()
        return route.abort()  # any other outside host

    context.route("**/*", handle)
