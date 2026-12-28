// Career growth from the learner design (Web-Career, Web-Career-explore, Web-Career-detail, Web-Career-compare,
// Web-Career-insights, Web-Career-test, Web-Career-result, Web-Career-none, Web-Missions, Web-Missions-done).
// Same data and rules as the app and the old page: /api/career/me (with the learner's grades), missions
// (/api/career/mission, one try each), the interest test (saved in the account, /api/career/test-done) and saved
// careers. The dream career is the one in the learner's profile (/api/profile/details).
//   /careerD  ?tab=mine|explore|missions|insights|test   ?job=<key> a career   ?compare=<key>,<key>   ?change=1
import { getCourses, stateFrom } from "@/lib/courses";
import { FIELDS, QUESTIONS, careerGrades, resultKey, savedKey, testResult, type CareerPublic, type CareerState, type Mission, type SavedTest, type Subject } from "@/lib/career";

import { api, type Shell } from "./api";
import { learnerFrame, toast } from "./lframe";
import { IC, back, card, errMsg, failPage, head, none2, onAct, plural } from "./licons";
import { esc } from "./ui";

type Tab = "mine" | "explore" | "missions" | "insights" | "test";
type Saved = SavedTest | null;
// the interest test's fields (the website's) and the career areas they point to
const AREA_OF: Record<string, string> = { technology: "tech_engineering", engineering: "tech_engineering", healthcare: "science_health", business: "business", creative: "arts_design", education: "education" };
const C = { s: null as unknown as Shell, c: null as unknown as CareerState, items: {} as Record<string, string | null>, saved: [] as string[], test: null as Saved, area: "", q: "", tab: "mine" as Tab };

const fa = (icon: string, px = 18, color = "currentColor") => `<i class="fas ${esc(icon || "fa-briefcase")}" aria-hidden="true" style="font-size: ${px}px; color: ${color}; width: ${px + 4}px; text-align: center"></i>`;
const tile = (icon: string, bg: string, px = 40) => `<i class="tile" style="width: ${px}px; height: ${px}px; background: ${bg}; color: #FFFFFF">${fa(icon, Math.round(px * 0.42), "#FFFFFF")}</i>`;
const softTile = (icon: string, px = 40) => `<i class="tile" style="width: ${px}px; height: ${px}px; background: #EEF1FE; color: #4361EE">${fa(icon, Math.round(px * 0.42), "#4361EE")}</i>`;
const tabsHtml = () => `<div class="tbs" role="group" aria-label="Sections">${([["mine", "My career"], ["explore", "Explore"], ["missions", "Missions"], ["insights", "Insights"], ["test", "Interest test"]] as const).map(([k, l]) => `<button type="button" class="tb" aria-pressed="${C.tab === k}" data-a="tab" data-v="${k}">${l}</button>`).join("")}</div>`;
const ring = (pct: number, color: string, size = 112) => {
  const r = size / 2 - 9, circ = 2 * Math.PI * r;
  return `<span style="position: relative; width: ${size}px; height: ${size}px; flex: none"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#E6E9F0" stroke-width="12"></circle><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${((circ * pct) / 100).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"></circle></svg><b style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 26px">${pct}%</b></span>`;
};
const SUBJ_COL: Record<string, string> = { biology: "#2E7D32", chemistry: "#B45309", math: "#4361EE", mathematics: "#4361EE", english: "#B4306B", physics: "#6D3FC4", kiswahili: "#0F766E", business: "#0E7490", computer: "#3450D6", agriculture: "#3F6B1F", art: "#B4306B", history: "#8A5200", geography: "#0E6F86" };
const subjCol = (id: string) => SUBJ_COL[id] || "#3450D6";
const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;

async function save(key: string, value: unknown) {
  await api.old("/api/storage", { method: "POST", body: { user: C.s.user_id, items: { [key]: JSON.stringify(value) } } });
  C.items[key] = JSON.stringify(value);
}
async function load() {
  const [store, list] = await Promise.all([
    api.old<{ items: Record<string, string | null> }>("/api/storage").catch(() => ({ items: {} as Record<string, string | null> })),
    getCourses(api).catch(() => ({ courses: [] })),
  ]);
  C.items = store.items || {};
  const state = stateFrom(C.items, C.s.email, C.s.user_id, list.courses);
  C.c = list.courses.length ? await api.old<CareerState>("/api/career/me", { method: "POST", body: { grades: careerGrades(state, list.courses) } }) : await api.old<CareerState>("/api/career/me");
  try { const v = JSON.parse(C.items[savedKey(C.s.email)] || "[]"); C.saved = Array.isArray(v) ? v.map(String) : []; } catch { C.saved = []; }
  try { C.test = JSON.parse(C.items[resultKey(C.s.email)] || "null"); } catch { C.test = null; }
}

function subjectRows(subs: Subject[]) {
  return `<ul class="rl">${subs.map((s) => {
    const sc = s.score ?? 0, col = subjCol(s.id);
    const line = s.status === "no_course" ? "No Eschool course yet" : !s.started ? "Course not started" : s.score == null ? `${s.done_pct}% of the course done, no grade yet` : sc >= s.target ? "You meet this one" : `${s.target - sc}% to go, ${s.done_pct}% of the course done`;
    return `<li>${tile(({ biology: "fa-dna", chemistry: "fa-flask", math: "fa-square-root-variable", english: "fa-book-open", physics: "fa-atom", kiswahili: "fa-language" } as Record<string, string>)[s.id] || "fa-book", col)}<span class="gr" style="min-width: 0"><b>${esc(s.name)}</b><span class="mu bl">${line}</span></span>
<span style="flex: 0 1 180px; position: relative; height: 6px; border-radius: 3px; background: #E6E9F0; margin: 0 10px" role="img" aria-label="${s.score == null ? "No grade yet" : `${sc}% of ${s.target}% needed`}"><i style="position: absolute; left: 0; top: 0; bottom: 0; width: ${Math.min(100, sc)}%; border-radius: 3px; background: ${col}"></i><i style="position: absolute; left: ${s.target}%; top: -5px; width: 2px; height: 16px; background: #191E33"></i></span>
<span class="mu" style="width: 88px; text-align: right">${s.score == null ? "No grade yet" : `${sc}% of ${s.target}%`}</span></li>`;
  }).join("")}</ul><p class="mu" style="margin-top: 10px">The dark line marks the grade you need.</p>`;
}
function missionSide(c: CareerState) {
  const ms = c.missions || [];
  return card("twm", "This week’s missions", ms.length ? `<ul class="rl">${ms.map((m, i) => `<li>${m.state === "right" ? `<i class="tile" style="width: 36px; height: 36px; background: #E2F5EF; color: #0F7A60">${IC("check", 17)}</i>` : m.state === "locked" ? `<i class="tile" style="width: 36px; height: 36px; background: #EEF1FE; color: #4361EE">${IC("lock", 16)}</i>` : m.state === "wrong" ? `<i class="tile" style="width: 36px; height: 36px; background: #FDECEC; color: #A82424">${IC("x", 17)}</i>` : softTile(m.icon, 36)}<span class="gr"><b>${esc(m.title)}</b><span class="mu bl">${m.state === "right" ? `Right, +${m.ep} EP` : m.state === "wrong" ? "Not this time" : m.state === "locked" ? `Opens after mission ${i}` : "Open now"}</span></span>${m.state === "open" ? `<button type="button" class="pill on" data-a="tab" data-v="missions">Start</button>` : ""}</li>`).join("")}</ul>` : `<p class="mu">New missions open on Monday.</p>`);
}

function mine() {
  const c = C.c, k = c.career;
  if (!k) {
    return none2("compass", "Choose your dream career", "Eschool then shows the subjects you need, how ready you are, and real problems from that job to solve each week.", `<span style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: center"><a class="bt" href="/careerD?change=1">Choose my career</a><button type="button" class="bt q" data-a="tab" data-v="test">Take the interest test</button></span>`)
      + `<div style="margin-top: 16px">${card("pop", "Most chosen on Eschool", popular(c))}</div>`;
  }
  const r = c.readiness ?? 0;
  const boost = c.boost;
  const left = `<section class="card" style="display: flex; flex-direction: row; align-items: center; gap: 22px; flex-wrap: wrap; text-align: left">${ring(r, "#4361EE")}<span class="gr" style="min-width: 220px"><span class="mu">Your dream career</span><b class="bl" style="font-size: 24px; line-height: 30px; margin: 2px 0 4px">${esc(k.name)}</b><span>${r >= 80 ? "You are nearly ready." : r >= 40 ? "You are making progress." : "A good start."}${boost ? ` ${esc(boost.name)} would lift you the most.` : ""}</span>${c.same ? `<span class="mu bl" style="margin-top: 4px">${ordinal(c.same.rank)} of ${c.same.of} learners aiming for it.</span>` : ""}</span><a class="bt q" href="/careerD?job=${esc(k.key)}">Career page</a></section>
${c.subjects?.length ? card("syn", "Subjects you need", subjectRows(c.subjects)) : ""}
${c.path?.length ? card("twu", "The way there", `<div style="display: grid; grid-template-columns: repeat(${c.path.length}, minmax(0, 1fr)); gap: 10px">${c.path.map((p, i) => `<div><i style="display: block; height: 3px; border-radius: 2px; background: ${i === 0 ? "#4361EE" : "#DCE0EA"}; margin-bottom: 10px"></i><b class="bl" style="font-size: 13.5px">${esc(p.title)}</b><span class="mu" style="font-size: 12.5px">${esc(p.sub)}</span></div>`).join("")}</div>`) : ""}`;
  const right = `${missionSide(c)}
${boost ? card("bb", `Biggest boost: ${esc(boost.name)}`, `<p class="mu" style="margin-bottom: 12px">${boost.goal_set ? "Your goal for it is running. It fills up as you study." : "Set a goal and it goes straight to your schedule."}</p>${boost.goal_set ? `<a class="bt q" href="/goals">See my goals</a>` : `<a class="bt q" href="/goals?new=1">Set a ${esc(boost.name)} goal</a>`}`) : ""}
${c.checklist?.length ? card("nx", "Next steps", `<ul class="rl">${c.checklist.map((t) => `<li><i style="width: 22px; height: 22px; border-radius: 50%; flex: none; display: flex; align-items: center; justify-content: center; background: ${t.done ? "#12A07C" : "#F1F3F8"}; color: #FFFFFF">${t.done ? IC("check", 13) : ""}</i><span class="gr"${t.done ? ' style="color: #5A6278"' : ""}>${esc(t.text)}</span>${!t.done && t.go ? `<a class="pill" href="${t.go === "test" ? "/careerD?tab=test" : t.go === "courses" ? "/courses" : "/careerD?tab=missions"}">Go</a>` : ""}</li>`).join("")}</ul>`) : ""}
${card("pop", "Most chosen on Eschool", popular(c))}`;
  return `<div class="gm"><div class="st1">${left}</div><aside class="st1">${right}</aside></div>`;
}
function popular(c: CareerState) {
  const p = c.compare?.popular;
  if (p?.length) return `<ul class="rl">${p.slice(0, 5).map((x) => `<li><span class="gr">${x.me ? `<b>${esc(x.name)}</b>` : esc(x.name)}</span><span class="mu">${plural(x.count, "learner")}</span></li>`).join("")}</ul>`;
  return `<p class="mu">${esc(c.featured?.note || "Pick a career to see how many learners share it.")}</p>`;
}

function explore() {
  const list = C.c.careers;
  const areas = [...new Map(list.map((k) => [k.area, k.area_label])).entries()];
  const q = C.q.trim().toLowerCase();
  const show = list.filter((k) => (C.area === "saved" ? C.saved.includes(k.key) : !C.area || k.area === C.area) && (!q || `${k.name} ${k.area_label}`.toLowerCase().includes(q)));
  return `<div class="hb" style="margin-bottom: 14px; flex-wrap: wrap; gap: 8px"><div class="chs">${[["", "All fields"], ...areas].map(([k, l]) => `<button type="button" class="ch" aria-pressed="${C.area === k}" data-a="area" data-v="${esc(k)}">${esc(l)}</button>`).join("")}</div><button type="button" class="ch" aria-pressed="${C.area === "saved"}" data-a="area" data-v="saved">Saved (${C.saved.length})</button></div>
${show.length ? `<div class="g4 eqh" id="exGrid">${show.map((k) => `<section class="card" style="display: flex; flex-direction: column; gap: 4px"><div class="hb">${softTile(k.icon)}<button type="button" class="ib" aria-label="${C.saved.includes(k.key) ? "Unsave" : "Save"} ${esc(k.name)}" aria-pressed="${C.saved.includes(k.key)}" data-a="save" data-v="${esc(k.key)}" style="color: ${C.saved.includes(k.key) ? "#4361EE" : "#5A6278"}">${IC("bookmark", 17).replace('fill="none"', C.saved.includes(k.key) ? 'fill="currentColor"' : 'fill="none"')}</button></div>
<b style="font-size: 15.5px; margin-top: 8px">${esc(k.name)}</b><span class="mu">${esc(k.area_label)}</span><span style="margin: 8px 0">${esc(k.fact)}</span><span class="mu" style="margin-top: auto">${esc(k.training)}, ${esc(k.years)}</span><a class="pill" style="justify-content: center; margin-top: 12px" href="/careerD?job=${esc(k.key)}">View career</a></section>`).join("")}</div>` : none2("search", C.area === "saved" ? "No saved careers yet" : "No career with that name", C.area === "saved" ? "Tap the bookmark on a career to keep it here." : "Try another word, or All fields.")}`;
}

function detail(k: CareerPublic) {
  const c = C.c;
  const mine = c.career?.key === k.key;
  const have = new Map((c.subjects || []).map((s) => [s.id, s]));
  const subs = k.subjects.map((t) => have.get(t.id) || ({ id: t.id, name: t.name, target: t.target, score: null, status: "not_started", started: false, done_pct: 0 } as unknown as Subject));
  const saved = C.saved.includes(k.key);
  return back("/careerD?tab=explore", "Explore careers") + head(esc(k.name), esc(k.area_label), `<button type="button" class="bt q" data-a="save" data-v="${esc(k.key)}">${saved ? "Saved" : "Save career"}</button><a class="bt q" href="/careerD?compare=${esc(k.key)}${c.career && !mine ? `,${esc(c.career.key)}` : ""}">Compare</a>${mine ? `<span class="tag gt" style="align-self: center">Your career now</span>` : `<button type="button" class="bt" data-a="choose" data-v="${esc(k.name)}">Make it my career</button>`}`)
    + `<div class="gm"><div class="st1">${card("wd", `About being a ${esc(k.name.toLowerCase())}`, `<p style="font-size: 15px">${esc(k.fact)}</p>`)}${card("syn", "Subjects you need", subjectRows(subs))}${mine && c.path?.length ? card("twu", "The way up", `<div style="display: grid; grid-template-columns: repeat(${c.path.length}, minmax(0, 1fr)); gap: 10px">${c.path.map((p, i) => `<div><i style="display: block; height: 3px; border-radius: 2px; background: ${i === 0 ? "#4361EE" : "#DCE0EA"}; margin-bottom: 10px"></i><b class="bl" style="font-size: 13.5px">${esc(p.title)}</b><span class="mu" style="font-size: 12.5px">${esc(p.sub)}</span></div>`).join("")}</div>`) : ""}</div>
<aside class="st1">${card("aag", "At a glance", `<ul class="rl"><li><span class="gr mu">Training</span><b>${esc(k.training)}</b></li><li><span class="gr mu">How long</span><b>${esc(k.years)}</b></li><li><span class="gr mu">Field</span><b>${esc(k.area_label)}</b></li></ul>`)}
${card("ttw", "Try the work", `<p class="mu" style="margin-bottom: 12px">${mine ? `Solve a real problem a ${esc(k.name.toLowerCase())} might face.` : `Make it your career to get its weekly missions.`}</p>${mine ? `<button type="button" class="bt" data-a="tab" data-v="missions">This week’s missions</button>` : ""}`)}</aside></div>`;
}

function compare(keys: string[]) {
  const all = C.c.careers;
  const pick = keys.map((k) => all.find((x) => x.key === k)).filter(Boolean) as CareerPublic[];
  while (pick.length < 2) { const n = all.find((x) => !pick.includes(x)); if (!n) break; pick.push(n); }
  const sel = (i: number) => `<select class="inp" aria-label="Career ${i + 1}" data-c="${i}">${all.map((x) => `<option value="${esc(x.key)}"${x.key === pick[i]?.key ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select>`;
  const rows: [string, (k: CareerPublic) => string][] = [
    ["Field", (k) => esc(k.area_label)], ["Training", (k) => esc(k.training)], ["How long", (k) => esc(k.years)],
    ["Subjects", (k) => k.subjects.map((s) => `${esc(s.name)} ${s.target}%`).join("<br>")], ["Good to know", (k) => esc(k.fact)],
  ];
  return back("/careerD?tab=explore", "Explore careers") + head("Compare careers", "Side by side. Comparing doesn't change your career.")
    + `<section class="card"><div style="display: grid; grid-template-columns: 140px repeat(${pick.length}, minmax(0, 1fr)); gap: 14px 18px; align-items: start"><span></span>${pick.map((_, i) => sel(i)).join("")}
${pick.map(() => "").join("")}<span></span>${pick.map((k) => `<span style="display: flex; gap: 10px; align-items: center">${softTile(k.icon, 36)}<b>${esc(k.name)}</b></span>`).join("")}
${rows.map(([l, f]) => `<span class="mu">${l}</span>${pick.map((k) => `<span>${f(k)}</span>`).join("")}`).join("")}
<span></span>${pick.map((k) => C.c.career?.key === k.key ? `<span class="tag gt" style="width: max-content">Your career</span>` : `<a class="pill" style="width: max-content" href="/careerD?job=${esc(k.key)}">View career</a>`).join("")}</div></section>`;
}

function missions() {
  const c = C.c;
  if (!c.career) return none2("target", "Missions need a dream career", "Choose one and you get three real problems from that job every week.", `<a class="bt" href="/careerD?change=1">Choose my career</a>`);
  const ms = c.missions || [];
  const earned = ms.filter((m) => m.state === "right").reduce((a, m) => a + m.ep, 0);
  const one = (m: Mission, i: number) => {
    const head1 = `<div style="display: flex; align-items: center; gap: 13px">${m.state === "right" ? `<i class="tile" style="width: 40px; height: 40px; background: #E2F5EF; color: #0F7A60">${IC("check", 18)}</i>` : m.state === "wrong" ? `<i class="tile" style="width: 40px; height: 40px; background: #FDECEC; color: #A82424">${IC("x", 18)}</i>` : m.state === "locked" ? `<i class="tile" style="width: 40px; height: 40px; background: #EEF1FE; color: #4361EE">${IC("lock", 17)}</i>` : softTile(m.icon)}<span class="gr"><b>${i + 1}. ${esc(m.title)}</b><span class="mu bl">${m.state === "right" ? "You got it right" : m.state === "wrong" ? "Not this time" : m.state === "locked" ? `Opens after mission ${i}` : `Open now, one try. ${esc(m.subject_name)}`}</span></span>${m.state === "right" ? `<b style="color: #0F7A60">+${m.ep} EP</b>` : ""}</div>`;
    if (m.state === "open") {
      return `<section class="card" data-m="${esc(m.id)}">${head1}<h2 style="font-size: 18px; line-height: 25px; white-space: normal; margin: 16px 0 12px">${esc(m.text)}</h2><div role="radiogroup" aria-label="Answers" style="display: flex; flex-direction: column; gap: 9px">${m.options.map((o, j) => `<button type="button" class="op" role="radio" aria-checked="false" data-a="ans" data-v="${esc(m.id)}|${j}"><i>${"ABCDEF"[j]}</i>${esc(o)}</button>`).join("")}</div><div class="act2"><button type="button" class="bt" data-a="lock" data-v="${esc(m.id)}" disabled>Lock in my answer</button></div></section>`;
    }
    const done = m.state === "right" || m.state === "wrong";
    return `<section class="card">${head1}${done && m.right != null ? `<p class="mu" style="margin-top: 12px"><b style="color: #191E33">${esc(m.text)}</b><br>${m.answer != null && m.answer !== m.right ? `You chose ${esc(m.options[m.answer])}. ` : ""}The answer is ${esc(m.options[m.right])}.${m.why ? ` ${esc(m.why)}` : ""}</p>` : ""}</section>`;
  };
  const allDone = ms.length && ms.every((m) => m.state === "right" || m.state === "wrong");
  return `<div class="gm"><div class="st1">${allDone ? `<div class="say g" style="margin-top: 0">${IC("ok", 18)}<span class="gr"><b>All done for this week.</b>${ms.every((m) => m.state === "right") ? `A perfect week: +${c.ep?.career_badge || 50} EP towards your badge.` : "New missions open on Monday."}</span></div>` : ""}${ms.map(one).join("")}</div>
<aside class="st1">${card("tw", "This week", `<p style="display: flex; align-items: baseline; gap: 6px"><b style="font-size: 26px; line-height: 32px">${earned} EP</b><span class="mu">earned</span></p><p class="mu" style="margin-top: 6px">Get all three right for a perfect week and a step towards your ${esc(c.career.name)} badge.</p>`)}
${card("nw", "Next week", `<p class="mu">New missions open on Monday${c.week_ends ? `, ${new Date(c.week_ends + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}` : ""}.</p>`)}
${card("yc", "Your career", `<div style="display: flex; gap: 11px; align-items: center">${softTile(c.career.icon, 36)}<span><b class="bl">${esc(c.career.name)}</b><span class="mu">${c.readiness ?? 0}% ready</span></span></div>`, `<button type="button" class="tx" data-a="tab" data-v="mine">Open</button>`)}</aside></div>`;
}

function insights() {
  const c = C.c, k = c.career, cp = c.compare;
  if (!k || !cp) return none2("eye", "Insights need a dream career", "Choose one to see how you compare with other learners aiming for it.", `<a class="bt" href="/careerD?change=1">Choose my career</a>`);
  const mx = Math.max(1, ...cp.dist);
  const bars = `<div style="display: flex; align-items: flex-end; gap: 6px; height: 120px; margin-top: 8px" role="img" aria-label="How ready learners aiming for ${esc(k.name)} are, from 0 to 100%">${cp.dist.map((n, i) => `<span style="flex: 1; display: flex; flex-direction: column; align-items: center; gap: 4px"><i style="width: 100%; height: ${Math.max(3, (n / mx) * 96)}px; border-radius: 4px 4px 0 0; background: ${i === cp.my_bucket ? "#4361EE" : "#DCE0EA"}"></i><span class="mu" style="font-size: 11px">${i * 10}</span></span>`).join("")}</div><p class="mu" style="margin-top: 6px">Readiness in steps of 10%. The blue bar is you.</p>`;
  return `<div class="kpi" style="margin-bottom: 16px"><div><b>${c.readiness ?? 0}%</b><span class="mu">Your readiness</span></div><div><b>${cp.avg}%</b><span class="mu">Average for ${esc(k.name)}</span></div><div><b>${cp.top}%</b><span class="mu">Top learner</span></div><div><b>${cp.ahead_pct == null ? "—" : `${cp.ahead_pct}%`}</b><span class="mu">You are ahead of</span></div></div>
<div class="gm"><div class="st1">${card("dist", `Learners aiming to be a ${esc(k.name.toLowerCase())}`, bars + (cp.to_next ? `<p style="margin-top: 10px">${cp.to_next}% more readiness moves you into the next group.</p>` : ""))}
${c.badge?.levels?.length ? card("lv", `${esc(c.badge.name)} badge`, `<ul class="rl">${c.badge.levels.map((l) => `<li>${l.earned ? `<i class="tile" style="width: 34px; height: 34px; background: #E2F5EF; color: #0F7A60">${IC("check", 16)}</i>` : `<i class="tile" style="width: 34px; height: 34px; background: #F1F3F8; color: #5A6278">${l.level}</i>`}<span class="gr"><b>${esc(l.title)}</b><span class="mu bl">${l.reqs.map((r) => `${esc(r.label)}: ${r.have}${r.unit || ""} of ${r.need}${r.unit || ""}`).join(", ")}</span></span>${l.earned ? `<span class="tag gt">Earned</span>` : ""}</li>`).join("")}</ul>`) : ""}</div>
<aside class="st1">${card("pop", "Most chosen on Eschool", popular(c))}${card("pk", "How many pick it", `<p class="mu">${plural(cp.learners, "learner")} chose ${esc(k.name)}${cp.popularity_rank ? `, the ${ordinal(cp.popularity_rank)} most chosen of ${plural(cp.careers_picked, "career")}` : ""}.</p>`)}</aside></div>`;
}

function test() {
  const st = (C as unknown as { t?: { at: number; picks: (number | null)[] } }).t ||= { at: 0, picks: QUESTIONS.map(() => null) };
  const side = `<aside class="st1">${card("hiw", "How it works", `<p class="mu">Choose what you would really enjoy, not what sounds clever. It is only a hint, never a rule.</p>`)}${C.c.career ? card("ycn", "Your career now", `<div style="display: flex; gap: 11px; align-items: center">${softTile(C.c.career.icon, 36)}<span><b class="bl">${esc(C.c.career.name)}</b><span class="mu">${C.c.readiness ?? 0}% ready</span></span></div>`, `<button type="button" class="tx" data-a="tab" data-v="mine">Open</button>`) : ""}</aside>`;
  if (C.test && st.at === 0 && st.picks.every((p) => p == null)) {
    const area = AREA_OF[C.test.topField] || C.test.topField;
    const matches = C.c.careers.filter((k) => k.area === area);
    const label = FIELDS[C.test.topField]?.label || matches[0]?.area_label || C.test.topField;
    const total = Object.values(C.test.scores).reduce((a, b) => a + b, 0) || 1;
    const ranked = Object.entries(C.test.scores).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const areaName = (a: string) => FIELDS[a]?.label || a.replace(/_/g, " ");
    return `<div class="gm"><div class="st1"><section class="card"><span class="mu">Your interests point to</span><b class="bl" style="font-size: 24px; line-height: 30px; margin: 4px 0 12px">${esc(label)}</b>${ranked.map(([a, n]) => `<p class="hb" style="margin-top: 8px"><span>${esc(areaName(a))}</span><b>${Math.round((n / total) * 100)}%</b></p><span class="bar"><i style="width: ${Math.round((n / total) * 100)}%; background: #4361EE"></i></span>`).join("")}<p class="mu" style="margin-top: 12px">Taken ${new Date(C.test.date).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.</p><div class="act2"><button type="button" class="bt q" data-a="retest">Take it again</button></div></section>
${matches.length ? card("cym", "Careers that match", `<ul class="rl">${matches.map((k) => `<li>${softTile(k.icon, 36)}<span class="gr"><b>${esc(k.name)}</b><span class="mu bl">${esc(k.training)}, ${esc(k.years)}</span></span><a class="pill" href="/careerD?job=${esc(k.key)}">View</a></li>`).join("")}</ul>`) : ""}</div>${side}</div>`;
  }
  const q = QUESTIONS[st.at] as unknown as { text: string; options: { text: string }[] };
  return `<div class="gm"><section class="card"><p class="mu">Question ${st.at + 1} of ${QUESTIONS.length}</p><span class="bar" style="margin: 10px 0 18px"><i style="width: ${Math.round(((st.at + 1) / QUESTIONS.length) * 100)}%; background: #4361EE"></i></span><h2 style="font-size: 20px; line-height: 27px; white-space: normal; margin-bottom: 14px">${esc(q.text)}</h2>
<div role="radiogroup" aria-label="Answers" style="display: flex; flex-direction: column; gap: 9px">${q.options.map((o, j) => `<button type="button" class="op" role="radio" aria-checked="${st.picks[st.at] === j}" data-a="pick" data-v="${j}" style="${st.picks[st.at] === j ? "border-color: #4361EE; background: #EEF2FE" : ""}"><i>${"ABCDEFG"[j]}</i>${esc(o.text)}</button>`).join("")}</div>
<div class="act2"><button type="button" class="bt" data-a="next"${st.picks[st.at] == null ? " disabled" : ""}>${st.at === QUESTIONS.length - 1 ? "See my result" : "Next"}</button>${st.at ? `<button type="button" class="bt q" data-a="prevq">Back</button>` : ""}</div></section>${side}</div>`;
}

function change() {
  const c = C.c;
  const locked = c.career_change_after && new Date(c.career_change_after) > new Date();
  return back("/careerD", "Career growth") + head(c.career ? "Change your dream career" : "Choose your dream career", "Eschool uses it for your subjects, readiness and missions.")
    + (locked ? `<div class="say w" style="margin-top: 0">${IC("warn", 18)}<span class="gr"><b>You changed it recently.</b>You can change it again on ${new Date(c.career_change_after!).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.</span></div>` : "")
    + `<div class="g4 eqh" style="margin-top: 14px">${c.careers.map((k) => `<button type="button" class="card" data-a="choose" data-v="${esc(k.name)}"${locked || c.career?.key === k.key ? " disabled" : ""} style="text-align: left; display: flex; flex-direction: column; gap: 4px; border: ${c.career?.key === k.key ? "2px solid #4361EE" : "1px solid #E8EBF2"}">${softTile(k.icon)}<b style="font-size: 15px; margin-top: 8px">${esc(k.name)}</b><span class="mu">${esc(k.area_label)}</span>${c.career?.key === k.key ? `<span class="tag gt" style="width: max-content; margin-top: 6px">Your career now</span>` : ""}</button>`).join("")}</div>
<p class="mu" style="margin-top: 14px">Want something else? Write it in <a class="tx" href="/settings#profile">Settings, Profile</a>.</p>`;
}

function draw(main: HTMLElement) {
  const q = new URLSearchParams(location.search);
  const job = q.get("job"), cmp = q.get("compare");
  if (q.get("change")) { main.innerHTML = change(); return; }
  if (job) { const k = C.c.careers.find((x) => x.key === job); main.innerHTML = k ? detail(k) : back("/careerD?tab=explore", "Explore careers") + none2("search", "That career isn't on Eschool", "Pick one from Explore."); return; }
  if (cmp != null) { main.innerHTML = compare(cmp.split(",").filter(Boolean)); return; }
  const sub: Record<Tab, string> = { mine: "See how your grades compare with what your dream career needs.", explore: "Look around. Saving a career does not change yours.", missions: C.c.career ? `Three real problems a ${esc(C.c.career.name.toLowerCase())} might face. One try each.` : "Real problems from your dream career.", insights: "How you compare with learners aiming for the same career.", test: `${QUESTIONS.length} quick questions about what you enjoy.` };
  const right = C.tab === "explore" ? `<label class="fld" style="flex: 0 1 260px">${IC("search", 16)}<input type="search" id="exQ" aria-label="Search careers" placeholder="Search careers" value="${esc(C.q)}"></label>` : C.tab === "mine" && C.c.career ? `<a class="bt q" href="/careerD?compare=${esc(C.c.career.key)}">Compare careers</a><a class="bt q" href="/careerD?change=1">Change career</a>` : "";
  const body = ({ mine, explore, missions, insights, test } as Record<Tab, () => string>)[C.tab]();
  main.innerHTML = head("Career growth", sub[C.tab], right) + tabsHtml() + body;
}

export async function renderCareerWeb(root: HTMLElement, s: Shell) {
  C.s = s;
  const main = learnerFrame(root, s, "career", "careerD", "Career growth");
  main.innerHTML = head("Career growth", "") + `<p class="mu" aria-live="polite">Loading…</p>`;
  const t = new URLSearchParams(location.search).get("tab") as Tab | null;
  if (t && ["mine", "explore", "missions", "insights", "test"].includes(t)) C.tab = t;
  try { await load(); } catch (e) { failPage(main, "Career growth", e); return; }
  draw(main);
  const picked: Record<string, number> = {};
  main.addEventListener("input", (ev) => {
    const el = ev.target as HTMLInputElement;
    if (el.id === "exQ") { C.q = el.value; draw(main); const i = document.getElementById("exQ") as HTMLInputElement; i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  });
  main.addEventListener("change", (ev) => {
    const el = ev.target as HTMLSelectElement;
    if (el.dataset.c == null) return;
    const now = Array.from(main.querySelectorAll<HTMLSelectElement>("select[data-c]"), (x) => x.value);
    history.replaceState(null, "", `/careerD?compare=${now.join(",")}`); draw(main);
  });
  onAct(main, async (a, v, el) => {
    const ts = (C as unknown as { t?: { at: number; picks: (number | null)[] } }).t;
    try {
      if (a === "tab") { C.tab = v as Tab; history.pushState(null, "", C.tab === "mine" ? "/careerD" : `/careerD?tab=${C.tab}`); }
      else if (a === "area") C.area = C.area === v ? "" : v;
      else if (a === "save") {
        C.saved = C.saved.includes(v) ? C.saved.filter((x) => x !== v) : [...C.saved, v];
        await save(savedKey(C.s.email), C.saved); toast(C.saved.includes(v) ? "Career saved" : "Removed from saved");
      } else if (a === "choose") {
        await api.old("/api/profile/details", { method: "POST", body: { dream_career: v } });
        toast(`Your dream career is now ${v}`); await load(); history.pushState(null, "", "/careerD"); C.tab = "mine";
      } else if (a === "ans") {
        const [id, j] = v.split("|"); picked[id] = Number(j);
        const sec = el.closest("section")!;
        sec.querySelectorAll<HTMLElement>(".op").forEach((o, i) => { const on = i === Number(j); o.setAttribute("aria-checked", String(on)); o.style.borderColor = on ? "#4361EE" : ""; o.style.background = on ? "#EEF2FE" : ""; });
        (sec.querySelector('[data-a="lock"]') as HTMLButtonElement).disabled = false; return;
      } else if (a === "lock") {
        (el as HTMLButtonElement).disabled = true;
        const r = await api.old<{ correct: boolean; right: number; why: string; ep: number; badge: boolean }>("/api/career/mission", { method: "POST", body: { id: v, answer: picked[v] } });
        toast(r.correct ? `Right! +${r.ep} EP` : "Not this time. See why below.");
        await load();
      } else if (a === "pick" && ts) ts.picks[ts.at] = Number(v);
      else if (a === "prevq" && ts) ts.at = Math.max(0, ts.at - 1);
      else if (a === "retest") { (C as unknown as { t?: unknown }).t = { at: 0, picks: QUESTIONS.map(() => null) }; C.test = null; }
      else if (a === "next" && ts) {
        if (ts.at < QUESTIONS.length - 1) ts.at += 1;
        else {
          const tr = testResult(ts.picks);
          if (!tr) { toast("Answer the questions first."); return; }
          const res: SavedTest = { scores: tr.scores, topField: tr.topField, field: tr.field, careerId: tr.matches[0]?.id ?? null, date: new Date().toISOString() };
          await save(resultKey(C.s.email), res);
          await api.old("/api/career/test-done", { method: "POST" }).catch(() => undefined);
          C.test = res; (C as unknown as { t?: unknown }).t = { at: 0, picks: QUESTIONS.map(() => null) };
          toast("Test done. Here is your result."); await load();
        }
      } else return;
      draw(main);
    } catch (e) { toast(errMsg(e)); draw(main); }
  });
  window.addEventListener("popstate", () => { const tt = new URLSearchParams(location.search).get("tab") as Tab | null; C.tab = tt || "mine"; draw(main); });
}
