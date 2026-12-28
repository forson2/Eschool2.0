import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ROLE_HOME, type Role } from "@eschool/shared";

import { apiFetch } from "@/lib/session";

type Shell = {
  user_id: number; firstname: string; lastname: string; email: string; role: Role; avatar_url: string | null;
  country_name: string; course_ids: string[] | null; quote_text: string; quote_author: string;
};

/** The page script and its fonts change together; bump this when either changes. */
const V = 10;
/** Pages drawn from the newer website designs, with the design's own styles. */
const DESIGN_CSS: Record<string, string> = { dashboard: "learner-web.css", courses: "learner-web.css", progres: "learner-web.css", goals: "learner-web.css", leaderboard: "learner-web.css", points: "learner-web.css", achievements: "learner-web.css", "teacher-dashboard": "teacher-web.css", "teacher-requests": "teacher-web.css", "admin-dashboard": "admin-web.css", "admin-users": "admin-web.css", "admin-payments": "admin-web.css", admin_support: "admin-web.css" };

/**
 * A learner, teacher or admin page drawn from the learner design's website row (kit-src, bundled to /legacy/kit/learner-web.js): the
 * server checks who is signed in and hands the page its starting data; the browser draws the design and fills it
 * from the same API as the app. The old app's extras for signed-in pages (calls, time zone) are added as before.
 */
export async function kitPage(page: string, path: string, title: string, role: Role = "student", fallback?: () => Promise<Response>): Promise<Response> {
  const css = DESIGN_CSS[page] ?? "learner-web.css";
  const shellRes = await apiFetch("/learner-shell");
  // signed out, or someone this page isn't drawn for: the old page answers when there is one
  if ((shellRes.status === 401 || shellRes.status === 403) && fallback) return fallback();
  if (shellRes.status === 401 || shellRes.status === 403) redirect("/session-ended");
  if (!shellRes.ok) throw new Error(`API answered ${shellRes.status}`);
  const s: Shell = await shellRes.json();
  if (s.role !== role && fallback) return fallback();
  if (s.role !== role) redirect(ROLE_HOME[s.role]);

  // the page's starting data, safe inside a <script> (no "</script>" can close it early)
  const boot = JSON.stringify(s).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title} · Eschool</title>
<link rel="stylesheet" href="/vendor/fontawesome-6.4.0/css/all.min.css">${css ? `\n<link rel="preload" href="/legacy/kit/fonts/Figtree.woff2" as="font" type="font/woff2" crossorigin>\n<link rel="stylesheet" href="/legacy/kit/${css}?v=${V}">` : ""}
<style>
@font-face{font-family:Gabarito;src:url(/legacy/kit/fonts/Gabarito_500Medium.ttf) format("truetype");font-weight:500;font-display:swap}
@font-face{font-family:Gabarito;src:url(/legacy/kit/fonts/Gabarito_600SemiBold.ttf) format("truetype");font-weight:600;font-display:swap}
@font-face{font-family:Gabarito;src:url(/legacy/kit/fonts/Gabarito_700Bold.ttf) format("truetype");font-weight:700 900;font-display:swap}
@font-face{font-family:"Open Sans";src:url(/legacy/kit/fonts/OpenSans_400Regular.ttf) format("truetype");font-weight:400;font-display:swap}
@font-face{font-family:"Open Sans";src:url(/legacy/kit/fonts/OpenSans_600SemiBold.ttf) format("truetype");font-weight:600;font-display:swap}
@font-face{font-family:"Open Sans";src:url(/legacy/kit/fonts/OpenSans_700Bold.ttf) format("truetype");font-weight:700 800;font-display:swap}
body{margin:0;background:${css ? "#F7F8FB" : "#F1F4FC"}}
a{color:#3451D9}a:hover{color:#14193B}
a,button{transition:transform .15s ease-out}
a:active,button:active{transform:scale(.97)}
:focus-visible{outline:3px solid #4361EE;outline-offset:2px}
.kw-nav:hover{background:#EDF0F9 !important}
.kw-nav[aria-current="page"]:hover{background:#E4EAFD !important}
.kw-tile:hover,.kw-card:hover{box-shadow:inset 0 0 0 1.5px #4361EE}
.kw-day:hover{background:#EDF0F9 !important}
.kw-row:hover{background:#F1F4FC}
button:disabled{opacity:.6;cursor:default}
@media (prefers-reduced-motion:reduce){a,button{transition:none}a:active,button:active{transform:none}}
</style>
<script>window.__ES = ${boot};</script>
</head>
<body>
<div id="kwRoot" data-page="${page}"></div>
<noscript><p style="padding:24px;font-family:sans-serif">Eschool needs JavaScript turned on.</p></noscript>
<script src="/legacy/kit/learner-web.js?v=${V}" defer></script>
<script src="/eschool-calls.js?v=3" defer></script>
</body>
</html>`;
  const sticky = (await cookies()).get("es_sticky");
  const done = await apiFetch(`/page-extras?path=${encodeURIComponent(path)}`, {
    method: "POST", body: html,
    headers: { "Content-Type": "text/html; charset=utf-8", ...(sticky ? { Cookie: `es_sticky=${sticky.value}` } : {}) },
  });
  if (!done.ok) throw new Error(`API answered ${done.status}`);
  return new Response(await done.text(), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
