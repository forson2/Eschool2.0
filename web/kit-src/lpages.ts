// Learner website pages drawn from the learner design's website screens, inside the learner frame (lframe.ts):
// Progress (Web-Progress*.dc.html), Goals (Web-Goals*.dc.html, Web-Goal-form.dc.html), Leaderboard
// (Web-Leaderboard*.dc.html), Eschool Points (Web-Points*.dc.html) and Achievements (Web-Achievements.dc.html).
// Everything comes from the same data as the app.
import { getCourses, stateFrom, type CourseSummary } from "@/lib/courses";
import { nairobiDateKey } from "@/lib/learner";
import { EP_GOAL_PRESETS, PASS_MARK, formatTime, grades as gradesOf, overview, readStudy, shortCourseName, studyWeek, type EpSummary } from "@/lib/progress";
import type { Goal } from "@/lib/schedule";

import { api, type Shell } from "./api";
import { courseIcon, deep, gradeWord, ordinal } from "./ldash";
import { ICON, learnerFrame, put, toast, when } from "./lframe";
import { renderWeeklyGoal } from "./lschedule";
import { esc } from "./ui";

const plural = (n: number, w: string, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;
const n0 = (n: number) => Math.round(n).toLocaleString("en-GB");
const tabs = (list: [string, string][], on: string, act: string) =>
  `<div class="tbs" role="group" aria-label="Sections">${list.map(([k, l]) => `<button type="button" class="tb" aria-pressed="${k === on}" data-a="${act}" data-v="${k}">${l}</button>`).join("")}</div>`;
const seg = (list: [string, string][], on: string, act: string, label: string, style = "") =>
  `<div class="seg" role="group" aria-label="${label}" style="${style}">${list.map(([k, l]) => `<button type="button" aria-pressed="${k === on}" data-a="${act}" data-v="${k}">${l}</button>`).join("")}</div>`;
const kpi = (rows: [string | number, string][]) => `<div class="kpi">${rows.map(([b, l]) => `<div><b>${b}</b><span class="mu">${l}</span></div>`).join("")}</div>`;
const head = (h: string, p: string, right = "") => `<div class="ph"><div><h1>${h}</h1><p class="mu">${p}</p></div>${right ? `<div class="phr">${right}</div>` : ""}</div>`;
function onClick(main: HTMLElement, fn: (a: string, v: string, el: HTMLElement) => void | Promise<void>) {
  main.addEventListener("click", (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-a]");
    if (el && main.contains(el)) void fn(el.dataset.a!, el.dataset.v ?? "", el);
  });
}
const fail = (main: HTMLElement, e: unknown) => {
  main.insertAdjacentHTML("beforeend", `<p role="alert" class="err" style="margin-top: 12px">Couldn't load this page. ${esc(e instanceof Error ? e.message : "")} Refresh to try again.</p>`);
};

async function learnerData(s: Shell) {
  const [storage, list] = await Promise.all([
    api.old<{ items: Record<string, string | null> }>("/api/storage").catch(() => ({ items: {} as Record<string, string | null> })),
    getCourses(api),
  ]);
  const items = storage.items || {};
  const catalog = list.courses;
  const state = stateFrom(items, s.email, s.user_id, catalog);
  return { items, catalog, state, ov: overview(state, catalog), g: gradesOf(state, catalog), study: readStudy(items, s.email) };
}

// ================================================================== Progress
export async function renderProgressWeb(root: HTMLElement, s: Shell) {
  const main = learnerFrame(root, s, "progress", "/progres", "Progress");
  if (new URLSearchParams(location.search).get("weekly")) return renderWeeklyGoal(main);
  main.innerHTML = head("Progress", "Your courses, grades, points and study time in one place.") + `<p class="mu" aria-live="polite">Loading your progress…</p>`;
  try {
    const [d, ep, board] = await Promise.all([
      learnerData(s),
      api.old<EpSummary>("/api/ep/summary").catch(() => null),
      api.old<{ me?: { rank: number; ranked?: boolean } | null; me_hidden?: boolean }>("/api/leaderboard?scope=all&limit=1&offset=0&q=").catch(() => null),
    ]);
    const P = { tab: "overview", goalOpen: false };
    const sw = studyWeek(d.study);
    const enrolled = d.ov.enrolled.map((e) => ({ e, c: d.catalog.find((c) => c.id === e.courseId)! })).filter((x) => x.c).sort((a, b) => (b.e.progress || 0) - (a.e.progress || 0));
    const hours = Math.round(d.study.totalSeconds / 3600);
    const tile = (c: CourseSummary) => `<i class="tile" style="width: 36px; height: 36px; background: ${deep(c.color || "#4361EE")}; color: #FFFFFF; ">${courseIcon(c)}</i>`;
    const subjectRows = () => enrolled.length ? `<ul class="rl">${enrolled.map(({ e, c }) => `<li>${tile(c)}<b style="width: 110px">${esc(shortCourseName(c.name))}</b><span class="gr"><span class="bar" role="img" aria-label="${Math.round(e.progress || 0)} percent"><i style="width: ${Math.round(e.progress || 0)}%; background: ${deep(c.color || "#4361EE")}"></i></span></span><b style="width: 44px; text-align: right">${Math.round(e.progress || 0)}%</b></li>`).join("")}</ul>`
      : `<div class="none"><p>You haven't started a course yet</p><a class="pill" href="/courses">Browse courses</a></div>`;
    const chart = () => {
      const max = Math.max(1, ...sw.days.map((x) => x.seconds));
      return `<div class="cht" role="img" aria-label="Minutes studied each day this week">${sw.days.map((x) => {
        const m = Math.round(x.seconds / 60);
        return `<div><b>${m || ""}</b><i style="height: ${m ? Math.max(6, Math.round((x.seconds / max) * 110)) : 3}px; background: ${m ? (x.today ? "#4361EE" : "#B4C1F8") : "#E3E7F0"}"></i><span class="mu">${x.label.slice(0, 3)}</span></div>`;
      }).join("")}</div>`;
    };
    const pointsCard = () => {
      const w = ep?.week;
      const goal = w?.goal ?? null;
      const daysLeft = w ? Math.max(0, Math.ceil(w.seconds_left / 86400)) : 0;
      const rank = board?.me && board.me.ranked !== false && !board.me_hidden ? ` You are ${ordinal(board.me.rank)} this month.` : "";
      const pick = P.goalOpen ? `<div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px" role="group" aria-label="Weekly goal">${EP_GOAL_PRESETS.map((g) => `<button type="button" class="pill" aria-pressed="${g === goal}" data-a="epGoal" data-v="${g}"${g === goal ? ' style="background: #4361EE; color: #FFFFFF"' : ""}>${g} EP</button>`).join("")}</div>` : "";
      return `<section class="card " aria-labelledby="ptw"><div class="hb"><h2 id="ptw">Points this week</h2>${goal ? "" : `<a class="tx" href="/progres?weekly=1">Set a goal</a>`}</div>
<p class="hb"><b class="n">${w?.ep ?? 0} EP</b><span class="mu">${goal ? `Goal: ${goal}` : "No goal yet"}</span></p>
<span class="bar" style="height: 7px; margin: 8px 0 10px"><i style="width: ${goal ? Math.min(100, Math.round(((w?.ep ?? 0) / goal) * 100)) : 0}%; height: 7px; background: #4361EE"></i></span>
<p class="mu">${goal ? (w!.ep >= goal ? `Goal reached.${rank}` : `${goal - w!.ep} to go, ${plural(daysLeft, "day")} left.${rank}`) : `Set a weekly goal to aim for.${rank}`}</p>${pick}</section>`;
    };
    const gradeCard = () => {
      const g = d.g;
      const low = g.subjects.filter((x) => !x.isDailyTest && x.items.length && x.average < PASS_MARK).sort((a, b) => b.average - a.average)[0];
      return `<section class="card " aria-labelledby="og"><div class="hb"><h2 id="og">Overall grade</h2></div>${g.gradedCount
        ? `<p style="display: flex; align-items: baseline; gap: 9px"><b style="font-size: 34px; line-height: 40px; font-weight: 650">${esc(g.overallGrade)}</b><span>${gradeWord(g.overallGrade)}, ${g.overallPercent}%</span></p><p class="mu" style="margin-top: 4px">${low ? `${esc(shortCourseName(low.name))} is below the ${PASS_MARK}% pass.` : `Every subject is above the ${PASS_MARK}% pass.`}</p>`
        : `<p class="mu">Pass a quiz or module test to get your first grade.</p>`}</section>`;
    };
    const achCard = `<section class="card " aria-labelledby="ach"><div class="hb"><h2 id="ach">Achievements</h2></div><p class="mu" style="margin-bottom: 10px" id="pgAch">See your badges</p><a class="tx" href="/achievements">Open achievements</a></section>`;
    const body = () => {
      if (P.tab === "courses") {
        return `<section class="card " aria-labelledby="yc"><div class="hb"><h2 id="yc">Your courses</h2></div>${enrolled.length ? `<ul class="rl">${enrolled.map(({ e, c }) => {
          const quizzes = (d.g.subjects.find((x) => x.courseId === c.id)?.nQuizzes) ?? 0;
          return `<li>${tile(c)}<span style="width: 200px"><b>${esc(shortCourseName(c.name))}</b><span class="mu bl">${plural(quizzes, "quiz", "quizzes")} passed</span></span><span class="gr"><span class="hb mu" style="font-size: 12.5px"><span>${(e.completed ?? []).length} of ${c.modules.length} modules</span><span>${Math.round(e.progress || 0)}%</span></span><span class="bar"><i style="width: ${Math.round(e.progress || 0)}%; background: ${deep(c.color || "#4361EE")}"></i></span></span><a class="pill" href="/courses" data-a="course" data-v="${esc(c.id)}">Details</a></li>`;
        }).join("")}</ul>` : subjectRows()}</section>`;
      }
      if (P.tab === "grades") {
        const subs = d.g.subjects.filter((x) => x.items.length);
        const latest = d.g.subjects.flatMap((x) => x.items.map((i) => ({ ...i, name: x.name }))).filter((i) => i.dateKey).sort((a, b) => String(b.dateKey).localeCompare(String(a.dateKey))).slice(0, 3);
        return `<div class="gm"><section class="card " aria-labelledby="gbs"><div class="hb"><h2 id="gbs">Grades by subject</h2></div>${subs.length ? `<ul class="rl">${subs.map((x) => {
          const c = d.catalog.find((k) => k.id === x.courseId);
          const col = deep(x.color || c?.color || "#4361EE");
          return `<li>${c ? tile(c) : `<i class="tile" style="width: 36px; height: 36px">${ICON("trend")}</i>`}<span style="width: 190px"><b>${esc(x.isDailyTest ? "Daily Quiz Test" : shortCourseName(x.name))}</b><span class="mu bl">${esc(x.detail)}${x.average < PASS_MARK ? ", below the pass" : ""}</span></span><span class="gr"><span class="bar"><i style="width: ${x.average}%; background: ${col}"></i></span></span><span class="mu" style="width: 40px; text-align: right">${x.average}%</span><b style="width: 30px; text-align: right">${esc(x.grade ?? "")}</b></li>`;
        }).join("")}</ul>` : `<div class="none"><p>No grades yet. Pass a quiz or a module test.</p><a class="pill" href="/courses">Take a quiz</a></div>`}</section>
<aside class="st1"><section class="card " aria-labelledby="lr"><div class="hb"><h2 id="lr">Latest results</h2></div>${latest.length ? `<ul class="rl">${latest.map((i) => `<li><span class="gr"><b>${esc(i.label || shortCourseName(i.name))}</b><span class="mu bl">${i.kind === "module" ? "Module test" : i.kind === "daily" ? "Daily Quiz Test" : "Quiz"}, ${esc(i.dateKey === nairobiDateKey() ? "today" : new Date(`${i.dateKey}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }))}${i.passed ? "" : ", not passed"}</span></span><b>${i.score !== undefined && i.total ? `${i.score}/${i.total}` : `${i.percentage}%`}</b></li>`).join("")}</ul>` : `<p class="mu">Your results show here.</p>`}</section>
<section class="card " aria-labelledby="hgw"><div class="hb"><h2 id="hgw">How grades work</h2></div><p class="mu">A subject's grade is the average of your best score on each module test and quiz. Your parents see the same grades.</p></section></aside></div>`;
      }
      if (P.tab === "time") {
        const best = sw.best ? `${sw.best.label}, ${formatTime(sw.best.seconds)}` : "Not yet";
        return `<div class="gm"><section class="card " aria-labelledby="mdw"><div class="hb"><h2 id="mdw">Minutes a day this week</h2></div>${chart()}</section>
<aside class="st1"><section class="card " aria-labelledby="stt"><div class="hb"><h2 id="stt">Study time</h2></div><ul class="rl"><li><span class="gr mu">Total</span><b>${formatTime(d.study.totalSeconds) || "0 min"}</b></li><li><span class="gr mu">This week</span><b>${formatTime(sw.week) || "0 min"}</b></li><li><span class="gr mu">Daily average</span><b>${Math.round(sw.average / 60)} min</b></li><li><span class="gr mu">Best day</span><b>${esc(best)}</b></li></ul></section>
<section class="card " aria-labelledby="htc"><div class="hb"><h2 id="htc">How time counts</h2></div><p class="mu">Time counts only while you are active on Eschool, on the website or the app.</p></section></aside></div>`;
      }
      return `<div class="gm"><div class="st1"><section class="card " aria-labelledby="pbs"><div class="hb"><h2 id="pbs">Progress by subject</h2></div>${subjectRows()}</section>
<section class="card " aria-labelledby="stw"><div class="hb"><h2 id="stw">Study time this week</h2></div>${chart()}</section></div>
<aside class="st1">${pointsCard()}${gradeCard()}${achCard}</aside></div>`;
    };
    const draw = () => {
      main.innerHTML = head("Progress", "Your courses, grades, points and study time in one place.", `<button type="button" class="bt q" data-a="print">Download report</button>`)
        + kpi([[`${d.ov.progress}%`, "Overall progress"], [n0(ep?.total ?? 0), "Total EP"], [`${hours} h`, "Study time"], [d.ov.quizDaysPassed, "Quiz days passed"], [plural(d.ov.quiz.current, "day"), `Quiz streak, best ${d.ov.quiz.best}`], [plural(d.ov.module.current, "day"), `Module streak, best ${d.ov.module.best}`]])
        + tabs([["overview", "Overview"], ["courses", "Courses"], ["grades", "Grades"], ["time", "Study time"]], P.tab, "tab") + `<div id="pgBody">${body()}</div>`;
      void achCount();
    };
    let ach: { unlocked_count: number; legendary_earned: number } | null = null;
    const achCount = async () => {
      ach ??= await api.old<{ unlocked_count: number; legendary_earned: number }>("/api/achievements").catch(() => null);
      const el = document.getElementById("pgAch");
      if (el && ach) el.textContent = `${ach.unlocked_count} unlocked, ${ach.legendary_earned} Legendary`;
    };
    draw();
    onClick(main, async (a, v) => {
      if (a === "tab") { P.tab = v; draw(); }
      if (a === "print") window.print();
      if (a === "course") { try { sessionStorage.setItem("openCourseId", v); } catch { /* private mode */ } }
      if (a === "goalOpen") { P.goalOpen = !P.goalOpen; put("pgBody", body()); void achCount(); }
      if (a === "epGoal") {
        try {
          await api.old("/api/ep/goal", { method: "POST", body: { goal: Number(v) } });
          const fresh = await api.old<EpSummary>("/api/ep/summary").catch(() => null);
          if (fresh && ep) Object.assign(ep, fresh);
          P.goalOpen = false; put("pgBody", body()); void achCount(); toast(`Weekly goal set to ${v} EP`);
        } catch (e) { toast(e instanceof Error ? e.message : "Couldn't set the goal."); }
      }
    });
  } catch (e) { fail(main, e); }
}

// ================================================================== Goals
type GType = { key: string; label: string; unit: string; min: number; max: number; default: number; course: "none" | "optional" | "required"; help: string };
type PGoal = Goal & { set_by?: { name: string; you: boolean }; reward?: string; analysis?: { pace: string; per_day: number; rate: number; tip: string }; course_name?: string | null; type?: string; type_label?: string; achieved_at?: string | null; missed_at?: string | null };
type GoalsRes = { goals: PGoal[]; from_parents?: PGoal[]; types: GType[]; courses: { key: string; name: string; modules: number }[]; max_days: number; today: string; overview: { reached: number; finished: number; hit_rate: number | null; streak: number; best_type: string | null } };

export async function renderGoalsWeb(root: HTMLElement, s: Shell) {
  const main = learnerFrame(root, s, "goals", "/goals", "Goals");
  main.innerHTML = head("Goals", "Set by you or your parents. They fill up by themselves as you study.") + `<p class="mu" aria-live="polite">Loading your goals…</p>`;
  let G: GoalsRes;
  try { G = await api.old<GoalsRes>("/api/learner/goals"); } catch (e) { fail(main, e); return; }
  const st = { tab: "running", who: "all", form: new URLSearchParams(location.search).has("new"), type: "quizzes", target: "", due: "", course: "", priority: "medium", days: [] as number[], time: "16:00", reminder: false, busy: false, sure: 0 };
  const addDays = (k: string, n: number) => { const d = new Date(`${k}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dayName = (k: string) => new Date(`${k}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(",", "");
  const pace = (g: PGoal) => (g.status !== "active" ? null : g.analysis?.pace === "behind" ? ["Behind", "rt"] : g.analysis?.pace === "ahead" ? ["Ahead", "gt"] : ["On track", "gt"]);
  const all = () => {
    const mine = G.goals.map((g) => ({ g, by: "Mine" }));
    const par = (G.from_parents ?? []).map((g) => ({ g, by: `From ${(g.set_by?.name || "Parent").split(/\s+/)[0]}` }));
    const list = st.who === "mine" ? mine : st.who === "parents" ? par : [...par, ...mine];
    return list.filter((x) => (st.tab === "running" ? x.g.status === "active" : x.g.status !== "active" && x.g.status !== "cancelled"));
  };
  const card = ({ g, by }: { g: PGoal; by: string }) => {
    const p = pace(g);
    const done = g.status !== "active";
    const left = g.days_left <= 0 ? "Ends today" : g.days_left === 1 ? "Ends tomorrow" : `${g.days_left} days left`;
    const tip = g.analysis && g.status === "active" ? (g.analysis.per_day ? `${+g.analysis.per_day.toFixed(1)} a day needed, you do ${+g.analysis.rate.toFixed(1)}` : g.analysis.tip) : done ? (g.status === "achieved" || g.status === ("rewarded" as Goal["status"]) ? `Reached${g.achieved_at ? ` ${when(g.achieved_at)}` : ""}` : "Not reached in time") : "";
    const sub = by === "Mine" ? g.course_name || (g.type === "points" ? "Tests, quizzes and streaks" : "Any course") : g.reward ? `Reward: ${g.reward}` : g.course_name || "Any course";
    const color = done ? (g.status === "missed" ? "#C42B2B" : "#0F7A60") : p?.[1] === "rt" ? "#D97706" : "#4361EE";
    const end = by === "Mine" && !done
      ? (st.sure === g.id ? `<span style="display: flex; gap: 8px"><button type="button" class="tx" style="color: #A82424" data-a="delGo" data-v="${g.id}">Yes, remove</button><button type="button" class="tx" data-a="keep">Keep</button></span>` : `<button type="button" class="tx" data-a="del" data-v="${g.id}">Remove</button>`)
      : !done ? `<a class="tx" href="${g.type === "quizzes" ? "/courses" : g.type === "points" ? "/points" : "/courses"}">${g.type === "quizzes" ? "Take a quiz" : "Keep going"}</a>` : "";
    return `<section class="card"><div class="hb" style="margin: 0"><h2>${esc(g.title)}</h2>${p ? `<span class="tag ${p[1]}">${p[0]}</span>` : `<span class="tag ${g.status === "missed" ? "rt" : "gt"}">${g.status === "missed" ? "Missed" : "Reached"}</span>`}</div>
<p class="mu" style="margin: 2px 0 12px">${esc(sub)}</p><div class="hb mu"><b style="color: #191E33">${esc(g.value_text && g.target ? `${g.value_text} of ${g.target}` : `${g.pct}%`)}</b><span>${done ? esc(g.due_day ? `Ended ${dayName(g.due_day)}` : "") : left}</span></div>
<span class="bar" style="height: 8px; margin: 7px 0 12px"><i style="width: ${done ? (g.status === "missed" ? g.pct : 100) : Math.min(100, g.pct)}%; height: 8px; background: ${color}"></i></span>
<div class="hb"><span style="display: flex; gap: 10px; align-items: center"><span class="tag ${by === "Mine" ? "bt2" : "ot"}">${esc(by)}</span><span class="mu">${esc(tip)}</span></span>${end}</div></section>`;
  };
  const side = () => {
    const o = G.overview;
    const t = G.types.find((x) => x.key === o.best_type)?.label.replace(/^Pass |^Earn /, "");
    const quick: [string, number, string][] = [["quizzes", 5, "Pass 5 quizzes"], ["active_days", 5, "Study on 5 days"], ["modules", 2, "Pass 2 module tests"]];
    return `<aside class="st1"><section class="card " aria-labelledby="gsf"><div class="hb"><h2 id="gsf">Your goals so far</h2></div><ul class="rl">
<li><span class="gr mu">Reached</span><b>${o.reached} of ${o.finished || 0}</b></li><li><span class="gr mu">Success rate</span><b>${o.hit_rate === null || o.hit_rate === undefined ? "None yet" : `${Math.round(o.hit_rate)}%`}</b></li><li><span class="gr mu">Reached in a row</span><b>${o.streak}</b></li><li><span class="gr mu">Strongest kind</span><b>${esc(t || "None yet")}</b></li></ul></section>
<section class="card " aria-labelledby="aoq"><div class="hb"><h2 id="aoq">Add one quickly</h2></div>${quick.filter(([k]) => G.types.some((x) => x.key === k)).map(([k, n, l]) => `<button type="button" class="op" data-a="quick" data-v="${k}:${n}"><span class="gr" style="font-weight: 600">${l}</span>${ICON("plus")}</button>`).join("")}</section>
<section class="card " aria-labelledby="war"><div class="hb"><h2 id="war">Want a reward?</h2></div><p class="mu" style="margin-bottom: 12px">Ask a parent to add one to a goal.</p><a class="bt q" href="/messages">Ask a parent</a></section></aside>`;
  };
  const form = () => {
    const t = G.types.find((x) => x.key === st.type) ?? G.types[0];
    if (!st.due) st.due = addDays(G.today, 7);
    if (!st.target) st.target = String(t.default || t.min);
    const dues = [3, 7, 14, 21, 30, 60, 90].filter((n) => n <= G.max_days).map((n) => addDays(G.today, n));
    if (!dues.includes(st.due)) dues.unshift(st.due);
    const days = ["M", "T", "W", "T", "F", "S", "S"].map((l, i) => `<button type="button" aria-pressed="${st.days.includes(i)}" aria-label="${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][i]}" data-a="day" data-v="${i}" style="width: 46px; height: 46px; border-radius: 50%; font-weight: 650; display: flex; align-items: center; justify-content: center; background: ${st.days.includes(i) ? "#4361EE" : "#F1F3F8"}; color: ${st.days.includes(i) ? "#FFFFFF" : "#3F475E"}">${l}</button>`).join("");
    const courses = t.course === "none" ? "" : `<label style="display: flex; flex-direction: column; gap: 7px; font-weight: 600; flex: 1 1 160px">Course<select class="inp" id="gfCourse" style="height: 44px">${t.course === "optional" ? `<option value="">Any course</option>` : ""}${G.courses.map((c) => `<option value="${esc(c.key)}"${c.key === st.course ? " selected" : ""}>${esc(shortCourseName(c.name))}</option>`).join("")}</select></label>`;
    const summary = `${t.label}: ${t.course === "required" ? "every module" : `${st.target || "?"} ${t.unit}`}`;
    const daysTxt = st.days.length ? `, ${plural(st.days.length, "day")} a week at ${Number(st.time.slice(0, 2)) % 12 || 12}:00 ${Number(st.time.slice(0, 2)) < 12 ? "am" : "pm"}` : "";
    return `<button type="button" class="bk" data-a="formNo">${ICON("back")}Goals</button>${head("Set a goal", "Eschool checks these for you, so progress updates by itself.")}
<div class="gm"><section class="card" style="padding: 24px"><div style="display: flex; flex-direction: column; gap: 16px">
<label style="display: flex; flex-direction: column; gap: 7px; font-weight: 600">What do you want to do?<select class="inp" id="gfType" style="height: 44px">${G.types.map((x) => `<option value="${x.key}"${x.key === st.type ? " selected" : ""}>${esc(x.label)}</option>`).join("")}</select><span class="mu" style="font-weight: 400">${esc(t.help)}</span></label>
<div style="display: flex; flex-wrap: wrap; gap: 14px">${t.course === "required" ? "" : `<label style="display: flex; flex-direction: column; gap: 7px; font-weight: 600; flex: 1 1 140px">Target, ${esc(t.unit)}<input class="inp" id="gfTarget" inputmode="numeric" style="height: 44px" value="${esc(st.target)}"><span class="mu" style="font-weight: 400; font-size: 12.5px">${t.min} to ${t.max}</span></label>`}
<label style="display: flex; flex-direction: column; gap: 7px; font-weight: 600; flex: 1 1 160px">End date<select class="inp" id="gfDue" style="height: 44px">${dues.map((k) => `<option value="${k}"${k === st.due ? " selected" : ""}>${dayName(k)}</option>`).join("")}</select></label>${courses}</div>
<div><p style="margin: 0 0 7px; font-weight: 600">Priority</p>${seg([["high", "High"], ["medium", "Medium"], ["low", "Low"]], st.priority, "prio", "Priority", "display: inline-flex")}</div>
<div><p style="margin: 0 0 7px; font-weight: 600">Study days</p><div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center" role="group" aria-label="Study days">${days}${st.days.length ? `<label style="display: flex; align-items: center; gap: 8px; margin-left: 8px; font-weight: 600">At<select class="inp" id="gfTime" style="height: 40px">${["06:00", "07:00", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00"].map((t) => `<option value="${t}"${t === st.time ? " selected" : ""}>${Number(t.slice(0, 2)) % 12 || 12}:00 ${Number(t.slice(0, 2)) < 12 ? "am" : "pm"}</option>`).join("")}</select></label>` : ""}</div></div>
<div class="hb"><span><b>Reminders</b><span class="mu bl">On study days when you're behind</span></span><button type="button" role="switch" class="togl" aria-label="Reminders" aria-checked="${st.reminder}" data-a="rem"></button></div>
<div style="display: flex; gap: 12px; align-items: center"><button type="button" class="bt" data-a="save"${st.busy ? " disabled" : ""}>${st.busy ? "Starting…" : "Start goal"}</button><button type="button" class="tx" data-a="formNo">Cancel</button></div></div></section>
<aside class="st1"><section class="card " aria-labelledby="yg"><div class="hb"><h2 id="yg">Your goal</h2></div><p style="font-size: 17px; font-weight: 650; margin: 0 0 4px">${esc(summary)}</p><p class="mu">${esc(t.course === "none" ? "" : (G.courses.find((c) => c.key === st.course)?.name ? shortCourseName(G.courses.find((c) => c.key === st.course)!.name) : "Any course") + ", ")}by ${esc(dayName(st.due))}${daysTxt}</p><span class="bar" style="margin-top: 10px"><i style="width: 2%"></i></span></section>
<section class="card " aria-labelledby="gtk"><div class="hb"><h2 id="gtk">Good to know</h2></div><p class="mu">You can run up to 10 goals, each up to ${G.max_days} days. A goal you add shows on your dashboard.</p></section></aside></div>`;
  };
  const draw = () => {
    if (st.form) { main.innerHTML = form(); return; }
    const list = all();
    const empty = st.tab === "running"
      ? (st.who === "parents" ? `<div class="card none2" style="display: flex; flex-direction: column; align-items: center; text-align: center">${ICON("goals")}<b>No goals from your parents</b><span>When a linked parent sets one, it shows here.</span></div>` : `<div class="card none2" style="display: flex; flex-direction: column; align-items: center; text-align: center">${ICON("goals")}<b>No running goals</b><span>Set one and Eschool fills it up as you study.</span><button type="button" class="bt" data-a="formNew">Set a goal</button></div>`)
      : `<div class="card none2" style="display: flex; flex-direction: column; align-items: center; text-align: center">${ICON("goals")}<b>No finished goals yet</b><span>Goals you reach or miss show here.</span></div>`;
    main.innerHTML = head("Goals", "Set by you or your parents. They fill up by themselves as you study.", `<button type="button" class="bt" data-a="formNew">${ICON("plus")}Set a goal</button>`)
      + `<div class="hb" style="align-items: flex-end; border-bottom: 1px solid #E3E7F0; margin-bottom: 18px"><div class="tbs" style="border: 0; margin: 0" role="group" aria-label="Sections">${[["running", "Running"], ["finished", "Finished"]].map(([k, l]) => `<button type="button" class="tb" aria-pressed="${st.tab === k}" data-a="tab" data-v="${k}">${l}</button>`).join("")}</div>${seg([["all", "All"], ["mine", "Mine"], ["parents", "Parents"]], st.who, "who", "Whose goals", "margin-bottom: 7px")}</div>`
      + `<div class="gm"><div class="st1">${list.length ? list.map(card).join("") : empty}</div>${side()}</div>`;
  };
  const reload = async () => { G = await api.old<GoalsRes>("/api/learner/goals"); };
  const save = async () => {
    const t = G.types.find((x) => x.key === st.type)!;
    const body: Record<string, unknown> = { type: st.type, due: st.due, priority: st.priority, study_days: st.days, reminder: st.reminder && st.days.length > 0 };
    if (st.days.length) { body.study_time = st.time; body.study_minutes = 45; }
    if (t.course !== "required") body.target = Number(st.target);
    if (t.course !== "none") body.course = st.course;
    st.busy = true; draw();
    try {
      const r = await api.old<{ success: boolean; message?: string }>("/api/learner/goals", { method: "POST", body });
      if (r.success === false) throw new Error(r.message || "Couldn't start the goal.");
      await reload();
      st.form = false; st.busy = false; st.tab = "running"; st.target = ""; st.days = [];
      history.replaceState(null, "", "/goals"); draw(); toast("Goal started. It fills up as you study.");
    } catch (e) { st.busy = false; draw(); toast(e instanceof Error ? e.message : "Couldn't start the goal."); }
  };
  draw();
  onClick(main, async (a, v) => {
    switch (a) {
      case "tab": st.tab = v; draw(); return;
      case "who": st.who = v; draw(); return;
      case "formNew": st.form = true; st.target = ""; draw(); return;
      case "formNo": st.form = false; history.replaceState(null, "", "/goals"); draw(); return;
      case "prio": st.priority = v; draw(); return;
      case "day": { const i = Number(v); st.days = st.days.includes(i) ? st.days.filter((x) => x !== i) : [...st.days, i]; if (st.days.length && !st.reminder) st.reminder = true; draw(); return; }
      case "rem": if (!st.days.length && !st.reminder) { toast("Pick your study days first. Reminders come on those days."); return; } st.reminder = !st.reminder; draw(); return;
      case "save": await save(); return;
      case "quick": { const [k, n] = v.split(":"); st.type = k; st.target = n; st.due = addDays(G.today, 7); st.course = ""; await save(); return; }
      case "del": st.sure = Number(v); draw(); return;
      case "keep": st.sure = 0; draw(); return;
      case "delGo":
        try { await api.old(`/api/learner/goals/${v}`, { method: "DELETE" }); await reload(); st.sure = 0; draw(); toast("Goal removed"); }
        catch (e) { toast(e instanceof Error ? e.message : "Couldn't remove the goal."); }
        return;
    }
  });
  main.addEventListener("change", (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.id === "gfType") { st.type = t.value; st.target = ""; st.course = ""; draw(); }
    if (t.id === "gfDue") { st.due = t.value; draw(); }
    if (t.id === "gfCourse") { st.course = t.value; draw(); }
    if (t.id === "gfTime") { st.time = t.value; }
  });
  main.addEventListener("input", (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.id === "gfTarget") st.target = t.value.replace(/[^\d]/g, "");
  });
}

// ================================================================== Leaderboard
type Entry = { id: number; rank: number; name: string; initials: string; ep: number; is_me: boolean; modules_completed: number; quiz_streak: number; career: string | null; title: string | null };
type Board = { entries: Entry[]; me: (Entry & { pos: number | null; ranked?: boolean; ep_to_next_rank?: number }) | null; me_hidden?: boolean; total: number; month: { name: string; seconds_left: number }; ep_rules: Record<string, number>; my_career: string | null; has_more: boolean };

export async function renderLeaderboardWeb(root: HTMLElement, s: Shell) {
  const main = learnerFrame(root, s, "leaderboard", "/leaderboard", "Leaderboard");
  const L = { scope: "all", board: null as Board | null, more: 0 };
  const load = async () => { L.board = await api.old<Board>(`/api/leaderboard?scope=${L.scope}&limit=${20 + L.more}&offset=0&q=`); };
  const scopes: [string, string][] = [["all", "All learners"], ["following", "Friends"], ["career", "My career"]];
  const draw = () => {
    const b = L.board!;
    const days = Math.max(0, Math.ceil(b.month.seconds_left / 86400));
    const month = b.month.name.split(" ")[0];
    const list = b.entries;
    const top = list.slice(0, 3);
    const pod = top.length === 3 ? `<div class="pod">${[top[1], top[0], top[2]].map((x, i) => `<div class="${i === 1 ? "w1" : ""}"><span class="av" style="width: ${i === 1 ? 46 : 40}px; height: ${i === 1 ? 46 : 40}px; ${i === 1 ? "background: #fff; color: #2F49C9" : ""}">${esc(x.initials)}</span><b class="bl">${esc(x.is_me ? "You" : x.name)}</b><span class="mu">${ordinal(x.rank)}, ${x.ep} EP</span></div>`).join("")}</div>` : "";
    const rows = list.slice(top.length === 3 ? 3 : 0).map((x) => `<li class="lr${x.is_me ? " me5" : ""}"><b>${x.rank}</b><span style="display: flex; align-items: center; gap: 11px; min-width: 0"><span class="av" style="width: 34px; height: 34px; ">${esc(x.initials)}</span><span><b>${esc(x.name)}${x.is_me ? " (you)" : ""}</b><span class="mu bl">${esc(x.career || x.title || "Learner")}</span></span></span><span class="hm">${x.modules_completed}</span><span class="hm">${plural(x.quiz_streak, "day")}</span><b>${x.ep} EP</b></li>`).join("");
    const empty = L.scope === "following" ? "Add friends to see how you compare." : L.scope === "career" ? "Choose a career in Career growth to see learners aiming for the same one." : "No one has earned EP this month yet.";
    const me = b.me;
    const ranked = me && me.ranked !== false && me.rank && !b.me_hidden;
    const next = ranked && me!.rank > 1 ? list.find((x) => x.rank === me!.rank - 1) : null;
    const rules: [string, string][] = [["module", "Pass a module"], ["quiz", "Pass a quiz"], ["career_mission", "Career mission"], ["course", "Finish a course"], ["quiz_streak", "Quiz streak bonus"], ["legendary", "Legendary badge"]];
    main.innerHTML = head("Leaderboard", `${esc(month)} ends in ${plural(days, "day")}. Everyone starts fresh on the 1st.`) + tabs(scopes, L.scope, "scope")
      + `<div class="gm"><section class="card" aria-label="Ranking">${list.length ? `${pod}<div class="lr lh" aria-hidden="true"><span>Place</span><span>Learner</span><span class="hm">Modules</span><span class="hm">Quiz streak</span><span>This month</span></div><ol>${rows}</ol>${b.has_more ? `<button type="button" class="bt q" style="width: 100%; margin-top: 12px" data-a="more">Show more</button>` : ""}` : `<div class="none"><p>${empty}</p>${L.scope === "career" ? `<a class="pill" href="/careerD">Career growth</a>` : L.scope === "following" ? `<a class="pill" href="/messages?tab=friends">Find friends</a>` : ""}</div>`}</section>
<aside class="st1"><section class="card " aria-labelledby="yp"><div class="hb"><h2 id="yp">Your place</h2></div>${ranked ? `<p style="display: flex; align-items: baseline; gap: 9px"><b style="font-size: 40px; line-height: 46px; font-weight: 650">${ordinal(me!.rank)}</b><span class="mu">of ${n0(b.total)} learners</span></p><p class="mu" style="margin: 6px 0 12px">${me!.ep} EP this month.${next && me!.ep_to_next_rank ? ` ${me!.ep_to_next_rank} more takes you past ${esc(next.is_me ? "the next learner" : next.name.split(/\s+/)[0])}.` : me!.rank === 1 ? " You're at the top." : ""}</p>` : `<p class="mu" style="margin: 6px 0 12px">${b.me_hidden ? "You hide yourself on this board. Change it in Settings, Privacy." : "Earn EP this month to get a place."}</p>`}<a class="bt q" href="/careerD#missions">Career mission, +${b.ep_rules.career_mission ?? 25} EP</a></section>
<section class="card " aria-labelledby="hte"><div class="hb"><h2 id="hte">How to earn EP</h2><a class="tx" href="/points">My points</a></div><ul class="rl">${rules.filter(([k]) => b.ep_rules[k]).map(([k, l]) => `<li style="min-height: 0; padding: 9px 0"><span class="gr">${l}</span><b>+${b.ep_rules[k]}</b></li>`).join("")}</ul></section>
<p class="mu" style="margin: 0 2px">You can hide from this board in <a class="tx" href="/settings#privacy">Settings, Privacy</a>.</p></aside></div>`;
  };
  main.innerHTML = head("Leaderboard", "Loading…") + `<p class="mu" aria-live="polite">Loading the leaderboard…</p>`;
  try { await load(); draw(); } catch (e) { fail(main, e); return; }
  onClick(main, async (a, v) => {
    if (a === "scope") { L.scope = v; L.more = 0; try { await load(); draw(); } catch (e) { toast(e instanceof Error ? e.message : "Couldn't load it."); } }
    if (a === "more") { L.more += 20; try { await load(); draw(); } catch { toast("Couldn't load more."); } }
  });
}

// ================================================================== Eschool Points
type Reward = { key: string; title: string; desc: string; cost: number; group: string; owned: boolean; equipped: boolean; affordable: boolean; blocked: string | null; days?: number; plan?: string };
type Hist = { amount: number; at: string | null; day: string | null; kind: string; sub: string; text: string; type: "earn" | "spend" };
type Pts = { balance: number; total_earned: number; month_ep: number; spent: number; level: number; rewards: Reward[]; groups: { key: string; title: string }[]; history: Hist[]; equipped: { frame: string | null; title: string | null }; rules: Record<string, number> };

export async function renderPointsWeb(root: HTMLElement, s: Shell) {
  const main = learnerFrame(root, s, "", "/points", "Eschool Points");
  main.innerHTML = head("Eschool Points", "Earn EP by studying. Swap them for plan days and profile extras.") + `<p class="mu" aria-live="polite">Loading your points…</p>`;
  let P: Pts, lb: { me?: { ep_to_next_level?: number } | null } | null;
  try { [P, lb] = await Promise.all([api.old<Pts>("/api/points"), api.old<{ me?: { ep_to_next_level?: number } | null }>("/api/leaderboard?scope=all&limit=1&offset=0&q=").catch(() => null)]); }
  catch (e) { fail(main, e); return; }
  const st = { group: P.groups[0]?.key ?? "plans", hist: "all", sure: "", busy: "" };
  const groupName = (g: string) => (g === "plans" ? "Plan days" : g === "titles" ? "Titles" : g === "frames" ? "Frames" : P.groups.find((x) => x.key === g)?.title ?? g);
  const sub = (r: Reward) => (r.group === "plans" ? "Free plan days" : r.group === "titles" ? "Profile title" : "Profile frame");
  const draw = () => {
    const list = P.rewards.filter((r) => r.group === st.group);
    const btn = (r: Reward) => {
      if (r.equipped) return `<button type="button" class="pill" style="width: 128px; justify-content: center" data-a="equip" data-v="${r.key}">Take off</button>`;
      if (r.owned && r.group !== "plans") return `<button type="button" class="pill" style="width: 128px; justify-content: center" data-a="equip" data-v="${r.key}">Wear it</button>`;
      if (r.blocked) return `<span class="mu" style="width: 128px; text-align: center; font-size: 12.5px">${esc(r.blocked)}</span>`;
      if (!r.affordable) return `<span class="pill" style="width: 128px; justify-content: center; background: #EDF0F6; color: #5A6278">${n0(r.cost - P.balance)} to go</span>`;
      if (st.sure === r.key) return `<button type="button" class="bt" style="width: 128px; justify-content: center" data-a="redeemGo" data-v="${r.key}"${st.busy ? " disabled" : ""}>${st.busy ? "Swapping…" : "Yes, swap"}</button>`;
      return `<button type="button" class="pill" style="width: 128px; justify-content: center" data-a="redeem" data-v="${r.key}">Swap</button>`;
    };
    const hist = P.history.filter((h) => st.hist === "all" || (st.hist === "earned" ? h.type === "earn" : h.type === "spend")).slice(0, 6);
    const dayTxt = (h: Hist) => { const k = h.day; if (!k) return "Earlier"; if (k === nairobiDateKey()) return "Today"; return new Date(`${k}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }); };
    const wear = P.rewards.filter((r) => r.equipped);
    main.innerHTML = head("Eschool Points", "Earn EP by studying. Swap them for plan days and profile extras.")
      + kpi([[`${n0(P.balance)} EP`, "Ready to spend"], [n0(P.total_earned), "Earned in all"], [n0(P.month_ep), "This month"], [n0(P.spent), "Spent"], [`Level ${P.level}`, lb?.me?.ep_to_next_level ? `${lb.me.ep_to_next_level} EP to Level ${P.level + 1}` : "Your level"]])
      + `<div class="gm"><section class="card " aria-labelledby="sw"><div class="hb"><h2 id="sw">Swap your points</h2>${seg(P.groups.map((g) => [g.key, groupName(g.key)] as [string, string]), st.group, "group", "Kind of reward")}</div>
<ul class="rl">${list.map((r) => `<li><i class="tile " style="width: 38px; height: 38px">${ICON(r.group === "plans" ? "schedule" : r.group === "titles" ? "achievements" : "profile")}</i><span class="gr"><b>${esc(r.title)}</b><span class="mu bl">${esc(sub(r))}</span></span><b style="width: 76px; text-align: right">${n0(r.cost)} EP</b>${btn(r)}</li>`).join("")}</ul>
${st.sure ? `<p class="mu" style="margin-top: 10px">Swapping uses your EP and can't be undone.</p>` : ""}</section>
<aside class="st1"><section class="card " aria-labelledby="hs"><div class="hb"><h2 id="hs">History</h2>${seg([["all", "All"], ["earned", "Earned"], ["spent", "Spent"]], st.hist, "hist", "Show")}</div>${hist.length ? `<ul class="rl">${hist.map((h) => `<li><span class="gr"><b>${esc(h.sub || h.text)}</b><span class="mu bl">${esc(dayTxt(h))}</span></span><b style="color: ${h.type === "earn" ? "#0F7A60" : "#191E33"}">${h.type === "earn" ? "+" : "-"}${n0(Math.abs(h.amount))}</b></li>`).join("")}</ul>` : `<p class="mu">Nothing here yet.</p>`}</section>
${wear.length ? `<section class="card " aria-labelledby="wn"><div class="hb"><h2 id="wn">Wearing now</h2></div>${wear.map((r) => `<div class="hb" style="margin-top: 6px"><span><b>${esc(r.title)}</b><span class="mu bl">${esc(sub(r))}</span></span><button type="button" class="pill" data-a="equip" data-v="${r.key}">Take off</button></div>`).join("")}</section>` : ""}
<section class="card " aria-labelledby="mwe"><div class="hb"><h2 id="mwe">More ways to earn</h2></div><p class="mu" style="margin-bottom: 8px">A career mission gives +${P.rules.career_mission ?? 25}, a module gives +${P.rules.module ?? 10}.</p><a class="tx" href="/leaderboard">See all ways</a></section></aside></div>`;
  };
  draw();
  onClick(main, async (a, v) => {
    if (a === "group") { st.group = v; st.sure = ""; draw(); }
    if (a === "hist") { st.hist = v; draw(); }
    if (a === "redeem") { st.sure = v; draw(); }
    if (a === "redeemGo") {
      st.busy = v; draw();
      try {
        const id = (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
        P = await api.old<Pts>("/api/points/redeem", { method: "POST", body: { reward: v, request_id: id } });
        toast("Swapped. Enjoy it!");
      } catch (e) { toast(e instanceof Error ? e.message : "Couldn't swap. Try again."); }
      st.sure = ""; st.busy = ""; draw();
    }
    if (a === "equip") {
      const r = P.rewards.find((x) => x.key === v);
      if (!r) return;
      try { P = await api.old<Pts>("/api/points/equip", { method: "POST", body: { slot: r.group === "titles" ? "title" : "frame", item: r.equipped ? null : r.key } }); toast(r.equipped ? "Taken off" : "You're wearing it now"); }
      catch (e) { toast(e instanceof Error ? e.message : "Couldn't change it."); }
      draw();
    }
  });
}

// ================================================================== Achievements
type Ach = { key: string; title: string; description: string; category: string; color: string; icon: string; badge: boolean; legendary?: boolean; theme?: string; tier: string; tier_color: string; unlocked: boolean; percent: number; progress: number; target: number; holders: number };
type AchRes = { achievements: Ach[]; badges_earned: number; badges_total: number; legendary_earned: number; legendary_total: number; unlocked_count: number; total: number };

function badgeArt(a: Ach, size = 74) {
  const on = a.unlocked;
  const stroke = on ? a.color || a.tier_color : "#8A91B0";
  if (on && a.legendary && a.theme) return `<img src="/badge-art/${esc(a.theme)}.svg" alt="" width="${size}" height="${size}" style="display: block">`;
  const accents = on ? `<path d="M12 36 L27 21 M7 57 L16 66 M84 32 L73 21" stroke="#FFFFFF" stroke-width="4"></path><rect x="-1" y="42" width="15" height="5" fill="${stroke}"></rect><rect x="84" y="55" width="18" height="5" fill="${stroke}"></rect>` : "";
  const lock = on ? "" : `<g transform="translate(29 29) scale(1.75)" fill="none" stroke="#8A91B0" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></g>`;
  return `<span style="position: relative; display: block; width: ${size}px; height: ${size}px"><svg aria-hidden="true" width="${size}" height="${size}" viewBox="-6 -8 112 112" style="display: block; overflow: visible"><polygon points="50,5 95,50 50,95 5,50" fill="#14193B" stroke="${stroke}" stroke-width="4" stroke-linejoin="round"></polygon>${accents}${lock}</svg>${on ? `<i class="fas ${esc(a.icon)}" aria-hidden="true" style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: ${stroke}; font-size: ${Math.round(size * 0.27)}px"></i>` : ""}</span>`;
}

export async function renderAchievementsWeb(root: HTMLElement, s: Shell) {
  const main = learnerFrame(root, s, "achievements", "/achievements", "Achievements");
  main.innerHTML = head("Achievements", "Loading…") + `<p class="mu" aria-live="polite">Loading your badges…</p>`;
  let A: AchRes;
  try { A = await api.old<AchRes>("/api/achievements"); } catch (e) { fail(main, e); return; }
  const st = { show: "all", open: "" };
  const keep = (a: Ach) => (st.show === "unlocked" ? a.unlocked : st.show === "locked" ? !a.unlocked : true);
  const tile = (a: Ach, sub: string) => `<button type="button" class="cc bdg" data-a="open" data-v="${esc(a.key)}" aria-label="${esc(a.title)}, ${a.unlocked ? "unlocked" : "locked"}">${badgeArt(a)}<b>${esc(a.title)}</b><span class="mu">${esc(sub)}</span></button>`;
  const draw = () => {
    const leg = A.achievements.filter((a) => a.legendary);
    const cab = A.achievements.filter((a) => a.badge && !a.legendary);
    const others = A.achievements.filter((a) => !a.badge);
    const pct = A.total ? Math.round((A.unlocked_count / A.total) * 100) : 0;
    const close = A.achievements.filter((a) => !a.unlocked && a.percent > 0).sort((a, b) => b.percent - a.percent).slice(0, 3);
    const open = A.achievements.find((a) => a.key === st.open);
    const chips = [["all", "All"], ["unlocked", "Unlocked"], ["locked", "To unlock"]].map(([k, l]) => `<button type="button" class="ch" aria-pressed="${st.show === k}" data-a="show" data-v="${k}">${l}</button>`).join("");
    const grid = (l: Ach[], sub: (a: Ach) => string) => (l.filter(keep).length ? `<div class="g4 eqh b6">${l.filter(keep).map((a) => tile(a, sub(a))).join("")}</div>` : `<p class="mu">Nothing here.</p>`);
    main.innerHTML = head("Achievements", `${plural(A.badges_earned, "badge")}, ${A.legendary_earned} Legendary. ${pct}% of everything unlocked.`, `<div class="chs">${chips}</div>`)
      + `<div class="gm"><div class="st1">
<section aria-labelledby="lv"><div class="hb" style="margin-bottom: 12px"><h2 id="lv">Legendary vault</h2><span class="mu">${A.legendary_earned} of ${A.legendary_total} earned, +500 EP each</span></div>${grid(leg, (a) => (a.unlocked ? "Yours" : `Held by ${a.holders}`))}</section>
<section aria-labelledby="bc"><div class="hb" style="margin-bottom: 12px"><h2 id="bc">Badge cabinet</h2><span class="mu">${A.badges_earned} of ${A.badges_total} earned</span></div>${grid(cab, (a) => a.description)}</section>
<section aria-labelledby="ms"><div class="hb" style="margin-bottom: 12px"><h2 id="ms">Milestones</h2><span class="mu">${others.filter((a) => a.unlocked).length} of ${others.length} reached</span></div>${grid(others, (a) => a.description)}</section></div>
<aside class="st1">${open ? `<section class="card " aria-labelledby="bd"><div class="hb"><h2 id="bd">${esc(open.title)}</h2><button type="button" class="ib s" aria-label="Close" data-a="open" data-v="">${ICON("close")}</button></div><div style="display: flex; gap: 14px; align-items: center">${badgeArt(open, 64)}<p class="mu">${esc(open.description)}</p></div><p class="hb mu" style="margin-top: 12px"><span>${open.unlocked ? "Unlocked" : `${open.progress} of ${open.target}`}</span><span>${open.holders} ${open.holders === 1 ? "learner has" : "learners have"} it</span></p>${open.unlocked ? "" : `<span class="bar" style="margin-top: 6px"><i style="width: ${open.percent}%"></i></span>`}</section>` : ""}
<section class="card " aria-labelledby="ctu"><div class="hb"><h2 id="ctu">Closest to unlocking</h2></div>${close.length ? `<ul class="rl">${close.map((a) => `<li style="display: block; padding: 10px 0"><p class="hb" style="margin: 0 0 6px"><b>${esc(a.title)}</b><span class="mu">${a.progress} of ${a.target}</span></p><span class="bar"><i style="width: ${a.percent}%"></i></span></li>`).join("")}</ul>` : `<p class="mu">Study a little and your next badge shows here.</p>`}</section>
<section class="card " aria-labelledby="ypp"><div class="hb"><h2 id="ypp">Your profile picture</h2><a class="tx" href="/profile">Change</a></div><p class="mu">Badges are your picture on Eschool. Pick one on your profile.</p></section></aside></div>`;
  };
  draw();
  onClick(main, (a, v) => {
    if (a === "show") { st.show = v; draw(); }
    if (a === "open") { st.open = v; draw(); }
  });
}
