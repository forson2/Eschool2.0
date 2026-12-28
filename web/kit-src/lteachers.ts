// Teachers, lessons, plans and paying, from the learner design (Web-Teachers, Web-Teachers-solo, Web-Teacher,
// Web-Teacher-request, Web-My-lessons, Web-Plans, Web-Pay, Web-Pay-status). Same data and rules as the app:
// /api/tutoring (requests, lessons, paying for lessons), /api/learner/plan (plans and payments).
// Money is always KES with its status. Learners and parents pay Eschool, never the teacher, and pay for lessons
// only after the teacher accepts. Lessons happen in Eschool calls.
//   /teachers  ?t=<id> a teacher   ?ask=<id> ask for lessons   ?mine=1 my lessons   ?pay=<engagement> pay for lessons
//   /plans     ?pay=<plan>&days=<n> pay for a plan
import { api, type Shell } from "./api";
import { learnerFrame, toast } from "./lframe";
import { IC, avatar, back, card, errMsg, failPage, head, none2, onAct, plural } from "./licons";
import { esc } from "./ui";

type TCard = { id: number; name: string; avatar_url?: string | null; headline: string; subjects: string[]; accepting: boolean; score: number | null; sessions_done: number; attendance_rate: number | null; rate: number | null; rating_count?: number; bio?: string; levels?: string[]; qualifications?: string[]; experience_label?: string; response_hours?: number | null; matches?: Record<string, { score: number; reasons: string[] }> };
type Lesson = { id: number; starts_at: string; status: string; topic?: string; parent_rating?: number | null };
type Eng = { id: number; status: string; subject: string; sessions_per_week: number; rate: number | null; teacher_note?: string | null; teacher_id?: number; teacher: { name: string; avatar_url?: string | null; id?: number }; sessions?: Lesson[]; payments?: { status: string; sessions: number; reference: string; amount?: number; created_at?: string }[]; sessions_paid: number; sessions_used: number; sessions_left: number };
type PayOpt = { ready: boolean; currency: string; paybill?: string; till?: string; account_name?: string; confirm_time?: string; card?: boolean; mpesa_prompt?: boolean };
type Mine = { engagements: Eng[]; payment: PayOpt; packs: number[] };
type Plan = { key: string; name: string; tagline: string; features: string[]; missing?: string[]; ads?: boolean; prices?: { days: number; amount: number }[] };
type PlanData = { independent: boolean; has_parent: boolean; current: { key: string; name: string; time_left?: string | null; expires_on?: string | null; expired_plan?: string | null }; options: PayOpt & { plans: Plan[]; free_plan: Plan; any_ready?: boolean }; payments: { id: number; plan_name: string; days: number; amount: number; reference: string; paid_with?: string; status: string; note?: string | null; created_at: string }[] };

const kes = (n: number | null | undefined) => `KES ${Number(n || 0).toLocaleString("en-GB", { maximumFractionDigits: 0 })}`;
const STATUS: Record<string, [string, string]> = { pending: ["Being checked", "tag wt"], confirmed: ["Confirmed", "tag gt"], paid: ["Confirmed", "tag gt"], rejected: ["Not confirmed", "tag bd"], failed: ["Not confirmed", "tag bd"], cancelled: ["Cancelled", "tag"] };
const payTag = (s: string) => { const [t, c] = STATUS[s] || [s, "tag"]; return `<span class="${c}"${c === "tag wt" ? ' style="background: #FEF6E6; color: #8A5200"' : c === "tag bd" ? ' style="background: #FDECEC; color: #A82424"' : ""}>${t}</span>`; };
const ENG: Record<string, [string, string]> = { pending: ["Waiting for an answer", "#8A5200"], accepted: ["Accepted", "#2F49C9"], active: ["Active", "#0F7A60"], declined: ["Declined", "#A82424"], cancelled: ["Withdrawn", "#5A6278"], ended: ["Ended", "#5A6278"], completed: ["Finished", "#5A6278"] };
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Nairobi", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true }).replace(/ (am|pm)$/i, (m) => m.toLowerCase());
const len = (d: number) => (d === 30 ? "30 days" : d === 90 ? "90 days" : d === 365 ? "1 year" : `${d} days`);
const where = (o: PayOpt) => (o.paybill ? `Paybill ${o.paybill}, account ${o.account_name || "Eschool"}` : o.till ? `Till number ${o.till}` : "");
const T = { s: null as unknown as Shell, list: [] as TCard[], subjects: [] as string[], mine: null as Mine | null, subj: "", tap: "" };

function teacherCard(t: TCard) {
  const why = T.subj && t.matches?.[T.subj]?.reasons?.[0];
  return `<section class="card" style="display: flex; flex-direction: column; gap: 6px"><div style="display: flex; gap: 11px; align-items: center">${avatar(t.name, t.avatar_url, 42)}<span class="gr"><b class="bl">${esc(t.name)}</b><span class="mu">${esc(t.headline || t.subjects.join(", "))}</span></span></div>
${why ? `<p class="mu">${esc(why)}</p>` : t.bio ? `<p class="mu">${esc(t.bio.length > 90 ? `${t.bio.slice(0, 88)}…` : t.bio)}</p>` : ""}<div class="chs">${t.subjects.slice(0, 3).map((x) => `<span class="tag">${esc(x)}</span>`).join("")}${t.accepting ? `<span class="tag gt">Taking learners</span>` : `<span class="tag">Not taking learners</span>`}</div>
<div class="kpi" style="margin: 6px 0"><div><b>${t.score ?? "New"}</b><span class="mu">Score</span></div><div><b>${t.sessions_done}</b><span class="mu">Lessons</span></div><div><b>${t.rate ? kes(t.rate) : "Agree"}</b><span class="mu">${t.rate ? "a lesson" : "price with them"}</span></div></div>
<div style="display: flex; gap: 8px; margin-top: auto">${t.accepting ? `<a class="bt" style="flex: 1; justify-content: center" href="/teachers?ask=${t.id}">Ask for lessons</a>` : ""}<a class="bt q" href="/teachers?t=${t.id}">About</a></div></section>`;
}
function listPage(main: HTMLElement) {
  const act = (T.mine?.engagements || []).find((e) => e.status === "active");
  const next = act?.sessions?.filter((s) => s.status === "scheduled").sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  const list = T.list.filter((t) => !T.subj || t.subjects.includes(T.subj)).sort((a, b) => (T.subj ? (b.matches?.[T.subj]?.score ?? 0) - (a.matches?.[T.subj]?.score ?? 0) : 0));
  main.innerHTML = head("Teachers", "Your parent can hire teachers for you. You can ask for lessons too.", `<select class="inp" id="tsS" aria-label="Subject"><option value="">All subjects</option>${T.subjects.map((x) => `<option${x === T.subj ? " selected" : ""}>${esc(x)}</option>`).join("")}</select><a class="bt q" href="/teachers?mine=1">My lessons${(T.mine?.engagements || []).some((e) => ["pending", "accepted", "active"].includes(e.status)) ? ` (${(T.mine?.engagements || []).filter((e) => ["pending", "accepted", "active"].includes(e.status)).length})` : ""}</a>`)
    + (act ? `<div class="deep" style="margin-bottom: 16px">${avatar(act.teacher.name, act.teacher.avatar_url, 42)}<span class="gr"><b class="bl" style="font-size: 16px">${esc(act.teacher.name)}, your ${esc(act.subject)} teacher</b><span>${next ? `Next lesson ${when(next.starts_at)}.` : "No lesson booked yet."} ${plural(act.sessions_left, "lesson")} left.</span></span><a class="bt w" href="/teachers?mine=1">My lessons</a></div>` : "")
    + `<h2 style="font-size: 16px; margin: 0 0 10px">Teachers you can ask</h2>${list.length ? `<div class="g3p eqh">${list.slice(0, 60).map(teacherCard).join("")}</div>` : none2("users", "No teachers for this subject yet", "Try All subjects.")}`;
}

async function teacherPage(main: HTMLElement, id: number) {
  let t: TCard;
  try { t = (await api.old<{ teacher: TCard }>(`/api/tutoring/teachers/${id}`)).teacher; } catch (e) { main.innerHTML = back("/teachers", "Teachers") + none2("users", "This teacher isn't here", errMsg(e, "")); return; }
  const live = await api.old<{ classes: { id: number; title: string; state: string; scheduled_at: string }[] }>(`/api/users/${id}/live-classes`).catch(() => ({ classes: [] }));
  const now = (live.classes || []).find((c) => c.state === "live");
  main.innerHTML = back("/teachers", "Teachers") + `<section class="card" style="display: flex; gap: 18px; align-items: center; flex-wrap: wrap; margin-bottom: 16px">${avatar(t.name, t.avatar_url, 72)}<span class="gr"><b class="bl" style="font-size: 22px; line-height: 28px">${esc(t.name)}</b><span class="mu">${esc(t.headline || "")}${t.experience_label ? `, ${esc(t.experience_label)}` : ""}</span><span class="chs" style="margin-top: 8px">${t.subjects.map((x) => `<span class="tag">${esc(x)}</span>`).join("")}${t.accepting ? `<span class="tag gt">Taking new learners</span>` : ""}</span></span><a class="bt q" href="/messages?u=${t.id}">${IC("chat", 16)}Message</a>${t.accepting ? `<a class="bt" href="/teachers?ask=${t.id}">Ask for lessons</a>` : ""}</section>
<div class="kpi" style="margin-bottom: 16px"><div><b>${t.score ?? "New"}</b><span class="mu">Eschool score</span></div><div><b>${t.sessions_done}</b><span class="mu">Lessons taught</span></div><div><b>${t.attendance_rate != null ? `${t.attendance_rate}%` : "—"}</b><span class="mu">Lessons held</span></div><div><b>${t.response_hours ? `${t.response_hours} h` : "—"}</b><span class="mu">Answers within</span></div><div><b>${t.rate ? kes(t.rate) : "Agree"}</b><span class="mu">${t.rate ? "A lesson" : "Price with them"}</span></div></div>
<div class="gm"><div class="st1">${card("ab", "About", `<p>${esc(t.bio || "This teacher hasn't written about themselves yet.")}</p>`)}${card("dt", "Details", `<ul class="rl"><li><span class="gr mu">Grades</span><b>${esc((t.levels || []).join(", ") || "—")}</b></li><li><span class="gr mu">Qualifications</span><b>${esc((t.qualifications || []).join(", ") || "—")}</b></li></ul>`)}</div>
<aside class="st1">${now ? card("ln", "Live now", `<p style="margin-bottom: 10px"><b>${esc(now.title)}</b></p><a class="bt" href="/live?watch=${now.id}">${IC("video", 16)}Join</a>`) : ""}${card("hw", "How lessons work", `<p class="mu">You ask, the teacher answers. Once they accept, you or your parent pay Eschool for the lessons, never the teacher. Lessons happen in an Eschool call.</p>`)}<a class="tx" href="/profile/${t.id}">See the full profile</a></aside></div>`;
}

function askPage(main: HTMLElement, t: TCard) {
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const pick = new Set<string>();
  const draw = (msg = "", subj = t.subjects[0] || "", week = 1, text = "") => {
    main.innerHTML = back(`/teachers?t=${t.id}`, esc(t.name)) + head("Ask for lessons", `${t.rate ? `${kes(t.rate)} a lesson` : "Agree the price with the teacher"}, in an Eschool call.`)
      + `<div class="gm"><form class="card" id="askF"><h2 style="margin-bottom: 12px">Your request</h2><div class="g2" style="gap: 14px"><label class="lab">Subject<select name="subject">${t.subjects.map((x) => `<option${x === subj ? " selected" : ""}>${esc(x)}</option>`).join("")}</select></label><label class="lab">Lessons a week<select name="week">${[1, 2, 3, 4, 5].map((n) => `<option${n === week ? " selected" : ""}>${n}</option>`).join("")}</select></label></div>
<p class="lab" style="margin: 16px 0 8px">When are you free?</p><div class="chs">${days.map((d) => `<button type="button" class="ch" aria-pressed="${pick.has(d)}" data-a="day" data-v="${d}">${d}</button>`).join("")}</div>
<label class="lab" style="margin-top: 14px">Your message<textarea name="message" maxlength="600" placeholder="I'd like help with…">${esc(text)}</textarea></label><p class="err" role="alert" style="margin-top: 8px">${esc(msg)}</p><div class="act2"><button class="bt">Send request</button><span class="mu">Nothing to pay yet.</span></div></form>
<aside class="st1">${card("whn", "What happens next", `<ol class="rl" style="list-style: none; padding: 0">${[`${esc(t.name)} answers.`, "You or your parent choose how many lessons and pay Eschool.", "The teacher books your lessons and they show on your schedule.", "You learn in an Eschool call."].map((x, i) => `<li><i style="width: 22px; height: 22px; border-radius: 50%; background: #EEF1FE; color: #2F49C9; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600; flex: none">${i + 1}</i><span class="gr">${x}</span></li>`).join("")}</ol>`)}${card("yms", "Your money is safe", `<p class="mu">Eschool holds it until each lesson happens. Lessons that don't happen are refunded.</p>`)}</aside></div>`;
  };
  const read = () => { const f = new FormData(document.getElementById("askF") as HTMLFormElement); return { subject: String(f.get("subject") || ""), week: Number(f.get("week") || 1), message: String(f.get("message") || "") }; };
  draw();
  onAct(main, (a, v) => { if (a !== "day") return; const r = read(); if (pick.has(v)) pick.delete(v); else pick.add(v); draw("", r.subject, r.week, r.message); });
  main.addEventListener("submit", async (ev) => {
    ev.preventDefault(); const r = read();
    try {
      await api.old("/api/tutoring", { method: "POST", body: { teacher_id: t.id, child_id: Number(T.s.user_id), subject: r.subject, mode: "online", sessions_per_week: r.week, preferred_times: [...pick].join(", "), goals: "", message: r.message.trim() } });
      sessionStorage.setItem("esToast", `Request sent to ${t.name}`); location.href = "/teachers?mine=1";
    } catch (e) { draw(errMsg(e), r.subject, r.week, r.message); }
  });
}

function minePage(main: HTMLElement) {
  const all = T.mine?.engagements || [];
  const open = all.filter((x) => ["pending", "accepted", "active"].includes(x.status));
  const closed = all.filter((x) => !["pending", "accepted", "active"].includes(x.status)).slice(0, 4);
  const one = (x: Eng) => {
    const [st, col] = ENG[x.status] || [x.status, "#5A6278"];
    const up = (x.sessions || []).filter((s) => s.status === "scheduled").sort((a, b) => a.starts_at.localeCompare(b.starts_at)).slice(0, 3);
    const done = (x.sessions || []).filter((s) => s.status === "completed").slice(-2);
    return `<section class="card"><div style="display: flex; gap: 11px; align-items: center">${avatar(x.teacher.name, x.teacher.avatar_url, 42)}<span class="gr"><b class="bl">${esc(x.teacher.name)}</b><span class="mu">${esc(x.subject)}${x.rate ? `, ${kes(x.rate)} a lesson` : ""}${x.status === "active" ? `, ${x.sessions_left} of ${x.sessions_paid} lessons left` : ""}</span></span><span class="tag" style="color: ${col}">${st}</span></div>
${x.teacher_note ? `<p class="mu" style="margin-top: 10px">“${esc(x.teacher_note)}”</p>` : ""}
${up.length ? `<ul class="rl" style="margin-top: 8px">${up.map((s) => `<li><i class="tile" style="width: 36px; height: 36px; background: #6D3FC4; color: #FFFFFF">${IC("video", 16)}</i><span class="gr"><b>${esc(s.topic || "Lesson")}</b><span class="mu bl">${when(s.starts_at)}</span></span><button type="button" class="pill" data-a="cancelLesson" data-v="${s.id}">${T.tap === `l${s.id}` ? "Tap again to cancel" : "Cancel"}</button></li>`).join("")}</ul><p class="mu" style="margin-top: 6px">Your teacher calls you in Eschool at the lesson time.</p>` : ""}
${done.filter((s) => !s.parent_rating).map((s) => `<div style="margin-top: 10px"><p class="mu">How was “${esc(s.topic || "the lesson")}”?</p><div style="display: flex; gap: 6px; margin-top: 6px">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="pill" data-a="rate" data-v="${s.id}|${n}" aria-label="${n} of 5">${n}</button>`).join("")}</div></div>`).join("")}
${(x.payments || []).length ? `<ul class="rl" style="margin-top: 8px">${(x.payments || []).slice(-3).map((p) => `<li><span class="gr"><b>${plural(p.sessions, "lesson")}</b><span class="mu bl">Ref ${esc(p.reference || "—")}</span></span>${p.amount ? `<b>${kes(p.amount)}</b>` : ""}${payTag(p.status)}</li>`).join("")}</ul>` : ""}
<div class="act2">${["accepted", "active"].includes(x.status) && x.rate ? `<a class="bt" href="/teachers?pay=${x.id}">Pay for lessons</a>` : ""}${x.status === "pending" || x.status === "accepted" ? `<button type="button" class="tx" style="color: #A82424" data-a="withdraw" data-v="${x.id}">${T.tap === `e${x.id}` ? "Tap again to withdraw" : "Withdraw request"}</button>` : ""}${x.status === "active" ? `<a class="tx" style="color: #A82424" href="/teachers?end=${x.id}">End lessons</a>` : ""}</div></section>`;
  };
  main.innerHTML = back("/teachers", "Teachers") + head("My lessons", "Lessons with your own teachers.")
    + `<div class="gm"><div class="st1">${open.length ? open.map(one).join("") : none2("users", "No lessons yet", "Ask a teacher for lessons. Nothing to pay until they accept.", `<a class="bt" href="/teachers">Find a teacher</a>`)}${closed.length ? card("past", "Earlier", `<ul class="rl">${closed.map((x) => `<li>${avatar(x.teacher.name, x.teacher.avatar_url)}<span class="gr"><b>${esc(x.teacher.name)}</b><span class="mu bl">${esc(x.subject)}</span></span><span class="tag">${(ENG[x.status] || [x.status])[0]}</span></li>`).join("")}</ul>`) : ""}</div>
<aside class="st1">${card("fr", "Fair rules", `<ul class="rl"><li><span class="gr"><b>Teacher doesn't come</b><span class="mu bl">You're refunded</span></span></li><li><span class="gr"><b>You don't come</b><span class="mu bl">The teacher is paid after waiting 15 minutes</span></span></li><li><span class="gr"><b>Nobody is sure</b><span class="mu bl">An Eschool admin looks at the call and decides</span></span></li></ul>`)}${card("bal", "Before a lesson", `<p class="mu">Check your internet, bring your book, and write one question you want answered.</p>`)}</aside></div>`;
}

async function endPage(main: HTMLElement, x: Eng) {
  const pv = await api.old<{ refund_lessons?: number; refund_amount?: number; message?: string }>(`/api/tutoring/${x.id}/end-preview`).catch(() => null);
  main.innerHTML = back("/teachers?mine=1", "My lessons") + head(`End lessons with ${esc(x.teacher.name)}?`, "This can't be undone.")
    + `<section class="card" style="max-width: 640px">${pv?.refund_lessons ? `<p>${plural(pv.refund_lessons, "lesson")} you paid for but didn't use will be refunded${pv.refund_amount ? `: <b>${kes(pv.refund_amount)}</b>, being checked by Eschool` : ""}.</p>` : `<p>No unused lessons to refund.</p>`}<label class="lab" style="margin-top: 14px">Why are you stopping?<textarea id="endR" maxlength="400" placeholder="It helps Eschool and the teacher"></textarea></label><p class="err" role="alert" id="endE" style="margin-top: 8px"></p><div class="act2"><button type="button" class="bt" style="background: #C42B2B" data-a="end">Yes, end lessons</button><a class="tx" href="/teachers?mine=1">Keep my lessons</a></div></section>`;
  onAct(main, async (a) => {
    if (a !== "end") return;
    const r = (document.getElementById("endR") as HTMLTextAreaElement).value.trim();
    if (!r) { document.getElementById("endE")!.textContent = "Tell us why you're stopping."; return; }
    try { const d = await api.old<{ refund_lessons?: number }>(`/api/tutoring/${x.id}/cancel`, { method: "POST", body: { reason: r } }); sessionStorage.setItem("esToast", d.refund_lessons ? `Lessons ended. ${plural(d.refund_lessons, "lesson")} to refund.` : "Lessons ended."); location.href = "/teachers?mine=1"; }
    catch (e) { document.getElementById("endE")!.textContent = errMsg(e); }
  });
}

// ---------------------------------------------------------------- paying (for lessons, or for a plan)
function payForm(o: PayOpt, total: number, what: string, sub: string, side = "") {
  const w = where(o);
  return `<div class="gm"><form class="card" id="payF"><h2 style="margin-bottom: 12px">Pay with M-Pesa</h2>${!w ? `<div class="say w" style="margin-top: 0">${IC("warn", 18)}<span class="gr"><b>Paying with M-Pesa isn't open yet.</b>Eschool is setting it up. ${o.card ? "You can pay by card, or ask" : "Ask"} a parent to pay from their account, or try again later.</span></div>${o.card ? `<div class="act2"><button type="button" class="bt" data-a="card">Pay by card</button></div>` : ""}` : `<ol class="rl" style="list-style: none; padding: 0"><li><span class="gr">1. Open M-Pesa and pay <b>${kes(total)}</b>${w ? ` to ${esc(w)}` : ""}.</span></li><li><span class="gr">2. Type the M-Pesa code from the message below.</span></li></ol>
<div class="g2" style="gap: 14px; margin-top: 12px"><label class="lab">M-Pesa code<input name="ref" maxlength="20" placeholder="QJK3X7Y2AB" autocomplete="off" style="text-transform: uppercase"></label><label class="lab">Phone you paid from<input name="phone" maxlength="15" inputmode="tel" placeholder="07..."></label></div><p class="err" role="alert" id="payE" style="margin-top: 8px"></p><div class="act2"><button class="bt">I've paid</button>${o.card ? `<button type="button" class="bt q" data-a="card">Pay by card instead</button>` : ""}</div><p class="mu" style="margin-top: 10px">Eschool checks it ${esc(o.confirm_time || "soon")}. Until then it shows as being checked.</p>`}</form>
<aside class="st1">${card("yo", "Your order", `<ul class="rl"><li><span class="gr mu">${esc(what)}</span><b>${kes(total)}</b></li><li><span class="gr mu">Eschool fee</span><b>KES 0</b></li><li><span class="gr"><b>Total</b></span><b style="font-size: 20px">${kes(total)}</b></li></ul><p class="mu" style="margin-top: 8px">${esc(sub)}</p>`)}${card("stp", "Safe to pay", `<p class="mu">You pay Eschool, never the teacher. Eschool holds lesson money until each lesson happens. Lessons that don't happen are refunded.</p>`)}${side}</aside></div>`;
}
function lessonsPay(main: HTMLElement, x: Eng, packs: number[], o: PayOpt) {
  let pack = packs.includes(4) ? 4 : packs[0] || 1;
  const draw = () => {
    main.innerHTML = back("/teachers?mine=1", "My lessons") + head("Pay for lessons", `With ${esc(x.teacher.name)}, ${esc(x.subject)}, ${kes(x.rate)} a lesson.`)
      + `<div class="chs" style="margin-bottom: 14px" role="group" aria-label="How many lessons">${packs.map((n) => `<button type="button" class="ch" aria-pressed="${n === pack}" data-a="pack" data-v="${n}">${plural(n, "lesson")}</button>`).join("")}</div>`
      + payForm(o, (x.rate || 0) * pack, plural(pack, "lesson"), `${esc(x.teacher.name)} can book them once it's confirmed.`, card("aap", "Ask a parent", `<p class="mu">A linked parent can pay from their own account instead.</p>`));
  };
  draw();
  onAct(main, async (a, v) => {
    if (a === "pack") { pack = Number(v); draw(); }
    else if (a === "card") {
      try { const d = await api.old<{ redirect?: string }>(`/api/tutoring/${x.id}/pay/online`, { method: "POST", body: { method: "card", sessions: pack } }); if (d.redirect) window.open(d.redirect, "_blank", "noopener"); toast("Finish paying in the new tab. It shows here once confirmed."); }
      catch (e) { toast(errMsg(e)); }
    }
  });
  main.addEventListener("submit", async (ev) => {
    ev.preventDefault(); const f = new FormData(ev.target as HTMLFormElement);
    const ref = String(f.get("ref") || "").trim().toUpperCase(), phone = String(f.get("phone") || "").trim();
    if (ref.length < 8) { document.getElementById("payE")!.textContent = "Type the M-Pesa code from your message (10 letters and numbers)."; return; }
    try { await api.old(`/api/tutoring/${x.id}/pay`, { method: "POST", body: { sessions: pack, reference: ref, phone } }); sessionStorage.setItem("esToast", "Payment sent. Eschool is checking it."); location.href = "/teachers?mine=1"; }
    catch (e) { document.getElementById("payE")!.textContent = errMsg(e); }
  });
}

async function plansPage(main: HTMLElement) {
  let d: PlanData;
  try { d = await api.old<PlanData>("/api/learner/plan"); } catch (e) { failPage(main, "Plans", e); return; }
  const q = new URLSearchParams(location.search);
  const pk = q.get("pay");
  let days = Number(q.get("days") || 90);
  const plans = [d.options.free_plan, ...d.options.plans];
  if (pk) {
    const p = d.options.plans.find((x) => x.key === pk);
    if (!p) { location.href = "/plans"; return; }
    const pr = () => p.prices?.find((x) => x.days === days) || p.prices?.[0];
    const draw = () => {
      main.innerHTML = back("/plans", "Plans") + head(`Pay for ${esc(p.name)}`, `${len(pr()?.days || days)}. You can pay yourself, or a parent can pay from their account.`)
        + `<div class="seg" role="group" aria-label="How long" style="margin: 0 0 14px; width: max-content">${(p.prices || []).map((x) => `<button type="button" aria-pressed="${x.days === (pr()?.days ?? days)}" data-a="days" data-v="${x.days}">${len(x.days)}</button>`).join("")}</div>`
        + payForm(d.options, pr()?.amount || 0, `${p.name}, ${len(pr()?.days || days)}`, "Your plan starts as soon as Eschool confirms it.");
    };
    draw();
    onAct(main, async (a, v) => {
      if (a === "days") { days = Number(v); draw(); }
      else if (a === "card") { try { const r = await api.old<{ redirect: string }>("/api/parent/payments/online", { method: "POST", body: { plan: p.key, days: pr()?.days, method: "card" } }); window.open(r.redirect, "_blank", "noopener"); toast("Finish paying in the new tab."); } catch (e) { toast(errMsg(e)); } }
    });
    main.addEventListener("submit", async (ev) => {
      ev.preventDefault(); const f = new FormData(ev.target as HTMLFormElement);
      const ref = String(f.get("ref") || "").trim().toUpperCase(), phone = String(f.get("phone") || "").trim();
      if (ref.length < 8) { document.getElementById("payE")!.textContent = "Type the M-Pesa code from your message (10 letters and numbers)."; return; }
      try { await api.old("/api/parent/payments", { method: "POST", body: { plan: p.key, days: pr()?.days, reference: ref, phone } }); sessionStorage.setItem("esToast", "Payment sent. Eschool is checking it."); location.href = "/plans"; }
      catch (e) { document.getElementById("payE")!.textContent = errMsg(e); }
    });
    return;
  }
  const cur = d.current;
  const draw = () => {
    main.innerHTML = head("Plans", "You can pay yourself, or your parent can pay from their account.", `<div class="seg" role="group" aria-label="How long">${[30, 90, 365].map((n) => `<button type="button" aria-pressed="${n === days}" data-a="days" data-v="${n}">${len(n)}</button>`).join("")}</div>`)
      + (cur.key !== "free" ? `<div class="deep" style="margin-bottom: 16px">${IC("ok", 22)}<span class="gr"><b class="bl" style="font-size: 16px">You are on ${esc(cur.name)}${cur.expires_on ? ` until ${new Date(cur.expires_on).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}` : ""}</b><span>${esc(cur.time_left || "")}</span></span><a class="bt w" href="/plans?pay=${esc(cur.key)}&days=${days}">Extend ${esc(cur.name)}</a></div>` : cur.expired_plan ? `<div class="say w" style="margin: 0 0 16px">${IC("warn", 18)}<span class="gr"><b>Your ${esc(cur.expired_plan)} plan ended.</b>You're on Free now. Choose a plan to get it back.</span></div>` : "")
      + `<div class="g3p eqh">${plans.map((p) => { const pr = p.prices?.find((x) => x.days === days) || p.prices?.[0]; const mine = cur.key === p.key; return `<section class="card" style="display: flex; flex-direction: column; gap: 4px;${mine ? " border: 2px solid #4361EE" : ""}"><div class="hb"><b style="font-size: 16px">${esc(p.name)}</b>${mine ? `<span class="tag" style="background: #EEF1FE; color: #2F49C9">Your plan</span>` : ""}</div><span class="mu">${esc(p.tagline)}</span><p style="margin: 10px 0"><b style="font-size: 26px">${pr ? kes(pr.amount) : "KES 0"}</b>${pr ? ` <span class="mu">for ${len(pr.days)}</span>` : ""}</p><ul class="rl" style="margin-bottom: 12px">${p.features.map((f) => `<li style="padding: 5px 0">${IC("check", 15).replace("display: block", "display: block; color: #0F7A60")}<span class="gr">${esc(f)}</span></li>`).join("")}${(p.missing || []).map((f) => `<li style="padding: 5px 0; color: #8A91A6">${IC("x", 15)}<span class="gr">No ${esc(f.charAt(0).toLowerCase() + f.slice(1))}</span></li>`).join("")}</ul>${p.key === "free" ? `<span class="mu" style="margin-top: auto; text-align: center">Always free</span>` : `<a class="bt${mine ? "" : " q"}" style="margin-top: auto; justify-content: center" href="/plans?pay=${esc(p.key)}&days=${pr?.days || days}">${mine ? `Extend ${esc(p.name)}` : `Choose ${esc(p.name)}`}</a>`}</section>`; }).join("")}</div>
<div class="g2" style="gap: 16px; margin-top: 16px">${card("pmt", "Payments", d.payments.length ? `<ul class="rl">${d.payments.slice(0, 8).map((p) => `<li><span class="gr"><b>${esc(p.plan_name)}, ${len(p.days)}</b><span class="mu bl">${new Date(p.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}${p.paid_with ? `, ${esc(p.paid_with)}` : ""}${p.reference ? `, ref ${esc(p.reference)}` : ""}${p.status === "rejected" && p.note ? `. ${esc(p.note)}` : ""}</span></span>${payTag(p.status)}<b style="width: 90px; text-align: right">${kes(p.amount)}</b></li>`).join("")}</ul>` : `<p class="mu">No payments yet.</p>`)}
${card("upi", "Use your points instead", `<p class="mu" style="margin-bottom: 12px">Swap Eschool Points for days of a plan.</p><a class="bt q" href="/points">See rewards</a>`)}</div>`;
  };
  draw();
  onAct(main, (a, v) => { if (a === "days") { days = Number(v); draw(); } });
}

export async function renderTeachersWeb(root: HTMLElement, s: Shell) {
  T.s = s;
  const main = learnerFrame(root, s, "teachers", "teachers", "Teachers");
  const t0 = sessionStorage.getItem("esToast"); if (t0) { sessionStorage.removeItem("esToast"); toast(t0); }
  const q = new URLSearchParams(location.search);
  try {
    const [a, b] = await Promise.all([api.old<{ teachers: TCard[]; subjects: string[] }>("/api/tutoring/teachers"), api.old<Mine>("/api/tutoring")]);
    T.list = a.teachers || []; T.subjects = a.subjects || []; T.mine = b;
  } catch (e) { failPage(main, "Teachers", e); return; }
  if (q.get("t")) return teacherPage(main, Number(q.get("t")));
  if (q.get("ask")) { const t = T.list.find((x) => x.id === Number(q.get("ask"))) || (await api.old<{ teacher: TCard }>(`/api/tutoring/teachers/${q.get("ask")}`).then((d) => d.teacher).catch(() => null)); if (!t) { location.href = "/teachers"; return; } return askPage(main, t); }
  const eng = (k: string) => T.mine!.engagements.find((x) => x.id === Number(q.get(k)));
  if (q.get("pay")) { const x = eng("pay"); if (!x) { location.href = "/teachers?mine=1"; return; } return lessonsPay(main, x, T.mine!.packs || [1, 4, 8], T.mine!.payment); }
  if (q.get("end")) { const x = eng("end"); if (!x) { location.href = "/teachers?mine=1"; return; } return endPage(main, x); }
  const mine = !!q.get("mine");
  const draw = () => (mine ? minePage(main) : listPage(main));
  draw();
  main.addEventListener("change", (ev) => { const el = ev.target as HTMLSelectElement; if (el.id === "tsS") { T.subj = el.value; draw(); } });
  onAct(main, async (a, v) => {
    try {
      if (a === "cancelLesson") { if (T.tap !== `l${v}`) { T.tap = `l${v}`; draw(); return; } await api.old(`/api/tutoring/sessions/${v}/cancel`, { method: "POST" }); toast("Lesson cancelled."); }
      else if (a === "withdraw") { if (T.tap !== `e${v}`) { T.tap = `e${v}`; draw(); return; } await api.old(`/api/tutoring/${v}/cancel`, { method: "POST" }); toast("Request withdrawn."); }
      else if (a === "rate") { const [id, n] = v.split("|"); await api.old(`/api/tutoring/sessions/${id}/feedback`, { method: "POST", body: { rating: Number(n) } }); toast("Thanks for rating the lesson."); }
      else return;
      T.tap = ""; T.mine = await api.old<Mine>("/api/tutoring"); draw();
    } catch (e) { toast(errMsg(e)); }
  });
}
export async function renderPlansWeb(root: HTMLElement, s: Shell) {
  const main = learnerFrame(root, s, "plans", "plans", "Plans");
  const t0 = sessionStorage.getItem("esToast"); if (t0) { sessionStorage.removeItem("esToast"); toast(t0); }
  await plansPage(main);
}
