// Live classes from the learner design (Web-Live, Web-Live-upcoming, Web-Live-reminders, Web-Live-ended,
// Web-Live-details, Web-Live-rate, Web-Live-states). Same list, tabs and rules as the app and the old page
// (/api/live-classes). Watching a class still opens the classroom (/live?watch=<id>), which runs the class itself.
//   /live              ?tab=upcoming|reminders|ended
//   /live?c=<id>       one class
//   /live?rate=<id>    rate a class you joined

import { api, type Shell } from "./api";
import { learnerFrame, toast } from "./lframe";
import { IC, avatar, back, card, errMsg, failPage, head, none2, onAct } from "./licons";
import { esc } from "./ui";

// ---- the same rules as mobile/src/lib/live.ts (copied: that file also needs the app's icon types)
type LiveClass = {
  id: number; teacher_id: number; teacher: string; title: string; subject: string; grade: string; description: string;
  topics: string[]; start: string; durationMin: number; platform: string; state: 'scheduled' | 'live' | 'ended';
  reminded: boolean; locked: '' | 'plan' | 'invite' | 'my_learners' | 'removed'; locked_message: string;
};
type LiveList = { live_classes: LiveClass[]; subjects: Record<string, string>; server_time: string };
type Status = 'live' | 'upcoming' | 'ended';
type Tab = 'live' | 'upcoming' | 'reminders' | 'recent';

const TZ = 'Africa/Nairobi';

const SUBJECTS: Record<string, { label: string; icon: string }> = {
  math: { label: 'Mathematics', icon: 'calculator' },
  english: { label: 'English', icon: 'book' },
  kiswahili: { label: 'Kiswahili', icon: 'language' },
  csl: { label: 'Community Service Learning', icon: 'hands' },
};
const niceName = (k: string) => {
  const s = String(k || '').replace(/[-_]+/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Other';
};
function subjectOf(k: string, names?: Record<string, string>) {
  const known = SUBJECTS[k];
  return { label: known?.label ?? names?.[k] ?? niceName(k), icon: known?.icon ?? 'users' };
}

const startOf = (c: LiveClass) => new Date(c.start);
const endOf = (c: LiveClass) => new Date(startOf(c).getTime() + (c.durationMin || 60) * 60000);
function statusOf(c: LiveClass, now: number): Status {
  if (c.state === 'live') return 'live';
  if (c.state === 'ended' || now >= endOf(c).getTime()) return 'ended';
  return 'upcoming';
}

const fmtKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtDay = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const fmtTime = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true });
const dayKey = (d: Date) => fmtKey.format(d);
const dayDiff = (a: string, b: string) => {
  const x = a.split('-').map(Number);
  const y = b.split('-').map(Number);
  return Math.round((Date.UTC(y[0], y[1] - 1, y[2]) - Date.UTC(x[0], x[1] - 1, x[2])) / 86400000);
};
function dayLabel(d: Date, now: number) {
  const diff = dayDiff(dayKey(new Date(now)), dayKey(d));
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return fmtDay.format(d);
}
const timeOf = (d: Date) => fmtTime.format(d);
const timeRange = (c: LiveClass) => `${fmtTime.format(startOf(c))} – ${fmtTime.format(endOf(c))} EAT`;
function durationText(m: number) {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h + (h === 1 ? ' hour' : ' hours') + (r ? ` ${r} min` : '');
}
function countdown(ms: number) {
  const mins = Math.max(0, Math.ceil(ms / 60000));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h < 24) return m ? `${h}h ${m}m` : `${h}h`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

/** The status line on a card, as the old page wrote it. */
function statusText(c: LiveClass, now: number): { text: string; tone: 'live' | 'soon' | 'later' | 'ended' } {
  const st = statusOf(c, now);
  if (st === 'live') return { text: endOf(c).getTime() > now ? `LIVE · ${countdown(endOf(c).getTime() - now)} left` : 'LIVE · running over', tone: 'live' };
  if (st === 'ended') return { text: 'Ended', tone: 'ended' };
  const ms = startOf(c).getTime() - now;
  if (ms <= 0) return { text: 'Starting soon', tone: 'soon' };
  if (ms <= 3600000) return { text: `Starts in ${countdown(ms)}`, tone: 'soon' };
  return { text: `In ${countdown(ms)}`, tone: 'later' };
}

type Sorted = { live: LiveClass[]; upcoming: LiveClass[]; ended: LiveClass[]; reminded: LiveClass[] };
function sortClasses(list: LiveClass[], now: number): Sorted {
  const live: LiveClass[] = [];
  const upcoming: LiveClass[] = [];
  const ended: LiveClass[] = [];
  for (const c of list) {
    const s = statusOf(c, now);
    if (s === 'live') live.push(c);
    else if (s === 'upcoming') upcoming.push(c);
    else if (endOf(c).getTime() >= now - 86400000) ended.push(c); // "Recently ended" = the last 24 hours
  }
  const by = (a: LiveClass, b: LiveClass) => startOf(a).getTime() - startOf(b).getTime();
  live.sort(by);
  upcoming.sort(by);
  ended.sort((a, b) => -by(a, b));
  return { live, upcoming, ended, reminded: [...live, ...upcoming].filter((c) => c.reminded) };
}

const LOCK_TITLE: Record<string, string> = {
  plan: 'Live classes are in Basic and Pro',
  removed: 'You were removed from this class',
  invite: 'This class is only for invited learners',
  my_learners: 'This class is only for invited learners',
};

// ----

const COL: Record<string, string> = { math: "#4361EE", english: "#B4306B", kiswahili: "#0F766E", csl: "#B45309", physics: "#6D3FC4", chemistry: "#B45309", biology: "#2E7D32" };
const colOf = (k: string) => COL[k] || "#3450D6";
const ICO: Record<string, string> = { math: "sparkle", english: "file", kiswahili: "globe", csl: "users" };
const tileOf = (c: LiveClass, px = 40) => `<i class="tile" style="width: ${px}px; height: ${px}px; background: ${colOf(c.subject)}; color: #FFFFFF">${IC(ICO[c.subject] || "video", 18)}</i>`;
const watch = (c: LiveClass) => `/live?watch=${c.id}`;

type St = { d: LiveList | null; tab: "upcoming" | "reminders" | "ended"; subj: string };
const S: St = { d: null, tab: "upcoming", subj: "" };

function row(c: LiveClass, now: number) {
  const st = statusOf(c, now);
  const right = st === "live" ? `<a class="pill on" href="${watch(c)}">Join</a>`
    : st === "ended" ? `<a class="pill" href="/live?rate=${c.id}">Rate</a>`
      : c.locked ? `<span class="tag" title="${esc(c.locked_message)}">${IC("lock", 12).replace("display: block", "display: inline-block; vertical-align: -1px")} Locked</span>`
        : `<button type="button" class="pill${c.reminded ? " on" : ""}" data-a="remind" data-v="${c.id}" aria-pressed="${c.reminded}">${c.reminded ? "Reminder on" : "Remind me"}</button>`;
  const when = st === "ended" ? `<span class="mu bl">Ended</span>` : `<b class="bl">${timeOf(startOf(c))}</b><span class="mu">${dayLabel(startOf(c), now)}</span>`;
  return `<li>${tileOf(c)}<a class="gr" href="/live?c=${c.id}" style="color: inherit; text-decoration: none"><b>${esc(c.title)}</b><span class="mu bl">${esc(c.teacher)}</span></a><span style="text-align: right; margin-right: 6px">${when}</span>${right}</li>`;
}
function hero(c: LiveClass | undefined, now: number) {
  if (!c) return `<section class="card none2" style="grid-column: 1 / -1; display: flex; flex-direction: column; align-items: center; text-align: center">${IC("video", 22)}<b>No class is live right now</b><span>When a teacher you follow goes live, it shows here. Turn on reminders below so you don't miss one.</span></section>`;
  const live = statusOf(c, now) === "live";
  const mins = Math.max(0, Math.round((now - startOf(c).getTime()) / 60000));
  return `<div class="deep" style="background: #1E2340; min-height: 220px; align-items: flex-end; position: relative; overflow: hidden; border-radius: 14px; padding: 18px"><span class="tag" style="position: absolute; left: 14px; top: 14px; background: ${live ? "#C42B2B" : "rgba(255,255,255,.18)"}; color: #FFFFFF">${live ? `Live, ${mins} min in` : `Next, ${dayLabel(startOf(c), now).toLowerCase()} at ${timeOf(startOf(c))}`}</span>
<span style="margin: auto; text-align: center; color: #EEF1FF">${IC(ICO[c.subject] || "video", 54).replace("display: block", "display: block; margin: 0 auto 10px; opacity: .8")}${esc(subjectOf(c.subject, S.d?.subjects).label)}</span>${live && !c.locked ? `<a href="${watch(c)}" aria-label="Watch ${esc(c.title)}" style="position: absolute; right: 18px; bottom: 18px; width: 54px; height: 54px; border-radius: 50%; background: #4361EE; color: #FFFFFF; display: flex; align-items: center; justify-content: center">${IC("play", 22)}</a>` : ""}</div>
<section class="card"><span class="tag" style="background: ${live ? "#FDECEC" : "#EEF1FE"}; color: ${live ? "#A82424" : "#2F49C9"}">${live ? "Live now" : "Coming up"}</span><h2 style="font-size: 19px; line-height: 25px; margin: 10px 0 4px; white-space: normal">${esc(c.title)}</h2><p class="mu">${esc([subjectOf(c.subject, S.d?.subjects).label, c.grade].filter(Boolean).join(", "))}</p>
<div style="display: flex; gap: 11px; align-items: center; margin: 14px 0">${avatar(c.teacher, null)}<span><b class="bl">${esc(c.teacher)}</b><span class="mu">Teacher</span></span></div>${c.description ? `<p class="mu" style="margin-bottom: 12px">${esc(c.description.length > 150 ? `${c.description.slice(0, 148)}…` : c.description)}</p>` : ""}
${c.locked ? `<p class="say w" style="margin-top: 0">${IC("lock", 16)}<span class="gr"><b>${esc(LOCK_TITLE[c.locked] || "This class is locked")}</b>${esc(c.locked_message)}</span></p>` : live ? `<a class="bt" style="width: 100%; justify-content: center" href="${watch(c)}">${IC("video", 16)}Join now</a>` : `<button type="button" class="bt" style="width: 100%; justify-content: center" data-a="remind" data-v="${c.id}">${c.reminded ? "Reminder on" : "Remind me"}</button>`}
<p style="text-align: center; margin-top: 10px"><a class="tx" href="/live?c=${c.id}">Class details</a></p></section>`;
}
function drawList(main: HTMLElement) {
  const d = S.d!;
  const now = Date.now();
  const all = d.live_classes.filter((c) => !S.subj || c.subject === S.subj);
  const s = sortClasses(all, now);
  const top = s.live[0] || s.upcoming[0];
  const list = S.tab === "upcoming" ? s.upcoming : S.tab === "reminders" ? s.reminded : s.ended;
  const empty = S.tab === "upcoming" ? ["No classes coming up", "Follow teachers to see their classes here."] : S.tab === "reminders" ? ["No reminders yet", "Tap Remind me on a class and we'll tell you before it starts."] : ["No classes ended in the last day", "Classes you could rate show here for a day."];
  const subjects = [...new Set(d.live_classes.map((c) => c.subject))];
  const teachers = [...new Map(s.upcoming.map((c) => [c.teacher_id, c])).values()].slice(0, 4);
  main.innerHTML = head("Live classes", "Watch, ask in the chat and raise your hand.")
    + `<div class="gm" style="margin-bottom: 18px">${hero(top, now)}</div>`
    + `<div class="tbs" role="group" aria-label="Sections">${([["upcoming", "Upcoming"], ["reminders", "My reminders"], ["ended", "Ended"]] as const).map(([k, l]) => `<button type="button" class="tb" aria-pressed="${S.tab === k}" data-a="tab" data-v="${k}">${l}${k === "reminders" && s.reminded.length ? ` (${s.reminded.length})` : ""}</button>`).join("")}</div>`
    + (subjects.length > 1 ? `<div class="chs" style="margin: 0 0 14px">${["", ...subjects].map((k) => `<button type="button" class="ch" aria-pressed="${S.subj === k}" data-a="subj" data-v="${esc(k)}">${k ? esc(subjectOf(k, d.subjects).label) : "All subjects"}</button>`).join("")}</div>` : "")
    + `<div class="gm"><div class="st1">${list.length ? card("lst", ({ upcoming: "Upcoming", reminders: "My reminders", ended: "Ended" })[S.tab], `<ul class="rl">${list.map((c) => row(c, now)).join("")}</ul>`) : none2("video", empty[0], empty[1])}</div>
<aside class="st1">${card("hrw", "How reminders work", `<p class="mu">We tell you 10 minutes before a class, and again when it goes live.</p>`)}
${teachers.length ? card("ytn", "Your teachers’ next classes", `<ul class="rl">${teachers.map((c) => `<li>${avatar(c.teacher, null)}<span class="gr"><b>${esc(c.teacher)}</b><span class="mu bl">${dayLabel(startOf(c), now)}, ${timeOf(startOf(c))}</span></span></li>`).join("")}</ul>`) : ""}</aside></div>`;
}
async function remind(id: number) {
  const c = S.d!.live_classes.find((x) => x.id === id); if (!c) return;
  await api.old(`/api/live-classes/${id}/reminder`, { method: c.reminded ? "DELETE" : "POST" });
  c.reminded = !c.reminded;
  toast(c.reminded ? "Reminder on. We'll tell you 10 minutes before." : "Reminder off");
}

function ics(c: LiveClass) {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Eschool//Live class//EN", "BEGIN:VEVENT", `UID:live-${c.id}@eschool`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(startOf(c))}`, `DTEND:${f(endOf(c))}`,
    `SUMMARY:${c.title.replace(/[,;\n]/g, " ")}`, `DESCRIPTION:Live class with ${c.teacher.replace(/[,;\n]/g, " ")} on Eschool`, `URL:${location.origin}/live?c=${c.id}`, "BEGIN:VALARM", "TRIGGER:-PT10M", "ACTION:DISPLAY", "DESCRIPTION:Live class soon", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type: "text/calendar" })); a.download = `${c.title.replace(/[^\w ]+/g, "").trim() || "live-class"}.ics`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
function details(main: HTMLElement, c: LiveClass) {
  const now = Date.now(), st = statusOf(c, now);
  const g = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const gcal = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(c.title)}&dates=${g(startOf(c))}/${g(endOf(c))}&details=${encodeURIComponent(`Live class with ${c.teacher} on Eschool: ${location.origin}/live?c=${c.id}`)}`;
  const act = c.locked ? "" : st === "live" ? `<a class="bt" href="${watch(c)}">${IC("video", 16)}Join now</a>` : st === "ended" ? `<a class="bt q" href="/live?rate=${c.id}">Rate this class</a>` : `<button type="button" class="bt${c.reminded ? " q" : ""}" data-a="remind" data-v="${c.id}">${c.reminded ? "Reminder on" : "Remind me"}</button>`;
  main.innerHTML = back("/live", "Live classes") + head(esc(c.title), `${esc([subjectOf(c.subject, S.d?.subjects).label, c.grade].filter(Boolean).join(", "))}. ${dayLabel(startOf(c), now)} at ${timeOf(startOf(c))}, ${durationText(c.durationMin || 60)}.`, act)
    + `<div class="gm"><div class="st1">${c.locked ? `<div class="say w" style="margin-top: 0">${IC("lock", 16)}<span class="gr"><b>${esc(LOCK_TITLE[c.locked] || "This class is locked")}</b>${esc(c.locked_message)}${c.locked === "plan" ? ` <a class="tx" href="/plans">See plans</a>` : ""}</span></div>` : ""}
${card("atc", "About this class", `<p style="font-size: 15px">${esc(c.description || "The teacher hasn't added a description.")}</p>`)}
${c.topics?.length ? card("wyc", "What you’ll cover", `<ol class="rl" style="list-style: none; padding: 0">${c.topics.map((t, i) => `<li><i style="width: 24px; height: 24px; border-radius: 50%; background: #EEF1FE; color: #2F49C9; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600; flex: none">${i + 1}</i><span class="gr">${esc(t)}</span></li>`).join("")}</ol>`) : ""}
${st === "upcoming" && !c.locked ? card("abc", "Ask before class", `<p class="mu" style="margin-bottom: 10px">${esc(c.teacher)} gets it in Messages before the class.</p><form id="askF"><textarea class="tin" id="askT" maxlength="600" style="height: 80px; padding: 10px 12px" aria-label="Your question" placeholder="What are you stuck on?"></textarea><div class="act2" style="margin-top: 10px"><button class="bt q">Send question</button></div></form>`) : ""}</div>
<aside class="st1">${st === "upcoming" ? card("si", "Starts in", `<p class="big2">${countdown(startOf(c).getTime() - now)}</p><p class="mu">${c.reminded ? "We'll tell you 10 minutes before." : "Turn on a reminder to be told 10 minutes before."}</p>`) : st === "live" ? card("si", "Live now", `<p class="mu">Started at ${timeOf(startOf(c))}. Ends at ${timeOf(endOf(c))}.</p>`) : ""}
${card("yt", "Your teacher", `<div style="display: flex; gap: 11px; align-items: center">${avatar(c.teacher, null)}<span><b class="bl">${esc(c.teacher)}</b><span class="mu">${esc(subjectOf(c.subject, S.d?.subjects).label)}</span></span></div>`, `<a class="tx" href="/profile/${c.teacher_id}">Profile</a>`)}
${st === "upcoming" ? card("cal", "Add to your calendar", `<div style="display: flex; flex-direction: column; gap: 8px"><button type="button" class="bt q" data-a="ics">Calendar file</button><a class="bt q" href="${gcal}" target="_blank" rel="noopener">Google Calendar</a></div>`) : ""}</aside></div>`;
  main.onsubmit = async (ev) => {
    ev.preventDefault();
    const t = (document.getElementById("askT") as HTMLTextAreaElement).value.trim();
    if (!t) { toast("Write your question first."); return; }
    try { await api.old("/messages/send", { method: "POST", body: { receiver_id: c.teacher_id, text: `Question for “${c.title}”: ${t}` } }); (document.getElementById("askT") as HTMLTextAreaElement).value = ""; toast(`Sent to ${c.teacher}`); }
    catch (e) { toast(errMsg(e, "Couldn't send it.")); }
  };
}
function rate(main: HTMLElement, c: LiveClass) {
  const R = { score: 0, good: new Set<string>() };
  const GOOD = ["Clear steps", "Good speed", "Fun", "Answered questions"];
  const draw = () => {
    main.innerHTML = back("/live?tab=ended", "Live classes") + head("How was this class?", "Your rating helps Eschool and your teacher.")
      + `<section class="card" style="max-width: 760px"><div style="display: flex; gap: 14px; align-items: center; margin-bottom: 18px">${tileOf(c, 46)}<span><b class="bl" style="font-size: 16px">${esc(c.title)}</b><span class="mu">${esc(c.teacher)}, ended ${dayLabel(endOf(c), Date.now()).toLowerCase()}</span></span></div>
<p class="lab" style="margin-bottom: 8px">Your score out of 10</p><div role="radiogroup" aria-label="Score out of 10" style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px">${[2, 4, 6, 8, 10].map((n) => `<button type="button" role="radio" aria-checked="${R.score === n}" data-a="score" data-v="${n}" style="height: 44px; border-radius: 10px; background: ${R.score === n ? "#4361EE" : "#F1F3F8"}; color: ${R.score === n ? "#FFFFFF" : "#191E33"}; font-weight: 600; text-align: center">${n}</button>`).join("")}</div><p class="mu" style="margin-top: 8px">2 is poor, 10 is excellent</p>
<p class="lab" style="margin: 16px 0 8px">What was good?</p><div class="chs">${GOOD.map((g) => `<button type="button" class="ch" aria-pressed="${R.good.has(g)}" data-a="good" data-v="${g}">${g}</button>`).join("")}</div>
<label class="lab" style="margin-top: 16px">Anything else? (optional)<textarea id="rtC" maxlength="300"></textarea></label><p class="err" role="alert" id="rtE" style="margin-top: 8px"></p>
<div class="act2"><button type="button" class="bt" data-a="send"${R.score ? "" : " disabled"}>Send rating</button><a class="tx" href="/live?tab=ended">Not now</a></div></section>`;
  };
  draw();
  onAct(main, async (a, v) => {
    const keep = (document.getElementById("rtC") as HTMLTextAreaElement | null)?.value || "";
    if (a === "score") R.score = Number(v);
    else if (a === "good") { if (R.good.has(v)) R.good.delete(v); else R.good.add(v); }
    else if (a === "send") {
      const comment = [[...R.good].join(", "), keep.trim()].filter(Boolean).join(". ");
      try { await api.old(`/api/live/${c.id}/rate`, { method: "POST", body: { stars: R.score / 2, comment } }); main.innerHTML = back("/live", "Live classes") + none2("ok", "Thank you!", "Your rating was sent to Eschool.", `<a class="bt q" href="/live">Back to live classes</a>`); return; }
      catch (e) { document.getElementById("rtE")!.textContent = errMsg(e, "Couldn't send it."); return; }
    } else return;
    draw(); (document.getElementById("rtC") as HTMLTextAreaElement).value = keep;
  });
}

export async function renderLiveWeb(root: HTMLElement, s: Shell) {
  const main = learnerFrame(root, s, "live", "live", "Live classes");
  const q = new URLSearchParams(location.search);
  try { S.d = await api.old<LiveList>("/api/live-classes"); } catch (e) { failPage(main, "Live classes", e); return; }
  const find = (k: string) => S.d!.live_classes.find((c) => String(c.id) === q.get(k));
  if (q.get("c") || q.get("rate")) {
    const c = find(q.get("c") ? "c" : "rate");
    if (!c) { main.innerHTML = back("/live", "Live classes") + none2("video", "This class isn't here any more", "It may have been cancelled, or it ended more than a day ago.", `<a class="bt q" href="/live">See live classes</a>`); return; }
    if (q.get("rate")) return rate(main, c);
    details(main, c);
    onAct(main, async (a) => { try { if (a === "remind") { await remind(c.id); details(main, c); } else if (a === "ics") ics(c); } catch (e) { toast(errMsg(e)); } });
    return;
  }
  const t = q.get("tab"); if (t === "reminders" || t === "ended") S.tab = t;
  drawList(main);
  onAct(main, async (a, v) => {
    try {
      if (a === "tab") { S.tab = v as St["tab"]; history.replaceState(null, "", S.tab === "upcoming" ? "/live" : `/live?tab=${S.tab}`); }
      else if (a === "subj") S.subj = v;
      else if (a === "remind") await remind(Number(v));
      else return;
      drawList(main);
    } catch (e) { toast(errMsg(e)); }
  });
  window.setInterval(async () => { try { S.d = await api.old<LiveList>("/api/live-classes"); drawList(main); } catch { /* next time */ } }, 60000);
}
