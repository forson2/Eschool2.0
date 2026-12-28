// The learner Dashboard on the website, drawn as the learner design's "Dashboard (website)" screen
// (Web-Dashboard.dc.html): its menu, top bar, cards and pop-ups, with its own styles (learner-web.css) and icons
// (dicons.ts). Everything on it comes from the same data as the app.
import { getCourses, stateFrom, type CourseSummary, type Enrollment } from "@/lib/courses";
import { grades as gradesOf, overview, shortCourseName, PASS_MARK } from "@/lib/progress";
import { nairobiDateKey, timeGreeting } from "@/lib/learner";
import { loadSchedule, type Goal, type Schedule } from "@/lib/schedule";

import { api, type Shell } from "./api";
import { DI } from "./dicons";
import { esc } from "./ui";

type Items = Record<string, string | null>;
type Person = { id: number; name: string; initials: string; avatar_url: string | null; state: string; request_id: number | null; role: string };
type Act = { type?: string; action?: string; event?: string; courseName?: string; extra?: string; message?: string; timestamp?: unknown };
type Notif = { id: number; title: string; message: string; read: boolean; time: string; color?: string; link?: string | null };
type Step = { key: string; title: string; done: boolean; url: string; ep: number };
type Starter = { all_done: boolean; done: number; steps: Step[] };
type PGoal = Goal & { set_by?: { name: string; you: boolean }; reward?: string; rewarded_at?: string | null };
type Note = { id: number; body: string; context_key: string; context_label: string; context_url: string; pinned: boolean; updated_at: string };
type Board = { me?: { rank: number; pos: number; ep: number; ep_to_next_rank?: number; level: number; ranked?: boolean } | null; me_hidden?: boolean; entries: { rank: number; name: string; ep: number; is_me: boolean }[] };
type Points = { balance: number; level: number; week_ep: number; plan?: { name?: string; label?: string; tier?: string } | null };
type Week = { ep: number; goal: number | null };
type Conv = { unread: number };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["M", "T", "W", "T", "F", "S", "S"];
const ICON = (k: string) => DI[k] ?? "";
const plural = (n: number, w: string) => `${n} ${n === 1 ? w : `${w}s`}`;
const COUNTRY_MATCH: [RegExp, string][] = [[/math/i, "maths"], [/kiswahili/i, "kiswahili"], [/english/i, "english"], [/chem/i, "chemistry"], [/phys/i, "physics"]];
const FIG: Record<string, string> = { maths: "f0", kiswahili: "f1", english: "f2", chemistry: "f3", physics: "f4" };
const subjectKey = (name: string) => COUNTRY_MATCH.find(([r]) => r.test(name))?.[1] ?? "";
/** The course's icon: the design's own for its five subjects, else the course's Font Awesome icon. */
export function courseIcon(c: CourseSummary, big = false) {
  const k = subjectKey(c.name);
  const svg = big ? ICON(FIG[k] ?? "") : ICON(k);
  if (svg) return big ? svg.replace(/stroke="#[0-9A-F]{6}"/gi, 'stroke="#FFFFFF"').replace('stroke="currentColor"', 'stroke="#FFFFFF"') : svg;
  return `<i class="${esc(c.icon_style || "fas")} ${esc(c.icon || "fa-book")}" aria-hidden="true"></i>`;
}
/** The course colour, darkened until white text on it reads well (4.5:1), for the big banner. */
export function deep(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return "#3450D6";
  let [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  const lum = () => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  for (let i = 0; i < 20 && 1.05 / (lum() + 0.05) < 4.6; i++) { r = Math.round(r * 0.9); g = Math.round(g * 0.9); b = Math.round(b * 0.9); }
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}
const SHORT: Record<string, string> = { Mathematics: "Maths", Chemistry: "Chem", Geography: "Geog", Agriculture: "Agric", "Business Studies": "Business", "Computer Science": "Computing", "Computer Studies": "Computing", "Community Service Learning (CSL)": "CSL", "Christian Religious Education": "CRE", "Creative Arts and Sports": "Arts" };
export const colName = (n: string) => { const s = shortCourseName(n); return SHORT[s] ?? (s.length > 9 ? s.split(" ")[0] : s); };
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();

// ------------------------------------------------------------------ the old dashboard's activity wording (as the app)
function actKind(a: Act): string | null {
  const raw = String(a.type || a.action || a.event || "").replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase().replace(/[_\s]+/g, "-");
  const has = (...w: string[]) => w.some((x) => raw.includes(x));
  if (has("event")) return has("add", "creat", "schedul") ? "event-added" : has("incomplete", "miss") ? "event-incomplete" : has("complet", "done", "finish") ? "event-completed" : has("delet", "remov") ? "event-deleted" : has("updat", "edit") ? "event-updated" : null;
  if (has("quiz", "test", "exam", "assessment")) return has("pass") ? "quiz-pass" : has("fail") ? "quiz-fail" : has("start", "begin", "open") ? "quiz-start" : "quiz-done";
  if (has("start", "begin", "enrol", "enroll", "join", "open")) return "start";
  if (has("complet", "finish")) return "complete";
  return null;
}
function actText(a: Act): string {
  const n = a.courseName ?? "";
  switch (actKind(a)) {
    case "start": return `Started ${n}`;
    case "complete": return `Completed ${n}`;
    case "quiz-start": return `Started the ${n} quiz`;
    case "quiz-pass": return `Passed a ${n} quiz`;
    case "quiz-fail": return `Attempted a ${n} quiz`;
    case "quiz-done": return `Finished the ${n} quiz`;
    case "event-added": return `Scheduled ${n}`;
    case "event-completed": return `Completed ${n}`;
    case "event-deleted": return `Deleted the event ${n}`;
    case "event-updated": return `Updated ${n}`;
    case "event-incomplete": return `Missed ${n}`;
    default: return a.message || (n ? `${String(a.type || "Activity").replace(/[-_]+/g, " ")}: ${n}` : "Recent activity");
  }
}
function when(t0: unknown): string {
  const t = typeof t0 === "string" ? Date.parse(t0) : Number(t0);
  if (!t || Number.isNaN(t)) return "";
  const d = new Date(t);
  const key = nairobiDateKey(d);
  const time = d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Nairobi" });
  if (key === nairobiDateKey()) return time;
  if (key === nairobiDateKey(new Date(Date.now() - 86400000))) return "Yesterday";
  if (Date.now() - t < 6 * 86400000) return d.toLocaleDateString("en-GB", { weekday: "long", timeZone: "Africa/Nairobi" });
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Nairobi" });
}
export const gradeWord = (g: string) => (/^A/.test(g) ? "Excellent" : /^B/.test(g) ? "Good" : /^C/.test(g) ? "Fair" : /^[DE]/.test(g) ? "Needs work" : "No grade yet");

// ------------------------------------------------------------------ what the page knows
type En = { e: Enrollment; c: CourseSummary };
const S = {
  shell: null as unknown as Shell,
  items: {} as Items,
  catalog: [] as CourseSummary[],
  enrolled: [] as En[],
  ov: null as ReturnType<typeof overview> | null,
  g: null as ReturnType<typeof gradesOf> | null,
  sel: 0,
  starter: null as Starter | null,
  mine: [] as Goal[],
  parents: [] as PGoal[],
  gTab: "all" as "all" | "mine" | "parents",
  sched: null as Schedule | null,
  calY: 0, calM: 0, day: "" as string, dayOpen: false,
  notes: [] as Note[], notesOpen: false, notesSmall: false, notesTab: "page" as "page" | "pinned" | "all",
  notifs: [] as Notif[],
  pop: "" as "" | "search" | "bell" | "me",
  q: "", grade: "All classes",
  board: null as Board | null, points: null as Points | null, week: null as Week | null,
  follow: null as { friends: number; friend_requests: number } | null,
  people: [] as Person[], fq: "", found: null as Person[] | null,
  unreadMsgs: 0,
};
const $ = (id: string) => document.getElementById(id);
const put = (id: string, html: string) => { const el = $(id); if (el) el.innerHTML = html; };

// ------------------------------------------------------------------ the frame: the design's menu and top bar
const NAV: [string, string, string, string?][][] = [
  [["dashboard", "Dashboard", "/dashboard"], ["courses", "Courses", "/courses"], ["schedule", "Schedule", "/schedule"], ["live", "Live classes", "/live"], ["messages", "Messages", "/messages", "msgs"]],
  [["resources", "Resources", "/resourses"], ["strategies", "Strategies", "/strategies"], ["goals", "Goals", "/goals"], ["progress", "Progress", "/progres"], ["career", "Career growth", "/careerD"]],
  [["friends", "Friends", "/messages?tab=friends", "friends"], ["teachers", "Teachers", "/teachers"], ["leaderboard", "Leaderboard", "/leaderboard"], ["achievements", "Achievements", "/achievements"]],
];
function sidebar() {
  const li = ([k, l, h, b]: [string, string, string, string?]) =>
    `<li><a class="si" href="${h}"${k === "dashboard" ? ' aria-current="page"' : ""}>${ICON(k)}<span>${l}</span>${b ? `<em data-ldb="${b}" hidden></em>` : ""}</a></li>`;
  return `<aside class="side" aria-label="Main menu">
<div class="brand"><a href="/dashboard" aria-label="Eschool, dashboard">${ICON("logo")}<span>Eschool</span></a><button type="button" class="ib shut" aria-label="Close menu" data-a="menu">${ICON("close")}</button></div>
<nav aria-label="Pages"><ul>${NAV[0].map(li).join("")}</ul><p class="gh"><span>Study</span></p><ul>${NAV[1].map(li).join("")}</ul><p class="gh"><span>School</span></p><ul>${NAV[2].map(li).join("")}</ul></nav>
<ul class="low">${li(["settings", "Settings", "/settings"])}${li(["help", "Help", "/support"])}</ul></aside>`;
}
function topbar() {
  const s = S.shell;
  const name = `${s.firstname ?? ""} ${s.lastname ?? ""}`.trim() || "You";
  return `<header class="top" id="ldTop">
<button type="button" class="veil" aria-label="Close" data-a="shut" hidden id="ldVeil"></button>
<button type="button" class="ib burger" aria-label="Open menu" data-a="menu">${ICON("burger")}</button>
<div class="find"><label>${ICON("search")}<input type="search" id="ldQ" aria-label="Search courses" placeholder="Search courses" autocomplete="off"></label>
<button type="button" class="flt" aria-label="Filter by class" aria-expanded="false" data-a="search" id="ldFlt">${ICON("filter")}</button><div id="ldSearch"></div></div>
<div class="acts"><button type="button" class="ib" aria-label="Notes" data-a="notes">${ICON("notes")}</button>
<button type="button" class="ib" aria-label="Notifications" aria-expanded="false" data-a="bell" id="ldBell" style="position: relative">${ICON("bell")}<i class="dot" id="ldDot" hidden></i></button>
<button type="button" class="me" aria-label="${esc(s.firstname || "Your")}'s account" aria-expanded="false" data-a="me" id="ldMe"><span class="av">${esc(initials(name))}</span><span class="mn"><b>${esc(name)}</b><span class="mu bl" id="ldMeSub">Learner</span></span>${ICON("chevDown")}</button></div>
<div id="ldBellPop"></div><div id="ldMePop"></div></header>`;
}
function searchPop() {
  if (S.pop !== "search") return "";
  const q = S.q.trim().toLowerCase();
  const gradeOf = (c: CourseSummary) => c.grade || /Grade \d+/.exec(c.name)?.[0] || "";
  const grades = [...new Set(S.catalog.map(gradeOf).filter(Boolean))].sort((a, b) => (parseInt(a.replace(/\D/g, "")) || 0) - (parseInt(b.replace(/\D/g, "")) || 0));
  const all = S.catalog.filter((c) => (S.grade === "All classes" || gradeOf(c) === S.grade) && (!q || c.name.toLowerCase().includes(q) || (c.subject || "").toLowerCase().includes(q)));
  const list = all.slice(0, q ? 8 : 3);
  return `<div class="pop" role="region" aria-label="Search results" style="left: 0; right: 0; top: 46px">
<div class="hb" style="padding: 0 4px 6px 8px"><span class="mu">${q ? `${plural(all.length, "course")} found` : "Courses for you"}</span>
<select class="inp" aria-label="Class" id="ldGrade">${["All classes", ...grades].map((g) => `<option${g === S.grade ? " selected" : ""}>${esc(g)}</option>`).join("")}</select></div>
${list.map((c) => `<button type="button" class="rw" data-a="open" data-v="${esc(c.id)}"><span style="flex: 1">${esc(c.name)}</span><span class="mu">${plural(c.modules.length, "module")}</span></button>`).join("")}
${list.length ? "" : `<p style="margin: 0; padding: 6px 8px">No course has that name. Try a subject, like Physics.</p>`}</div>`;
}
function bellPop() {
  if (S.pop !== "bell") return "";
  const list = S.notifs.slice(0, 4);
  const dot = (n: Notif) => (n.read ? "#BCC3D4" : "#4361EE");
  return `<div class="pop pr" role="dialog" aria-label="Notifications" style="width: min(340px, calc(100vw - 40px))">
<div class="hb" style="padding: 0 8px 4px"><h2>Notifications</h2>${S.notifs.some((n) => !n.read) ? `<button type="button" class="tx" data-a="readAll">Mark all as read</button>` : ""}</div>
${list.map((x) => `<a class="rw" href="/notifications"><i style="width: 6px; height: 6px; border-radius: 50%; background: ${dot(x)}; flex: none"></i><span style="flex: 1">${esc(x.title)}<span class="mu bl">${esc(when(x.time))}</span></span></a>`).join("") || `<p class="mu" style="padding: 6px 8px">No notifications yet.</p>`}
<a class="tx" href="/notifications" style="padding: 6px 8px; display: inline-block">View all notifications</a></div>`;
}
function mePop() {
  if (S.pop !== "me") return "";
  const s = S.shell;
  const rows: [string, string, string][] = [["profile", "Profile", "/profile"], ["plans", "Plans", "/plans"], ["points", "Eschool Points", "/points"], ["switch", "Switch account", "/settings#accounts"], ["settings", "Settings", "/settings"], ["signout", "Sign out", "/logout"]];
  return `<div class="pop pr" role="dialog" aria-label="Account" style="width: 230px"><p style="margin: 4px 8px 8px"><b>${esc(`${s.firstname ?? ""} ${s.lastname ?? ""}`.trim())}</b><span class="mu bl">${esc(s.email)}</span></p>
${rows.map(([i, l, h]) => `<a class="rw" href="${h}">${ICON(i)}${l}</a>`).join("")}</div>`;
}
function paintPops() {
  put("ldSearch", searchPop());
  put("ldBellPop", bellPop());
  put("ldMePop", mePop());
  const veil = $("ldVeil");
  if (veil) veil.hidden = !S.pop;
  $("ldFlt")?.setAttribute("aria-expanded", String(S.pop === "search"));
  $("ldBell")?.setAttribute("aria-expanded", String(S.pop === "bell"));
  $("ldMe")?.setAttribute("aria-expanded", String(S.pop === "me"));
  const g = $("ldGrade") as HTMLSelectElement | null;
  g?.addEventListener("change", () => { S.grade = g.value; paintPops(); });
}
function paintBadges() {
  const set = (k: string, n: number) => document.querySelectorAll<HTMLElement>(`[data-ldb="${k}"]`).forEach((el) => { el.textContent = n > 9 ? "9+" : String(n); el.hidden = !n; });
  set("msgs", S.unreadMsgs);
  set("friends", S.follow?.friend_requests ?? 0);
  const k = S.notifs.filter((n) => !n.read).length;
  const dot = $("ldDot");
  if (dot) dot.hidden = !k;
  $("ldBell")?.setAttribute("aria-label", k ? `Notifications, ${k} unread` : "Notifications");
}

// ------------------------------------------------------------------ the page's cards
function hey() {
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Nairobi" }).replace(",", "");
  const s = S.shell;
  const quote = s.quote_text ? `“${esc(s.quote_text)}”` : "“The secret of getting ahead is getting started.”";
  const first = !S.enrolled.some((x) => (x.e.progress || 0) > 0);
  return `<div class="hey"><h1>${first ? "Welcome" : esc(timeGreeting())}${s.firstname ? `, ${esc(s.firstname)}` : ""}</h1><p class="mu">${esc(today)}</p><p class="mu qt">${quote}</p></div>`;
}
function pick() {
  const x = S.enrolled[S.sel];
  if (!x) {
    return `<section class="pick" aria-labelledby="nx" style="background: #4361EE"><i class="pt">${ICON("book").replace('stroke="currentColor"', 'stroke="#FFFFFF"')}</i>
<div class="p1"><p>Your first step</p><h2 id="nx">Pick a course to start</h2><p>Every subject for your class is ready</p></div><div class="p2"></div>
<div class="p3"><a href="/courses" style="color: #4361EE">Browse courses${ICON("arrowRight")}</a></div></section>`;
  }
  const { e, c } = x;
  const n = Math.max(1, c.modules.length);
  const done = new Set(e.completed ?? []);
  const at = Math.min(n, Math.max(1, (e.currentModule ?? done.size) + 1));
  const mod = c.modules[at - 1]?.name || c.name;
  const color = deep(c.color || "#4361EE");
  const segs = c.modules.slice(0, 24).map((_, i) => {
    const d = done.has(i);
    const cur = i === at - 1 && !d;
    return `<i style="background: ${d ? "#FFFFFF" : cur ? "transparent" : "rgba(255,255,255,.32)"}; box-shadow: inset 0 0 0 1.5px ${d || cur ? "#FFFFFF" : "transparent"}"></i>`;
  }).join("");
  const pct = Math.round(e.progress || 0);
  return `<section class="pick" aria-labelledby="nx" style="background: ${esc(color)}"><i class="pt">${courseIcon(c, true)}</i>
<div class="p1"><p>${pct > 0 ? "Pick up where you left off" : "Start here"}</p><h2 id="nx">${esc(mod)}</h2><p>${esc(shortCourseName(c.name))}, module ${at} of ${n}</p></div>
<div class="p2"><p class="hb"><span>${pct}% of the course done</span><b>${done.size} of ${n} passed</b></p><div class="path" role="img" aria-label="${done.size} of ${n} modules passed, module ${at} is next">${segs}</div></div>
<div class="p3"><a href="/courses" data-a="open" data-v="${esc(c.id)}" style="color: ${esc(color)}">${pct > 0 ? "Continue lesson" : "Start lesson"}${ICON("arrowRight")}</a></div></section>`;
}
function stats() {
  const ov = S.ov!;
  const total = S.enrolled.reduce((t, x) => t + x.c.modules.length, 0);
  const card = (id: string, ic: string, h: string, n: string, right: string) =>
    `<section class="card st" aria-labelledby="${id}"><i class="tile">${ICON(ic)}</i><div style="flex: 1"><h2 id="${id}" class="mu">${h}</h2><b class="n">${n}</b></div>${right}</section>`;
  const today = nairobiDateKey();
  const qDone = /Done today/.test(ov.quiz.line);
  const mDone = /Done today/.test(ov.module.line);
  void today;
  return card("s1", "book", "Active courses", String(ov.enrolled.length), `<span class="mu" style="text-align: right">${ov.modules} of ${total}<br> modules</span>`)
    + card("s2", "trend", "Average progress", `${ov.progress}%`, `<span class="bar" style="flex: 0 0 26%; margin: 0" aria-hidden="true"><i style="width: ${ov.progress}%"></i></span>`)
    + card("s3", "layers", "Module streak", plural(ov.module.current, "day"), `<span class="mu" style="text-align: right">${mDone ? "Done<br> today" : ov.module.current ? "Pass one<br> today" : "Start one<br> today"}</span>`)
    + card("s4", "flame", "Quiz streak", plural(ov.quiz.current, "day"), `<span class="mu" style="text-align: right">${qDone ? "Done today" : `<a class="tx" href="/courses">Take quiz</a>`}<br> Best is ${ov.quiz.best}</span>`);
}
function starter() {
  const st = S.starter;
  if (!st || st.all_done || !st.steps?.length) return "";
  const ep = st.steps[0]?.ep ?? 10;
  return `<section class="card" style="margin-top: 16px" aria-labelledby="gs"><div class="hb"><h2 id="gs">Getting started</h2><span class="mu">${st.done} of ${st.steps.length} done, ${ep} EP each</span></div>
<ol class="gs">${st.steps.map((g) => `<li><i class="ck" style="background: ${g.done ? "#0F7A60" : "transparent"}; border-color: ${g.done ? "#0F7A60" : "#8D96AE"}">${g.done ? ICON("ck") : ""}</i><a href="${esc(g.url)}"${g.done ? ' style="color: #5A6278; text-decoration: line-through"' : ""}>${esc(g.title)}</a></li>`).join("")}</ol></section>`;
}
function quick() {
  const b = S.board, p = S.points;
  const rank = b?.me && b.me.ranked !== false && !b.me_hidden ? `${ordinal(b.me.rank)} place` : "See where you are";
  const plan = p?.plan ? String(p.plan.name || p.plan.label || p.plan.tier || "Free") : "See plans";
  const Q: [string, string, string, string][] = [["leaderboard", "Leaderboard", "/leaderboard", rank], ["achievements", "Badges", "/achievements", "Your badges"], ["points", "Points", "/points", p ? `${p.balance} EP` : "Your EP"], ["teachers", "Teachers", "/teachers", "Book a lesson"], ["plans", "Plans", "/plans", plan], ["profile", "Profile", "/profile", p ? `Level ${p.level}` : "You"]];
  return `<div class="hb"><h2 id="qk">Quick actions</h2></div><ul class="qk">${Q.map(([i, l, h, s]) => `<li><a class="qa" href="${h}">${ICON(i)}<b>${l}</b><span class="mu">${esc(s)}</span></a></li>`).join("")}</ul>`;
}
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
function courses() {
  const list = S.enrolled.slice(0, 5);
  const head = `<div class="hb"><h2 id="mc">My courses</h2><a class="tx" href="/courses">See all</a></div>`;
  if (!list.length) return head + `<div class="none"><p>You haven't started a course yet</p><a class="pill" href="/courses">Browse courses</a></div>`;
  return head + `<ul class="crs">${list.map(({ e, c }, i) => {
    const color = c.color || "#4361EE";
    const d = (e.completed ?? []).length;
    return `<li><button type="button" aria-pressed="${i === S.sel}" data-a="sel" data-v="${i}"><i class="tile" style="background: ${esc(color)}; color: #FFFFFF">${courseIcon(c)}</i><span style="flex: 1; min-width: 0"><span class="hb"><b>${esc(shortCourseName(c.name))}</b><span class="mu">${d} of ${c.modules.length}, ${Math.round(e.progress || 0)}%</span></span><span class="bar"><i style="width: ${Math.round(e.progress || 0)}%; background: ${esc(color)}"></i></span></span></button></li>`;
  }).join("")}</ul>`;
}
function strength() {
  const g = S.g!;
  const head = `<div class="hb"><h2 id="as">Academic strength</h2><a class="tx" href="/progres">Full report</a></div>`;
  const subs = g.subjects.filter((s) => !s.isDailyTest && s.items.length).slice(0, 5);
  if (!g.gradedCount || !subs.length) return head + `<div class="none"><p>Pass a quiz or module test to get your first grade</p><a class="pill" href="/courses">Take a quiz</a></div>`;
  const n = g.subjects.reduce((t, s) => t + s.items.length, 0);
  const max = Math.max(100, ...subs.map((s) => s.average));
  return head + `<p style="display: flex; align-items: baseline; gap: 8px; margin-top: 8px"><b class="n">${esc(g.overallGrade)}</b><span>${gradeWord(g.overallGrade)}</span><span class="mu" style="margin-left: auto">${g.totalScore} of ${g.totalPossible} marks</span></p>
<div class="cols"><u aria-hidden="true"></u>${subs.map((s) => `<div><b>${s.average}%</b><i style="height: calc((100% - 42px) * ${(s.average / max).toFixed(3)}); background: ${esc(s.color || "#4361EE")}"></i><span class="mu">${esc(colName(s.name))}</span></div>`).join("")}</div>
<p class="hb mu asl"><span>${plural(n, "assessment")}</span><span>Line is the pass, ${PASS_MARK}%</span></p>`;
}
function goals() {
  const parentName = (g: PGoal) => (g.set_by?.name || "Parent").split(/\s+/)[0];
  const mine = S.mine.filter((g) => g.status === "active" || g.status === "achieved").map((g) => ({ g, by: "Mine", k: "" }));
  const par = S.parents.map((g) => ({ g: g as Goal, by: parentName(g), k: "mum" }));
  const list = S.gTab === "mine" ? mine : S.gTab === "parents" ? par : [...par, ...mine];
  const tabs = ([["all", "All"], ["mine", "Mine"], ["parents", "Parents"]] as const).map(([k, l]) => `<button type="button" aria-pressed="${S.gTab === k}" data-a="gtab" data-v="${k}">${l}</button>`).join("");
  const line = (x: { g: Goal; by: string }) => {
    const g = x.g as PGoal;
    if (g.status === "achieved" || g.status === ("rewarded" as Goal["status"])) return g.status === "achieved" ? (g.reward ? "Reached, your reward is coming" : "Reached") : "Reward given";
    const left = g.days_left <= 0 ? "Ends today" : g.days_left === 1 ? "Ends tomorrow" : `${g.days_left} days left`;
    return g.reward && x.by !== "Mine" ? `${left}, ${g.reward}` : left;
  };
  const rows = list.slice(0, 6).map((x) => {
    const done = x.g.status !== "active";
    return `<li><p class="hb"><b>${esc(x.g.title)}</b><span class="mu">${done ? "Reached" : esc(x.g.value_text && x.g.target ? `${x.g.value} of ${x.g.target}` : `${x.g.pct}%`)}</span></p><span class="bar" aria-hidden="true"><i style="width: ${done ? 100 : Math.min(100, x.g.pct)}%; background: ${done ? "#0F7A60" : "#4361EE"}"></i></span><p class="mu"><em class="${x.k}">${esc(x.by)}</em>${esc(line(x))}</p></li>`;
  }).join("");
  let empty = "";
  if (!list.length) empty = S.gTab === "parents"
    ? `<div class="none"><p>No goals from your parents yet</p><a class="pill" href="/settings#privacy">Link a parent</a></div>`
    : `<div class="none"><p>You have not set a goal yet</p><a class="pill" href="/goals?new=1">Add a goal</a></div>`;
  return `<div class="glw"><div class="hb"><h2 id="gl">Goals</h2><div class="seg" role="group" aria-label="Whose goals">${tabs}</div><a class="ib s add" aria-label="Add a goal" href="/goals?new=1">${ICON("plus")}</a></div>${rows ? `<ul class="gll">${rows}</ul>` : ""}${empty}</div>`;
}

// ------------------------------------------------------------------ calendar
type Ev = { title: string; day: string; time: string; sub: string; color: string; href?: string; go?: string };
function savedEvents(): Ev[] {
  try {
    let v = JSON.parse(S.items[`scheduleData_${S.shell.email}`] || "[]");
    if (v && !Array.isArray(v) && Array.isArray(v.events)) v = v.events;
    if (!Array.isArray(v)) return [];
    return v.filter((e: Record<string, unknown>) => e && !e.deleted).map((e: Record<string, unknown>) => {
      let day = "";
      if (e.year !== undefined && e.month !== undefined && e.day !== undefined) day = `${e.year}-${String(Number(e.month) + 1).padStart(2, "0")}-${String(e.day).padStart(2, "0")}`;
      else { const m = String(e.date ?? e.dueDate ?? e.start ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/); day = m ? `${m[1]}-${m[2]}-${m[3]}` : ""; }
      return { title: String(e.title || e.name || "Event"), day, time: String(e.time || e.startTime || ""), sub: e.completed ? "Done" : "Your event", color: e.completed ? "#0F7A60" : "#4361EE" };
    }).filter((e: Ev) => e.day);
  } catch { return []; }
}
function events(): Ev[] {
  const fromApi = (S.sched?.items ?? []).map((i) => ({
    title: i.title, day: i.day, time: i.time || "", color: i.color || "#4361EE",
    sub: [i.kind_label, i.teacher, i.location].filter(Boolean).join(", ") || (i.minutes ? `${i.minutes} minutes` : ""),
    href: i.type === "live" ? "/live" : i.link && /^https?:|^\//.test(i.link) ? i.link : undefined,
    go: i.type === "live" ? "Join" : i.type === "lesson" ? "Open" : undefined,
  }));
  return [...fromApi, ...savedEvents()].sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time));
}
const key = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const time12 = (t: string) => {
  const m = t.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return t;
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]}${h < 12 ? " am" : " pm"}`;
};
function calendar() {
  const evs = events();
  const today = nairobiDateKey();
  if (S.dayOpen && S.day) {
    const list = evs.filter((e) => e.day === S.day);
    const d = new Date(`${S.day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(",", "");
    return `<div class="hb" style="justify-content: flex-start; gap: 4px"><button type="button" class="ib s" aria-label="Back to calendar" data-a="calBack" style="margin: -5px 0 -5px -8px">${ICON("back")}</button><h2 aria-live="polite" style="flex: 1">${esc(S.day === today ? `Today, ${d}` : d)}</h2><a class="tx" href="/schedule">Schedule</a></div>
${list.length ? `<ol class="tt" style="justify-content: ${list.length > 3 ? "space-between" : "flex-start"}">${list.map((e) => `<li style="color: ${esc(e.color)}"><span class="tm">${esc(time12(e.time) || "All day")}</span><span style="flex: 1; min-width: 0; color: #191E33"><b>${esc(e.title)}</b><span class="mu bl">${esc(e.sub)}</span></span>${e.href && e.go ? `<a class="pill" href="${esc(e.href)}">${e.go}</a>` : ""}</li>`).join("")}</ol>`
      : `<div class="none">${ICON("calPlus")}<p>Nothing planned for this day</p><a class="pill" href="/schedule">Add an event</a></div>`}`;
  }
  const y = S.calY, m = S.calM;
  const first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const len = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let cells = WD.map((w) => `<span class="mu" aria-hidden="true">${w}</span>`).join("") + `<button type="button" disabled style="visibility: hidden"></button>`.repeat(first);
  for (let d = 1; d <= len; d++) {
    const k = key(y, m, d);
    const n = evs.filter((e) => e.day === k).length;
    const on = k === S.day, td = k === today;
    const label = `${new Date(`${k}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}${n ? `, ${plural(n, "plan")}` : ""}`;
    cells += `<button type="button" aria-label="${esc(label)}" aria-pressed="${on}" data-a="day" data-v="${k}" style="background: ${on ? "#4361EE" : td ? "#E8ECFE" : "transparent"}; color: ${on ? "#fff" : td ? "#2F49C9" : "#191E33"}; font-weight: ${on || td ? 650 : 450}">${d}<i style="background: ${n ? (on ? "#fff" : "#4361EE") : "transparent"}"></i></button>`;
  }
  const next = evs.find((e) => e.day > today || (e.day === today && (!e.time || e.time >= new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }))));
  return `<div class="hb"><h2 id="cal" aria-live="polite">${MONTHS[m - 1]} ${y}</h2><span style="display: flex; gap: 2px; margin: -5px -7px -5px 0"><button type="button" class="ib s" aria-label="Previous month" data-a="mo" data-v="-1">${ICON("chevLeft")}</button><button type="button" class="ib s" aria-label="Next month" data-a="mo" data-v="1">${ICON("chevRight")}</button></span></div>
<div class="cal">${cells}</div>
${next ? `<button type="button" class="nxt" data-a="day" data-v="${next.day}"><span class="mu">Next</span><b>${esc(next.title)}${next.time ? `, ${esc(next.day === today ? next.time : new Date(`${next.day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }))}` : ""}</b></button>`
    : `<a class="nxt" href="/schedule" style="color: #191E33; text-decoration: none"><span class="mu">Next</span><b>Nothing planned yet</b></a>`}`;
}

function pointsCard() {
  const w = S.week, b = S.board;
  const ep = w?.ep ?? S.points?.week_ep ?? 0;
  const goal = w?.goal ?? null;
  const head = `<div class="hb"><h2 id="ep">Points this week</h2><a class="tx" href="/leaderboard">Leaderboard</a></div>`;
  const pct = goal ? Math.min(100, Math.round((ep / goal) * 100)) : 0;
  const me = b?.me;
  const rows = (b?.entries ?? []).map((x) => x.is_me
    ? `<li class="me4"><span>${x.rank}</span><b>You</b><span class="mu">${x.ep} EP</span></li>`
    : `<li><span>${x.rank}</span><b>${esc(x.name)}</b><span class="mu">${x.ep} EP</span></li>`).join("");
  const toNext = me?.ep_to_next_rank;
  return head + `<p class="epn"><b class="n">${ep} EP</b>${goal ? `<span class="mu">Goal: ${goal} EP</span>` : `<a class="tx" href="/points">Set a goal</a>`}</p>
<span class="bar ebar" role="img" aria-label="${goal ? `${ep} of ${goal} EP` : `${ep} EP this week`}"><i style="width: ${pct}%"></i></span>
<p class="mu rkt">${b?.me_hidden ? "You hide yourself on the leaderboard" : "Your rank this month"}</p>
${rows ? `<ol class="rk">${rows}</ol>` : `<div class="none"><p class="mu">Earn EP to get a rank</p></div>`}
<div class="ms"><p><b>Career mission, +25 EP</b><span class="mu bl">${toNext && me && me.rank > 1 && toNext <= 25 ? `Takes you to ${ordinal(me.rank - 1)} place` : "Answer this week's mission"}</span></p><a class="pill" href="/careerD#missions">Start</a></div>`;
}
function activity() {
  let list: Act[] = [];
  try { const v = JSON.parse(S.items[`recentActivity_${S.shell.email}`] || "[]"); list = Array.isArray(v) ? v : []; } catch { list = []; }
  const head = `<div class="hb"><h2 id="ra">Recent activity</h2><a class="tx" href="/progres">View all</a></div>`;
  if (!list.length) return head + `<div class="none"><p>No activity yet</p><a class="pill" href="/courses">Start a course</a></div>`;
  return head + `<ul class="act">${list.slice(0, 5).map((a) => {
    const k = actKind(a);
    const bad = k === "quiz-fail" || k === "event-incomplete";
    const sub = [when(a.timestamp), a.extra].filter(Boolean).join(", ");
    const ep = k === "quiz-pass" ? "+5 EP" : k === "complete" ? "+10 EP" : "";
    return `<li><i class="${bad ? "no" : "ok"}">${bad ? ICON("actRetry") : ICON("actOk")}</i><span style="flex: 1; min-width: 0"><b>${esc(actText(a))}</b><span class="mu bl">${esc(sub)}</span></span>${ep ? `<b class="ep">${ep}</b>` : ""}</li>`;
  }).join("")}</ul>`;
}
function friends() {
  const req = S.follow?.friend_requests ?? 0;
  const searching = S.fq.trim().length > 0;
  const list = searching ? (S.found ?? []) : S.people;
  const head = `<div class="hb"><h2 id="fr">Friends</h2><a class="tx" href="/messages?tab=friends">${S.follow?.friends ? `See all ${S.follow.friends}` : "See all"}</a></div>`;
  const rows = list.slice(0, 3).map((r) => {
    const st = r.state;
    const btn = st === "friends" ? `<span class="mu">Friends</span>` : st === "sent" ? `<span class="mu">Requested</span>`
      : `<button type="button" class="pill" aria-label="${st === "received" ? "Accept" : "Add"} ${esc(r.name)}" data-a="friend" data-v="${r.id}">${st === "received" ? "Accept" : "Add"}</button>`;
    return `<li><span class="av sm2">${esc(r.initials || initials(r.name))}</span><span style="flex: 1; min-width: 0"><b>${esc(r.name)}</b><span class="mu bl">${esc(!r.role || r.role === "student" || r.role === "learner" ? "Learner" : r.role[0].toUpperCase() + r.role.slice(1))}</span></span>${btn}</li>`;
  }).join("");
  const none = searching ? (S.found === null ? "Looking…" : "No learner has that name.") : "No friends yet. Search for learners you know.";
  return head + `${req ? `<div class="rq">${ICON("userPlus")}<b>${plural(req, "request")}</b><a class="pill" href="/messages?tab=friends">Review</a></div>` : ""}
<label class="ff">${ICON("search")}<input type="search" id="ldFq" aria-label="Search learners by name" placeholder="Search learners by name" value="${esc(S.fq)}"></label>
<div id="ldFl">${rows ? `<ul class="frl">${rows}</ul>` : `<p class="mu" style="margin-top: 10px">${none}</p>`}</div>`;
}
function paintFriendList() {
  // only the list under the search box, so typing keeps its place
  const tmp = document.createElement("div");
  tmp.innerHTML = friends();
  const fl = tmp.querySelector("#ldFl");
  if (fl) put("ldFl", fl.innerHTML);
}

// ------------------------------------------------------------------ notes (the same notes as the app)
const PAGE_KEY = "page:/dashboard";
function notesPanel() {
  if (!S.notesOpen) return "";
  const list = S.notesTab === "page" ? S.notes.filter((n) => n.context_key === PAGE_KEY) : S.notesTab === "pinned" ? S.notes.filter((n) => n.pinned) : S.notes;
  const plain = (h: string) => h.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
  const tabs = ([["page", "This page"], ["pinned", "Pinned"], ["all", "All"]] as const).map(([k, l]) => `<button type="button" class="nt" aria-pressed="${S.notesTab === k}" data-a="ntab" data-v="${k}">${l}</button>`).join("");
  const empty = S.notesTab === "page" ? "No notes on this page yet." : S.notesTab === "pinned" ? "Pin a note to keep it here." : "No notes yet.";
  return `<section class="notes" aria-label="Notes"><div class="hb" style="gap: 0; padding: 6px 6px 6px 14px; border-bottom: 1px solid #E6E9F0"><h2 style="flex: 1">Notes</h2>
<button type="button" class="ib" aria-label="${S.notesSmall ? "Show notes" : "Make notes small"}" data-a="nsmall">${ICON("minimize")}</button><button type="button" class="ib" aria-label="Close notes" data-a="notes">${ICON("close")}</button></div>
${S.notesSmall ? "" : `<div style="padding: 8px 14px 14px"><div style="display: flex; gap: 14px">${tabs}</div><div style="max-height: 260px; overflow: auto">
${list.map((n) => `<div style="padding: 10px 0 2px; border-bottom: 1px solid #E6E9F0"><textarea aria-label="Note" data-note="${n.id}" placeholder="Write a note">${esc(plain(n.body))}</textarea>
<div style="display: flex; align-items: center"><span class="mu" style="flex: 1">${esc(n.context_label || "Note")}, ${esc(when(n.updated_at))}</span>
<button type="button" class="ib" aria-label="Add the time" data-a="ntime" data-v="${n.id}">${ICON("clock")}</button><button type="button" class="ib" aria-label="${n.pinned ? "Unpin note" : "Pin note"}" data-a="npin" data-v="${n.id}" style="color: ${n.pinned ? "#4361EE" : "#3F475E"}">${ICON("pin")}</button><button type="button" class="ib" aria-label="Delete note" data-a="ndel" data-v="${n.id}">${ICON("trash")}</button></div></div>`).join("")}
${list.length ? "" : `<p class="mu" style="margin: 12px 0">${empty}</p>`}</div><button type="button" class="bt" style="width: 100%; margin-top: 12px" data-a="nnew">New note</button></div>`}</section>`;
}
const toHtml = (t: string) => esc(t).replace(/\n/g, "<br>");
let toastT = 0;
function toast(t: string) {
  put("ldToast", `<p role="status" class="toast">${esc(t)}</p>`);
  clearTimeout(toastT);
  toastT = window.setTimeout(() => put("ldToast", ""), 2600);
}

// ------------------------------------------------------------------ drawing and loading
function paintAll() {
  put("ldHey", hey());
  put("ldPick", pick());
  put("ldStats", stats());
  put("ldStart", starter());
  put("ldQuick", quick());
  put("ldCourses", courses());
  put("ldStrength", strength());
  put("ldGoals", goals());
  put("ldCal", calendar());
  put("ldPoints", pointsCard());
  put("ldAct", activity());
  put("ldFriends", friends());
  const app = $("ldApp");
  if (app) app.dataset.new = String(!!$("ldStart")?.innerHTML);
  paintBadges();
}

export async function renderLearnerDashboard(root: HTMLElement, s: Shell) {
  S.shell = s;
  const [y, m] = nairobiDateKey().split("-").map(Number);
  S.calY = y; S.calM = m; S.day = nairobiDateKey();
  root.innerHTML = `<div class="app" id="ldApp" data-new="false" data-mini="false" data-open="false">${sidebar()}<div class="body">${topbar()}
<main id="main"><div id="ldHey">${hey()}</div><div id="ldPick"></div><div class="g3 four" id="ldStats"></div><div id="ldStart"></div>
<div class="g3 four eq"><section class="card" aria-labelledby="qk" id="ldQuick"></section><section class="card" aria-labelledby="mc" id="ldCourses"></section><section class="card" aria-labelledby="as" id="ldStrength"></section><section class="card" aria-labelledby="gl" id="ldGoals"></section>
<section class="card" aria-labelledby="cal" id="ldCal"></section><section class="card" aria-labelledby="ep" id="ldPoints"></section><section class="card" aria-labelledby="ra" id="ldAct"></section><section class="card" aria-labelledby="fr" id="ldFriends"></section></div>
<p id="ldLoad" class="mu" aria-live="polite" style="margin-top: 12px">Loading your dashboard…</p></main></div><div id="ldNotes"></div><div id="ldToast"></div></div>`;
  wire(root);

  const month = `${y}-${String(m).padStart(2, "0")}-`;
  const [storage, list, gl, sched, people, follow, starter, notifs, board, points, ep, convs, notes] = await Promise.all([
    api.old<{ items: Items }>("/api/storage").catch(() => ({ items: {} as Items })),
    getCourses(api).catch(() => null),
    api.old<{ goals: Goal[]; from_parents?: PGoal[] }>("/api/learner/goals").catch(() => null),
    loadSchedule(api, month + "01", month + "31").catch(() => null),
    api.old<{ people: Person[] }>("/api/people?type=friends&q=").catch(() => ({ people: [] as Person[] })),
    api.old<{ friends: number; friend_requests: number }>("/api/people/follow-stats").catch(() => null),
    api.old<Starter>("/api/starter").catch(() => null),
    api.old<Notif[]>("/api/notifications").catch(() => [] as Notif[]),
    api.old<Board & { me?: { pos: number } }>("/api/leaderboard?scope=all&limit=1&offset=0&q=").catch(() => null),
    api.old<Points>("/api/points").catch(() => null),
    api.old<{ week: Week }>("/api/ep/summary").catch(() => null),
    api.old<Conv[]>("/messages/conversations").catch(() => [] as Conv[]),
    api.old<{ notes: Note[] }>("/api/notes").catch(() => ({ notes: [] as Note[] })),
  ]);
  S.items = storage.items || {};
  S.catalog = list?.courses ?? [];
  const state = stateFrom(S.items, s.email, s.user_id, S.catalog);
  S.ov = overview(state, S.catalog);
  S.g = gradesOf(state, S.catalog);
  // courses being worked on first, then the most done
  S.enrolled = S.ov.enrolled.map((e) => ({ e, c: S.catalog.find((x) => x.id === e.courseId)! })).filter((x) => x.c)
    .sort((a, b) => Number(b.e.progress > 0 && b.e.progress < 100) - Number(a.e.progress > 0 && a.e.progress < 100) || (b.e.progress || 0) - (a.e.progress || 0));
  S.mine = gl?.goals ?? [];
  S.parents = gl?.from_parents ?? [];
  S.sched = sched;
  S.people = (people.people || []).filter((p) => p.id !== s.user_id);
  S.follow = follow;
  S.starter = starter;
  S.notifs = Array.isArray(notifs) ? notifs : [];
  S.points = points;
  S.week = ep?.week ?? null;
  S.unreadMsgs = Array.isArray(convs) ? convs.reduce((t, c) => t + (c.unread || 0), 0) : 0;
  S.notes = notes.notes || [];
  if (points) { const sub = $("ldMeSub"); if (sub) sub.textContent = `Level ${points.level}`; }
  // the three ranks around you this month
  if (board?.me && !board.me_hidden && board.me.ranked !== false) {
    const off = Math.max(0, (board.me.pos ?? board.me.rank) - 3);
    const near = await api.old<Board>(`/api/leaderboard?scope=all&limit=5&offset=${off}&q=`).catch(() => null);
    const list = near?.entries ?? [];
    const at = list.findIndex((x) => x.is_me);
    const from = at < 0 ? 0 : Math.max(0, Math.min(at - 1, list.length - 3));
    S.board = { ...board, entries: at < 0 ? list.slice(0, 3) : list.slice(from, from + 3) };
  } else S.board = board ? { ...board, entries: [] } : null;
  $("ldLoad")?.remove();
  paintAll();
}

// ------------------------------------------------------------------ what the page does
function wire(root: HTMLElement) {
  const notesPut = () => put("ldNotes", notesPanel());
  const saveNote = async (id: number, body: Partial<{ body: string; pinned: boolean }>) => {
    const d = await api.old<{ note?: Note }>(`/api/notes/${id}`, { method: "PATCH", body });
    const i = S.notes.findIndex((n) => n.id === id);
    if (i >= 0) S.notes[i] = { ...S.notes[i], ...(d.note ?? body) } as Note;
  };
  let fqT = 0;
  root.addEventListener("click", async (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-a]");
    if (!el) return;
    const a = el.dataset.a!, v = el.dataset.v ?? "";
    const togglePop = (k: typeof S.pop) => { S.pop = S.pop === k ? "" : k; paintPops(); };
    switch (a) {
      case "menu": { const app = $("ldApp")!; app.dataset.open = String(app.dataset.open !== "true"); return; }
      case "shut": S.pop = ""; paintPops(); return;
      case "search": togglePop("search"); return;
      case "bell": togglePop("bell"); return;
      case "me": togglePop("me"); return;
      case "readAll":
        await api.old("/notifications/read-all", { method: "POST" }).catch(() => {});
        S.notifs = S.notifs.map((n) => ({ ...n, read: true })); paintPops(); paintBadges(); return;
      case "open":
        try { sessionStorage.setItem("openCourseId", v); } catch { /* private mode */ }
        if (el.tagName !== "A") location.href = "/courses";
        return;
      case "sel": S.sel = Number(v); put("ldPick", pick()); put("ldCourses", courses()); return;
      case "gtab": S.gTab = v as typeof S.gTab; put("ldGoals", goals()); return;
      case "day": S.day = v; S.dayOpen = true; put("ldCal", calendar()); return;
      case "calBack": S.dayOpen = false; put("ldCal", calendar()); return;
      case "mo": {
        S.calM += Number(v);
        if (S.calM < 1) { S.calM = 12; S.calY--; }
        if (S.calM > 12) { S.calM = 1; S.calY++; }
        put("ldCal", calendar());
        const mm = `${S.calY}-${String(S.calM).padStart(2, "0")}-`;
        S.sched = await loadSchedule(api, mm + "01", mm + "31").catch(() => S.sched);
        put("ldCal", calendar());
        return;
      }
      case "friend": {
        const p = [...S.people, ...(S.found ?? [])].find((x) => String(x.id) === v);
        if (!p) return;
        (el as HTMLButtonElement).disabled = true;
        try {
          const d = p.state === "received" && p.request_id
            ? await api.old<{ success: boolean; relationship?: { state: string }; message?: string }>(`/api/friend-requests/${p.request_id}/respond`, { method: "POST", body: { action: "accept" } })
            : await api.old<{ success: boolean; relationship?: { state: string }; message?: string }>(`/api/users/${p.id}/friend`, { method: "POST" });
          if (!d.success) throw new Error(d.message || "Couldn't send the request.");
          p.state = d.relationship?.state ?? "sent";
          toast(p.state === "friends" ? `You and ${p.name} are friends` : `Friend request sent to ${p.name}`);
        } catch (e) { toast(e instanceof Error ? e.message : "Couldn't send the request. Try again."); }
        paintFriendList();
        return;
      }
      case "notes": S.notesOpen = !S.notesOpen; S.notesSmall = false; notesPut(); return;
      case "nsmall": S.notesSmall = !S.notesSmall; notesPut(); return;
      case "ntab": S.notesTab = v as typeof S.notesTab; notesPut(); return;
      case "nnew":
        try {
          const d = await api.old<{ note?: Note }>("/api/notes", { method: "POST", body: { body: "", context_key: PAGE_KEY, context_label: "Dashboard", context_url: "/dashboard" } });
          const fresh = await api.old<{ notes: Note[] }>("/api/notes");
          S.notes = fresh.notes || [];
          S.notesTab = "page"; notesPut();
          const id = d.note?.id ?? S.notes.find((n) => n.context_key === PAGE_KEY)?.id;
          (document.querySelector(`[data-note="${id}"]`) as HTMLTextAreaElement | null)?.focus();
        } catch (e) { toast(e instanceof Error ? e.message : "Couldn't add the note."); }
        return;
      case "npin": {
        const n = S.notes.find((x) => String(x.id) === v);
        if (!n) return;
        await saveNote(n.id, { pinned: !n.pinned }).catch(() => toast("Couldn't pin the note."));
        notesPut(); return;
      }
      case "ntime": {
        const ta = document.querySelector<HTMLTextAreaElement>(`[data-note="${v}"]`);
        if (!ta) return;
        const t = new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Nairobi" });
        ta.value = `${ta.value}${ta.value && !ta.value.endsWith("\n") ? "\n" : ""}${t}: `;
        ta.focus();
        return;
      }
      case "ndel": {
        if (el.dataset.sure !== "1") { el.dataset.sure = "1"; el.setAttribute("aria-label", "Tap again to delete"); el.style.color = "#A82424"; toast("Tap the bin again to delete this note"); return; }
        try { await api.old(`/api/notes/${v}`, { method: "DELETE" }); S.notes = S.notes.filter((n) => String(n.id) !== v); toast("Note deleted"); } catch { toast("Couldn't delete the note."); }
        notesPut(); return;
      }
    }
  });
  // typing: course search, learner search, note text
  root.addEventListener("input", (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.id === "ldQ") { S.q = t.value; if (t.value) S.pop = "search"; paintPops(); }
    if (t.id === "ldFq") {
      S.fq = t.value;
      clearTimeout(fqT);
      if (!S.fq.trim()) { S.found = null; paintFriendList(); return; }
      S.found = null; paintFriendList();
      fqT = window.setTimeout(async () => {
        const d = await api.old<{ people: Person[] }>(`/api/people?type=all&q=${encodeURIComponent(S.fq.trim())}`).catch(() => ({ people: [] as Person[] }));
        S.found = (d.people || []).filter((p) => p.id !== S.shell.user_id); paintFriendList();
      }, 250);
    }
  });
  root.addEventListener("focusin", (ev) => { if ((ev.target as HTMLElement).id === "ldQ" && S.pop !== "search") { S.pop = "search"; paintPops(); } });
  root.addEventListener("change", async (ev) => {
    const t = ev.target as HTMLTextAreaElement;
    const id = Number(t.dataset.note);
    if (!id) return;
    await saveNote(id, { body: toHtml(t.value) }).then(() => toast("Note saved")).catch(() => toast("Couldn't save the note."));
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (S.pop) { const was = S.pop; S.pop = ""; paintPops(); ({ search: $("ldQ"), bell: $("ldBell"), me: $("ldMe") } as Record<string, HTMLElement | null>)[was]?.focus(); }
    else if ($("ldApp")?.dataset.open === "true") $("ldApp")!.dataset.open = "false";
  });
}
