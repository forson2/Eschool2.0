"""Ports Learner pages (templates/Learner/<page>.html, built on Learner/body.html) into the website
as the old HTML itself: every <style> and <script> stays where it was, so they run in the same order
and nothing is restyled. Live values become markers, filled by web/src/legacy/shell/fill.ts:

  @@text:NAME@@             a value written into the page (HTML-escaped, like Jinja did)
  @@json:NAME@@             a value given to a script (written like Jinja's |tojson)
  @@if:NAME@@ A @@else:NAME@@ B @@endif:NAME@@   one of two pieces (e.g. photo or initials)
  @@scripts:NAME@@          a <script src> per address in a list (the courses page's course files)

A page the old route renders in several ways (the courses page: courses ready, choose a country, no courses,
coming soon) is written once per case (VARIANTS below); the website picks the case from the route's values.

    python tools/port_learner.py /path/to/old/templates dashboard [other pages...]
"""
import json
import re
import sys
from pathlib import Path

from jinja2 import Environment, FileSystemLoader

sys.path.insert(0, str(Path(__file__).resolve().parent))
from localfonts import local_font_css  # noqa: E402

OLD = Path(sys.argv[1])
PAGES = sys.argv[2:] or ["dashboard"]
OUT = Path(__file__).resolve().parent.parent / "web" / "src" / "legacy" / "shell"
OUT.mkdir(parents=True, exist_ok=True)

INITIALS = "{{ ((me.firstname or '')[:1] ~ (me.lastname or '')[:1]) | upper }}"


def prepare(src: str) -> str:
    """Swap the Jinja expressions that compute things from live values for markers."""
    src = re.sub(r"\{%-\s*if me is not defined\s*-%\}.*?\{%-\s*endif\s*-%\}\n?", "", src, flags=re.S)
    src = src.replace(INITIALS, "@@text:initials@@")
    src = re.sub(r"\{%\s*if me\.avatar_url\s*%\}(.*?)\{%\s*else\s*%\}(.*?)\{%\s*endif\s*%\}",
                 r"@@if:avatar@@\1@@else:avatar@@\2@@endif:avatar@@", src, flags=re.S)
    # the settings page's own picture block (its initials aren't made capitals, as the old page showed them)
    src = src.replace("{{ (firstname or '')[:1] }}{{ (lastname or '')[:1] }}", "@@text:initials_as_typed@@")
    src = re.sub(r"\{%\s*if avatar_url\s*%\}(.*?)\{%\s*else\s*%\}(.*?)\{%\s*endif\s*%\}",
                 r"@@if:avatar@@\1@@else:avatar@@\2@@endif:avatar@@", src, flags=re.S)
    src = src.replace("{{ avatar_url }}", "@@text:avatar_url@@")
    src = src.replace("{{ country_name or 'Learner' }}", "@@text:country_label@@")
    src = re.sub(r"\{\{\s*session\.get\('email',\s*'[^']*'\)\s*\|\s*tojson\s*\}\}", "@@json:email@@", src)
    src = src.replace("{{ session.get('email', '') }}", "@@text:email@@")
    src = re.sub(r"\{\{\s*(session\.get\('user_id'\)|me\.id)\s*\|\s*tojson\s*\}\}", "@@json:user_id@@", src)
    src = src.replace("{{ (session.get('user_id') is not none) | tojson }}", "true")
    src = src.replace("{{ my_course_ids | tojson }}", "@@json:course_ids@@")
    src = src.replace("{{ (firstname or '') | tojson }}", "@@json:firstname@@")
    src = re.sub(r"\{%\s*if quote_text\s*%\}(.*?)\{%\s*else\s*%\}(.*?)\{%\s*endif\s*%\}",
                 r"@@if:quote@@\1@@else:quote@@\2@@endif:quote@@", src, flags=re.S)
    # the courses page (Learner/courses.html)
    src = src.replace("{{ (learner_grade or '') | tojson }}", "@@json:learner_grade@@")
    src = src.replace("{{ course_country_name if course_country != 'OT' else 'your country' }}", "@@text:course_country_label@@")
    src = src.replace("{{ course_country_name }}", "@@text:course_country_name@@")
    src = src.replace('{% for src in course_scripts %}\n<script src="{{ src }}"></script>\n{% endfor %}', "@@scripts:course_scripts@@")
    # the points page (its avatar's initials)
    src = src.replace("{{ ((me.firstname if me is defined else session.get('firstname', '')) or '')[:1] | tojson }}", "@@json:first_initial@@")
    src = src.replace("{{ ((me.lastname if me is defined else session.get('lastname', '')) or '')[:1] | tojson }}", "@@json:last_initial@@")
    # the schedule page: goals a parent set (a card shown only when there are some)
    src = src.replace('{% if has_parent_goals %}{% include "Learner/goals-card.html" %}{% endif %}',
                      '@@if:parent_goals@@{% include "Learner/goals-card.html" %}@@else:parent_goals@@@@endif:parent_goals@@')
    # live classes and strategies: the signed-in person's id
    src = src.replace("{{ session.get('user_id') }}", "@@text:user_id@@")
    src = src.replace("{{ (session.get('user_id') or 0) | tojson }}", "@@json:user_id@@")
    # help & support: the real EP rules
    src = src.replace("{{ (ep_rules or {}) | tojson }}", "@@json:ep_rules@@")
    # teachers and plans: a linked parent, and the site's currency (every learner pays for themselves: independent)
    src = re.sub(r"\{%\s*if has_parent\s*%\}(.*?)\{%\s*endif\s*%\}", r"@@if:has_parent@@\1@@else:has_parent@@@@endif:has_parent@@", src, flags=re.S)
    src = src.replace("{{ CURRENCY }}", "@@text:currency@@")
    return src


# pages with several cases: case -> the values the template tests with {% if %}
VARIANTS = {
    "courses": {
        "ready": {"courses_ready": True, "course_country": "KE", "courses_coming": False},
        "choose": {"courses_ready": False, "course_country": "", "courses_coming": False},
        "none": {"courses_ready": False, "course_country": "NG", "courses_coming": False},
        "coming": {"courses_ready": False, "course_country": "US", "courses_coming": True},
    },
}


class Loader(FileSystemLoader):
    def get_source(self, environment, template):
        source, filename, uptodate = super().get_source(environment, template)
        return prepare(source), filename, uptodate


env = Environment(loader=Loader(str(OLD)), autoescape=True)
CTX = {
    "me": {"id": 0, "firstname": "@@text:firstname@@", "lastname": "@@text:lastname@@",
           "avatar_url": "@@text:avatar_url@@", "country": ""},
    "firstname": "@@text:firstname@@", "lastname": "@@text:lastname@@",
    "quote_text": "@@text:quote_text@@", "quote_author": "@@text:quote_author@@",
    "role": "student", "session": {"user_id": 1, "role": "student"},
    "independent": True,      # _is_self_payer(): true for every signed-in learner
}


LOCAL = [  # the same files, served from this site instead of the CDNs (nothing else changes)
    ("https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css", "/vendor/fontawesome-6.4.0/css/all.min.css"),
    (re.compile(r"https://fonts\.googleapis\.com/css2\?family=Poppins:wght@300;400;500;600;700&(amp;)?family=Open\+Sans:wght@300;400;500&(amp;)?display=swap"),
     "/vendor/fonts/learner.css"),
    # PDF.js 3.11.174 (the resources page): the same file from npm, so the page's integrity hash still matches
    ("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", "/vendor/pdfjs-3.11.174/pdf.min.js"),
    ("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js", "/vendor/pdfjs-3.11.174/pdf.worker.min.js"),
]


def split(html: str) -> dict:
    for old, new in LOCAL:
        html = old.sub(new, html) if hasattr(old, "sub") else html.replace(old, new)
    html = re.sub(r'https://fonts\.googleapis\.com/css2\?[^"\']+', lambda m: local_font_css(m.group(0)), html)
    html = re.sub(r"\n\s*<link rel=\"preconnect\" href=\"https://fonts\.g[^>]*>", "", html)
    if "googleapis" in html or "cdnjs" in html:
        raise SystemExit("a CDN link is left: " + re.search(r".{80}(googleapis|cdnjs).{80}", html).group(0))
    m = re.search(r"^(.*?<body[^>]*>)(.*)(</body>.*)$", html, re.S)
    return {"before": m.group(1), "body": m.group(2), "after": m.group(3)}


def build(page: str, extra: dict) -> tuple[dict, list]:
    html = env.get_template(f"Learner/{page}.html").render(**CTX, **extra)
    left = re.findall(r"\{\{.*?\}\}|\{%.*?%\}", html)
    if left:
        raise SystemExit(f"{page}: Jinja left over: {left[:5]}")
    return split(html), sorted(set(re.findall(r"@@(?:text|json|if|scripts):(\w+)@@", html)))


for page in PAGES:
    name = "".join(w.capitalize() for w in re.split(r"[-_]", page))
    head = f"// Generated by tools/port_learner.py from templates/Learner/{page}.html (+ body.html). DO NOT EDIT BY HAND.\n"
    if page in VARIANTS:
        out, markers = {}, set()
        for case, extra in VARIANTS[page].items():
            parts, m = build(page, extra)
            out[case] = {"BEFORE": parts["before"], "BODY": parts["body"], "AFTER": parts["after"]}
            markers |= set(m)
        (OUT / f"{name}.ts").write_text(
            head + f"// The old page's HTML for each case it can be in, unchanged; markers ({', '.join(sorted(markers))}) are filled by fill.ts.\n"
            f"export const VARIANTS: Record<string, {{ BEFORE: string; BODY: string; AFTER: string }}> = "
            f"{json.dumps(out, ensure_ascii=False, indent=0)};\n", encoding="utf-8")
        print(f"{page}: cases {list(out)}, markers {sorted(markers)}")
        continue
    parts, markers = build(page, {})
    (OUT / f"{name}.ts").write_text(
        head + f"// The old page's HTML, unchanged; markers ({', '.join(markers)}) are filled by fill.ts.\n"
        f"export const BEFORE = {json.dumps(parts['before'], ensure_ascii=False)};\n"
        f"export const BODY = {json.dumps(parts['body'], ensure_ascii=False)};\n"
        f"export const AFTER = {json.dumps(parts['after'], ensure_ascii=False)};\n",
        encoding="utf-8")
    print(f"{page}: markers {markers}")
