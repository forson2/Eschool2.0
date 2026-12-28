// The teacher's lesson requests on the website, drawn as the teacher design's "Requests (website)" screen
// (Web-Requests.dc.html), with "Accept" opening the design's accept form (Web-Request-accept.dc.html) in the card
// itself. Decline needs a second tap. Money is in KES: the family pays Eschool, Eschool keeps 15% and pays the
// teacher on the 1st. Lessons happen only in Eschool calls.
import { LENGTHS, LESSON_MAX, LESSON_MIN, initials, loadDashboard, money, plural, type Dashboard, type Eng, type Profile } from "@/lib/teacher";

import { api, type Shell } from "./api";
import { subject } from "./tdash";
import { ICON, put, setCount, teacherFrame, toast, when } from "./tframe";
import { esc } from "./ui";

const SHARE = 0.15;
const R = {
  eng: [] as Eng[],
  profile: {} as Profile,
  d: null as Dashboard | null,
  sure: 0, open: 0,
  fee: "", minutes: 60, note: "", busy: false,
};

export async function renderTeacherRequestsWeb(root: HTMLElement, s: Shell) {
  const main = teacherFrame(root, s, "requests", "/teacher-requests", "Requests");
  main.innerHTML = head() + `<p class="mu" aria-live="polite" style="margin-top: 12px">Loading your requests…</p>`;
  const [t, p, d] = await Promise.all([
    api.old<{ engagements: Eng[] }>("/api/tutoring/teacher"),
    api.old<{ profile?: Profile }>("/api/tutor-profile").catch(() => ({ profile: {} as Profile })),
    loadDashboard(api).catch(() => null),
  ]);
  R.eng = t.engagements ?? [];
  R.profile = p.profile ?? {};
  R.d = d;
  const want = Number(new URLSearchParams(location.search).get("accept") || 0);
  if (want && pending().some((e) => e.id === want)) openAccept(want);
  draw(main);
  wire(main);
}

const pending = () => R.eng.filter((e) => e.status === "pending").sort((a, b) => a.created_at.localeCompare(b.created_at));
const accepting = () => R.profile.accepting !== 0;

function head() {
  return `<div class="ph"><div><h1>Requests</h1><p class="mu">Families who want you to teach them.</p></div><div class="phr"><a class="bt q" href="/teacher-support#lessons">How it works</a></div></div>`;
}
function kpis() {
  const p = pending().length;
  const learners = R.eng.filter((e) => e.status === "active" || e.status === "accepted").length;
  const taught = R.eng.reduce((t, e) => t + (e.sessions_used || 0), 0);
  const sess = R.eng.flatMap((e) => e.sessions ?? []);
  const done = sess.filter((x) => x.status === "completed").length, missed = sess.filter((x) => x.status === "missed").length;
  const held = done + missed ? `${Math.round((done / (done + missed)) * 100)}%` : "New";
  const box = (n: string | number, l: string) => `<div><b>${n}</b><span class="mu">${l}</span></div>`;
  return `<div class="kpi">${box(p, "Waiting for you")}${box(learners, "Your learners")}${box(R.d?.kpis.lessons.this ?? 0, "Lessons this week")}${box(taught, "Lessons taught")}${box(held, "Lessons held")}</div>`;
}
function forWhom(e: Eng) {
  const child = e.child?.first_name || e.child?.name || "";
  if (!e.parent?.name || e.self_paid || e.parent.id === e.child?.id) return "For themselves";
  return `For ${child}`;
}
function when2(e: Eng) {
  return [e.preferred_times, e.sessions_per_week ? `${e.sessions_per_week} a week` : "", e.mode_label].filter(Boolean).join(", ") || "As soon as possible";
}
function acceptForm(e: Eng) {
  const fee = Math.round(Number(R.fee) || 0);
  const ok = fee >= LESSON_MIN && fee <= LESSON_MAX;
  const share = Math.round(fee * SHARE), get = fee - share;
  const first = (e.parent?.name || e.child?.name || "the family").split(/\s+/)[0];
  const child = e.child?.first_name || "your learner";
  const lens = LENGTHS.map((m) => `<button type="button" class="pill" aria-pressed="${m === R.minutes}" data-a="len" data-v="${m}" style="${m === R.minutes ? "background: #4361EE; color: #FFFFFF" : ""}">${m} min</button>`).join("");
  return `<div style="border-top: 1px solid #EEF0F6; margin-top: 4px; padding-top: 16px; display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
<div style="flex: 1 1 280px; min-width: 0; display: flex; flex-direction: column; gap: 14px">
<label style="display: flex; flex-direction: column; gap: 7px; font-weight: 600">Fee per lesson, KES<input class="inp" id="trFee" type="text" inputmode="numeric" value="${esc(R.fee)}" style="height: 40px; font-size: 17px; font-weight: 600; border-color: ${ok || !R.fee ? "#C3C9D8" : "#C42B2B"}" aria-describedby="trFeeHint"><span id="trFeeHint" style="font-weight: 400; font-size: 12.5px; color: ${ok || !R.fee ? "#5A6278" : "#A82424"}">${ok || !R.fee ? `Between ${money(LESSON_MIN)} and ${money(LESSON_MAX)}` : `Set a fee between ${money(LESSON_MIN)} and ${money(LESSON_MAX)}`}</span></label>
<div style="display: flex; flex-direction: column; gap: 7px"><p style="margin: 0; font-weight: 600">Lesson length</p><div style="display: flex; flex-wrap: wrap; gap: 6px" role="group" aria-label="Lesson length">${lens}</div></div>
<label style="display: flex; flex-direction: column; gap: 7px; font-weight: 600">Note to the family (optional)<textarea class="inp" id="trNote" maxlength="400" style="height: 84px; padding: 10px 12px; resize: vertical; font-weight: 400" placeholder="When you can start, what ${esc(child)} should bring…">${esc(R.note)}</textarea><span class="mu" style="font-weight: 400; font-size: 12.5px">Up to 400 characters</span></label></div>
<div style="flex: 1 1 260px; min-width: 0; display: flex; flex-direction: column; gap: 10px">
<div style="background: #191E33; color: #FFFFFF; border-radius: 12px; padding: 16px 18px; display: flex; flex-direction: column; gap: 9px" aria-live="polite">
<p class="hb" style="margin: 0"><span style="color: #C9CEDD">The family pays</span><b>${money(fee)}</b></p>
<p class="hb" style="margin: 0"><span style="color: #C9CEDD">Eschool's share, 15%</span><b>${money(share)}</b></p>
<p class="hb" style="margin: 0; padding-top: 9px; border-top: 1px solid rgba(255,255,255,.18)"><b>You get for each lesson</b><b style="color: #F9B233; font-size: 19px">${money(get)}</b></p>
<p style="margin: 0; font-size: 12.5px; color: #C9CEDD">Paid to your M-Pesa on the 1st, after the lesson is taught.</p></div>
<button type="button" class="bt" data-a="acceptGo" data-v="${e.id}"${R.busy ? " disabled" : ""} style="width: 100%">${R.busy ? "Accepting…" : `Accept and tell ${esc(first)}`}</button>
<button type="button" class="tx" data-a="acceptNo" style="align-self: center; padding: 6px">Cancel</button>
<p class="mu" style="margin: 0">${esc(first)} pays Eschool with M-Pesa. Then you book the lessons.</p></div></div>`;
}
function card(e: Eng) {
  const sj = subject(e.subject);
  const who = e.parent?.name || e.child?.name || "A family";
  const said = (e.message || e.goals || "").trim();
  const open = R.open === e.id;
  const decline = R.sure === e.id
    ? `<button type="button" class="bt" style="background: #C42B2B" data-a="declineGo" data-v="${e.id}">Yes, decline</button><button type="button" class="bt q" data-a="keep">Keep</button>`
    : `<button type="button" class="bt q" data-a="decline" data-v="${e.id}">Decline</button>`;
  return `<section class="card" aria-label="${esc(who)}"${open ? ' style="box-shadow: inset 0 0 0 2px #4361EE"' : ""}>
<div style="display: flex; align-items: center; gap: 13px"><span class="av" style="width: 44px; height: 44px; ">${esc(initials(who))}</span><span class="gr"><b style="font-size: 15px">${esc(who)}</b><span class="mu bl">${esc(forWhom(e))}</span></span><span class="mu">${esc(when(e.created_at).replace(/, .*/, ""))}</span></div>
${said ? `<p style="margin: 13px 0; font-size: 14px; line-height: 21px">“${esc(said)}”</p>` : `<div style="height: 13px"></div>`}
<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 15px"><i class="tile" style="width: 28px; height: 28px; background: ${sj.color}; color: #FFFFFF; ">${sj.icon}</i><b>${esc(e.subject)}</b><span class="mu">${esc(when2(e))}</span></div>
${open ? acceptForm(e) : `<div style="display: flex; flex-wrap: wrap; gap: 8px"><button type="button" class="bt" data-a="accept" data-v="${e.id}">Accept</button>${decline}<span class="gr"></span><a class="bt q" href="/teacher-messages">Message</a></div>`}</section>`;
}
function aside() {
  const p = R.profile;
  const fee = Number(p.rate || 0);
  const on = accepting();
  return `<aside class="st1">
<section class="card " aria-labelledby="trTake"><div class="hb"><h2 id="trTake">Taking new learners</h2></div><div class="hb"><p class="mu">${on ? "Parents can send you requests" : "New requests are paused"}</p><button type="button" role="switch" class="togl" aria-label="Taking new learners" aria-checked="${on}" data-a="take"></button></div></section>
<section class="card " aria-labelledby="trYours"><div class="hb"><h2 id="trYours">Your lessons</h2><a class="tx" href="/teacher-settings#teaching">Edit</a></div>
<ul class="rl"><li><span class="gr mu">Fee</span><b>${fee ? money(fee) : "Not set"}</b></li><li><span class="gr mu">Length</span><b>${p.session_minutes || 60} minutes</b></li><li><span class="gr mu">You get</span><b>${fee ? money(Math.round(fee * (1 - SHARE))) : "Set a fee"}</b></li></ul></section>
<section class="card " aria-labelledby="trNext"><div class="hb"><h2 id="trNext">What happens next</h2></div>
<ol class="rl">${["You accept with a fee", "The family pays Eschool", "You book the lesson", "You teach in an Eschool call"].map((t, i) => `<li style="min-height: 0; padding: 8px 0"><span class="mu" style="width: 12px">${i + 1}</span><span class="gr">${t}</span></li>`).join("")}</ol></section></aside>`;
}
function list() {
  const p = pending();
  if (!p.length) return `<div class="card none2">${ICON("requests")}<b>No requests waiting</b><span>${accepting() ? "New ones show here and in your notifications." : "Turn on Taking new learners so parents can send you requests."}</span></div>`;
  return p.map(card).join("");
}
function draw(main: HTMLElement) {
  main.innerHTML = `${head()}${kpis()}<div class="gm"><div class="st1" id="trList">${list()}</div><div id="trAside">${aside()}</div></div>`;
  setCount("requests", pending().length);
}
function openAccept(id: number) {
  const e = R.eng.find((x) => x.id === id);
  R.open = id; R.sure = 0; R.note = "";
  R.fee = String(Math.round(Number(e?.rate || R.profile.rate || 0)) || "");
  R.minutes = LENGTHS.includes(Number(e?.session_minutes)) ? Number(e?.session_minutes) : (R.profile.session_minutes || 60);
}

function wire(main: HTMLElement) {
  const redraw = () => { put("trList", list()); setCount("requests", pending().length); };
  main.addEventListener("click", async (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-a]");
    if (!el) return;
    const a = el.dataset.a!, id = Number(el.dataset.v || 0);
    switch (a) {
      case "accept": openAccept(id); redraw(); (document.getElementById("trFee") as HTMLInputElement | null)?.focus(); return;
      case "acceptNo": R.open = 0; redraw(); return;
      case "len": R.minutes = id; redraw(); return;
      case "decline": R.sure = id; R.open = 0; redraw(); return;
      case "keep": R.sure = 0; redraw(); return;
      case "declineGo":
        try {
          await api.old(`/api/tutoring/${id}/respond`, { method: "POST", body: { action: "decline", note: "" } });
          R.eng = R.eng.map((e) => (e.id === id ? { ...e, status: "declined" } : e)); R.sure = 0;
          redraw(); main.querySelector(".kpi")!.outerHTML = kpis(); toast("Request declined. The family has been told.");
        } catch (e) { toast(e instanceof Error ? e.message : "Couldn't decline. Try again."); }
        return;
      case "acceptGo": {
        const fee = Math.round(Number(R.fee) || 0);
        if (fee < LESSON_MIN || fee > LESSON_MAX) { toast(`Set a fee between ${money(LESSON_MIN)} and ${money(LESSON_MAX)}`); document.getElementById("trFee")?.focus(); return; }
        R.busy = true; redraw();
        try {
          await api.old(`/api/tutoring/${id}/respond`, { method: "POST", body: { action: "accept", rate: fee, session_minutes: R.minutes, note: R.note.trim() } });
          const e = R.eng.find((x) => x.id === id);
          R.eng = R.eng.map((x) => (x.id === id ? { ...x, status: "accepted", rate: fee, session_minutes: R.minutes } : x));
          R.open = 0;
          toast(`Accepted. ${(e?.parent?.name || "The family").split(/\s+/)[0]} can now pay Eschool.`);
          main.querySelector(".kpi")!.outerHTML = kpis();
        } catch (err) { toast(err instanceof Error ? err.message : "Couldn't accept. Try again."); }
        R.busy = false; redraw();
        return;
      }
      case "take": {
        const p = R.profile, on = !accepting();
        el.setAttribute("aria-checked", String(on));
        try {
          const listOf = (v?: string) => String(v || "").split(",").map((x) => x.trim()).filter(Boolean);
          await api.old("/api/tutor-profile", { method: "POST", body: {
            headline: p.headline || "", bio: p.bio || "", subjects: listOf(p.subjects), levels: listOf(p.levels), qualifications: listOf(p.qualifications),
            experience_years: p.experience_years ?? null, rate: p.rate ?? null, session_minutes: p.session_minutes || 60, mode: p.mode || "online",
            location: p.location || "", availability: p.availability || "", accepting: on,
          } });
          R.profile = { ...p, accepting: on ? 1 : 0 };
          toast(on ? "You're taking new learners. Parents can send you requests." : "New requests are paused. Families you already teach aren't affected.");
        } catch (e) { el.setAttribute("aria-checked", String(!on)); toast(e instanceof Error ? e.message : "Couldn't change it. Try again."); }
        put("trAside", aside()); redraw();
        return;
      }
    }
  });
  main.addEventListener("input", (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.id === "trNote") R.note = t.value;
    if (t.id === "trFee") {
      R.fee = t.value.replace(/[^\d]/g, "");
      const pos = t.selectionStart;
      redraw();
      const f = document.getElementById("trFee") as HTMLInputElement | null;
      if (f) { f.focus(); try { f.setSelectionRange(pos, pos); } catch { /* fine */ } }
    }
  });
}
