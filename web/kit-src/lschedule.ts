// The learner's Schedule from the learner design (Web-Schedule.dc.html, Web-Schedule-week, Web-Schedule-list,
// Web-Event-form, Web-Mark-day) and the weekly EP goal (Web-Weekly-goal). Same data and rules as the app:
// your events (once or repeating), lessons, live classes, goal study time, marked days and study plans.
//   /schedule                week view       ?w=<monday>&d=<day>
//   /schedule?view=list      list view
//   /schedule?add=1&d=       add an event    ?edit=<id>&d=<day>  change one
//   /schedule?mark=1&d=      mark a day
//   /progres?weekly=1        the weekly EP goal
import { addDays, blankEvent, eventBody, formFrom, loadSchedule, mondayOf, MONTHS, WEEKDAYS, type EventForm, type Item, type Mark, type Schedule } from "@/lib/schedule";
import { EP_GOAL_PRESETS, type EpSummary } from "@/lib/progress";
import { nairobiDateKey } from "@/lib/learner";

import { api, type Shell } from "./api";
import { ICON as FICON, learnerFrame, toast } from "./lframe";
import { esc } from "./ui";

const sv = (d: string, w = 16) => `<svg aria-hidden="true" width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex: none; display: block">${d}</svg>`;
const MORE: Record<string, string> = {
  flag: sv('<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path><line x1="4" x2="4" y1="22" y2="15"></line>'),
  target: sv('<circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="6"></circle><circle cx="12" cy="12" r="2"></circle>'),
  warn: sv('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"></path><path d="M12 9v4"></path><path d="M12 17h.01"></path>', 18),
  ok: sv('<circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path>', 18),
  back: sv('<path d="m15 18-6-6 6-6"></path>', 15),
  lessonT: sv('<path d="M22 10v6M2 10l10-5 10 5-10 5z"></path><path d="M6 12v5c3 3 9 3 12 0v-5"></path>'),
  liveT: sv('<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"></path><rect x="2" y="6" width="14" height="12" rx="2"></rect>'),
  goalT: sv('<circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="6"></circle><circle cx="12" cy="12" r="2"></circle>'),
  eventT: sv('<rect width="18" height="18" x="3" y="4" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18"></path>'),
};
const ICON = (k: string) => MORE[k] ?? FICON(k);

const KINDS: [string, string][] = [["class", "Class"], ["study", "Study"], ["exam", "Exam"], ["deadline", "Assignment"], ["meeting", "Meeting"], ["personal", "Personal"]];
const COLORS: Record<string, string> = { class: "#3450D6", study: "#0E7490", exam: "#B4306B", deadline: "#B45309", meeting: "#2B6E99", personal: "#475569", lesson: "#6D3FC4", live: "#A82424", goal: "#0F766E", shared: "#3450D6" };
const LENGTHS: [number, string][] = [[15, "15 min"], [30, "30 min"], [45, "45 min"], [60, "1 h"], [90, "1 h 30 min"], [120, "2 h"], [180, "3 h"]];
const HOUR = 44;

const colorOf = (it: Item) => COLORS[it.type === "event" ? it.kind || "study" : it.type] || it.color || "#4361EE";
const hm = (it: Item) => it.time || new Date(new Date(it.start).getTime() + 3 * 3600_000).toISOString().slice(11, 16);
const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
export function ampm(t: string) {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
const dayLong = (k: string) => new Date(k + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const dayShort = (k: string) => `${WEEKDAYS[(new Date(k + "T12:00:00Z").getUTCDay() + 6) % 7]} ${Number(k.slice(8))}`;
function rangeTitle(mon: string) {
  const sun = addDays(mon, 6);
  const [m1, m2] = [Number(mon.slice(5, 7)) - 1, Number(sun.slice(5, 7)) - 1];
  return m1 === m2 ? `${Number(mon.slice(8))} to ${Number(sun.slice(8))} ${MONTHS[m1]}` : `${Number(mon.slice(8))} ${MONTHS[m1]} to ${Number(sun.slice(8))} ${MONTHS[m2]}`;
}
const typeWord = (it: Item) => (it.type === "lesson" ? "lesson" : it.type === "live" ? "live class" : it.type === "goal" ? "goal study" : (it.kind_label || "event").toLowerCase().replace(" / revision", "").replace(" / test", ""));
const short = (t: string) => t.replace(/^Study: /, "").split(/[,:]| with /)[0].trim() || t;

type St = { s: Schedule | null; mon: string; day: string; view: "week" | "list"; today: string; tap: string };
const S: St = { s: null, mon: "", day: "", view: "week", today: "", tap: "" };

function linkFor(it: Item): [string, string] | null {
  if (it.type === "live") return ["Join", "/live"];
  if (it.type === "lesson") return [it.link ? "Join" : "Open", "/my-lessons"];
  if (it.type === "goal") return ["Study", "/goals"];
  if (it.type === "event") return ["Edit", `/schedule?edit=${it.id}&d=${it.day}`];
  return null;
}

function weekGrid(items: Item[]) {
  const days = [...Array(7)].map((_, i) => addDays(S.mon, i));
  const times = items.map((it) => mins(hm(it)));
  const first = Math.min(7, ...times.map((t) => Math.floor(t / 60)));
  const last = Math.max(19, ...items.map((it) => Math.ceil((mins(hm(it)) + (it.minutes || 60)) / 60) - 1));
  const rows = last - first + 1;
  const hours = [...Array(rows)].map((_, i) => `<span class="mu">${((first + i + 11) % 12) + 1} ${first + i < 12 ? "am" : "pm"}</span>`).join("");
  const cols = days.map((d) => {
    const evs = items.filter((it) => it.day === d).map((it) => {
      const top = ((mins(hm(it)) - first * 60) / 60) * HOUR + 2;
      const h = Math.max(40, ((it.minutes || 60) / 60) * HOUR - 4);
      const c = colorOf(it); const go = linkFor(it);
      return `<button type="button" class="ev" aria-label="${esc(it.title)}, ${ampm(hm(it))}" data-a="ev" data-v="${esc(go?.[1] || "")}" style="top: ${top.toFixed(0)}px; height: ${h.toFixed(0)}px; background: ${c}16; color: ${c}; border-color: ${c}"><b${h < 60 ? ' class="o1"' : ""}>${esc(h < 60 ? short(it.title) : it.title)}</b><span>${ampm(hm(it))}</span></button>`;
    }).join("");
    return `<div class="dc${d === S.today ? " td" : ""}" style="height: ${rows * HOUR}px">${evs}</div>`;
  }).join("");
  return `<div class="wkg"><span></span>${days.map((d) => `<button type="button" class="wd" aria-pressed="${d === S.day}" aria-label="${dayLong(d)}" data-a="day" data-v="${d}"><span class="mu">${WEEKDAYS[days.indexOf(d)]}</span><b>${Number(d.slice(8))}</b>${(S.s?.marks || []).filter((m) => m.day === d).slice(0, 1).map((m) => `<i title="${esc(m.label)}" style="width: 18px; height: 4px; border-radius: 2px; margin-top: 3px; background: ${m.color}"></i>`).join("")}</button>`).join("")}<div class="hrs">${hours}</div>${cols}</div>`;
}
function listView(items: Item[], marks: Mark[]) {
  if (!items.length && !marks.length) return `<p class="mu" style="padding: 18px 0">Nothing planned this week. Add an event, or set a goal with study days.</p>`;
  const tile = (it: Item) => ICON(it.type === "lesson" ? "lessonT" : it.type === "live" ? "liveT" : it.type === "goal" ? "goalT" : "eventT");
  const rows = items.map((it) => {
    const go = linkFor(it);
    return `<li data-k="${it.day}${hm(it)}"${go ? ` data-a="ev" data-v="${esc(go[1])}" style="cursor: pointer"` : ""}><i class="tile" style="width: 36px; height: 36px; background: ${colorOf(it)}; color: #FFFFFF; ">${tile(it)}</i><span class="gr"><b>${esc(it.title)}</b><span class="mu bl">${esc(typeWord(it)[0].toUpperCase() + typeWord(it).slice(1))}</span></span><span class="mu">${dayShort(it.day)}, ${ampm(hm(it))}</span></li>`;
  });
  const mk = marks.map((m) => `<li data-k="${m.day}"><i class="tile" style="width: 36px; height: 36px; background: ${m.color}; color: #FFFFFF; ">${ICON("flag")}</i><span class="gr"><b>${esc(m.label)}</b><span class="mu bl">Marked day</span></span><span class="mu">${dayShort(m.day)}</span></li>`);
  const key = (h: string) => /data-k="([^"]*)"/.exec(h)?.[1] || "";
  return `<ul class="rl">${[...mk, ...rows].sort((a, b) => key(a).localeCompare(key(b))).join("")}</ul>`;
}
function dayCard(items: Item[], marks: Mark[]) {
  const list = items.filter((it) => it.day === S.day);
  const mk = marks.filter((m) => m.day === S.day);
  const rows = [
    ...mk.map((m) => `<li><i style="width: 4px; align-self: stretch; border-radius: 2px; background: ${m.color}; flex: none"></i><span class="gr"><b>${esc(m.label)}</b><span class="mu bl">${m.goal ? "Goal end date" : m.yearly ? "Marked day, every year" : "Marked day"}</span></span>${m.goal ? "" : `<button type="button" class="pill" data-a="unmark" data-v="${m.id}">${S.tap === `m${m.id}` ? "Tap again to remove" : "Remove"}</button>`}</li>`),
    ...list.map((it) => {
      const go = linkFor(it);
      const done = it.status === "done";
      return `<li><i style="width: 4px; align-self: stretch; border-radius: 2px; background: ${colorOf(it)}; flex: none"></i><span class="gr"><b>${esc(it.title)}${done ? ' <span class="tag gt">Done</span>' : ""}</b><span class="mu bl">${ampm(hm(it))}, ${esc(typeWord(it))}</span></span>${it.type === "event" && !done ? `<button type="button" class="pill" data-a="done" data-v="${it.id}|${it.day}">Done</button>` : ""}${go ? `<a class="pill" href="${go[1]}">${go[0]}</a>` : ""}</li>`;
    }),
  ];
  const empty = `<p class="mu">Nothing planned. A free day is good for catching up.</p>`;
  return `<section class="card" aria-labelledby="sd"><div class="hb"><h2 id="sd">${S.day === S.today ? "Today" : dayLong(S.day)}</h2><a class="tx" href="/schedule?add=1&d=${S.day}">Add</a></div>${rows.length ? `<ul class="rl">${rows.join("")}</ul>` : empty}</section>`;
}
function weekCard(items: Item[]) {
  const classes = items.filter((it) => it.type === "lesson" || it.type === "live" || it.kind === "class").length;
  const goalMin = items.filter((it) => it.type === "goal" || it.kind === "study").reduce((a, it) => a + (it.minutes || 0), 0);
  const byHour: Record<number, number> = {};
  for (const it of items) { const h = Math.floor(mins(hm(it)) / 60); byHour[h] = (byHour[h] || 0) + 1; }
  const best = Object.entries(byHour).sort((a, b) => b[1] - a[1])[0];
  const h1 = Math.round(goalMin / 6) / 10; const hrs = goalMin >= 60 ? `${h1} ${h1 === 1 ? "hour" : "hours"}` : `${goalMin} min`;
  return `<section class="card " aria-labelledby="thisweek"><div class="hb"><h2 id="thisweek">This week</h2></div><ul class="rl"><li><span class="gr mu">Classes and lessons</span><b>${classes}</b></li><li><span class="gr mu">Study time planned</span><b>${hrs}</b></li><li><span class="gr mu">Busiest time</span><b>${best ? `${ampm(`${best[0]}:00`).replace(":00", "")}` : "None yet"}</b></li></ul></section>`;
}
function plansCard() {
  const plans = S.s?.plans || [];
  const colors = S.s?.plan_colors || ["#4361ee"];
  return `<section class="card " aria-labelledby="studyplans"><div class="hb"><h2 id="studyplans">Study plans</h2><button type="button" class="tx" data-a="newplan">New plan</button></div>
${plans.length ? `<ul class="rl">${plans.map((p) => `<li><i style="width: 10px; height: 10px; border-radius: 3px; background: ${p.color}"></i><span class="gr"><b>${esc(p.name)}</b></span></li>`).join("")}</ul>` : `<p class="mu">A plan groups goals and events, like "Exam revision".</p>`}
<form id="planF" hidden style="margin-top: 12px"><label class="lab">Plan name<input name="name" maxlength="60" placeholder="Exam revision" required></label><div role="radiogroup" aria-label="Colour" style="display: flex; gap: 8px; margin-top: 10px">${colors.map((c, i) => `<label style="cursor: pointer"><input type="radio" name="color" value="${c}"${i ? "" : " checked"} style="position: absolute; opacity: 0" aria-label="Colour ${i + 1}"><i style="display: block; width: 26px; height: 26px; border-radius: 50%; background: ${c}"></i></label>`).join("")}</div><div class="act2"><button class="bt">Save plan</button><button type="button" class="tx" data-a="newplan">Cancel</button></div></form></section>`;
}

async function load() {
  S.s = await loadSchedule(api, S.mon, addDays(S.mon, 6));
}
function nextText(items: Item[]) {
  const now = new Date(Date.now() + 3 * 3600_000).toISOString().slice(11, 16);
  const n = items.find((it) => it.day > S.today || (it.day === S.today && hm(it) >= now));
  return n ? `Next: ${n.title} ${n.day === S.today ? "today" : n.day === addDays(S.today, 1) ? "tomorrow" : `on ${dayLong(n.day)}`} at ${ampm(hm(n))}.` : "Nothing else planned this week.";
}

function drawMain(main: HTMLElement) {
  const s = S.s!;
  const items = [...s.items].sort((a, b) => (a.day + hm(a)).localeCompare(b.day + hm(b)));
  const right = `<a class="bt q" href="/schedule?mark=1&d=${S.day}">${ICON("flag")}Mark a day</a><a class="bt q" href="/goals?new=1">${ICON("target")}Set a goal</a><a class="bt" href="/schedule?add=1&d=${S.day}">${ICON("plus")}Add event</a>`;
  const nav = `<span style="display: flex; gap: 2px; margin-left: 8px"><button type="button" class="pill" aria-label="Last week" data-a="wk" data-v="-7">‹</button><button type="button" class="pill" data-a="wk" data-v="0">This week</button><button type="button" class="pill" aria-label="Next week" data-a="wk" data-v="7">›</button></span>`;
  const segs = `<div class="seg" role="group" aria-label="View">${(["week", "list"] as const).map((v) => `<button type="button" aria-pressed="${S.view === v}" data-a="view" data-v="${v}">${v === "week" ? "Week" : "List"}</button>`).join("")}</div>`;
  main.innerHTML = `<div class="ph"><div><h1>Schedule</h1><p class="mu">${esc(nextText(items))}</p></div><div class="phr">${right}</div></div>
<div class="gm"><section class="card" style="padding: 14px 16px 16px" aria-label="Timetable"><div class="hb"><div style="display: flex; align-items: center; gap: 4px"><h2>${rangeTitle(S.mon)}</h2>${nav}</div>${segs}</div>${S.view === "week" ? weekGrid(items) : listView(items, s.marks)}</section>
<aside class="st1">${dayCard(items, s.marks)}${weekCard(items)}${plansCard()}</aside></div>`;
}

function url() {
  const q = new URLSearchParams();
  if (S.view === "list") q.set("view", "list");
  if (S.mon !== mondayOf(S.today)) q.set("w", S.mon);
  if (S.day !== S.today) q.set("d", S.day);
  history.replaceState(null, "", `/schedule${q.size ? `?${q}` : ""}`);
}

// ---------------------------------------------------------------- the event form
async function eventForm(main: HTMLElement, q: URLSearchParams) {
  const editId = Number(q.get("edit") || 0);
  const day = q.get("d") || S.today;
  S.mon = mondayOf(day);
  await load();
  let it: Item | undefined;
  if (editId) {
    // a repeating event's first day may be in another week; look for it from its own day
    it = S.s!.items.find((x) => x.type === "event" && x.id === editId);
    if (!it) { main.innerHTML = `<a class="bk" href="/schedule">${ICON("back")}Schedule</a><p class="mu">That event isn't on your schedule any more.</p>`; return; }
  }
  const v: EventForm = it ? formFrom(it) : blankEvent(day);
  let tap = false;
  const plans = S.s!.plans || [];
  const dayOpts = [...Array(60)].map((_, i) => addDays(S.today, i - 7));
  if (!dayOpts.includes(v.day)) dayOpts.unshift(v.day);
  const html = () => {
    const sameDay = S.s!.items.filter((x) => x.day === v.day && !(x.type === "event" && x.id === editId));
    const st = mins(v.start_time), en = st + v.minutes;
    const clash = sameDay.find((x) => { const a = mins(hm(x)); return a < en && a + (x.minutes || 60) > st; });
    const c = COLORS[v.kind] || "#4361EE";
    const endT = `${String(Math.floor(en / 60) % 24).padStart(2, "0")}:${String(en % 60).padStart(2, "0")}`;
    return `<a class="bk" href="/schedule?d=${v.day}">${ICON("back")}Schedule</a><div class="ph"><div><h1>${it ? "Change event" : "Add to schedule"}</h1><p class="mu">It shows on your day, week and list.</p></div></div>
<div class="gm"><div class="st1"><form class="card" id="evF" style="padding: 20px 22px" novalidate>
<label class="lab">Title<input name="title" value="${esc(v.title)}" maxlength="120" placeholder="Chemistry revision" required></label>
<p class="lab" style="margin: 16px 0 8px">Type</p><div class="chs" role="group" aria-label="Type">${KINDS.map(([k, l]) => `<button type="button" class="ch" aria-pressed="${v.kind === k}" data-a="kind" data-v="${k}">${l}</button>`).join("")}</div>
<div class="g3p" style="gap: 14px; margin-top: 16px"><label class="lab">Date<select name="day">${dayOpts.map((d) => `<option value="${d}"${d === v.day ? " selected" : ""}>${dayLong(d)}</option>`).join("")}</select></label>
<label class="lab">Start<input type="time" name="start_time" value="${v.start_time}" required></label>
<label class="lab">Length<select name="minutes">${LENGTHS.map(([m, l]) => `<option value="${m}"${m === v.minutes ? " selected" : ""}>${l}</option>`).join("")}${LENGTHS.some(([m]) => m === v.minutes) ? "" : `<option value="${v.minutes}" selected>${v.minutes} min</option>`}</select></label></div>
<div id="evWarn">${clash ? `<div class="say w">${ICON("warn")}<span class="gr">This overlaps with “${esc(clash.title)}” at ${ampm(hm(clash))}.</span></div>` : ""}</div>
<ul class="rl" style="margin-top: 14px"><li><span class="gr"><b>Repeat every week</b><span class="mu bl">${v.repeat === "weekly" ? `Until ${dayLong(v.repeat_until)}` : "Once only"}</span></span><button type="button" role="switch" class="togl" aria-label="Repeat every week" aria-checked="${v.repeat !== "none"}" data-a="repeat"></button></li></ul>
${v.repeat !== "none" ? `<label class="lab" style="margin-top: 10px; max-width: 300px">Repeat until<input type="date" name="repeat_until" value="${v.repeat_until}" min="${v.day}"></label>` : ""}
<div class="g2" style="gap: 14px; margin-top: 14px"><label class="lab">Study plan<select name="plan_id"><option value="">None</option>${plans.map((p) => `<option value="${p.id}"${p.id === v.plan_id ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
<label class="lab">Where or meeting link (optional)<input name="location" value="${esc(v.location)}" maxlength="200" placeholder="Room 4, or https://"></label></div>
<label class="lab" style="margin-top: 14px">Notes<textarea name="notes" maxlength="1000">${esc(v.notes)}</textarea></label>
<p class="err" role="alert" id="evErr" style="margin-top: 10px"></p>
<div class="act2"><button class="bt" id="evSave">${it ? "Save changes" : "Save event"}</button>${it ? `<button type="button" class="tx" style="color: #A82424" data-a="del">${tap ? (it.repeat && it.repeat !== "none" ? "Tap again to delete every time" : "Tap again to delete") : "Delete event"}</button>` : `<a class="tx" href="/schedule?d=${v.day}">Cancel</a>`}</div></form></div>
<aside class="st1" id="evSide"><section class="card " aria-labelledby="howitlooks"><div class="hb"><h2 id="howitlooks">How it looks</h2></div><p class="mu" style="margin-bottom: 9px">${dayLong(v.day)}</p><div style="border-left: 4px solid ${c}; background: #F7F8FB; border-radius: 4px 10px 10px 4px; padding: 11px 13px"><b class="bl">${esc(v.title || "Your event")}</b><span class="mu">${ampm(v.start_time)} to ${ampm(endT)}</span></div></section>
<section class="card " aria-labelledby="thatday"><div class="hb"><h2 id="thatday">That day</h2></div>${sameDay.length ? `<ul class="rl">${sameDay.map((x) => `<li><b style="width: 70px">${ampm(hm(x))}</b><span class="gr"><b>${esc(x.title)}</b></span></li>`).join("")}</ul>` : `<p class="mu">Nothing else that day.</p>`}</section></aside></div>`;
  };
  const draw = () => { main.innerHTML = html(); };
  const read = () => {
    const f = document.getElementById("evF") as HTMLFormElement | null;
    if (!f) return;
    const d = new FormData(f);
    v.title = String(d.get("title") || ""); v.day = String(d.get("day") || v.day); v.start_time = String(d.get("start_time") || v.start_time);
    v.minutes = Number(d.get("minutes") || v.minutes); v.location = String(d.get("location") || ""); v.notes = String(d.get("notes") || "");
    v.plan_id = d.get("plan_id") ? Number(d.get("plan_id")) : null;
    if (d.get("repeat_until")) v.repeat_until = String(d.get("repeat_until"));
  };
  draw();
  // typing or picking only refreshes the warning and the side panel, so a click that follows isn't lost
  const live = () => {
    read();
    const tmp = document.createElement("div");
    tmp.innerHTML = html();
    for (const id of ["evWarn", "evSide"]) { const a = document.getElementById(id), b = tmp.querySelector(`#${id}`); if (a && b) a.innerHTML = b.innerHTML; }
  };
  main.addEventListener("input", (ev) => { if ((ev.target as HTMLElement).closest("#evF")) live(); });
  main.addEventListener("change", (ev) => { if ((ev.target as HTMLElement).closest("#evF")) live(); });
  main.addEventListener("click", async (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-a]");
    if (!el) return;
    read();
    if (el.dataset.a === "kind") { v.kind = el.dataset.v!; draw(); }
    else if (el.dataset.a === "repeat") { v.repeat = v.repeat === "none" ? "weekly" : "none"; if (v.repeat_until < v.day) v.repeat_until = addDays(v.day, 28); draw(); }
    else if (el.dataset.a === "del" && it) {
      if (!tap) { tap = true; draw(); return; }
      try { await api.old(`/api/teacher/events/${it.id}`, { method: "DELETE" }); location.href = `/schedule?d=${v.day}`; }
      catch (e) { toast(e instanceof Error ? e.message : "Couldn't delete it"); }
    }
  });
  main.addEventListener("submit", async (ev) => {
    ev.preventDefault(); read();
    const err = document.getElementById("evErr")!;
    if (!v.title.trim()) { err.textContent = "Give it a title."; return; }
    const btn = document.getElementById("evSave") as HTMLButtonElement; btn.disabled = true;
    try {
      const body = eventBody({ ...v, title: v.title.trim() }, false);
      if (it) await api.old(`/api/teacher/events/${it.id}`, { method: "PATCH", body });
      else await api.old("/api/teacher/events", { method: "POST", body });
      sessionStorage.setItem("esToast", it ? "Event saved" : "Added to your schedule");
      location.href = `/schedule?d=${v.day}${mondayOf(v.day) !== mondayOf(S.today) ? `&w=${mondayOf(v.day)}` : ""}`;
    } catch (e) { err.textContent = e instanceof Error ? e.message : "Couldn't save it. Try again."; btn.disabled = false; }
  });
}

// ---------------------------------------------------------------- mark a day
async function markForm(main: HTMLElement, q: URLSearchParams) {
  S.mon = mondayOf(S.today); await load();
  const colors = S.s!.mark_colors?.length ? S.s!.mark_colors : ["#ec4899"];
  const v = { label: "", day: q.get("d") || S.today, color: colors[0], yearly: false };
  const quick = ["Exam day", "Birthday", "Holiday", "School trip", "Sports day"];
  const days = [...Array(120)].map((_, i) => addDays(S.today, i));
  if (!days.includes(v.day)) days.unshift(v.day);
  const draw = () => draw2(main);
  const draw2 = (into: HTMLElement) => {
    into.innerHTML = `<a class="bk" href="/schedule">${ICON("back")}Schedule</a><div class="ph"><div><h1>Mark a day</h1><p class="mu">Name a day so it stands out on your calendar.</p></div></div>
<div class="gm"><div class="st1"><form class="card" id="mkF" style="padding: 20px 22px" novalidate><label class="lab">Name<input name="label" value="${esc(v.label)}" maxlength="60" placeholder="Exam day" required></label>
<div style="margin: 9px 0 16px" class="chs">${quick.map((t) => `<button type="button" class="ch" data-a="q" data-v="${t}">${t}</button>`).join("")}</div>
<div style="max-width: 300px"><label class="lab">Date<select name="day">${days.map((d) => `<option value="${d}"${d === v.day ? " selected" : ""}>${dayLong(d)}</option>`).join("")}</select></label></div>
<p class="lab" style="margin: 16px 0 8px">Colour</p><div role="radiogroup" aria-label="Colour" style="display: flex; gap: 10px">${colors.map((c, i) => `<button type="button" role="radio" aria-label="Colour ${i + 1}" aria-checked="${c === v.color}" data-a="c" data-v="${c}" style="width: 36px; height: 36px; border-radius: 50%; background: ${c}; box-shadow: ${c === v.color ? `0 0 0 3px #FFFFFF, 0 0 0 5px ${c}` : "none"}"></button>`).join("")}</div>
<ul class="rl" style="margin-top: 14px"><li><span class="gr"><b>Every year</b><span class="mu bl">For birthdays and holidays</span></span><button type="button" role="switch" class="togl" aria-label="Every year" aria-checked="${v.yearly}" data-a="y"></button></li></ul>
<p class="err" role="alert" id="mkErr" style="margin-top: 10px"></p><div class="act2"><button class="bt">Mark this day</button><a class="tx" href="/schedule">Cancel</a></div></form></div>
<aside class="st1" id="mkSide"><section class="card " aria-labelledby="howitlooks"><div class="hb"><h2 id="howitlooks">How it looks</h2></div><div style="border-radius: 11px; background: ${v.color}; color: #FFFFFF; padding: 13px 15px"><b class="bl" style="font-size: 15px">${esc(v.label || "Your day")}</b><span style="font-size: 13px">${dayLong(v.day)}</span></div><p class="mu" style="margin-top: 11px">It shows on your day, week and list.</p></section></aside></div>`;
  };
  const read = () => { const f = document.getElementById("mkF") as HTMLFormElement; const d = new FormData(f); v.label = String(d.get("label") || ""); v.day = String(d.get("day") || v.day); };
  draw();
  const side = () => { read(); const t = document.createElement("div"); const keep = document.getElementById("mkSide"); if (!keep) return; draw2(t); const b = t.querySelector("#mkSide"); if (b) keep.innerHTML = b.innerHTML; };
  main.addEventListener("input", side);
  main.addEventListener("change", side);
  main.addEventListener("click", (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-a]"); if (!el) return;
    read();
    if (el.dataset.a === "q") v.label = el.dataset.v!;
    else if (el.dataset.a === "c") v.color = el.dataset.v!;
    else if (el.dataset.a === "y") v.yearly = !v.yearly;
    draw();
  });
  main.addEventListener("submit", async (ev) => {
    ev.preventDefault(); read();
    if (!v.label.trim()) { document.getElementById("mkErr")!.textContent = "Give the day a name."; return; }
    try {
      await api.old("/api/teacher/marks", { method: "POST", body: { day: v.day, label: v.label.trim(), color: v.color, yearly: v.yearly } });
      sessionStorage.setItem("esToast", "Day marked");
      location.href = `/schedule?d=${v.day}${mondayOf(v.day) !== mondayOf(S.today) ? `&w=${mondayOf(v.day)}` : ""}`;
    } catch (e) { document.getElementById("mkErr")!.textContent = e instanceof Error ? e.message : "Couldn't save it."; }
  });
}

export async function renderScheduleWeb(root: HTMLElement, s: Shell) {
  const main = learnerFrame(root, s, "schedule", "schedule", "Schedule");
  const q = new URLSearchParams(location.search);
  S.today = nairobiDateKey();
  const t = sessionStorage.getItem("esToast"); if (t) { sessionStorage.removeItem("esToast"); toast(t); }
  try {
    if (q.get("add") || q.get("edit")) return await eventForm(main, q);
    if (q.get("mark")) return await markForm(main, q);
    S.day = q.get("d") || S.today;
    S.mon = q.get("w") || mondayOf(S.day);
    if (mondayOf(S.day) !== S.mon) S.day = S.mon;
    S.view = q.get("view") === "list" ? "list" : "week";
    await load(); drawMain(main);
  } catch (e) {
    main.innerHTML = `<h1>Schedule</h1><p role="alert" class="err" style="margin-top: 12px">Couldn't load your schedule. ${esc(e instanceof Error ? e.message : "")} Refresh to try again.</p>`;
    return;
  }
  main.addEventListener("click", async (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-a]"); if (!el || !main.contains(el)) return;
    const a = el.dataset.a!, v = el.dataset.v ?? "";
    if (a === "day") { S.day = v; S.tap = ""; drawMain(main); url(); }
    else if (a === "view") { S.view = v as St["view"]; drawMain(main); url(); }
    else if (a === "wk") {
      S.mon = v === "0" ? mondayOf(S.today) : addDays(S.mon, Number(v));
      S.day = mondayOf(S.today) === S.mon ? S.today : S.mon;
      await load(); drawMain(main); url();
    } else if (a === "ev") { if (v) location.href = v; }
    else if (a === "done") {
      const [id, day] = v.split("|");
      try { await api.old(`/api/teacher/events/${id}/status`, { method: "POST", body: { day, status: "done" } }); toast("Marked as done"); await load(); drawMain(main); }
      catch (e) { toast(e instanceof Error ? e.message : "Couldn't save that"); }
    } else if (a === "unmark") {
      if (S.tap !== `m${v}`) { S.tap = `m${v}`; drawMain(main); return; }
      try { await api.old(`/api/teacher/marks/${v}`, { method: "DELETE" }); S.tap = ""; toast("Removed"); await load(); drawMain(main); }
      catch (e) { toast(e instanceof Error ? e.message : "Couldn't remove it"); }
    } else if (a === "newplan") {
      const f = document.getElementById("planF") as HTMLFormElement; f.hidden = !f.hidden; if (!f.hidden) f.querySelector("input")?.focus();
    }
  });
  main.addEventListener("submit", async (ev) => {
    const f = ev.target as HTMLFormElement; if (f.id !== "planF") return;
    ev.preventDefault();
    const d = new FormData(f);
    try { await api.old("/api/learner/plans", { method: "POST", body: { name: String(d.get("name") || "").trim(), color: d.get("color") } }); toast("Plan added"); await load(); drawMain(main); }
    catch (e) { toast(e instanceof Error ? e.message : "Couldn't add the plan"); }
  });
}

// ---------------------------------------------------------------- the weekly EP goal (Web-Weekly-goal)
export async function renderWeeklyGoal(main: HTMLElement) {
  let sum: EpSummary;
  try { sum = await api.old<EpSummary>("/api/ep/summary"); } catch { main.innerHTML = `<p class="err" role="alert">Couldn't load your points. Refresh to try again.</p>`; return; }
  let set = sum.week?.goal;
  const last = (sum as unknown as { last_week?: { earned?: number } }).last_week?.earned;
  let v = set || EP_GOAL_PRESETS[1] || 100;
  const draw = (locked = !!set) => {
    const mods = Math.ceil(v / 10), qz = Math.ceil(v / 5);
    main.innerHTML = `<a class="bk" href="/progres">${ICON("back")}Progress</a><div class="ph"><div><h1>How many points this week?</h1><p class="mu">Pick a goal you can really reach.${last != null ? ` Last week you earned ${last} EP.` : ""}</p></div></div>
<div class="gm"><div class="st1"><section class="card" style="padding: 24px"><p class="big2" style="text-align: center">${v} EP</p><p class="mu" style="text-align: center; font-size: 14px; margin-bottom: 14px">${v <= 60 ? "A gentle week" : v <= 150 ? "A steady week" : "A big week"}</p>
<input type="range" id="wgR" aria-label="EP goal" min="20" max="400" step="10" value="${v}" style="width: 100%; height: 30px; accent-color: #4361EE"${locked ? " disabled" : ""}>
<div class="chs" style="justify-content: center; margin-top: 10px">${EP_GOAL_PRESETS.map((n) => `<button type="button" class="ch" aria-pressed="${n === v}" data-a="p" data-v="${n}"${locked ? " disabled" : ""}>${n} EP</button>`).join("")}</div>
${locked ? `<div class="say g">${ICON("ok")}<span class="gr"><b>Goal locked.</b>Your weekly goal is ${set || v} EP. It can't be changed once it's set.</span></div>` : `<div class="act2" style="justify-content: center"><button type="button" class="bt" data-a="lock">Lock my goal</button><a class="tx" href="/progres">Not now</a></div>`}</section></div>
<aside class="st1"><section class="card " aria-labelledby="whatittakes"><div class="hb"><h2 id="whatittakes">What it takes</h2></div><ul class="rl"><li><span class="gr mu">Module tests to pass</span><b>${mods}</b></li><li><span class="gr mu">Or quizzes to pass</span><b>${qz}</b></li></ul></section>
<section class="card " aria-labelledby="goodtoknow"><div class="hb"><h2 id="goodtoknow">Good to know</h2></div><p class="mu">Once you lock it, it stays. When you reach it, everything extra still counts.</p></section></aside></div>`;
  };
  draw();
  main.addEventListener("input", (ev) => { const t = ev.target as HTMLInputElement; if (t.id === "wgR") { v = Number(t.value); draw(false); (document.getElementById("wgR") as HTMLInputElement).focus(); } });
  main.addEventListener("click", async (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-a]"); if (!el) return;
    if (el.dataset.a === "p") { v = Number(el.dataset.v); draw(false); }
    else if (el.dataset.a === "lock") {
      try { const r = await api.old<{ summary?: EpSummary }>("/api/ep/goal", { method: "POST", body: { goal: v } }); sum = r.summary || sum; set = v; toast(`Weekly goal set to ${v} EP`); draw(true); }
      catch (e) { toast(e instanceof Error ? e.message : "Couldn't set it"); }
    }
  });
}
