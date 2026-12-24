"""admin_api.py: every address the old admin pages read (no ids needed), called for a new admin on the old (5000) and new
(3000) site; prints the status, and the JSON keys where they differ. Use empty databases on both (see admin_pages.py)."""
import re
import sys
import time
import glob

sys.path.insert(0, __import__("os").path.dirname(__file__))
from admin_pages import session  # noqa: E402
from signed_in import NEW, OLD  # noqa: E402

TEMPLATES = sys.argv[1] if len(sys.argv) > 1 else "/tmp/oldapp/templates/Admin"
urls = set()
for f in glob.glob(TEMPLATES + "/*.html"):
    for u in re.findall(r"""[`'"](/api/[^`'"$?\s{}+]*)[`'"?]""", open(f).read()):
        urls.add(u)
SKIP = ("/api/calls/incoming", "/api/group-calls/incoming", "/api/admin/people/export", "/api/admin/support/export")   # these wait for a call to come in


def shape(v, depth=0):
    if isinstance(v, dict):
        return {k: shape(x, depth + 1) for k, x in sorted(v.items())} if depth < 2 else "{}"
    if isinstance(v, list):
        return [shape(v[0], depth + 1)] if v else []
    return type(v).__name__


stamp = int(time.time())
s = {b: session(b, f"aa{stamp}@example.com", "Wanjiku") for b in (OLD, NEW)}
h = {"X-Requested-With": "XMLHttpRequest"}
bad = 0
for u in sorted(urls):
    if u in SKIP:
        continue
    out = {}
    for b in (OLD, NEW):
        r = s[b].get(b + u, headers={**h, "Origin": b}, allow_redirects=False, timeout=60)
        try:
            out[b] = (r.status_code, shape(r.json()))
        except ValueError:
            out[b] = (r.status_code, r.headers.get("content-type", "")[:30])
    same = out[OLD] == out[NEW]
    bad += not same
    print(("same " if same else "DIFF ") + f"{out[OLD][0]}/{out[NEW][0]} {u}")
    if not same:
        print("   old:", str(out[OLD][1])[:300]); print("   new:", str(out[NEW][1])[:300])
print("addresses that differ:", bad)
