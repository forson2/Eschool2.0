// Courses on the website, drawn from the learner design's website screens inside the learner frame (lframe.ts):
// Browse (Web-Courses.dc.html), My learning (Web-My-learning), Quizzes (Web-Quizzes), a course (Web-Course,
// Web-Course-modules, Web-Course-complete), a module's lesson (Web-Lesson), its module test (Web-Module-test,
// Web-Test-result, Web-Test-failed) and the course quizzes and Daily Quiz Test (Web-Quiz, Web-Quiz-result,
// Web-Quiz-failed, Web-Quiz-done, Web-Quiz-review). Progress is saved exactly as the app and the old website save it
// (lib/courses: the same keys, module streak, quiz streak, EP sync), so all three stay in step.
//
// Addresses: /courses (Browse), ?tab=mine, ?tab=quizzes, ?c=<course>, ?c=<course>&m=<module>,
// ?c=<course>&m=<module>&test=1, ?quiz=<course> or ?quiz=daily.
import {
  cloneState, completeModule, dailyDone, enroll, finishCourse, finishCourseQuiz, finishDaily, getCourse, getCourses, getDailyQuiz,
  isLocked, moduleTitle, optionOrder, passMark, quizLock, quizStreak, save, shuffled, startCourseQuiz, stateFrom, submitModule,
  type Course, type CourseList, type CourseSummary, type DailyQuiz, type Enrollment, type Question, type SavedState,
} from "@/lib/courses";
import { nairobiDateKey } from "@/lib/learner";
import { shortCourseName } from "@/lib/progress";
import { lessonHtml } from "@/components/lesson/lessonHtml";

import { api, type Shell } from "./api";
import { courseIcon, deep } from "./ldash";
import { ICON as FICON, learnerFrame, toast } from "./lframe";
import { esc } from "./ui";

const MORE: Record<string, string> = {
  lock: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex: none; display: block"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>',
  check: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex: none; display: block"><path d="M20 6 9 17l-5-5"></path></svg>',
};
const ICON = (k: string) => MORE[k] ?? FICON(k);
const plural = (n: number, w: string, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;
const LETTERS = "ABCDEFGH";
const head = (h: string, p: string, right = "") => `<div class="ph"><div><h1>${h}</h1><p class="mu">${p}</p></div>${right ? `<div class="phr">${right}</div>` : ""}</div>`;
const back = (label: string, href: string) => `<a class="bk" href="${href}" data-go="${href}">${ICON("back")}${esc(label)}</a>`;
/** The course's icon at a size: the design's own svg, or its Font Awesome icon. */
const sized = (c: CourseSummary | Course, px: number) => {
  const h = courseIcon(c as CourseSummary);
  return h.startsWith("<svg") ? h.replace(/width="[\d.]+"/, `width="${px}"`).replace(/height="[\d.]+"/, `height="${px}"`).replace(/style="[^"]*"/, 'style="flex: none; display: block"')
    : `<svg aria-hidden="true" width="${px}" height="${px}" viewBox="0 0 24 24" style="flex: none; display: block"><foreignObject width="24" height="24"><i xmlns="http://www.w3.org/1999/xhtml" class="${esc((/class="([^"]*)"/.exec(h) || [])[1] || "fas fa-book")}" style="font-size: 20px; line-height: 24px; color: #FFFFFF"></i></foreignObject></svg>`;
};
const tile = (c: CourseSummary | Course, size = 44) => `<i class="tile" style="width: ${size}px; height: ${size}px; background: ${deep(c.color || "#4361EE")}; color: #FFFFFF; ">${courseIcon(c as CourseSummary)}</i>`;

type St = {
  shell: Shell; list: CourseList; catalog: CourseSummary[]; state: SavedState;
  courses: Record<string, Course>; daily: DailyQuiz | null | undefined;
  q: string; level: string; sort: string; showAll: boolean;
  // a module test or quiz being taken
  run: null | { key: string; qs: Question[]; order: number[][]; picked: number[]; at: number; checked: boolean; done: null | { score: number; total: number; passed: boolean; first?: boolean; streak?: number | null } };
  busy: boolean;
};
let S: St;
let main: HTMLElement;

export async function renderCoursesWeb(root: HTMLElement, s: Shell) {
  main = learnerFrame(root, s, "courses", "/courses", "Courses");
  main.innerHTML = head("Courses", "Lessons, practice and quizzes for your subjects.") + `<p class="mu" aria-live="polite">Loading your courses…</p>`;
  try {
    const [storage, list] = await Promise.all([
      api.old<{ items: Record<string, string | null> }>("/api/storage").catch(() => ({ items: {} as Record<string, string | null> })),
      getCourses(api),
    ]);
    S = { shell: s, list, catalog: list.courses, state: stateFrom(storage.items || {}, s.email, s.user_id, list.courses), courses: {}, daily: undefined, q: "", level: "", sort: "popular", showAll: false, run: null, busy: false };
    const mine = /grade\s*(\d+)/i.exec(list.grade || "")?.[1];
    if (mine && S.catalog.some((c) => c.level === `grade-${mine}`)) S.level = `grade-${mine}`;
  } catch (e) {
    main.innerHTML = head("Courses", "Lessons, practice and quizzes for your subjects.") + `<p role="alert" class="err">Couldn't load the courses. ${esc(e instanceof Error ? e.message : "")} Refresh to try again.</p>`;
    return;
  }
  // the Dashboard's "Continue lesson" and the search box open a course this way, as on the old website
  try {
    const open = sessionStorage.getItem("openCourseId");
    if (open && !location.search) { sessionStorage.removeItem("openCourseId"); history.replaceState(null, "", `/courses?c=${encodeURIComponent(open)}`); }
  } catch { /* private mode */ }
  wire();
  window.addEventListener("popstate", () => { S.run = null; void route(); });
  await route();
}

function go(href: string) { history.pushState(null, "", href); S.run = null; window.scrollTo(0, 0); void route(); }
const enr = (id: string) => S.state.enrollments.find((e) => e.courseId === id);
async function course(id: string): Promise<Course> {
  S.courses[id] ??= await getCourse(api, id);
  return S.courses[id];
}
async function persist(change: (d: SavedState) => void): Promise<boolean> {
  S.busy = true;
  const draft = cloneState(S.state);
  try { change(draft); await save(api, draft); S.state = draft; return true; }
  catch { toast("Couldn't save. Check your connection and try again."); return false; }
  finally { S.busy = false; }
}

async function route() {
  const p = new URLSearchParams(location.search);
  const c = p.get("c"), m = p.get("m"), quiz = p.get("quiz"), tab = p.get("tab") || "browse";
  try {
    if (quiz === "daily") return await dailyView();
    if (quiz) return await quizView(quiz);
    if (c && m !== null && p.get("test")) return await testView(c, Number(m));
    if (c && m !== null) return await lessonView(c, Number(m));
    if (c) return await courseView(c);
    if (tab === "mine") return mineView();
    if (tab === "quizzes") return await quizzesView();
    return browseView();
  } catch (e) {
    main.innerHTML = back("Courses", "/courses") + `<p role="alert" class="err" style="margin-top: 16px">Couldn't open this. ${esc(e instanceof Error ? e.message : "")}</p>`;
  }
}

const tabs = (on: string) => `<nav class="tbs" aria-label="Courses">${[["browse", "Browse", "/courses"], ["mine", "My learning", "/courses?tab=mine"], ["quizzes", "Quizzes", "/courses?tab=quizzes"], ["activities", "Activities", "/courses?tab=activities"]].map(([k, l, h]) => `<a class="tb" href="${h}"${k === "activities" ? "" : ` data-go="${h}"`}${k === on ? ' aria-current="page"' : ""}>${l}</a>`).join("")}</nav>`;
const modulesDone = (c: CourseSummary | Course) => enr(c.id)?.completed.length ?? 0;

// ================================================================== Browse
function notReady() {
  const L = S.list;
  const [t, p, act] = !L.country ? ["Choose your country", "Courses follow your country's school plan. Pick yours to see them.", `<a class="bt" href="/courses?old=1">Choose a country</a>`]
    : L.coming ? [`Courses for ${esc(L.country_name)} are coming`, "We're writing them now. Your Daily Quiz Test and study tools work already.", `<a class="bt q" href="/strategies">Study tools</a>`]
      : [`No courses for ${esc(L.country_name)} yet`, "You can still use the Daily Quiz Test, resources and study tools.", `<a class="bt q" href="/resourses">Resources</a>`];
  return `<div class="card none2">${ICON("courses")}<b>${t}</b><span>${p}</span>${act}</div>`;
}
function browseView() {
  const inProg = S.state.enrollments.filter((e) => !e.finished && (e.progress || 0) > 0 && S.catalog.some((c) => c.id === e.courseId)).length;
  const done = S.state.enrollments.filter((e) => e.finished).length;
  const levels = [...new Set(S.catalog.map((c) => c.level).filter(Boolean))].sort((a, b) => (parseInt(a.replace(/\D/g, "")) || 0) - (parseInt(b.replace(/\D/g, "")) || 0));
  main.innerHTML = head("Courses", "Lessons, practice and quizzes for your subjects.", `<span class="mu"><b style="color: #191E33">${inProg}</b> in progress</span><span class="mu" style="margin-left: 18px"><b style="color: #191E33">${done}</b> completed</span>`)
    + tabs("browse") + (S.list.ready ? `<div class="fbar"><label class="fld">${ICON("search")}<input type="search" id="lcQ" aria-label="Find a course" placeholder="Subject, grade or course, e.g. Mathematics" value="${esc(S.q)}"></label>
<select class="inp" aria-label="Grade" id="lcLevel"><option value="">All grades</option>${levels.map((l) => `<option value="${esc(l)}"${l === S.level ? " selected" : ""}>${esc(S.catalog.find((c) => c.level === l)?.grade || l)}</option>`).join("")}</select>
<select class="inp" aria-label="Order" id="lcSort">${[["popular", "Most popular"], ["name", "Name"], ["progress", "My progress"]].map(([k, l]) => `<option value="${k}"${k === S.sort ? " selected" : ""}>${l}</option>`).join("")}</select></div><div id="lcGrid">${grid()}</div>` : notReady());
}
function grid() {
  const words = S.q.toLowerCase().split(/\s+/).filter(Boolean);
  let list = S.catalog.filter((c) => (!S.level || c.level === S.level) && words.every((w) => [c.name, c.code, c.subject, c.words, c.grade, c.description].join(" ").toLowerCase().includes(w)));
  if (S.sort === "name") list = list.slice().sort((a, b) => a.name.localeCompare(b.name));
  else if (S.sort === "progress") list = list.slice().sort((a, b) => (enr(b.id)?.progress || 0) - (enr(a.id)?.progress || 0));
  else list = list.slice().sort((a, b) => Number(b.popular) - Number(a.popular));
  if (!list.length) return `<div class="card none2">${ICON("search")}<b>No course matches</b><span>Try a subject like Physics, or choose All grades.</span></div>`;
  return `<div class="g4 eqh">${list.map((c) => {
    const e = enr(c.id);
    const col = deep(c.color || "#4361EE");
    const pct = Math.round(e?.progress || 0);
    return `<a class="cc" href="/courses?c=${encodeURIComponent(c.id)}" data-go="/courses?c=${encodeURIComponent(c.id)}"><span class="cv" style="background: ${col}; height: 84px">${sized(c, 30)}${c.popular ? `<em class="tg" style="font-style: normal">Popular</em>` : c.new ? `<em class="tg" style="font-style: normal">New</em>` : ""}${sized(c, 104)}</span>
<span class="cb"><b>${esc(shortCourseName(c.name))}</b><span class="mu">${esc([c.grade, c.code].filter(Boolean).join(", "))}</span><span class="mu">${plural(c.stats?.lessons || c.modules.length, "lesson")}, ${plural(c.stats?.exercises || 0, "exercise")}</span><span class="lb2">${e?.finished ? `<span class="tag gt">Completed</span>` : e ? `<span class="bar" role="img" aria-label="${pct} percent"><i style="width: ${pct}%; background: ${col}"></i></span><span class="mu">${pct}%</span>` : `<span class="tx">Start learning</span>`}</span></span></a>`;
  }).join("")}</div>`;
}

// ================================================================== My learning
function mineView() {
  const rows = S.state.enrollments.map((e) => ({ e, c: S.catalog.find((c) => c.id === e.courseId)! })).filter((x) => x.c);
  const going = rows.filter((x) => !x.e.finished).sort((a, b) => (b.e.progress || 0) - (a.e.progress || 0));
  const done = rows.filter((x) => x.e.finished);
  const monday = (() => { const d = new Date(`${nairobiDateKey()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();
  const week = rows.reduce((t, x) => t + Object.values(x.e.moduleTests ?? {}).filter((m) => m && m.date >= monday).length, 0);
  const low = going.slice().sort((a, b) => (a.e.progress || 0) - (b.e.progress || 0))[0];
  const notStarted = S.catalog.filter((c) => !enr(c.id) && (!S.level || c.level === S.level));
  const row = ({ e, c }: { e: Enrollment; c: CourseSummary }) => {
    const n = c.modules.length;
    const next = c.modules[Math.min(n - 1, e.currentModule)];
    const col = deep(c.color || "#4361EE");
    return `<li>${tile(c)}<span style="width: 210px; min-width: 0"><b>${esc(shortCourseName(c.name))}</b><span class="mu bl">Next: ${esc(next ? moduleTitle(next.name) : "Finish the course")}</span></span><span class="gr"><span class="hb mu" style="font-size: 12.5px"><span>${e.completed.length} of ${n} modules</span><span>${Math.round(e.progress || 0)}%</span></span><span class="bar"><i style="width: ${Math.round(e.progress || 0)}%; background: ${col}"></i></span></span><span class="mu" style="width: 90px; text-align: right">${esc(next?.duration || "")}</span><a class="pill" href="/courses?c=${encodeURIComponent(c.id)}&m=${Math.min(n - 1, e.currentModule)}" data-go="/courses?c=${encodeURIComponent(c.id)}&m=${Math.min(n - 1, e.currentModule)}">Continue</a></li>`;
  };
  main.innerHTML = head("Courses", "Everything you have started, in one place.") + tabs("mine")
    + `<div class="gm"><div class="st1"><section class="card " aria-labelledby="ip"><div class="hb"><h2 id="ip">In progress</h2></div>${going.length ? `<ul class="rl">${going.map(row).join("")}</ul>` : `<div class="none"><p>You haven't started a course yet</p><a class="pill" href="/courses" data-go="/courses">Browse courses</a></div>`}</section>
${done.length ? `<section class="card " aria-labelledby="cp"><div class="hb"><h2 id="cp">Completed</h2></div><ul class="rl">${done.map(({ c }) => `<li>${tile(c)}<span class="gr"><b>${esc(shortCourseName(c.name))}</b><span class="mu bl">${esc(c.grade)}, ${plural(c.stats?.lessons || c.modules.length, "lesson")}, ${plural(c.stats?.exercises || 0, "exercise")}</span></span><span class="tag gt">Completed</span><a class="tx" href="/courses?c=${encodeURIComponent(c.id)}" data-go="/courses?c=${encodeURIComponent(c.id)}">Look back</a></li>`).join("")}</ul></section>` : ""}</div>
<aside class="st1"><section class="card " aria-labelledby="tw"><div class="hb"><h2 id="tw">This week</h2></div><b class="n">${plural(week, "module")}</b><p class="mu">tested since Monday.</p></section>
${low ? `<section class="card " aria-labelledby="ns"><div class="hb"><h2 id="ns">Not sure what is next?</h2></div><p class="mu" style="margin-bottom: 12px">${esc(shortCourseName(low.c.name))} has the lowest progress. One short module today would help the most.</p><a class="bt q" href="/courses?c=${encodeURIComponent(low.c.id)}" data-go="/courses?c=${encodeURIComponent(low.c.id)}">Open ${esc(shortCourseName(low.c.name))}</a></section>` : ""}
<section class="card " aria-labelledby="aa"><div class="hb"><h2 id="aa">Add another subject</h2></div><p class="mu" style="margin-bottom: 12px">${notStarted.length ? `${esc(notStarted.slice(0, 2).map((c) => shortCourseName(c.name)).join(" and "))}${notStarted.length > 2 ? ` and ${notStarted.length - 2} more` : ""} ${notStarted.length === 1 ? "is" : "are"} open for you.` : "You have started every course for your grade."}</p><a class="bt q" href="/courses" data-go="/courses">Browse courses</a></section></aside></div>`;
}

// ================================================================== Quizzes
async function quizzesView() {
  S.daily ??= await getDailyQuiz(api).catch(() => null);
  const dq = S.daily;
  const done = dailyDone(S.state, dq ?? null);
  const streak = quizStreak(S.state);
  const list = S.catalog.filter((c) => c.has_quiz && (enr(c.id) || !S.level || c.level === S.level));
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(`${nairobiDateKey()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - (6 - i)); return d.toISOString().slice(0, 10); });
  const passedOn = new Set([...S.state.dailyHistory.filter((h) => h?.passed).map((h) => h.date), ...S.state.quizHistory.filter((h) => h.passed).map((h) => nairobiDateKey(new Date(h.timestamp)))]);
  const total = new Set([...passedOn]).size;
  main.innerHTML = head("Courses", "A pass gives +5 EP. Each quiz opens once a day.") + tabs("quizzes")
    + (dq && dq.questions?.length ? `<section class="pick" style="background: #3D59E3; grid-template-columns: auto 1fr auto auto" aria-label="Daily Quiz Test"><span class="pt">${ICON("flame")}</span><div class="p1"><h2 style="margin: 0">${esc(dq.title || "Daily Quiz Test")}</h2><p>${esc(dq.why || "Made for you from your courses.")}</p></div>
<div class="p2"><p style="margin: 0">${done ? `Done today, ${done.score} of ${done.total}.` : streak.current ? `${plural(streak.current, "day")} streak. Finish today to keep it.` : "Start a streak today."}</p></div><div class="p3"><a href="/courses?quiz=daily" data-go="/courses?quiz=daily">${done ? "See today's result" : "Start daily quiz"}</a></div></section>` : "")
    + `<div class="gm"><section class="card " aria-labelledby="qbs"><div class="hb"><h2 id="qbs">Quizzes by subject</h2></div>${list.length ? `<ul class="rl">${list.map((c) => {
      const e = enr(c.id);
      const lock = quizLock(e, []);
      const today = !!e?.quizFinished && e.quizFinishedDate === nairobiDateKey();
      return `<li>${tile(c)}<span class="gr"><b>${esc(shortCourseName(c.name))}</b><span class="mu bl">${today ? `${e!.quizPassed ? "Passed" : "Tried"} today, ${e!.quizScore} out of ${e!.quizScoreTotal}` : plural(c.quiz_count || 10, "question")}</span></span>${today ? `<span class="tag ${e!.quizPassed ? "gt" : "ot"}">${e!.quizPassed ? "Done today" : "Back tomorrow"}</span>` : `<a class="pill" href="/courses?quiz=${encodeURIComponent(c.id)}" data-go="/courses?quiz=${encodeURIComponent(c.id)}">Start</a>`}</li>`;
      void lock;
    }).join("")}</ul>` : `<p class="mu">No course quizzes for your grade yet.</p>`}</section>
<aside class="st1"><section class="card " aria-labelledby="yqd"><div class="hb"><h2 id="yqd">Your quiz days</h2></div><div style="display: flex; justify-content: space-between; margin: 6px 0 12px">${days.map((d) => { const on = passedOn.has(d); return `<span style="display: flex; flex-direction: column; align-items: center; gap: 6px"><i style="width: 22px; height: 22px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: ${on ? "#4361EE" : "transparent"}; border: 1.5px solid ${on ? "#4361EE" : "#BCC3D4"}; color: #FFFFFF">${on ? ICON("ck") : ""}</i><span class="mu" style="font-size: 12px">${d === nairobiDateKey() ? "Today" : new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })}</span></span>`; }).join("")}</div><p class="mu">Best streak: ${plural(streak.best, "day")}. Passed on ${plural(total, "day")} so far.</p></section>
${dq?.strategy ? `<section class="card " aria-labelledby="tss"><div class="hb"><h2 id="tss">Today's study strategy</h2></div><b>${esc(dq.strategy.name)}</b><p class="mu" style="margin: 4px 0 10px">${esc(dq.strategy.tip)}</p><a class="tx" href="/strategies">How it works</a></section>` : ""}</aside></div>`;
}

// ================================================================== a course
async function courseView(id: string) {
  const c = await course(id);
  const e = enr(id);
  const n = c.modules.length;
  const at = e ? Math.min(n - 1, e.currentModule) : 0;
  const col = deep(c.color || "#4361EE");
  const pct = Math.round(e?.progress || 0);
  const status = (i: number) => {
    const t = e?.moduleTests?.[i];
    if (e?.completed.includes(i)) return t && !t.passed ? `<span class="tag ot">Done, test ${t.score}/${t.total}</span><a class="pill" href="/courses?c=${encodeURIComponent(id)}&m=${i}&test=1" data-go="/courses?c=${encodeURIComponent(id)}&m=${i}&test=1">Retake</a>` : `<span class="tag gt">Passed</span>`;
    if (e && i === at) return `<a class="bt" href="/courses?c=${encodeURIComponent(id)}&m=${i}" data-go="/courses?c=${encodeURIComponent(id)}&m=${i}">${e.completed.length ? "Continue" : "Start"}</a>`;
    return e && isLocked(e, i) ? `<span class="mu">Locked</span>` : `<span class="mu">${e ? "Open" : "Start the course first"}</span>`;
  };
  const mark = (i: number) => (e?.completed.includes(i) ? `<i style="width: 26px; height: 26px; border-radius: 50%; background: ${col}; color: #FFFFFF; display: flex; align-items: center; justify-content: center; flex: none">${ICON("ck")}</i>`
    : e && i === at ? `<i style="width: 26px; height: 26px; border-radius: 50%; border: 1.5px solid ${col}; color: ${col}; display: flex; align-items: center; justify-content: center; flex: none; font-style: normal; font-size: 12px; font-weight: 650">${i + 1}</i>`
      : `<i style="width: 26px; height: 26px; border-radius: 50%; border: 1.5px solid #C9CEDD; color: #8D96AE; display: flex; align-items: center; justify-content: center; flex: none">${ICON("lock")}</i>`);
  const from = S.showAll ? 0 : Math.max(0, Math.min(at - 2, n - 5));
  const shown = c.modules.map((m, i) => ({ m, i })).slice(from, S.showAll ? n : from + 5);
  const st = c.stats ?? { lessons: n, exercises: 0, quizzes: 0 };
  const finished = !!e?.finished;
  const action = !e ? `<button type="button" class="bt w" data-a="start" data-v="${esc(id)}">Start this course</button>`
    : finished ? `<span class="tag" style="background: rgba(255,255,255,.2); color: #FFFFFF">Completed</span>`
      : `<a class="bt w" href="/courses?c=${encodeURIComponent(id)}&m=${at}" data-go="/courses?c=${encodeURIComponent(id)}&m=${at}">Continue learning</a>`;
  main.innerHTML = back("All courses", "/courses")
    + `<div class="deep" style="background: ${col}; padding: 22px 24px; margin-bottom: 16px"><i class="pt" style="width: 56px; height: 56px">${sized(c, 26)}</i><div class="gr" style="min-width: 260px"><h1 style="color: #fff">${esc(shortCourseName(c.name))}</h1><p>${esc([c.grade, c.code].filter(Boolean).join(", "))}${c.description ? `. ${esc(c.description.length > 140 ? `${c.description.slice(0, 138)}…` : c.description)}` : ""}</p></div>
<div style="flex: 0 1 260px"><p class="hb"><span>${e ? `${e.completed.length} of ${n} modules done` : plural(n, "module")}</span><b>${pct}%</b></p><span class="bar" style="background: rgba(255,255,255,.3)"><i style="width: ${pct}%; background: #fff"></i></span></div>${action}</div>
${finished ? `<section class="card" style="margin-bottom: 20px; display: flex; gap: 16px; align-items: center"><i class="tile" style="width: 44px; height: 44px; background: #E3F5EE; color: #0F7A60">${ICON("achievements")}</i><span class="gr"><b>You finished ${esc(shortCourseName(c.name))}</b><span class="mu bl">+200 EP and a course badge. You can look back at any module.</span></span><a class="bt q" href="/achievements">See your badges</a></section>` : ""}
<div class="gm"><section class="card " aria-labelledby="mods"><div class="hb"><h2 id="mods">Modules</h2>${n > 5 ? `<button type="button" class="tx" data-a="all">${S.showAll ? "Show fewer" : `Show all ${n}`}</button>` : ""}</div>
<ul class="rl">${shown.map(({ m, i }) => `<li>${mark(i)}<span class="gr"><b>${i + 1}. ${esc(moduleTitle(m.name))}</b><span class="mu bl">${esc([m.duration, m.mcQuestions?.length ? plural(m.mcQuestions.length, "test question") : m.type].filter(Boolean).join(", "))}</span></span>${status(i)}</li>`).join("")}</ul></section>
<aside class="st1"><section class="card " aria-labelledby="atc"><div class="hb"><h2 id="atc">About this course</h2></div><ul class="rl"><li><span class="gr mu">Lessons</span><b>${st.lessons || n}</b></li><li><span class="gr mu">Exercises</span><b>${st.exercises || 0}</b></li><li><span class="gr mu">Quizzes</span><b>${st.quizzes || (c.quiz_questions?.length ? 1 : 0)}</b></li>${st.projects ? `<li><span class="gr mu">Projects</span><b>${st.projects}</b></li>` : ""}${st.duration ? `<li><span class="gr mu">Time</span><b>${esc(st.duration)}</b></li>` : ""}</ul></section>
<section class="card " aria-labelledby="wyf"><div class="hb"><h2 id="wyf">When you finish</h2></div><b class="n">+200 EP</b><p class="mu">and a course badge. Modules open in order${e && !finished ? `, so finish module ${at + 1} to open module ${Math.min(n, at + 2)}` : ""}.</p></section>
${c.quiz_questions?.length ? `<section class="card " aria-labelledby="cq"><div class="hb"><h2 id="cq">Course quiz</h2></div><p class="mu" style="margin-bottom: 10px">${plural(c.quiz_questions.length, "question")}. A pass gives +5 EP, once a day.</p><a class="bt q" href="/courses?quiz=${encodeURIComponent(id)}" data-go="/courses?quiz=${encodeURIComponent(id)}">Take the quiz</a></section>` : ""}
<section class="card " aria-labelledby="nh"><div class="hb"><h2 id="nh">Need help?</h2></div><p class="mu" style="margin-bottom: 10px">A teacher can take you through it in private lessons.</p><a class="bt q" href="/teachers">Find a teacher</a></section></aside></div>`;
}

// ================================================================== a lesson
async function lessonView(id: string, idx: number) {
  const c = await course(id);
  const n = c.modules.length;
  idx = Math.max(0, Math.min(n - 1, idx || 0));
  const e = enr(id);
  const m = c.modules[idx];
  const qs = m.mcQuestions ?? [];
  if (e && isLocked(e, idx)) {
    main.innerHTML = back(shortCourseName(c.name), `/courses?c=${encodeURIComponent(id)}`) + `<div class="card none2">${ICON("lock")}<b>This module is locked</b><span>Finish module ${e.currentModule + 1} first. Modules open in order.</span><a class="bt" href="/courses?c=${encodeURIComponent(id)}&m=${e.currentModule}" data-go="/courses?c=${encodeURIComponent(id)}&m=${e.currentModule}">Go to module ${e.currentModule + 1}</a></div>`;
    return;
  }
  const col = deep(c.color || "#4361EE");
  const done = !!e?.completed.includes(idx);
  const t = e?.moduleTests?.[idx];
  const testHref = `/courses?c=${encodeURIComponent(id)}&m=${idx}&test=1`;
  const cta = qs.length ? (done ? "See your test" : "Take the module test") : idx === n - 1 ? "Finish the course" : "Finish this module";
  const right = !e ? `<button type="button" class="bt" data-a="start" data-v="${esc(id)}">Start this course</button>`
    : `<button type="button" class="bt q" data-f="notes">${ICON("notes")}My notes</button>${qs.length ? `<a class="bt" href="${testHref}" data-go="${testHref}">${done ? "Retake the test" : "Take the module test"}</a>` : `<button type="button" class="bt" data-a="finishMod" data-v="${idx}"${done && idx < n - 1 ? "" : ""}>${idx === n - 1 ? (e.finished ? "Course completed" : "Finish the course") : done ? "Next module" : "Finish this module"}</button>`}`;
  main.innerHTML = back(shortCourseName(c.name), `/courses?c=${encodeURIComponent(id)}`) + head(esc(moduleTitle(m.name)), `${esc(shortCourseName(c.name))}, module ${idx + 1} of ${n}.${m.duration ? ` About ${esc(m.duration)}.` : ""}${qs.length ? ` ${plural(qs.length, "test question")}.` : ""}`, right)
    + `<div class="gm"><section class="card" style="padding: 0; overflow: hidden" aria-label="The lesson"><iframe id="lcFrame" title="Lesson: ${esc(moduleTitle(m.name))}" sandbox="allow-scripts" style="display: block; width: 100%; height: min(78vh, 900px); border: 0; background: #0E1122"></iframe></section>
<aside class="st1"><section class="card " aria-labelledby="mn"><div class="hb"><h2 id="mn">Module ${idx + 1}</h2></div><p class="hb mu"><span>Read so far</span><b style="color: #191E33" id="lcRead">0%</b></p><span class="bar" style="margin-top: 6px"><i id="lcReadBar" style="width: 0%; background: ${col}"></i></span>
${qs.length ? `<p class="hb mu" style="margin-top: 12px"><span>Module test</span><b style="color: #191E33">${t ? `${t.score} of ${t.total}${t.passed ? ", passed" : ""}` : `Not taken, ${passMark(qs.length)} of ${qs.length} to pass`}</b></p>` : ""}</section>
<section class="card " aria-labelledby="om"><div class="hb"><h2 id="om">Other modules</h2><a class="tx" href="/courses?c=${encodeURIComponent(id)}" data-go="/courses?c=${encodeURIComponent(id)}">All ${n}</a></div><ul class="rl">${[idx - 1, idx + 1].filter((i) => i >= 0 && i < n).map((i) => {
      const lk = !!e && isLocked(e, i);
      return `<li><span class="gr"><b>${i + 1}. ${esc(moduleTitle(c.modules[i].name))}</b><span class="mu bl">${i < idx ? "Before this one" : "Next"}${lk ? ", locked" : ""}</span></span>${lk ? `<span class="mu">${ICON("lock")}</span>` : `<a class="pill" href="/courses?c=${encodeURIComponent(id)}&m=${i}" data-go="/courses?c=${encodeURIComponent(id)}&m=${i}">Open</a>`}</li>`;
    }).join("")}</ul></section>
<section class="card " aria-labelledby="gtk"><div class="hb"><h2 id="gtk">Good to know</h2></div><p class="mu">Your notes for this lesson are under My notes. ${qs.length ? `Pass the test with ${passMark(qs.length)} of ${qs.length} to earn +10 EP.` : "Finishing the module opens the next one."}</p></section></aside></div>`;
  const frame = document.getElementById("lcFrame") as HTMLIFrameElement;
  frame.srcdoc = lessonHtml(m.description || c.long_description || "<p>This module has no lesson text yet.</p>", { accent: col, cta });
  const on = (ev: MessageEvent) => {
    if (ev.source !== frame.contentWindow) return;
    let msg: { type: string; value?: number; href?: string };
    try { msg = JSON.parse(String(ev.data)); } catch { return; }
    if (msg.type === "progress") {
      const p = Math.round((msg.value ?? 0) * 100);
      const a = document.getElementById("lcRead"), b = document.getElementById("lcReadBar");
      if (a) a.textContent = `${p}%`;
      if (b) b.style.width = `${p}%`;
    } else if (msg.type === "link" && msg.href) window.open(msg.href, "_blank", "noopener");
    else if (msg.type === "test") {
      if (!enr(id)) { toast("Start the course first"); return; }
      if (qs.length) go(testHref);
      else void finishModule(c, idx);
    }
  };
  window.addEventListener("message", on);
  const stop = () => { window.removeEventListener("message", on); window.removeEventListener("popstate", stop); };
  window.addEventListener("popstate", stop);
  document.addEventListener("click", function off(ev) { if ((ev.target as HTMLElement).closest("[data-go]")) { stop(); document.removeEventListener("click", off, true); } }, true);
}
async function finishModule(c: Course, idx: number) {
  const n = c.modules.length;
  if (idx === n - 1) {
    const box = { first: false };
    if (await persist((d) => (box.first = finishCourse(d, c, idx)))) { toast(box.first ? "Course completed. +200 EP!" : "Course completed"); go(`/courses?c=${encodeURIComponent(c.id)}`); }
    return;
  }
  if (await persist((d) => completeModule(d, c, idx))) { toast(`Module ${idx + 1} done. Module ${idx + 2} is open.`); go(`/courses?c=${encodeURIComponent(c.id)}&m=${idx + 1}`); }
}

// ================================================================== taking a test or quiz
function runCard(title: string, color: string, label: string, mode: "test" | "quiz") {
  const r = S.run!;
  const q = r.qs[r.at];
  const order = r.order[r.at];
  const picked = r.picked[r.at];
  const answered = r.picked.filter((x) => x >= 0).length;
  const need = mode === "test" ? passMark(r.qs.length) : Math.ceil(r.qs.length * 0.6);
  const reveal = mode === "quiz" && r.checked;
  const opts = order.map((k, j) => {
    const sel = picked === k;
    const right = reveal && k === q.correct, wrong = reveal && sel && k !== q.correct;
    const bd = right ? "#0F7A60" : wrong ? "#C42B2B" : sel ? "#4361EE" : "#E3E7F0";
    const bg = right ? "#E3F5EE" : wrong ? "#FDECEC" : sel ? "#EEF2FE" : "#FFFFFF";
    return `<button type="button" class="opt" role="radio" aria-checked="${sel}" data-a="pick" data-v="${k}"${reveal ? " disabled" : ""} style="display: flex; align-items: center; gap: 14px; width: 100%; text-align: left; padding: 12px 16px; border-radius: 12px; border: 1.5px solid ${bd}; background: ${bg}; color: #191E33; font: inherit; cursor: ${reveal ? "default" : "pointer"}"><b style="width: 30px; height: 30px; border-radius: 8px; background: ${sel ? "#4361EE" : "#F1F3F8"}; color: ${sel ? "#FFFFFF" : "#3F475E"}; display: flex; align-items: center; justify-content: center; flex: none">${LETTERS[j]}</b><span>${esc(q.options[k])}</span></button>`;
  }).join("");
  const last = r.at === r.qs.length - 1;
  const btn = mode === "quiz"
    ? (!r.checked ? `<button type="button" class="bt" data-a="check"${picked >= 0 ? "" : " disabled"}>Check answer</button>` : `<button type="button" class="bt" data-a="${last ? "submit" : "next"}"${S.busy ? " disabled" : ""}>${last ? "See my result" : "Next question"}</button>`)
    : `<button type="button" class="bt" data-a="${last ? "submit" : "next"}"${picked >= 0 && !S.busy ? "" : " disabled"}>${last ? (S.busy ? "Handing in…" : "Hand in the test") : "Next question"}</button>${r.at ? `<button type="button" class="bt q" data-a="prev">Back</button>` : ""}`;
  const fb = reveal ? `<p style="margin: 14px 0 0; color: ${picked === q.correct ? "#0F7A60" : "#A82424"}; font-weight: 600">${picked === q.correct ? "Right!" : `Not quite. The answer is ${esc(q.options[q.correct])}.`}</p>${q.explanation ? `<p class="mu" style="margin: 4px 0 0">${esc(q.explanation)}</p>` : ""}` : "";
  return `<div class="gm"><section class="card" style="padding: 24px" aria-labelledby="qq"><p class="hb mu" style="margin: 0"><span>Question ${r.at + 1} of ${r.qs.length}</span><span style="display: flex; align-items: center; gap: 7px"><i style="width: 9px; height: 9px; border-radius: 2px; background: ${color}"></i>${esc(label)}</span></p>
<span class="bar" style="margin: 10px 0 18px"><i style="width: ${Math.round(((r.at + 1) / r.qs.length) * 100)}%; background: #4361EE"></i></span><h2 id="qq" style="font-size: 21px; line-height: 28px; white-space: normal; margin: 0 0 16px">${esc(q.question)}</h2>
<div role="radiogroup" aria-labelledby="qq" style="display: flex; flex-direction: column; gap: 10px">${opts}</div>${fb}<div style="display: flex; gap: 10px; margin-top: 20px">${btn}</div></section>
<aside class="st1"><section class="card " aria-labelledby="qn"><div class="hb"><h2 id="qn">Questions</h2></div><div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px">${r.qs.map((_, i) => `<button type="button" data-a="jump" data-v="${i}" aria-label="Question ${i + 1}${r.picked[i] >= 0 ? ", answered" : ""}"${mode === "quiz" ? " disabled" : ""} style="height: 40px; display: flex; align-items: center; justify-content: center; border-radius: 9px; border: ${i === r.at ? "2px solid #4361EE" : "0"}; background: ${r.picked[i] >= 0 ? "#E8ECFE" : "#F1F3F8"}; color: #191E33; font: inherit; font-weight: 600">${i + 1}</button>`).join("")}</div><p class="mu" style="margin-top: 12px">${answered} answered. You need ${need} to pass.</p></section>
<section class="card " aria-labelledby="gk"><div class="hb"><h2 id="gk">${mode === "test" ? "Good to know" : "Your streak"}</h2></div>${mode === "test" ? `<p class="mu">Leaving before you hand it in won't save your answers. You can retake it any time, and your best score counts.</p>` : `<p><b class="n">${plural(quizStreak(S.state).current, "day")}</b> <span class="mu">Best is ${quizStreak(S.state).best}</span></p><p class="mu">One passed Daily Quiz a day keeps it going.</p>`}</section></aside></div>`;
}
function resultCard(title: string, again: string, more: [string, string], mode: "test" | "quiz") {
  const r = S.run!, d = r.done!;
  const pct = d.total ? d.score / d.total : 0;
  const circ = 2 * Math.PI * 54;
  const col = d.passed ? "#12A07C" : "#E3911C";
  const wrong = r.qs.map((q, i) => ({ q, i, a: r.picked[i] })).filter((x) => x.a !== x.q.correct);
  const ep = d.passed && (mode === "quiz" || d.first) ? `<span class="tag gt" style="font-size: 14px; padding: 8px 12px">+${mode === "test" ? 10 : 5} EP</span>` : "";
  const sub = d.passed ? `${d.score} of ${d.total} right.${d.streak ? ` Your quiz streak is now ${plural(d.streak, "day")}.` : ""}` : `${d.score} of ${d.total} right. You need ${mode === "test" ? passMark(d.total) : Math.ceil(d.total * 0.6)}. ${mode === "test" ? "Try again any time, or carry on." : "Come back tomorrow to try again."}`;
  return `<div class="gm"><div class="st1"><section class="card" style="display: flex; align-items: center; gap: 26px; padding: 28px"><span style="position: relative; width: 128px; height: 128px; flex: none"><svg width="128" height="128" viewBox="0 0 128 128" aria-hidden="true"><circle cx="64" cy="64" r="54" fill="none" stroke="#E6E9F0" stroke-width="12"></circle><circle cx="64" cy="64" r="54" fill="none" stroke="${col}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(circ * pct).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 64 64)"></circle></svg><b style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 28px">${d.score}/${d.total}</b></span>
<span class="gr"><h2 style="font-size: 26px; line-height: 32px; margin: 0">${d.passed ? (d.score === d.total ? "All correct!" : "You passed!") : "Not passed this time"}</h2><p class="mu" style="margin: 6px 0 0; font-size: 15px">${sub}</p></span>${ep}</section>
<div style="display: flex; gap: 10px; flex-wrap: wrap">${again ? `<a class="bt" href="${again}" data-a="again">${mode === "test" ? "Retake test" : "Try again"}</a>` : ""}<a class="bt ${again ? "q" : ""}" href="${more[1]}" data-go="${more[1]}">${esc(more[0])}</a></div>
${wrong.length ? `<section class="card " aria-labelledby="wtf"><div class="hb"><h2 id="wtf">What to fix</h2><span class="mu">${plural(wrong.length, "question")}</span></div><ol class="rl" style="list-style: none; padding: 0">${wrong.map(({ q, i, a }) => `<li style="display: flex; gap: 18px; align-items: flex-start; padding: 12px 0"><b style="width: 24px">${i + 1}.</b><span class="gr"><b>${esc(q.question)}</b><span class="bl" style="color: #A82424">${a >= 0 ? `You chose ${esc(q.options[a])}` : "Not answered"}</span><span class="bl" style="color: #0F7A60">Correct: ${esc(q.options[q.correct])}</span>${q.explanation ? `<span class="mu bl">${esc(q.explanation)}</span>` : ""}</span></li>`).join("")}</ol></section>` : ""}</div>
<aside class="st1"><section class="card " aria-labelledby="qn"><div class="hb"><h2 id="qn">Questions</h2></div><div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px">${r.qs.map((q, i) => { const ok = r.picked[i] === q.correct; return `<span style="height: 40px; border-radius: 9px; background: ${ok ? "#E3F5EE" : "#FDECEC"}; color: ${ok ? "#0F7A60" : "#A82424"}; display: flex; align-items: center; justify-content: center; font-weight: 600" aria-label="Question ${i + 1}, ${ok ? "right" : "wrong"}">${i + 1}</span>`; }).join("")}</div><p class="mu" style="margin-top: 12px">${r.picked.filter((x) => x >= 0).length} answered. You needed ${mode === "test" ? passMark(d.total) : Math.ceil(d.total * 0.6)} to pass.</p></section>
${mode === "quiz" ? `<section class="card " aria-labelledby="ys"><div class="hb"><h2 id="ys">Your streak</h2></div><p><b class="n">${plural(quizStreak(S.state).current, "day")}</b> <span class="mu">Best is ${quizStreak(S.state).best}</span></p><p class="mu">One passed Daily Quiz a day keeps it going.</p></section>` : ""}</aside></div>`;
  void title;
}

// ================================================================== the module test
async function testView(id: string, idx: number) {
  const c = await course(id);
  const e = enr(id);
  const m = c.modules[idx];
  const qs = m?.mcQuestions ?? [];
  const backTo = `/courses?c=${encodeURIComponent(id)}&m=${idx}`;
  if (!e || isLocked(e, idx) || !qs.length) { history.replaceState(null, "", backTo); return lessonView(id, idx); }
  if (!S.run || S.run.key !== `t${id}${idx}`) S.run = { key: `t${id}${idx}`, qs, order: qs.map((q, i) => optionOrder(q.options.length, id, idx, i)), picked: qs.map(() => -1), at: 0, checked: false, done: null };
  const n = c.modules.length;
  const draw = () => {
    const r = S.run!;
    main.innerHTML = back("Back to the lesson", backTo) + head(`Module ${idx + 1} test`, `${esc(moduleTitle(m.name))}, ${esc(shortCourseName(c.name))}.${r.done ? "" : " You need 60% to pass."}`)
      + (r.done ? resultCard("", `#retake`, idx < n - 1 ? [`Carry on to module ${idx + 2}`, `/courses?c=${encodeURIComponent(id)}&m=${idx + 1}`] : ["Back to the course", `/courses?c=${encodeURIComponent(id)}`], "test") : runCard(m.name, deep(c.color || "#4361EE"), shortCourseName(c.name), "test"));
  };
  draw();
  runHandlers(draw, async () => {
    const r = S.run!;
    const box: { res?: ReturnType<typeof submitModule> } = {};
    if (!(await persist((d) => { box.res = submitModule(d, c, idx, r.picked); }))) return;
    const res = box.res!;
    r.done = { score: res.correct, total: res.total, passed: res.passed, first: res.firstPass };
    toast(res.passed ? `Passed, ${res.correct} of ${res.total}.${res.firstPass ? " +10 EP" : ""}` : `${res.correct} of ${res.total}. Module ${idx + 2 <= n ? idx + 2 : idx + 1} is open anyway.`);
  }, () => { S.run = null; S.run = { key: `t${id}${idx}`, qs, order: qs.map((q, i) => optionOrder(q.options.length, id, idx, i)), picked: qs.map(() => -1), at: 0, checked: false, done: null }; });
}

// ================================================================== a course quiz
async function quizView(id: string) {
  const c = await course(id);
  const e = enr(id);
  const qs = c.quiz_questions ?? [];
  const lock = quizLock(e, qs);
  const backTo = "/courses?tab=quizzes";
  if (!qs.length) { main.innerHTML = back("Quizzes", backTo) + `<div class="card none2">${ICON("courses")}<b>No quiz for this course yet</b></div>`; return; }
  if (lock.locked && !S.run?.done) {
    main.innerHTML = back("Quizzes", backTo) + head(`${esc(shortCourseName(c.name))} quiz`, `${plural(qs.length, "question")}.`)
      + `<div class="card none2">${ICON("lock")}<b>Finished today, back tomorrow</b><span>You ${lock.passed ? "passed" : "didn't pass"} today${e?.quizScoreTotal ? ` with ${e.quizScore} of ${e.quizScoreTotal}` : ""}. Each quiz opens once a day.</span><a class="bt q" href="${backTo}" data-go="${backTo}">More quizzes</a></div>`;
    return;
  }
  if (!S.run || S.run.key !== `q${id}`) {
    const shuf = qs.map(shuffled);
    S.run = { key: `q${id}`, qs: shuf, order: shuf.map((q) => q.options.map((_, i) => i)), picked: shuf.map(() => -1), at: 0, checked: false, done: null };
    const draft = cloneState(S.state);
    if (startCourseQuiz(draft, c, qs)) save(api, draft).then(() => { S.state = draft; }).catch(() => {});
  }
  const draw = () => {
    const r = S.run!;
    main.innerHTML = back("Quizzes", backTo) + head(`${esc(shortCourseName(c.name))} quiz`, `${esc(c.grade ? `${c.grade}, ` : "")}${plural(qs.length, "question")}. A pass gives +5 EP.`)
      + (r.done ? resultCard("", "", ["More quizzes", backTo], "quiz") : runCard(c.name, deep(c.color || "#4361EE"), shortCourseName(c.name), "quiz"));
  };
  draw();
  runHandlers(draw, async () => {
    const r = S.run!;
    const score = r.qs.reduce((t, q, i) => t + (r.picked[i] === q.correct ? 1 : 0), 0);
    if (!(await persist((d) => { startCourseQuiz(d, c, qs); finishCourseQuiz(d, c, qs, score); }))) return;
    r.done = { score, total: qs.length, passed: score >= Math.ceil(qs.length * 0.6) };
  });
}

// ================================================================== the Daily Quiz Test
async function dailyView() {
  S.daily ??= await getDailyQuiz(api).catch(() => null);
  const dq = S.daily;
  const backTo = "/courses?tab=quizzes";
  if (!dq || !dq.questions?.length) { main.innerHTML = back("Quizzes", backTo) + `<div class="card none2">${ICON("flame")}<b>No Daily Quiz today</b><span>Start a course and your daily questions come from it.</span><a class="bt" href="/courses" data-go="/courses">Browse courses</a></div>`; return; }
  const done = dailyDone(S.state, dq);
  if (done && !S.run?.done) {
    main.innerHTML = back("Quizzes", backTo) + head(esc(dq.title || "Daily Quiz Test"), `${plural(dq.questions.length, "question")} from your courses.`)
      + `<div class="card none2">${ICON("check")}<b>Done for today: ${done.score} of ${done.total}</b><span>${done.passed ? "You passed." : "Not passed this time."} A new Daily Quiz opens tomorrow. Your streak is ${plural(quizStreak(S.state).current, "day")}.</span><a class="bt q" href="${backTo}" data-go="${backTo}">More quizzes</a></div>`;
    return;
  }
  if (!S.run || S.run.key !== "daily") S.run = { key: "daily", qs: dq.questions.map(shuffled), order: [], picked: [], at: 0, checked: false, done: null };
  const r0 = S.run;
  if (!r0.order.length) { r0.order = r0.qs.map((q) => q.options.map((_, i) => i)); r0.picked = r0.qs.map(() => -1); }
  const pass = dq.planned ? Math.ceil((dq.questions.length * (dq.pass_pct || 60)) / 100) : Math.ceil(dq.questions.length * 0.6);
  const draw = () => {
    const r = S.run!;
    main.innerHTML = back("Quizzes", backTo) + head(esc(dq.title || "Daily Quiz Test"), `${plural(dq.questions.length, "question")} from your courses. You need ${pass} to pass.`)
      + (r.done ? resultCard("", "", ["More quizzes", backTo], "quiz") : runCard("Daily quiz", "#E3911C", "Daily Quiz Test", "quiz"));
  };
  draw();
  runHandlers(draw, async () => {
    const r = S.run!;
    const score = r.qs.reduce((t, q, i) => t + (r.picked[i] === q.correct ? 1 : 0), 0);
    let server: { score: number; total: number; passed: boolean } | null = null;
    if (dq.planned) {
      try {
        const x = await api.old<{ success: boolean; score: number; total: number; passed: boolean }>("/api/daily-quiz/submit", { method: "POST", body: { answers: r.qs.map((q, i) => (r.picked[i] >= 0 ? q.options[r.picked[i]] : "")) } });
        if (x?.success) server = x;
      } catch { /* the result worked out here stays */ }
    }
    const box: { e?: { score: number; total: number; passed: boolean } } = {};
    if (!(await persist((d) => { box.e = finishDaily(d, r.qs, r.picked, score, dq.pass_pct, dq.planned, server); }))) return;
    r.done = { score: box.e!.score, total: box.e!.total, passed: box.e!.passed, streak: quizStreak(S.state).current };
  });
}

// ------------------------------------------------------------------ the buttons of a test or quiz
let handlers: { draw: () => void; submit: () => Promise<void>; again?: () => void } | null = null;
function runHandlers(draw: () => void, submit: () => Promise<void>, again?: () => void) { handlers = { draw, submit, again }; }

function wire() {
  main.addEventListener("click", async (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-go],[data-a]");
    if (!el || !main.contains(el)) return;
    if (el.dataset.go && !(ev as MouseEvent).ctrlKey && !(ev as MouseEvent).metaKey) { ev.preventDefault(); go(el.dataset.go); return; }
    const a = el.dataset.a, v = el.dataset.v ?? "";
    const r = S.run;
    switch (a) {
      case "start": {
        const c = await course(v);
        if (await persist((d) => void enroll(d, c))) { toast(`You started ${shortCourseName(c.name)}`); go(`/courses?c=${encodeURIComponent(v)}&m=0`); }
        return;
      }
      case "all": S.showAll = !S.showAll; void route(); return;
      case "finishMod": {
        const id = new URLSearchParams(location.search).get("c")!;
        const c = await course(id);
        const idx = Number(v);
        if (enr(id)?.completed.includes(idx) && idx < c.modules.length - 1) { go(`/courses?c=${encodeURIComponent(id)}&m=${idx + 1}`); return; }
        if (enr(id)?.finished) return;
        await finishModule(c, idx);
        return;
      }
      case "pick": if (r && !r.done && !(r.checked)) { r.picked[r.at] = Number(v); handlers?.draw(); } return;
      case "check": if (r && r.picked[r.at] >= 0) { r.checked = true; handlers?.draw(); } return;
      case "next": if (r) { r.at = Math.min(r.qs.length - 1, r.at + 1); r.checked = false; handlers?.draw(); } return;
      case "prev": if (r) { r.at = Math.max(0, r.at - 1); handlers?.draw(); } return;
      case "jump": if (r) { r.at = Number(v); handlers?.draw(); } return;
      case "submit":
        if (!r || !handlers) return;
        if (r.picked.some((x) => x < 0)) { const left = r.picked.filter((x) => x < 0).length; toast(`Answer every question first (${left} left)`); r.at = r.picked.findIndex((x) => x < 0); handlers.draw(); return; }
        handlers.draw();
        await handlers.submit();
        window.scrollTo(0, 0);
        handlers.draw();
        return;
      case "again": ev.preventDefault(); handlers?.again?.(); handlers?.draw(); window.scrollTo(0, 0); return;
    }
  });
  main.addEventListener("input", (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.id === "lcQ") { S.q = t.value; const g = document.getElementById("lcGrid"); if (g) g.innerHTML = grid(); }
  });
  main.addEventListener("change", (ev) => {
    const t = ev.target as HTMLSelectElement;
    if (t.id === "lcLevel") S.level = t.value;
    else if (t.id === "lcSort") S.sort = t.value;
    else return;
    const g = document.getElementById("lcGrid"); if (g) g.innerHTML = grid();
  });
  document.addEventListener("keydown", (ev) => {
    const r = S.run;
    if (!r || r.done || (ev.target as HTMLElement).closest("input,textarea,select")) return;
    const k = "abcdefgh".indexOf(ev.key.toLowerCase());
    if (k >= 0 && k < r.order[r.at].length && !r.checked) { r.picked[r.at] = r.order[r.at][k]; handlers?.draw(); }
  });
}
