// The teacher Dashboard on the website, drawn as the teacher design's "Dashboard (website)" screen
// (Web-Dashboard.dc.html, and Web-Dashboard-new.dc.html for a teacher with nothing yet), from the same data as the
// app (/api/teacher/dashboard). Money is in KES with its status; Eschool keeps 15% and pays teachers on the 1st.
// Lessons happen only in Eschool calls, and Eschool marks a lesson taught from the call: no "Mark as taught" here.
import { dayKey, dt, hm, isOn, loadDashboard, money, plural, until, type Dashboard, type Ev } from "@/lib/teacher";

import { api, type Shell } from "./api";
import { ICON, put, setCount, setFound, teacherFrame, toast, when, type Found } from "./tframe";
import { esc } from "./ui";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["M", "T", "W", "T", "F", "S", "S"];
type Todo = Dashboard["todos"][number];

/** A subject's colour and icon, as the design gives Chemistry and Biology; other subjects get their own colour. */
const SUBJ: [RegExp, string, string][] = [[/chem/i, "#B45309", "flask"], [/bio/i, "#2F7D32", "leaf"], [/phys/i, "#6D28D9", ""], [/math/i, "#1D4ED8", ""], [/english/i, "#0E7490", ""], [/kiswahili/i, "#BE185D", ""], [/geog/i, "#7C5A12", ""], [/hist/i, "#9F1239", ""]];
export function subject(name = "") {
  const m = SUBJ.find(([r]) => r.test(name));
  const icon = m?.[2] ? ICON(m[2]) : `<b style="font-size: 13px">${esc((name || "?").trim().charAt(0).toUpperCase())}</b>`;
  return { color: m?.[1] ?? "#3451D9", icon };
}
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const names = (xs: string[]) => {
  const u = [...new Set(xs.map((x) => (x || "").split(/\s+/)[0]).filter(Boolean))];
  return u.length <= 1 ? u[0] ?? "" : u.length === 2 ? `${u[0]} and ${u[1]}` : `${u.slice(0, -1).join(", ")} and ${u[u.length - 1]}`;
};
const k1 = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(Math.round(n)));
const time12 = (iso: string) => dt(iso)?.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Nairobi" }) ?? "";
const short12 = (iso: string) => time12(iso).replace(/\s?[ap]m$/, "");

const S = {
  d: null as unknown as Dashboard,
  shell: null as unknown as Shell,
  calY: 0, calM: 0, day: "", dayOpen: false,
  month: [] as Ev[],
  adding: false, tv: "",
  rank: null as { rank: number; of: number } | null,
};

export async function renderTeacherDashboardWeb(root: HTMLElement, s: Shell) {
  S.shell = s;
  const main = teacherFrame(root, s, "dashboard", "/teacher-dashboard", "Dashboard");
  main.innerHTML = `${hey(null)}<p class="mu" aria-live="polite" id="tdLoad" style="margin-top: 12px">Loading your dashboard…</p>`;
  S.d = await loadDashboard(api);
  const [y, m] = S.d.today.split("-").map(Number);
  S.calY = y; S.calM = m; S.day = S.d.today;
  S.month = events();
  setCount("requests", S.d.tutoring.pending.length);
  setFound(found(S.d));
  const r = await api.old<{ me?: { rank?: number; position?: number }; total?: number; teachers?: unknown[] }>("/api/teacher/rankings").catch(() => null);
  const rank = r?.me?.rank ?? r?.me?.position;
  if (rank) S.rank = { rank, of: Number(r?.total ?? (Array.isArray(r?.teachers) ? r!.teachers!.length : 0)) };
  draw(main);
  wire(main);
}

// ------------------------------------------------------------------ the search box: learners, families, live classes
function found(d: Dashboard): Found[] {
  const out: Found[] = [];
  for (const e of d.tutoring.engagements.filter((x) => x.status !== "declined")) {
    const c = subject(e.subject).color;
    out.push({ name: e.child?.name || e.child?.first_name, sub: `${e.subject}, ${plural(e.sessions_used, "lesson")} taught`, href: "/teacher-parent#learners", color: c, kind: "Learners" });
    if (e.parent?.name && e.parent.name !== e.child?.name) out.push({ name: e.parent.name, sub: `Family of ${e.child?.first_name || e.child?.name}`, href: "/teacher-parent#learners", color: c, kind: "Families" });
  }
  for (const x of [...(d.upcoming ?? []), ...d.schedule].filter((x) => x.type === "live")) {
    if (!out.some((o) => o.kind === "Live classes" && o.name === x.title)) out.push({ name: x.title, sub: new Date(dt(x.start)!).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Nairobi" }), href: "/teacher-live", color: "#B45309", kind: "Live classes" });
  }
  return out;
}

// ------------------------------------------------------------------ the cards
const ends = (x: Ev) => (dt(x.start)?.getTime() ?? 0) + x.minutes * 60000;
function summary(d: Dashboard) {
  const now = Date.now();
  const left = d.todays.filter((x) => ends(x) > now && isOn(x));
  const live = left.filter((x) => x.type === "live").length, les = left.filter((x) => x.type === "lesson").length;
  const other = left.length - live - les;
  const w = (n: number) => (n === 1 ? "one" : n === 2 ? "two" : n === 3 ? "three" : String(n));
  if (left.length) {
    const parts = [live ? `${w(live)} live ${live === 1 ? "class" : "classes"}` : "", les ? `${w(les)} ${les === 1 ? "lesson" : "lessons"}` : "", other ? `${w(other)} ${other === 1 ? "event" : "events"}` : ""].filter(Boolean);
    const t = parts.join(" and ");
    return `${t[0].toUpperCase()}${t.slice(1)} today.`;
  }
  return d.todays.length ? "You're done for today." : "Nothing booked for today.";
}
function hey(d: Dashboard | null) {
  const s = S.shell;
  const h = Number(new Date().toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Nairobi" }));
  const greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Nairobi" }).replace(",", "");
  const first = d && !d.tutoring.engagements.length && !d.kpis.lessons.month && !(d.upcoming ?? []).length;
  return `<div class="hey"><h1>${first ? "Welcome" : greet}${s.firstname ? `, ${esc(s.firstname)}` : ""}</h1><p class="mu">${esc(today)}</p><p class="mu qt">${d ? esc(summary(d)) : ""}</p></div>`;
}
function pick(d: Dashboard) {
  const now = Date.now();
  const next = (d.upcoming ?? []).find((x) => ends(x) > now && isOn(x));
  const todays = d.todays.filter((x) => isOn(x));
  const live = todays.filter((x) => x.type === "live").length, les = todays.filter((x) => x.type === "lesson").length;
  const todayLine = [live ? plural(live, "live class", "live classes") : "", les ? plural(les, "lesson") : "", todays.length - live - les ? plural(todays.length - live - les, "event") : ""].filter(Boolean).join(", ") || "Nothing booked";
  const chips = todays.slice(0, 3).map((x) => `<span>${esc(short12(x.start))} ${esc(x.type === "live" ? "Live class" : x.type === "lesson" ? (x.student || "").split(" ")[0] : x.title)}</span>`).join("");
  if (!next) {
    return `<section class="pick" aria-labelledby="nx" style="background: #3451D9"><i class="pt">${ICON("live")}</i>
<div class="p1"><p>Nothing booked yet</p><h2 id="nx">Plan your next class</h2><p>Live classes and lessons show here</p></div><div class="p2"></div>
<div class="p3"><a href="/teacher-live" style="color: #3451D9">Plan a live class${ICON("arrowRight")}</a></div></section>`;
  }
  const started = (dt(next.start)?.getTime() ?? 0) <= now;
  const sj = subject(next.subject || next.title);
  const color = next.type === "live" ? "#B45309" : next.type === "lesson" ? sj.color : "#3451D9";
  const kind = next.type === "live" ? "Live class" : next.type === "lesson" ? "Lesson" : "Class";
  const title = next.type === "lesson" ? `${next.subject} with ${next.student}` : next.title;
  const day = dayKey(next.start) === d.today ? "" : `${new Date(dt(next.start)!).toLocaleDateString("en-GB", { weekday: "long", timeZone: "Africa/Nairobi" })}, `;
  const act = next.type === "live" ? ["Open studio", "/teacher-live"] : next.type === "lesson" ? ["Open the lesson", "/teacher-parent#lessons"] : ["Open schedule", "/teacher-schedule"];
  return `<section class="pick" aria-labelledby="nx" style="background: ${color}"><i class="pt">${next.type === "lesson" || next.type === "live" ? sj.icon.startsWith("<svg") ? sj.icon : ICON(next.type === "live" ? "live" : "lessons") : ICON("schedule")}</i>
<div class="p1"><p>${started ? "Happening now" : `Next up, ${esc(until(next.start))}`}</p><h2 id="nx">${esc(title)}</h2><p>${kind}, ${esc(day)}${esc(time12(next.start))}, ${next.minutes} minutes</p></div>
<div class="p2"><p class="hb" style="margin-bottom: 6px"><span>Today</span><b>${esc(todayLine)}</b></p><div class="day3">${chips || `<span>Nothing else today</span>`}</div></div>
<div class="p3"><a href="${act[1]}" style="color: ${color}">${act[0]}${ICON("arrowRight")}</a></div></section>`;
}
function stats(d: Dashboard) {
  const k = d.kpis;
  const card = (ic: string, h: string, n: string, right: string) =>
    `<section class="card st"><i class="tile">${ICON(ic)}</i><div style="flex: 1; min-width: 0"><h2 class="mu">${h}</h2><b class="n" style="white-space: nowrap">${n}</b></div><span class="mu" style="text-align: right; white-space: nowrap">${right}</span></section>`;
  const sc = d.score?.score;
  return card("money", "Earned this month", money(k.earned.month), `Confirmed<br> by Eschool`)
    + card("lessons", "Lessons this month", String(k.lessons.month), `${k.lessons.this} this<br> week`)
    + card("learners", "Active learners", String(k.learners.value), k.learners.awaiting_payment ? `${k.learners.awaiting_payment} waiting<br> to pay` : k.learners.requests ? `${plural(k.learners.requests, "request")}<br> waiting` : "All paid<br> up")
    + card("rankings", "Eschool score", sc ? sc.toFixed(1) : "New", S.rank && S.rank.of ? `${ordinal(S.rank.rank)} of ${S.rank.of}<br> teachers` : esc(d.score?.experience_label || "Teach to<br> get a score").replace("&lt;br&gt;", "<br>"));
}
function quick() {
  const Q: [string, string, string][] = [["live", "Go live", "/teacher-live"], ["newEvent", "New event", "/teacher-schedule"], ["lessons", "Book a lesson", "/teacher-parent#lessons"], ["quickReplies", "Quick replies", "/teacher-messages"], ["earnings", "Earnings", "/teacher-settings#earnings"], ["profile", "My profile", "/teacher-profile"]];
  return `<div class="hb"><h2>Quick actions</h2></div><ul class="qk">${Q.map(([i, l, h]) => `<li><a class="qa" href="${h}">${ICON(i)}<b>${l}</b></a></li>`).join("")}</ul>`;
}
function attention(d: Dashboard) {
  const t = d.tutoring, k = d.kpis;
  const rows: [string, string, string, string, string][] = [];
  if (t.pending.length) {
    const oldest = t.pending.map((e) => e.created_at).sort()[0];
    rows.push(["requests", plural(t.pending.length, "lesson request"), `Since ${when(oldest).replace(/, .*/, "").replace(/^Today$/, "today").replace(/^Yesterday$/, "yesterday")}`, "Answer", "/teacher-requests"]);
  }
  if (t.to_record.length) rows.push(["needNotes", `${plural(t.to_record.length, "lesson")} ${t.to_record.length === 1 ? "needs" : "need"} notes`, names(t.to_record.map((x) => x.student)), "Add", "/teacher-parent#lessons"]);
  const toBook = t.engagements.filter((e) => e.status === "active" && e.sessions_left - e.sessions_booked > 0);
  if (k.to_book.value) rows.push(["toBook", `${plural(k.to_book.value, "paid lesson")} to book`, names(toBook.map((e) => e.child?.name)), "Book", "/teacher-parent#lessons"]);
  if (k.unread.value) rows.push(["messages", plural(k.unread.value, "unread message"), `From ${plural(k.unread.people, "person", "people")}`, "Open", "/teacher-messages"]);
  const head = `<div class="hb"><h2>Needs your attention</h2></div>`;
  if (!rows.length) return head + `<div class="none">${ICON("check")}<p style="text-align: center">You're all caught up</p></div>`;
  return head + `<ul class="att">${rows.map(([i, b, s, p, h]) => `<li><i class="tile " style="width: 32px; height: 32px">${ICON(i)}</i><span class="gr"><b>${esc(b)}</b><span class="mu bl">${esc(s)}</span></span><a class="pill" href="${h}">${p}</a></li>`).join("")}</ul>`;
}
function learners(d: Dashboard) {
  const list = d.tutoring.engagements.filter((e) => e.status === "active" || e.status === "accepted").slice(0, 5);
  const head = `<div class="hb"><h2>My learners</h2><a class="tx" href="/teacher-parent#learners">See all</a></div>`;
  if (!list.length) return head + `<div class="none">${ICON("learners")}<p style="text-align: center">Families who hire you show here</p><a class="pill" href="/teacher-profile">Finish your profile</a></div>`;
  return head + `<ul class="att">${list.map((e) => {
    const sj = subject(e.subject);
    const left = e.sessions_left - e.sessions_booked;
    const right = e.status === "accepted" ? `<span class="mu">Waiting to pay</span>` : left > 0 ? `<a class="pill" href="/teacher-parent#lessons">Book ${left}</a>` : `<span class="mu">All booked</span>`;
    return `<li><i class="tile" style="width: 32px; height: 32px; background: ${sj.color}; color: #FFFFFF; ">${sj.icon}</i><span class="gr"><b>${esc(e.child?.name || "")}</b><span class="mu bl">${esc(e.subject)}, ${e.sessions_used} taught</span></span>${right}</li>`;
  }).join("")}</ul>`;
}
function tasks(d: Dashboard) {
  const due = (t: Todo) => {
    if (t.done) return "Done";
    if (!t.due) return "No date";
    if (t.due === d.today) return "Today";
    const x = new Date(`${t.due}T12:00:00Z`);
    return x.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(",", "");
  };
  const add = S.adding ? `<div style="display: flex; gap: 6px; margin-top: 8px"><input class="inp" id="tdTask" style="flex: 1; min-width: 0; border-color: #C3C9D8" aria-label="New task" placeholder="What do you need to do?" value="${esc(S.tv)}"><button type="button" class="pill" style="height: 36px" data-a="tSave">Add</button></div>` : "";
  const list = d.todos.map((t) => `<li><button type="button" role="checkbox" aria-checked="${t.done}" data-a="tTog" data-v="${t.id}"><i class="ck" style="background: ${t.done ? "#4361EE" : "transparent"}; border-color: ${t.done ? "#4361EE" : "#8D96AE"}">${t.done ? ICON("ck") : ""}</i><span class="gr"><b style="font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; color: ${t.done ? "#5A6278" : "#191E33"}; text-decoration: ${t.done ? "line-through" : "none"}">${esc(t.text)}</b><span class="mu bl">${esc(due(t))}</span></span></button><button type="button" class="ib s" aria-label="Delete ${esc(t.text)}" data-a="tDel" data-v="${t.id}">${ICON("x")}</button></li>`).join("");
  return `<div class="hb"><h2>My tasks</h2><button type="button" class="ib s" style="margin: -5px -7px -5px 0" aria-label="Add a task" data-a="tNew">${ICON("plus")}</button></div>${add}
${list ? `<ul class="tdo">${list}</ul>` : `<div class="none">${ICON("tasksEmpty")}<p style="text-align: center">No tasks. Press + to add one.</p></div>`}`;
}
function events(): Ev[] {
  const all = [...(S.d.upcoming ?? []), ...S.d.schedule, ...S.d.todays];
  const seen = new Set<string>();
  return all.filter((x) => { const k = `${x.type}${x.id}${x.start}`; if (seen.has(k)) return false; seen.add(k); return isOn(x); }).sort((a, b) => a.start.localeCompare(b.start));
}
function calendar() {
  const evs = S.month;
  const today = S.d.today;
  const k = (d: number) => `${S.calY}-${String(S.calM).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  if (S.dayOpen) {
    const list = evs.filter((e) => dayKey(e.start) === S.day);
    const t = new Date(`${S.day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(",", "");
    return `<div class="hb" style="justify-content: flex-start; gap: 4px"><button type="button" class="ib s" aria-label="Back to calendar" data-a="calBack" style="margin: -5px 0 -5px -8px">${ICON("back")}</button><h2 aria-live="polite" style="flex: 1">${esc(S.day === today ? `Today, ${t}` : t)}</h2><a class="tx" href="/teacher-schedule">Schedule</a></div>
${list.length ? `<ol class="tt" style="justify-content: flex-start; gap: 8px">${list.map((e) => {
      const c = e.type === "live" ? "#B45309" : e.type === "lesson" ? subject(e.subject).color : e.color || "#4361EE";
      const title = e.type === "lesson" ? `${e.subject} with ${(e.student || "").split(" ")[0]}` : e.title;
      const sub = `${e.type === "live" ? "Live class" : e.type === "lesson" ? "Lesson" : "Class"}, ${e.minutes} minutes`;
      const go = e.type === "live" ? `<a class="pill" href="/teacher-live">Studio</a>` : e.type === "lesson" ? `<a class="pill" href="/teacher-parent#lessons">Open</a>` : "";
      return `<li><i style="width: 4px; align-self: stretch; border-radius: 2px; background: ${c}; flex: none"></i><span class="tm">${esc(short12(e.start))}</span><span class="gr"><b>${esc(title)}</b><span class="mu bl">${esc(sub)}</span></span>${go}</li>`;
    }).join("")}</ol>` : `<div class="none">${ICON("calEmpty")}<p style="text-align: center">Nothing planned for this day</p><a class="pill" href="/teacher-schedule">Add an event</a></div>`}`;
  }
  const first = (new Date(Date.UTC(S.calY, S.calM - 1, 1)).getUTCDay() + 6) % 7;
  const len = new Date(Date.UTC(S.calY, S.calM, 0)).getUTCDate();
  let cells = WD.map((w) => `<span class="mu" aria-hidden="true">${w}</span>`).join("") + `<button type="button" disabled style="visibility: hidden"></button>`.repeat(first);
  for (let d = 1; d <= len; d++) {
    const key = k(d);
    const n = evs.filter((e) => dayKey(e.start) === key).length;
    const on = key === S.day, td = key === today;
    const label = `${new Date(`${key}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}${n ? `, ${plural(n, "plan")}` : ""}`;
    cells += `<button type="button" aria-label="${esc(label)}" aria-pressed="${on}" data-a="day" data-v="${key}" style="background: ${on ? "#4361EE" : td ? "#E8ECFE" : "transparent"}; color: ${on ? "#fff" : td ? "#2F49C9" : "#191E33"}; font-weight: ${on || td ? 650 : 450}">${d}<i style="background: ${n ? (on ? "#fff" : "#4361EE") : "transparent"}"></i></button>`;
  }
  const n = evs.filter((e) => dayKey(e.start) === S.day).length;
  const selTitle = S.day === today ? "Today" : new Date(`${S.day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return `<div class="hb"><h2 aria-live="polite">${MONTHS[S.calM - 1]} ${S.calY}</h2><span style="display: flex; gap: 2px; margin: -5px -7px -5px 0"><button type="button" class="ib s" aria-label="Previous month" data-a="mo" data-v="-1">${ICON("chevLeft")}</button><button type="button" class="ib s" aria-label="Next month" data-a="mo" data-v="1">${ICON("chevRight")}</button></span></div>
<div class="cal">${cells}</div><button type="button" class="nxt" data-a="day" data-v="${S.day}"><span class="mu">${esc(selTitle)}</span><b>${n ? plural(n, "plan") : "Nothing planned"}</b>${ICON("chevRight")}</button>`;
}
function earnings(d: Dashboard) {
  const months = d.months.slice(-4);
  const max = Math.max(1, ...months.map((m) => m.amount));
  const [ny, nm] = d.today.split("-").map(Number);
  const next = `1 ${MONTHS[nm % 12]}${nm === 12 ? ` ${ny + 1}` : ""}`;
  const pend = d.kpis.pending;
  const bars = months.map((m, i) => {
    const mo = Number(m.month.slice(5, 7));
    const last = i === months.length - 1;
    return `<div><b>${k1(m.amount)}</b><i style="height: calc((100% - 42px) * ${Math.max(0.02, m.amount / max).toFixed(2)}); background: ${last ? "#4361EE" : "#B4C1F8"}"></i><span class="mu">${SHORT[mo - 1]}</span></div>`;
  }).join("");
  return `<div class="hb"><h2>Earnings</h2><a class="tx" href="/teacher-settings#earnings">Payouts</a></div>
<p class="hb" style="margin-top: 8px"><b class="n">${money(d.kpis.earned.month)}</b><span class="mu" style="text-align: right">Confirmed so far,<br> paid on ${esc(next)}</span></p>
${pend.count ? `<p class="mu" style="margin-top: 4px">${money(pend.value)} being checked by Eschool</p>` : ""}
<div class="ern" role="img" aria-label="Your pay each month, ${months.length ? `${MONTHS[Number(months[0].month.slice(5)) - 1]} to ${MONTHS[Number(months[months.length - 1].month.slice(5)) - 1]}` : "none yet"}">${bars}</div>`;
}
function activity(d: Dashboard) {
  const head = `<div class="hb"><h2>Recent activity</h2><a class="tx" href="/notifications">View all</a></div>`;
  if (!d.feed.length) return head + `<div class="none"><p style="text-align: center">What happens with your classes shows here</p></div>`;
  const icon = (x: Dashboard["feed"][number]) => {
    const t = `${x.icon} ${x.text}`.toLowerCase();
    return /rated|star|review/.test(t) ? "star" : /paid|payment|money/.test(t) ? "money" : /live|video/.test(t) ? "live" : /asked|request|chalkboard/.test(t) ? "requests" : /taught|lesson|check/.test(t) ? "check" : "messages";
  };
  return head + `<ul class="act">${d.feed.slice(0, 5).map((x) => {
    const amt = /paid/i.test(x.text) ? /KES\s?[\d,]+/.exec(x.text)?.[0] : "";
    return `<li><i>${ICON(icon(x))}</i><span class="gr"><b>${esc(amt ? x.text.replace(amt, "").replace(/\s+(of|for)?\s*$/, "") : x.text)}</b><span class="mu bl">${esc(when(x.at))}</span></span>${amt ? `<b class="ep" style="color: #0F7A60">${esc(amt)}</b>` : ""}</li>`;
  }).join("")}</ul>`;
}
function ratings(d: Dashboard) {
  const r = d.ratings;
  const head = `<div class="hb"><h2>Ratings</h2><a class="tx" href="/teacher-profile#reviews">All reviews</a></div>`;
  if (!r.count) return head + `<div class="none">${ICON("star")}<p style="text-align: center">Families rate you after each lesson</p></div>`;
  const max = Math.max(1, ...r.dist);
  const rows = [5, 4, 3, 2, 1].map((st) => {
    const n = r.dist[st - 1] ?? 0;
    return `<span>${st}</span><span class="bar" role="img" aria-label="${n} ratings with ${st} stars"><i style="width: ${((n / max) * 100).toFixed(1)}%; background: #E3A93C"></i></span><span class="mu">${n}</span>`;
  }).join("");
  const l = r.latest[0];
  return head + `<p class="hb" style="margin: 8px 0 7px"><b class="n">${r.avg.toFixed(1)}</b><span class="mu">${plural(r.count, "rating")}</span></p><div class="sb5">${rows}</div>
${l ? `<div class="qt2"><b>${esc(l.name)}</b><p class="mu">${esc(l.comment || `${l.stars} out of 5`)}</p></div>` : ""}`;
}

function draw(main: HTMLElement) {
  const d = S.d;
  main.innerHTML = `${hey(d)}<div id="tdPick">${pick(d)}</div><div class="g3 four">${stats(d)}</div>
<div class="g3 four eq"><section class="card">${quick()}</section><section class="card">${attention(d)}</section><section class="card">${learners(d)}</section><section class="card" id="tdTasks">${tasks(d)}</section>
<section class="card" id="tdCal">${calendar()}</section><section class="card">${earnings(d)}</section><section class="card">${activity(d)}</section><section class="card">${ratings(d)}</section></div>`;
}

type Todos = { todos: Todo[] };
function wire(main: HTMLElement) {
  const redrawTasks = () => put("tdTasks", tasks(S.d));
  const save = async () => {
    const v = S.tv.trim();
    if (!v) { toast("Write the task first"); return; }
    try { S.d.todos = (await api.old<Todos>("/api/teacher/todos", { method: "POST", body: { text: v, due: null } })).todos; S.tv = ""; S.adding = false; redrawTasks(); toast("Task added"); }
    catch (e) { toast(e instanceof Error ? e.message : "Couldn't add the task."); }
  };
  main.addEventListener("click", async (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-a]");
    if (!el) return;
    const a = el.dataset.a!, v = el.dataset.v ?? "";
    switch (a) {
      case "tNew": S.adding = !S.adding; redrawTasks(); if (S.adding) document.getElementById("tdTask")?.focus(); return;
      case "tSave": await save(); return;
      case "tTog": {
        const t = S.d.todos.find((x) => String(x.id) === v);
        if (!t) return;
        try { S.d.todos = (await api.old<Todos>(`/api/teacher/todos/${v}`, { method: "PATCH", body: { done: !t.done } })).todos; redrawTasks(); }
        catch (e) { toast(e instanceof Error ? e.message : "Couldn't update the task."); }
        return;
      }
      case "tDel":
        try { S.d.todos = (await api.old<Todos>(`/api/teacher/todos/${v}`, { method: "DELETE" })).todos; redrawTasks(); toast("Task deleted"); }
        catch (e) { toast(e instanceof Error ? e.message : "Couldn't delete the task."); }
        return;
      case "day": S.day = v; S.dayOpen = true; put("tdCal", calendar()); return;
      case "calBack": S.dayOpen = false; put("tdCal", calendar()); return;
      case "mo": {
        S.calM += Number(v);
        if (S.calM < 1) { S.calM = 12; S.calY--; }
        if (S.calM > 12) { S.calM = 1; S.calY++; }
        const from = `${S.calY}-${String(S.calM).padStart(2, "0")}-01`;
        const to = `${S.calY}-${String(S.calM).padStart(2, "0")}-${new Date(Date.UTC(S.calY, S.calM, 0)).getUTCDate()}`;
        put("tdCal", calendar());
        const more = await api.old<{ events?: Ev[]; items?: Ev[] }>(`/api/teacher/schedule?from=${from}&to=${to}`).catch(() => null);
        const got = more?.events ?? more?.items ?? [];
        if (got.length) { const seen = new Set(S.month.map((x) => `${x.type}${x.id}${x.start}`)); S.month = [...S.month, ...got.filter((x) => !seen.has(`${x.type}${x.id}${x.start}`) && isOn(x))]; }
        put("tdCal", calendar());
        return;
      }
    }
  });
  main.addEventListener("input", (ev) => { const t = ev.target as HTMLInputElement; if (t.id === "tdTask") S.tv = t.value; });
  main.addEventListener("keydown", (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.id !== "tdTask") return;
    if (ev.key === "Enter") { ev.preventDefault(); void save(); }
    if (ev.key === "Escape") { ev.stopPropagation(); S.adding = false; S.tv = ""; redrawTasks(); }
  });
}
