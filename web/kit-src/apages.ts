// Admin website pages drawn from the admin design's website screens, inside the admin frame (aframe.ts): Overview
// (Web-Overview.dc.html), Users (Web-Users.dc.html), one person (Web-Person.dc.html), Payments' Money tab
// (Web-Payments.dc.html) and Support (Web-Support.dc.html). Money is in KES with its status; a payment is confirmed
// or rejected with a second tap. Everything comes from the same data as the app.
import { api, type Shell } from "./api";
import { ICON, adminFrame, put, setCount, setFound, toast, when, type Found } from "./aframe";
import { esc } from "./ui";

const n0 = (n: number) => Math.round(Number(n) || 0).toLocaleString("en-GB");
const kes = (n: number) => `KES ${n0(n)}`;
const plural = (n: number, w: string, ws = `${w}s`) => `${n0(n)} ${n === 1 ? w : ws}`;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
const head = (h: string, p: string, right = "") => `<div class="ph"><div><h1>${h}</h1><p class="mu">${p}</p></div>${right ? `<div class="phr">${right}</div>` : ""}</div>`;
const kpi = (rows: [string | number, string][]) => `<div class="kpi">${rows.map(([b, l]) => `<div><b>${b}</b><span class="mu">${l}</span></div>`).join("")}</div>`;
const nbo = (iso?: string | null) => (iso ? new Date(/Z|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso.replace(" ", "T")}Z`) : null);
const hoursSince = (iso?: string | null) => { const d = nbo(iso); return d ? Math.max(0, Math.floor((Date.now() - d.getTime()) / 3600000)) : 0; };
const payDay = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
function onClick(main: HTMLElement, fn: (a: string, v: string, el: HTMLElement) => void | Promise<void>) {
  main.addEventListener("click", (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-a]");
    if (el && main.contains(el)) void fn(el.dataset.a!, el.dataset.v ?? "", el);
  });
}
const fail = (main: HTMLElement, e: unknown) => main.insertAdjacentHTML("beforeend", `<p role="alert" class="err" style="margin-top: 12px">Couldn't load this page. ${esc(e instanceof Error ? e.message : "")} Refresh to try again.</p>`);

type Pay = { id: number; kind: "plan" | "tutoring"; amount: number; created_at: string; for: string; payer: string; payer_email: string; reference: string; status: string; what: string; method: string };
type Money = { items: Pay[]; monthly: { month: string; plan: number; teaching: number }[]; summary: { confirmed_month: number; pending: number; pending_amount: number; plan_total: number; teaching_total: number } };
type Payouts = { held: number; held_lessons: number; owed: number; owed_teachers: number; next_pay_day: string; share_last_month: number; share_pct: number; received: number; refunds_count: number; refunds_owed: number; missed: number; fee_due: number };

/** The four money cards, as the design draws them on Overview and Payments. */
function moneyCards(m: Money, p: Payouts) {
  const share = Math.round((m.summary.teaching_total || 0) * (p.share_pct || 15) / 100);
  const card = (ic: string, h: string, n: string, sub: string, href: string) => `<a class="card st" href="${href}" style="color: inherit; text-decoration: none; display: flex"><i class="tile " style="width: 40px; height: 40px">${ICON(ic)}</i><span class="gr"><h2>${h}</h2><b class="n">${n}</b><span class="mu bl">${sub}</span></span></a>`;
  return card("money", "Money in", kes(m.summary.confirmed_month), m.summary.pending ? `Confirmed, ${m.summary.pending} to check` : "Confirmed, none to check", "/admin-payments")
    + card("lock", "Held for lessons", kes(p.held), `${plural(p.held_lessons, "lesson")} not taught yet`, "/admin-payments?tab=payouts")
    + card("owed", "Owed to teachers", kes(p.owed), `Paid on ${payDay(p.next_pay_day)}`, "/admin-payments?tab=payouts")
    + card("percent", "Eschool's share", kes(share), `${p.share_pct || 15}% of lessons this month`, "/admin-payments?tab=payouts");
}
const loadMoney = () => Promise.all([
  api.old<Money>("/api/admin/money?status=pending&kind=&q="),
  api.old<Payouts>("/api/admin/payouts/summary"),
]);

// ================================================================== Overview
type Action = { key: string; n: number; text: string; href: string; since?: string | null; extra?: number };
type Ov = {
  action: Action[];
  people: { learners: number; teachers: number; parents: number; admins: number; pro: number; active_today: number; active_week: number; new: Record<string, number> };
  signups: { days: string[]; series: Record<string, number[]> };
  live: { held: number; live_now: number; tutoring_active: number; upcoming: number };
  resources: { count: number };
  support: { urgent: number; unanswered: number; reply_hours: number };
  activity: { log: { who: string; what: string; at: string; detail?: string; kind?: string }[] };
  careers: { top: { name: string; count: number }[] };
};

export async function renderAdminOverviewWeb(root: HTMLElement, s: Shell) {
  const main = adminFrame(root, s, "overview", "/admin-dashboard", "Overview");
  const h = Number(new Date().toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Nairobi" }));
  const greet = `${h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"}${s.firstname ? `, ${esc(s.firstname)}` : ""}`;
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Nairobi" }).replace(",", "");
  main.innerHTML = `<div class="hey"><h1>${greet}</h1></div><p class="mu" aria-live="polite">Loading the overview…</p>`;
  try {
    const [o, [m, p], basic, pro, team] = await Promise.all([
      api.old<Ov>("/api/admin/dashboard/overview?days=7"),
      loadMoney(),
      api.old<{ total: number }>("/api/admin/people?role=student&plan=basic").catch(() => ({ total: 0 })),
      api.old<{ total: number }>("/api/admin/people?role=student&plan=pro").catch(() => ({ total: 0 })),
      api.old<{ total: number }>("/api/admin/people?role=admin").catch(() => ({ total: 0 })),
    ]);
    const A = (k: string) => o.action.find((x) => x.key === k)?.n ?? 0;
    const waiting: [string, string, number, string, string][] = [
      ["payments", "Payments to check", A("payments"), m.items.filter((x) => hoursSince(x.created_at) >= 24).length ? `${m.items.filter((x) => hoursSince(x.created_at) >= 24).length} more than a day old` : "All from today", "/admin-payments"],
      ["scales", "Lesson disputes", A("sessions"), A("sessions") ? "Teachers and families disagree" : "None open", "/admin-payments?tab=missed"],
      ["support", "Support tickets", o.support.unanswered, o.support.urgent ? `${n0(o.support.urgent)} urgent` : "None urgent", "/admin_support"],
      ["live", "Live classes to review", o.live.upcoming, `${o.live.held} held this week`, "/admin-live"],
      ["reviews", "Reviews and posts", A("reports"), "Reported messages and tips", "/admin-reviews"],
    ];
    const total = waiting.reduce((t, x) => t + x[2], 0);
    const oldest = m.items.slice().sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
    const bars = waiting.filter((x) => x[2]).map((x, i) => `<i style="flex: 1; min-width: 0"><i style="display: block; height: 7px; border-radius: 4px; background: rgba(255,255,255,${(0.95 - i * 0.14).toFixed(2)})"></i><span class="bl" style="font-size: 12px; line-height: 16px; margin-top: 5px; white-space: nowrap">${plural(x[2], x[0] === "payments" ? "payment" : x[0] === "scales" ? "dispute" : x[0] === "support" ? "ticket" : x[0] === "live" ? "class" : "post", x[0] === "live" ? "classes" : undefined)}</span></i>`).join("");
    const pick = oldest
      ? `<section class="pick" style="background: #3D59E3" aria-label="${esc(oldest.payer)}'s payment"><span class="pt">${ICON("alarm")}</span><div class="p1"><p>Start with the oldest</p><h2>${esc(oldest.payer)}'s payment</h2><p>${kes(oldest.amount)} for ${esc(oldest.what)}, waiting ${plural(hoursSince(oldest.created_at), "hour")}</p></div>
<div class="p2"><span class="hb"><span style="font-size: 13px">Everything waiting</span><b>${plural(total, "thing")}</b></span><span style="display: flex; gap: 5px; margin-top: 8px">${bars}</span></div><div class="p3"><span><a href="/admin-payments">Check it now${ICON("arrowRight")}</a></span></div></section>`
      : `<section class="pick" style="background: #3D59E3" aria-label="Nothing waiting"><span class="pt">${ICON("check")}</span><div class="p1"><p>Nothing to start with</p><h2>${total ? `${plural(total, "thing")} waiting` : "You're all caught up"}</h2><p>New payments, tickets and reports show here</p></div><div class="p2"><span style="display: flex; gap: 5px; margin-top: 8px">${bars}</span></div><div class="p3"><span><a href="/admin_support">Open support${ICON("arrowRight")}</a></span></div></section>`;
    const quick: [string, string, string, string][] = [["announce", "Announce", "To everyone", "/admin-announcements"], ["planDay", "Plan a day", "Lesson and quiz", "/admin-planner"], ["addFile", "Add a file", `${n0(o.resources.count)} so far`, "/admin_resources"], ["messages", "Message", "One person", "/admin_messages"], ["invite", "Invite admin", `${plural(team.total, "admin")} on the team`, "/admin-settings#team"], ["payDay", "Pay day", payDay(p.next_pay_day), "/admin-payments?tab=payouts"]];
    const days = o.signups.days.slice(-7);
    const per = days.map((_, i) => Object.values(o.signups.series).reduce((t, ser) => t + (ser.slice(-7)[i] || 0), 0));
    const max = Math.max(1, ...per);
    const cols = days.map((d, i) => { const last = i === days.length - 1; const dd = new Date(`${d}T12:00:00Z`); return `<div><b>${per[i]}</b><i style="height: ${Math.max(3, Math.round((per[i] / max) * 180))}px; background: ${last ? "#C9CEDD" : "#4361EE"}"></i><span class="mu">${last ? "Today" : dd.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })}</span></div>`; }).join("");
    const pp = o.people;
    const all = pp.learners + pp.parents + pp.teachers + pp.admins;
    const newWeek = Object.values(pp.new).reduce((t, n) => t + n, 0);
    const seg = ([["Learners", pp.learners, "#4361EE"], ["Parents", pp.parents, "#0F766E"], ["Teachers", pp.teachers, "#6D3FC4"], ["Admins", pp.admins, "#B45309"]] as [string, number, string][]);
    const free = Math.max(0, pp.learners - basic.total - pro.total);
    const pct = (n: number) => (pp.learners ? Math.round((n / pp.learners) * 100) : 0);
    const career = o.careers.top[0];
    const icon = (k = "") => /payment|refund|paid/i.test(k) ? "check" : /hid|hidden|remove/i.test(k) ? "eyeOff" : /plan|planner|day/i.test(k) ? "calCheck" : /ticket|support|repl/i.test(k) ? "support" : /suspend/i.test(k) ? "userX" : /announce/i.test(k) ? "announce" : "activity";
    main.innerHTML = `<div class="hey"><div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 12px"><h1>${greet}</h1><span class="mu">${esc(today)}</span><span class="mu" style="display: inline-flex; align-items: center; gap: 7px"><i style="width: 8px; height: 8px; border-radius: 50%; background: #12A07C"></i>${n0(pp.active_today)} people active today</span></div></div>
${pick}<section class="g4 mny" aria-label="Money in ${MONTHS[new Date().getMonth()]}">${moneyCards(m, p)}</section>
<section class="g3 eq"><section class="card" aria-labelledby="qa"><h2 id="qa">Quick actions</h2><div class="qk" style="grid-template-columns: 1fr 1fr">${quick.map(([i, b, sub, href]) => `<a class="qa" href="${href}">${ICON(i)}<b>${b}</b><span class="mu">${esc(sub)}</span></a>`).join("")}</div></section>
<section class="card" aria-labelledby="wt"><div class="hb"><h2 id="wt">Waiting for you</h2><b class="n">${n0(total)}</b></div><div class="wl">${waiting.map(([i, b, n, sub, href]) => `<a href="${href}"><i class="tile " style="width: 38px; height: 38px">${ICON(i)}</i><span class="gr"><b>${b}</b><span class="mu bl">${esc(sub)}</span></span><b style="font-size: 16px">${n0(n)}</b>${ICON("chevRight")}</a>`).join("")}</div></section>
<section class="card" aria-labelledby="ac"><div class="hb"><h2 id="ac">New accounts each day</h2><span class="mu">${n0(per.reduce((t, n) => t + n, 0))} in 7 days</span></div><p style="display: flex; align-items: baseline; gap: 8px; margin-top: 4px"><b class="n">${n0(pp.active_today)}</b><span class="mu">active today, ${n0(pp.active_week)} this week</span></p><div class="cols" role="img" aria-label="${days.map((d, i) => `${d} ${per[i]}`).join(", ")}">${cols}</div></section>
<section class="card" aria-labelledby="pp"><div class="hb"><h2 id="pp">People</h2><a class="tx" href="/admin-users">All users</a></div><p style="display: flex; align-items: baseline; gap: 8px; margin-top: 4px"><b class="n">${n0(all)}</b><span class="mu">accounts, ${n0(newWeek)} new this week</span></p>
<div style="display: flex; gap: 3px; height: 12px; margin: 14px 0 6px">${seg.map(([, n, c]) => `<i style="flex: ${n}; background: ${c}; border-radius: 3px; min-width: 5px"></i>`).join("")}</div>
<ul class="rl" style="flex: 1; display: flex; flex-direction: column; justify-content: space-between">${seg.map(([l, n, c]) => `<li style="min-height: 0; padding: 8px 0"><i style="width: 10px; height: 10px; border-radius: 3px; background: ${c}"></i><span class="gr">${l}</span><b>${n0(n)}</b></li>`).join("")}</ul></section>
<section class="card" aria-labelledby="td"><div class="hb"><h2 id="td">Today at school</h2><a class="tx" href="/admin-planner">Planner</a></div><div class="wl">
<a href="/admin-live"><i class="tile" style="width: 38px; height: 38px; background: #4361EE; color: #FFFFFF; ">${ICON("live")}</i><span class="gr"><b>Live classes</b><span class="mu bl">${o.live.live_now ? `${o.live.live_now} live now` : `${o.live.upcoming} coming up`}</span></span>${o.live.live_now ? `<span class="tag rt">Live now</span>` : `<b>${o.live.upcoming}</b>`}</a>
<a href="/admin-payments?tab=payouts"><i class="tile" style="width: 38px; height: 38px; background: #2F7D32; color: #FFFFFF; ">${ICON("book")}</i><span class="gr"><b>Private lessons</b><span class="mu bl">${plural(o.live.tutoring_active, "family", "families")} with a teacher</span></span><b>${n0(o.live.tutoring_active)}</b></a>
<a href="/admin-planner"><i class="tile " style="width: 38px; height: 38px">${ICON("career")}</i><span class="gr"><b>Career of the week</b><span class="mu bl">${career ? `${esc(career.name)}, chosen by ${n0(career.count)}` : "None chosen yet"}</span></span>${ICON("chevRight")}</a></div></section>
<section class="card" aria-labelledby="pl"><div class="hb"><h2 id="pl">Learner plans</h2><a class="tx" href="/admin-users?plan=paid">Paid plans</a></div><ul class="att" style="gap: 14px; margin-top: 16px">
${([["Free", free, "#8D96AE"], ["Basic", basic.total, "#0F766E"], ["Pro", pro.total, "#4361EE"]] as [string, number, string][]).map(([l, n, c]) => `<li style="display: block"><span class="hb"><b>${l}</b><span class="mu">${plural(n, "learner")}, ${pct(n)}%</span></span><span class="bar" role="img" aria-label="${pct(n)} percent"><i style="width: ${pct(n)}%; background: ${c}"></i></span></li>`).join("")}</ul>
<ul class="rl qt2" style="padding-top: 12px"><li style="min-height: 0; padding: 5px 0; border: 0"><span class="gr mu">Private lessons going</span><b>${n0(o.live.tutoring_active)}</b></li><li style="min-height: 0; padding: 5px 0; border: 0"><span class="gr mu">Live classes held</span><b>${n0(o.live.held)}</b></li><li style="min-height: 0; padding: 5px 0; border: 0"><span class="gr mu">Average reply time</span><b>${o.support.reply_hours ? `${Math.floor(o.support.reply_hours)} h ${Math.round((o.support.reply_hours % 1) * 60)} min` : "Under an hour"}</b></li></ul></section></section>
<section class="card rcn" aria-labelledby="ra"><div class="hb"><h2 id="ra">What admins did</h2><a class="tx" href="/admin-activity">Activity log</a></div>${o.activity.log.length ? `<ul class="act">${o.activity.log.slice(0, 6).map((l) => `<li><i>${ICON(icon(`${l.kind} ${l.what}`))}</i><a class="gr" href="/admin-activity"><b>${esc(l.what)}${l.detail && l.detail.length < 40 ? `, ${esc(l.detail)}` : ""}</b><span class="mu">${esc(l.who.split(/\s+/)[0])}, ${esc(when(l.at).replace(/^Today/, "today").replace(/^Yesterday/, "yesterday"))}</span></a></li>`).join("")}</ul>` : `<p class="mu">Nothing yet.</p>`}</section>`;
    setFound(m.items.map((x) => ({ name: x.payer, sub: `${kes(x.amount)}, ${x.reference}`, href: "/admin-payments", color: "#4361EE", kind: "Payments" } as Found)));
  } catch (e) { fail(main, e); }
}

// ================================================================== Users
type P = { id: number; name: string; email: string; role: string; plan: string; plan_active: boolean; status: string; reported: boolean; last_active: string | null; pays_for?: number; details?: Record<string, unknown> };
type People = { people: P[]; counts: Record<string, number>; total: number; page: number; pages: number };
const ROLE: Record<string, string> = { student: "Learner", parent: "Parent", teacher: "Teacher", admin: "Admin" };

export async function renderAdminUsersWeb(root: HTMLElement, s: Shell) {
  const id = Number(new URLSearchParams(location.search).get("id") || 0);
  if (id) return renderAdminPersonWeb(root, s, id);
  const main = adminFrame(root, s, "users", "/admin-users", "Users");
  const st = { q: "", role: "", plan: new URLSearchParams(location.search).get("plan") || "", status: "", sort: "active", page: 1, d: null as People | null };
  let t = 0;
  const query = () => { const p = new URLSearchParams({ sort: st.sort, page: String(st.page) }); if (st.q) p.set("q", st.q); if (st.role) p.set("role", st.role); if (st.plan) p.set("plan", st.plan); if (st.status) p.set("status", st.status); return `/api/admin/people?${p}`; };
  const last = (iso: string | null) => { if (!iso) return "Never"; const w = when(iso); return w.replace(/, .*/, ""); };
  const table = () => {
    const d = st.d!;
    const rows = d.people.map((u) => {
      const acc = u.status === "suspended" ? `<span class="tag rt">Suspended</span>` : u.reported ? `<span class="tag ot">Reported</span>` : u.status === "deactivated" ? `<span class="tag">Closed</span>` : `<span class="tag gt">Active</span>`;
      const det = u.details as { grade?: string; subjects?: string } | undefined;
      const cls = u.role === "parent" ? (u.pays_for ? plural(u.pays_for, "child", "children") : "No child linked") : u.role === "teacher" ? String(det?.subjects || "Teacher") : u.role === "admin" ? "Eschool team" : String(det?.grade || "Learner");
      const plan = u.role === "student" ? (u.plan_active ? u.plan[0].toUpperCase() + u.plan.slice(1) : "Free") : "None";
      return `<div class="dr" role="row" style="grid-template-columns: minmax(210px,2.2fr) 1fr 1.5fr .7fr 1fr 1fr 70px"><span role="cell"><span class="who"><span class="av">${esc(initials(u.name))}</span><span style="min-width: 0"><b class="bl">${esc(u.name)}</b><span class="mu">${esc(u.email)}</span></span></span></span><span role="cell">${ROLE[u.role] ?? u.role}</span><span role="cell">${esc(cls)}</span><span role="cell">${plan}</span><span role="cell">${esc(last(u.last_active))}</span><span role="cell">${acc}</span><span role="cell"><a class="pill" href="/admin-users?id=${u.id}">Open</a></span></div>`;
    }).join("");
    return `<div class="hb" style="margin-bottom: 12px"><div class="chs">${[["", "Everyone"], ["student", "Learners"], ["parent", "Parents"], ["teacher", "Teachers"], ["admin", "Admins"]].map(([k, l]) => `<button type="button" class="ch" aria-pressed="${st.role === k}" data-a="role" data-v="${k}">${l}</button>`).join("")}</div><span class="mu">${n0(d.people.length)} of ${n0(d.total)}</span></div>
<section class="card" aria-label="Users"><div class="tbw"><div class="dtb" role="table"><div class="dr dh" role="row" style="grid-template-columns: minmax(210px,2.2fr) 1fr 1.5fr .7fr 1fr 1fr 70px"><span role="columnheader">Person</span><span role="columnheader">Type</span><span role="columnheader">Class or subject</span><span role="columnheader">Plan</span><span role="columnheader">Last active</span><span role="columnheader">Account</span><span role="columnheader"></span></div>${rows}</div></div>
${d.people.length ? "" : `<p class="mu" style="padding: 14px 0 0">No one matches. Try another name or filter.</p>`}
${d.pages > 1 ? `<div class="hb" style="margin-top: 12px"><button type="button" class="bt q" data-a="page" data-v="-1"${st.page <= 1 ? " disabled" : ""}>Back</button><span class="mu">Page ${st.page} of ${d.pages}</span><button type="button" class="bt q" data-a="page" data-v="1"${st.page >= d.pages ? " disabled" : ""}>Next</button></div>` : ""}</section>`;
  };
  const draw = () => {
    const c = st.d!.counts;
    main.innerHTML = head("Users", `${n0(c.all)} accounts`, `<button type="button" class="bt q" data-a="export">Export list</button>`)
      + kpi([[n0(c.student), "Learners"], [n0(c.parent), "Parents"], [n0(c.teacher), "Teachers"], [n0(c.admin), "Admins"], [n0(c.suspended ?? 0), "Suspended"]])
      + `<div class="fbar"><label class="fld">${ICON("search")}<input type="search" id="auQ" aria-label="Search users" placeholder="Name, email, phone or number" value="${esc(st.q)}"></label>
<select class="inp" aria-label="Plan" id="auPlan">${[["", "Any plan"], ["pro", "Pro"], ["basic", "Basic"], ["free", "Free"], ["paid", "Any paid plan"]].map(([k, l]) => `<option value="${k}"${k === st.plan ? " selected" : ""}>${l}</option>`).join("")}</select>
<select class="inp" aria-label="Account" id="auStatus">${[["", "Any account"], ["active", "Active"], ["reported", "Reported"], ["suspended", "Suspended"], ["inactive", "Not active lately"]].map(([k, l]) => `<option value="${k}"${k === st.status ? " selected" : ""}>${l}</option>`).join("")}</select>
<select class="inp" aria-label="Order" id="auSort">${[["active", "Last active"], ["name", "Name"], ["newest", "Newest"], ["reports", "Most reports"]].map(([k, l]) => `<option value="${k}"${k === st.sort ? " selected" : ""}>${l}</option>`).join("")}</select></div><div id="auTable">${table()}</div>`;
  };
  const load = async (full = false) => { st.d = await api.old<People>(query()); if (full) draw(); else put("auTable", table()); };
  main.innerHTML = head("Users", "Loading…") + `<p class="mu" aria-live="polite">Loading people…</p>`;
  try { await load(true); } catch (e) { fail(main, e); return; }
  onClick(main, async (a, v) => {
    if (a === "role") { st.role = v; st.page = 1; await load().catch(() => toast("Couldn't load the list.")); }
    if (a === "page") { st.page += Number(v); await load().catch(() => toast("Couldn't load the page.")); }
    if (a === "export") {
      const rows = [["Name", "Email", "Type", "Plan", "Account", "Last active"], ...st.d!.people.map((u) => [u.name, u.email, ROLE[u.role] ?? u.role, u.plan_active ? u.plan : "free", u.status, u.last_active ?? ""])];
      const csv = rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\n");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      link.download = "eschool-users.csv"; link.click();
      toast(`Exported ${plural(st.d!.people.length, "person", "people")} on this page`);
    }
  });
  main.addEventListener("change", async (ev) => {
    const el = ev.target as HTMLSelectElement;
    if (el.id === "auPlan") st.plan = el.value;
    else if (el.id === "auStatus") st.status = el.value;
    else if (el.id === "auSort") st.sort = el.value;
    else return;
    st.page = 1; await load().catch(() => toast("Couldn't load the list."));
  });
  main.addEventListener("input", (ev) => {
    const el = ev.target as HTMLInputElement;
    if (el.id !== "auQ") return;
    st.q = el.value.trim(); st.page = 1;
    clearTimeout(t); t = window.setTimeout(() => void load().catch(() => {}), 300);
  });
}

// ================================================================== one person
type Person = { id: number; name: string; firstname: string; email: string; role: string; plan: string; plan_expires_at: string | null; status: string; joined?: string; created_at?: string; links: { id: number; name: string; relationship: string; role: string; status: string }[]; stats: Record<string, number | null>; log: { created_at: string; action: string; detail?: string; af?: string }[]; suspension?: { until?: string | null; reason?: string | null } | null };

async function renderAdminPersonWeb(root: HTMLElement, s: Shell, id: number) {
  const main = adminFrame(root, s, "users", "/admin-users", "Users");
  const url = `/api/admin/people/${id}`;
  const st = { sure: "", reason: "", days: "7", plan: "basic", pdays: "30" };
  let P: Person;
  const load = async () => { P = (await api.old<{ person: Person }>(url)).person; };
  const send = async (path: string, body: unknown, ok: string, method: "POST" | "DELETE" = "POST") => {
    try { await api.old(path, { method, body }); await load(); st.sure = ""; draw(); toast(ok); }
    catch (e) { toast(e instanceof Error ? e.message : "Couldn't do that. Try again."); }
  };
  const draw = () => {
    const st2 = P.stats || {};
    const joined = P.joined || P.created_at;
    const tags = [P.role === "student" ? `<span class="tag bt2">${P.plan && P.plan !== "free" ? P.plan[0].toUpperCase() + P.plan.slice(1) : "Free"}</span>` : "", P.status === "suspended" ? `<span class="tag rt">Suspended</span>` : `<span class="tag gt">Active</span>`, P.links.length ? `<span class="tag gt">${P.role === "parent" ? `Linked to ${plural(P.links.length, "child", "children")}` : "Linked to a parent"}</span>` : ""].join("");
    const nums: [string | number, string][] = P.role === "teacher"
      ? [[st2.rating ? Number(st2.rating).toFixed(1) : "No rating", "Rating"], [n0(st2.reviews_received ?? 0), "Reviews"], [n0(st2.live_classes ?? 0), "Live classes"], [kes(Number(st2.earned_teaching ?? 0)), "Earned teaching"], [n0(st2.resources ?? 0), "Files"]]
      : P.role === "parent" ? [[n0(P.links.length), "Children"], [n0(st2.paid_plans ?? 0), "Plans paid"], [kes(Number(st2.paid_teaching ?? 0)), "Paid for lessons"], [n0(st2.messages_sent ?? 0), "Messages sent"], [n0(st2.tickets ?? 0), "Tickets"]]
        : [[n0(st2.followers ?? 0), "Followers"], [n0(st2.following ?? 0), "Following"], [n0(st2.messages_sent ?? 0), "Messages sent"], [n0(st2.paid_plans ?? 0), "Plans paid"], [n0(st2.tickets ?? 0), "Tickets"]];
    const sure = (k: string, label: string, go: string) => (st.sure === k ? `<button type="button" class="bt" style="background: #C42B2B" data-a="${go}">${label}</button><button type="button" class="bt q" data-a="keep">Keep</button>` : "");
    const suspend = P.status === "suspended"
      ? (st.sure === "lift" ? sure("lift", "Yes, lift it", "liftGo") : `<button type="button" class="bt q" data-a="ask" data-v="lift">Lift suspension</button>`)
      : st.sure === "suspend"
        ? `<div style="display: flex; flex-direction: column; gap: 10px; width: 100%"><label style="display: flex; flex-direction: column; gap: 6px; font-weight: 600">Reason, ${esc(P.firstname)} sees it<input class="inp" id="apReason" value="${esc(st.reason)}" style="height: 40px" placeholder="What they did"></label><label style="display: flex; flex-direction: column; gap: 6px; font-weight: 600">For how long<select class="inp" id="apDays" style="height: 40px">${[["1", "1 day"], ["3", "3 days"], ["7", "7 days"], ["30", "30 days"], ["0", "Until lifted"]].map(([k, l]) => `<option value="${k}"${k === st.days ? " selected" : ""}>${l}</option>`).join("")}</select></label><div style="display: flex; gap: 8px">${sure("suspend", "Suspend", "suspendGo")}</div></div>`
        : `<button type="button" class="bt q" data-a="ask" data-v="suspend">Suspend</button>`;
    const planRow = P.role === "student" ? (st.sure === "plan"
      ? `<div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center"><select class="inp" id="apPlan" aria-label="Plan" style="height: 40px">${["free", "basic", "pro"].map((k) => `<option value="${k}"${k === st.plan ? " selected" : ""}>${k[0].toUpperCase() + k.slice(1)}</option>`).join("")}</select><select class="inp" id="apPDays" aria-label="Days" style="height: 40px">${["7", "30", "90", "365"].map((k) => `<option value="${k}"${k === st.pdays ? " selected" : ""}>${k} days</option>`).join("")}</select><button type="button" class="bt" data-a="planGo">Change plan</button><button type="button" class="bt q" data-a="keep">Cancel</button></div>`
      : `<button type="button" class="bt q" data-a="ask" data-v="plan">Change plan</button>`) : "";
    main.innerHTML = `<a class="bk" href="/admin-users">${ICON("back")}Users</a>
<section class="card prof" aria-label="${esc(P.name)}"><span class="av" style="width: 70px; height: 70px; font-size: 23px">${esc(initials(P.name))}</span><div class="gr" style="min-width: 250px"><h1>${esc(P.name)}</h1><p class="mu">${ROLE[P.role] ?? P.role}, account number ${P.id}.</p><p style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px">${tags}</p></div>
<div style="text-align: right"><p class="mu" style="margin-bottom: 9px">${esc(P.email)}${joined ? `, joined ${esc(when(joined).replace(/, .*/, ""))}` : ""}</p><div style="display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end"><a class="bt" href="/admin_messages">${ICON("messages")}Message</a><a class="bt q" href="/admin-announcements">Send a notice</a></div></div></section>
${kpi(nums)}<div class="gm"><div class="st1">
${P.status === "suspended" ? `<section class="card " aria-labelledby="sus"><div class="hb"><h2 id="sus">Suspended</h2></div><p class="mu">${esc(P.suspension?.reason || "No reason given")}${P.suspension?.until ? `. Until ${esc(when(P.suspension.until))}.` : ". Until an admin lifts it."}</p></section>` : ""}
<section class="card " aria-labelledby="lk"><div class="hb"><h2 id="lk">${P.role === "parent" ? "Children" : P.role === "student" ? "Parents" : "Links"}</h2></div>${P.links.length ? `<ul class="rl">${P.links.map((l) => `<li><span class="av" style="width: 34px; height: 34px">${esc(initials(l.name))}</span><span class="gr"><b>${esc(l.name)}</b><span class="mu bl">${esc(l.relationship || ROLE[l.role] || "")}, ${esc(l.status)}</span></span><a class="pill" href="/admin-users?id=${l.id}">Open</a></li>`).join("")}</ul>` : `<p class="mu">No links.</p>`}</section>
<section class="card " aria-labelledby="lg"><div class="hb"><h2 id="lg">What admins did</h2></div>${P.log.length ? `<ul class="rl">${P.log.slice(0, 8).map((l) => `<li><span class="gr"><b>${esc(l.action)}</b><span class="mu bl">${esc([l.af, when(l.created_at)].filter(Boolean).join(", "))}${l.detail ? `. ${esc(l.detail)}` : ""}</span></span></li>`).join("")}</ul>` : `<p class="mu">Nothing yet.</p>`}</section></div>
<aside class="st1"><section class="card " aria-labelledby="acc"><div class="hb"><h2 id="acc">Account</h2></div><div style="display: flex; flex-wrap: wrap; gap: 8px">${suspend}</div>
${planRow ? `<div style="margin-top: 12px">${planRow}</div>` : ""}
<div style="margin-top: 12px; display: flex; gap: 8px">${st.sure === "out" ? sure("out", "Yes, sign them out", "outGo") : `<button type="button" class="bt q" data-a="ask" data-v="out">Sign out everywhere</button>`}</div>
<p class="mu" style="margin-top: 12px">Deleting an account and changing its type stay on the <a class="tx" href="/admin-users?old=1">full Users page</a>.</p></section></aside></div>`;
  };
  main.innerHTML = `<a class="bk" href="/admin-users">${ICON("back")}Users</a><p class="mu" aria-live="polite">Loading…</p>`;
  try { await load(); draw(); } catch (e) { fail(main, e); return; }
  onClick(main, async (a, v) => {
    switch (a) {
      case "ask": st.sure = v; draw(); if (v === "suspend") document.getElementById("apReason")?.focus(); return;
      case "keep": st.sure = ""; draw(); return;
      case "liftGo": await send(`${url}/action`, { action: "unsuspend" }, "Suspension lifted."); return;
      case "outGo": await send(`${url}/action`, { action: "sign_out" }, "Signed out on every device."); return;
      case "planGo": await send(`${url}/plan`, { plan: st.plan, days: Number(st.pdays) || 30 }, "Plan changed."); return;
      case "suspendGo":
        if (st.reason.trim().length < 3) { toast("Write the reason first. They see it."); document.getElementById("apReason")?.focus(); return; }
        await send(`${url}/action`, { action: "suspend", reason: st.reason.trim(), days: Number(st.days) }, `${P.firstname} is suspended.`); return;
    }
  });
  main.addEventListener("input", (ev) => { const el = ev.target as HTMLInputElement; if (el.id === "apReason") st.reason = el.value; });
  main.addEventListener("change", (ev) => { const el = ev.target as HTMLSelectElement; if (el.id === "apDays") st.days = el.value; if (el.id === "apPlan") st.plan = el.value; if (el.id === "apPDays") st.pdays = el.value; });
}

// ================================================================== Payments, Money tab
export async function renderAdminPaymentsWeb(root: HTMLElement, s: Shell) {
  const main = adminFrame(root, s, "payments", "/admin-payments", "Payments");
  let m: Money, p: Payouts;
  const st = { open: "", reason: "", busy: false };
  const tabs = () => `<nav class="tbs" aria-label="Sections"><a class="tb" href="/admin-payments" aria-current="page">Money</a><a class="tb" href="/admin-payments?tab=missed">Disputes${p.missed ? ` (${p.missed})` : ""}</a><a class="tb" href="/admin-payments?tab=payouts">Pay day</a><a class="tb" href="/admin-payments?tab=refunds">Refunds${p.refunds_count ? ` (${p.refunds_count})` : ""}</a></nav>`;
  const status = (x: Pay) => { const h = hoursSince(x.created_at); const twice = m.items.filter((y) => y.reference && y.reference === x.reference).length > 1; return twice ? `<span class="tag rt">Code used twice</span>` : h >= 24 ? `<span class="tag rt">Waiting ${plural(h, "hour")}</span>` : `<span class="tag ot">Waiting</span>`; };
  const act = (x: Pay) => {
    const k = `${x.kind}:${x.id}`;
    if (st.open === k) return `<span style="display: flex; gap: 6px"><button type="button" class="bt" data-a="confirm" data-v="${k}"${st.busy ? " disabled" : ""}>Confirm</button><button type="button" class="bt q" data-a="rejectAsk" data-v="${k}">Reject</button></span>`;
    if (st.open === `r${k}`) return `<span style="display: flex; gap: 6px; align-items: center"><input class="inp" id="apRej" style="height: 36px; width: 150px" aria-label="Why you reject it" placeholder="Why, they see it" value="${esc(st.reason)}"><button type="button" class="bt" style="background: #C42B2B" data-a="reject" data-v="${k}"${st.busy ? " disabled" : ""}>Reject</button><button type="button" class="tx" data-a="close">Keep</button></span>`;
    return `<button type="button" class="bt" data-a="check" data-v="${k}">Check</button>`;
  };
  const draw = () => {
    const list = m.items.slice().sort((a, b) => a.created_at.localeCompare(b.created_at));
    const mon = m.monthly[m.monthly.length - 1] ?? { month: "", plan: 0, teaching: 0 };
    const tot = Math.max(1, mon.plan + mon.teaching);
    const mname = mon.month ? MONTHS[Number(mon.month.slice(5)) - 1] : MONTHS[new Date().getMonth()];
    main.innerHTML = head("Payments", "Confirm payments, settle disputes and pay teachers.", `<a class="bt q" href="/admin-settings#payments">${ICON("paySettings")}Payment settings</a>`) + tabs()
      + `<section class="g4 mny" style="margin-bottom: 16px" aria-label="Money in ${mname}">${moneyCards(m, p)}</section>
<section class="card " aria-labelledby="ctf"><div class="hb"><h2 id="ctf">Check these first</h2><a class="tx" href="/admin-payments?tab=money">All money in</a></div>${list.length ? `<div class="tbw"><table class="tbl"><thead><tr><th>Who paid</th><th>For</th><th>Amount</th><th>M-Pesa code</th><th>Sent</th><th>Status</th><th><span class="mu"></span></th></tr></thead><tbody>
${list.map((x) => `<tr><td><span class="who"><span class="av" style="width: 36px; height: 36px; ">${esc(initials(x.payer))}</span><span><b class="bl">${esc(x.payer)}</b></span></span></td><td>${esc(x.what)}${x.for && x.for !== x.payer ? ` for ${esc(x.for.split(/\s+/)[0])}` : ""}</td><td><b>${kes(x.amount)}</b></td><td>${esc(x.reference || "None")}</td><td>${esc(when(x.created_at))}</td><td>${status(x)}</td><td>${act(x)}</td></tr>`).join("")}</tbody></table></div>
<p class="mu" style="margin-top: 10px">Check the code in M-Pesa before you confirm. Confirming starts the plan or the lessons; it can't be undone here.</p>` : `<div class="none"><p>No payments waiting. New ones show here.</p></div>`}</section>
<div class="g2" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; margin-top: 16px"><section class="card " aria-labelledby="wm"><div class="hb"><h2 id="wm">Where ${mname}'s money came from</h2></div>
<div style="display: flex; gap: 5px; height: 12px; margin: 4px 0 12px"><i style="flex: ${mon.plan || 0.001}; background: #4361EE; border-radius: 3px"></i><i style="flex: ${mon.teaching || 0.001}; background: #0F766E; border-radius: 3px"></i></div>
<ul class="rl"><li><i style="width: 10px; height: 10px; border-radius: 3px; background: #4361EE"></i><span class="gr"><b>Plans</b><span class="mu bl">${Math.round((mon.plan / tot) * 100)}%</span></span><b>${kes(mon.plan)}</b></li><li><i style="width: 10px; height: 10px; border-radius: 3px; background: #0F766E"></i><span class="gr"><b>Private lessons</b><span class="mu bl">${Math.round((mon.teaching / tot) * 100)}%</span></span><b>${kes(mon.teaching)}</b></li></ul></section>
<section class="card " aria-labelledby="pd"><div class="hb"><h2 id="pd">Pay day</h2></div><p><b class="n">${kes(p.owed)}</b></p><p class="mu" style="margin: 4px 0 12px">To ${plural(p.owed_teachers, "teacher")} on ${payDay(p.next_pay_day)}. It grows until the end of the month.</p><a class="bt q" href="/admin-payments?tab=payouts">See who gets paid</a></section></div>`;
    setCount("payments", m.summary.pending);
  };
  main.innerHTML = head("Payments", "Loading…") + `<p class="mu" aria-live="polite">Loading payments…</p>`;
  try { [m, p] = await loadMoney(); draw(); } catch (e) { fail(main, e); return; }
  const decide = async (k: string, action: "confirm" | "reject") => {
    const [kind, id] = k.split(":");
    const x = m.items.find((y) => y.kind === kind && String(y.id) === id);
    if (action === "reject" && st.reason.trim().length < 3) { toast("Write why first. The family sees it."); document.getElementById("apRej")?.focus(); return; }
    st.busy = true; draw();
    try {
      await api.old(`${kind === "plan" ? "/api/admin/payments/" : "/api/admin/tutoring-payments/"}${id}`, { method: "POST", body: { action, note: action === "reject" ? st.reason.trim() : "" } });
      [m, p] = await loadMoney();
      toast(action === "confirm" ? `Confirmed ${x ? `${kes(x.amount)} from ${x.payer.split(/\s+/)[0]}` : "the payment"}.` : "Rejected. They have been told why.");
    } catch (e) { toast(e instanceof Error ? e.message : "Couldn't do that. Try again."); }
    st.busy = false; st.open = ""; st.reason = ""; draw();
  };
  onClick(main, async (a, v) => {
    if (a === "check") { st.open = v; draw(); }
    if (a === "close") { st.open = ""; draw(); }
    if (a === "rejectAsk") { st.open = `r${v}`; draw(); document.getElementById("apRej")?.focus(); }
    if (a === "confirm") await decide(v, "confirm");
    if (a === "reject") await decide(v, "reject");
  });
  main.addEventListener("input", (ev) => { const el = ev.target as HTMLInputElement; if (el.id === "apRej") st.reason = el.value; });
}

// ================================================================== Support
type Ticket = { id: number; subject: string; preview: string; name: string; category: string; priority: string; last_at: string; status: string };
type Sup = { tickets: Ticket[]; counts: { needs: number; waiting: number; resolved: number }; kpis: { needs: number; urgent: number; waiting_on_person: number; resolved_7: number; first_reply_min: number }; categories: string[] };
const KIND: Record<string, string> = { safety: "Safety", payment: "Payment or plan", billing: "Payment or plan", account: "Account", technical: "Not working", academic: "Learning", linking: "Linking a child", teaching: "Teaching", other: "Other" };
const PRI: Record<string, [string, string]> = { urgent: ["Urgent", "tag rt"], high: ["High", "tag ot"], normal: ["Normal", "tag"], low: ["Low", "tag"] };

export async function renderAdminSupportWeb(root: HTMLElement, s: Shell) {
  const main = adminFrame(root, s, "support", "/admin_support", "Support");
  const st = { tab: "needs", q: "", pri: "", d: null as Sup | null };
  let t = 0;
  const load = async () => { const p = new URLSearchParams({ tab: st.tab, sort: "urgent" }); if (st.q) p.set("q", st.q); if (st.pri) p.set("priority", st.pri); st.d = await api.old<Sup>(`/api/admin/support?${p}`); };
  const mins = (n: number) => (n >= 60 ? `${Math.floor(n / 60)} h ${n % 60} min` : `${n} min`);
  const rows = () => {
    const d = st.d!;
    return `<section class="card" aria-label="Tickets"><div class="tbw"><div class="dtb" role="table"><div class="dr dh" role="row" style="grid-template-columns: 2.5fr 1.5fr 1.1fr 1.1fr .8fr 72px"><span role="columnheader">Ticket</span><span role="columnheader">From</span><span role="columnheader">Kind</span><span role="columnheader">Last message</span><span role="columnheader">Priority</span><span role="columnheader"></span></div>
${d.tickets.map((x) => `<div class="dr" role="row" style="grid-template-columns: 2.5fr 1.5fr 1.1fr 1.1fr .8fr 72px"><span role="cell"><b class="bl">${esc(x.subject)}</b><span class="mu">${esc(x.preview.length > 90 ? `${x.preview.slice(0, 88)}…` : x.preview)}</span></span><span role="cell"><span class="who"><span class="av">${esc(initials(x.name))}</span><span>${esc(x.name)}</span></span></span><span role="cell">${esc(KIND[x.category] ?? x.category)}</span><span role="cell">${esc(when(x.last_at))}</span><span role="cell"><span class="${(PRI[x.priority] ?? PRI.normal)[1]}">${(PRI[x.priority] ?? PRI.normal)[0]}</span></span><span role="cell"><a class="pill" href="/admin_support?t=${x.id}">Open</a></span></div>`).join("")}</div></div>
${d.tickets.length ? "" : `<p class="mu" style="padding: 14px 0 0">${st.q || st.pri ? "No ticket matches." : st.tab === "needs" ? "No tickets need you. Well done." : "Nothing here."}</p>`}</section>`;
  };
  const draw = () => {
    const d = st.d!, k = d.kpis;
    main.innerHTML = head("Support", "Answer tickets, set priority, solve.")
      + kpi([[n0(k.needs), "Need you"], [n0(k.urgent), "Urgent"], [n0(k.waiting_on_person), "Waiting on them"], [n0(k.resolved_7), "Solved this week"], [k.first_reply_min ? mins(k.first_reply_min) : "Under a minute", "First reply, on average"]])
      + `<div class="tbs" role="group" aria-label="Sections">${[["needs", `Need you (${d.counts.needs})`], ["waiting", `Waiting on them (${d.counts.waiting})`], ["resolved", `Solved (${d.counts.resolved})`]].map(([key, l]) => `<button type="button" class="tb" aria-pressed="${st.tab === key}" data-a="tab" data-v="${key}">${l}</button>`).join("")}</div>
<div class="fbar"><label class="fld">${ICON("search")}<input type="search" id="asQ" aria-label="Search tickets" placeholder="Words, name or ticket number" value="${esc(st.q)}"></label><select class="inp" aria-label="Priority" id="asPri">${[["", "Any priority"], ["urgent", "Urgent"], ["high", "High"], ["normal", "Normal"], ["low", "Low"]].map(([key, l]) => `<option value="${key}"${key === st.pri ? " selected" : ""}>${l}</option>`).join("")}</select></div><div id="asRows">${rows()}</div>`;
    setCount("support", d.counts.needs);
  };
  main.innerHTML = head("Support", "Loading…") + `<p class="mu" aria-live="polite">Loading tickets…</p>`;
  try { await load(); draw(); } catch (e) { fail(main, e); return; }
  onClick(main, async (a, v) => { if (a === "tab") { st.tab = v; await load().catch(() => toast("Couldn't load tickets.")); draw(); } });
  main.addEventListener("change", async (ev) => { const el = ev.target as HTMLSelectElement; if (el.id === "asPri") { st.pri = el.value; await load().catch(() => {}); put("asRows", rows()); } });
  main.addEventListener("input", (ev) => {
    const el = ev.target as HTMLInputElement;
    if (el.id !== "asQ") return;
    st.q = el.value.trim();
    clearTimeout(t); t = window.setTimeout(async () => { await load().catch(() => {}); put("asRows", rows()); }, 300);
  });
}
