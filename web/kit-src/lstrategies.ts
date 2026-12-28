// Strategies from the learner design (Web-Strategies, Web-Strategies-all, Web-Strategy, Web-Strategy-quiz,
// Web-Study-tools, Web-Flashcard, Web-Surprise, Web-Review, Web-Community-tips). Same guides and rules as the app
// and the old page: the 10 strategy guides, the For me plan (/api/strategies/me), spaced reviews, the focus timer,
// "Surprise me", the "Which strategies suit you?" quiz and community tips (/api/opinions).
//   /strategies ?tab=me|all|tools|tips   ?s=<id>   ?quiz=1   ?review=<course>:<module>   ?timer=1
import { getCourse, type Course, type Question } from "@/lib/courses";
import STRATEGIES_JSON from "@/data/strategies.json";

import { api, type Shell } from "./api";
import { learnerFrame, toast } from "./lframe";
import { IC, back, card, errMsg, failPage, head, none2, onAct, plural } from "./licons";
import { esc } from "./ui";

type St = { id: number; title: string; category: string; icon: string; difficulty: string; timeRequired: string; evidence: "strong" | "moderate" | "limited"; description: string; longDescription: string; research: string; example: string; steps: string[]; tips: string[] };
type Review = { course: string; cname: string; module: number; stage: number; passed_day: string; due_day: string; days_since: number; due: boolean };
type Spin = { sid: number | null; course?: string | null; module?: number | null; minutes?: number; spins_left: number; done: boolean };
type Me = { today: string; reviews: Review[]; reviews_due: number; next_review: string | null; modules_passed: number; focus: { week: { day: string; minutes: number }[]; week_minutes: number; today_blocks: number; ep_blocks_left: number }; using: { sid: number; added_at: string; days7: number; today: boolean }[]; pick: { sid: number; course?: string; reason: string } | null; courses: { id: string; name: string }[]; review_days: number[]; passed: Record<string, number[]>; spin: Spin };
type Tip = { id: number; user_id: number; text: string; tag: string; date: string | null; author: string; anonymous: boolean; likes: number; liked_by_current_user: boolean; reported_by_me?: boolean };
type Feed = { opinions: Tip[]; has_more: boolean; counts: Record<string, number>; total: number; can_moderate: boolean };
type Tab = "me" | "all" | "tools" | "tips";

const STRATS = STRATEGIES_JSON as St[];
const byId = (id: number) => STRATS.find((s) => s.id === id);
const EV = { strong: ["Strong evidence", 3], moderate: ["Moderate evidence", 2], limited: ["Limited evidence", 1] } as const;
const TIME: Record<string, string> = { "5-10 min": "5 to 10 minutes", "15-30 min": "15 to 30 minutes", "1+ hour": "An hour or more" };
const CAT: Record<string, string> = { reading: "Reading", memorization: "Remembering", mastery: "Understanding", general: "General" };
const SHORT = (n?: string) => String(n || "").replace(/^Grade \d+\s*/, "").replace(/\s*\(.*\)$/, "");
const FIT: [string, [string, Record<number, number>][]][] = [
  ["What’s hardest for you?", [["Remembering facts for tests", { 1: 2, 5: 2, 4: 1 }], ["Understanding hard topics", { 6: 2, 10: 2, 8: 1 }], ["Starting and staying focused", { 2: 3 }], ["Getting through long chapters", { 3: 2, 7: 2 }]]],
  ["How do you usually study?", [["Re-read my notes", { 1: 2, 5: 1 }], ["Highlight and copy notes", { 1: 1, 10: 1, 8: 1 }], ["Practise questions", { 9: 2, 5: 1 }], ["I don’t have a routine", { 2: 2, 5: 1 }]]],
  ["When do you start revising for a test?", [["The night before", { 5: 3, 2: 1 }], ["A few days before", { 5: 2, 1: 1 }], ["A week or more before", { 9: 2, 4: 1 }], ["I don’t really revise", { 1: 2, 2: 1 }]]],
  ["Which sounds most like you?", [["I like drawing and pictures", { 8: 2, 4: 2 }], ["I like explaining to friends", { 6: 3 }], ["I like asking “why?”", { 10: 3 }], ["I like quizzes and games", { 1: 2, 9: 1 }]]],
  ["How long can you usually study in one go?", [["5–10 minutes", { 7: 2, 10: 1, 2: 1 }], ["15–30 minutes", { 1: 1, 2: 1, 6: 1 }], ["About an hour", { 3: 1, 9: 1, 4: 1 }], ["It depends on the day", { 2: 2 }]]],
];
const fitTop = (p: Record<number, number>) => Object.keys(p).map(Number).sort((a, b) => p[b] - p[a] || EV[byId(b)!.evidence][1] - EV[byId(a)!.evidence][1]).slice(0, 3);
const shuffle = <T,>(a: T[]) => { const o = a.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
const dots = (e: St["evidence"]) => `<span style="display: inline-flex; gap: 3px; vertical-align: 1px">${[1, 2, 3].map((i) => `<i style="width: 7px; height: 7px; border-radius: 50%; background: ${i <= EV[e][1] ? "#4361EE" : "#DCE0EA"}"></i>`).join("")}</span>`;
const fa = (icon: string, px = 18) => `<i class="fas ${esc(icon)}" aria-hidden="true" style="font-size: ${px}px; width: ${px + 4}px; text-align: center"></i>`;

const H = { s: null as unknown as Shell, me: null as Me | null, likes: { counts: {} as Record<string, number>, liked: [] as number[] }, tab: "me" as Tab, cat: "", courses: new Map<string, Promise<Course | null>>(), spinNames: "" };
const course = (id: string) => { if (!H.courses.has(id)) H.courses.set(id, getCourse(api, id).catch(() => null)); return H.courses.get(id)!; };
const modName = (c: Course | null | undefined, i: number) => String(c?.modules?.[i]?.name || `Module ${i + 1}`).replace(/^\d+\.\s*/, "");
const cn = (id?: string | null) => SHORT(H.me?.courses.find((c) => c.id === id)?.name || id || "");
async function loadMe() { H.me = await api.old<Me>("/api/strategies/me"); }
const tabs = () => `<div class="tbs" role="group" aria-label="Sections">${([["me", "For me"], ["all", "All strategies"], ["tools", "Study tools"], ["tips", "Community tips"]] as const).map(([k, l]) => `<button type="button" class="tb" aria-pressed="${H.tab === k}" data-a="tab" data-v="${k}">${l}</button>`).join("")}</div>`;
function spinTask(sp: Spin, m: string) {
  const c = sp.course ? cn(sp.course) : ""; const mod = m ? `“${m}”${c ? ` (${c}, a module you passed)` : ""}` : "";
  return ({ 1: m ? `Answer a practice quiz on ${mod} from memory. No notes!` : "Close your notes and write down everything you remember from your last lesson.", 2: `Do one 25-minute focus block${c ? ` on ${c}` : ""}, with your phone away.`, 3: `Use SQ3R on the next lesson${c ? ` in ${c}` : ""}: survey, question, read, recite, review.`, 4: `Use a memory palace to remember 5 key facts from ${mod || "your last lesson"}.`, 5: `Do your review of ${mod || "a module you passed"}.`, 6: `Explain ${mod || "something you learned this week"} simply, as if teaching a younger learner.`, 7: `Skim the next lesson${c ? ` in ${c}` : ""} in 5 minutes before you read it properly.`, 8: `Draw a mind map of ${mod || "your last lesson"} on paper.`, 9: "Answer a mixed quiz with questions from different subjects you passed.", 10: `Ask “why?” about 3 facts from ${mod || "your last lesson"}, and answer each one.` } as Record<number, string>)[sp.sid ?? 0] ?? "";
}
const doIt: Record<number, [string, string][]> = { 1: [["Brain dump", "/courses?game=braindump"], ["Flashcards", "/strategies?tab=tools#flash"]], 2: [["Start the timer", "/strategies?timer=1"]], 5: [["Review now", "/strategies?review=next"]], 6: [["Explain a topic", "/strategies?tab=tools#explain"]], 9: [["Mixed practice", "/courses?game=lucky"]] };

// ---------------------------------------------------------------- For me
function forMe() {
  const me = H.me!;
  const due = me.reviews.filter((r) => r.due);
  const banner = due.length ? `<div class="deep" style="margin-bottom: 16px">${IC("clock", 22)}<span class="gr"><b class="bl" style="font-size: 16px">${plural(due.length, "module is", "modules are")} ready to review</b><span>${esc(due.slice(0, 2).map((r) => `${SHORT(r.cname)}, module ${r.module + 1}`).join(" and "))}${due.length > 2 ? ` and ${due.length - 2} more` : ""}. +3 EP for each one you pass.</span></span><a class="bt w" href="/strategies?review=next">Review now</a></div>` : me.next_review ? `<div class="say" style="margin: 0 0 16px">${IC("clock", 18)}<span class="gr"><b>No reviews today.</b>The next one is on ${new Date(me.next_review + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}.</span></div>` : "";
  const using = me.using.length ? `<ul class="rl">${me.using.map((u) => { const s = byId(u.sid); if (!s) return ""; return `<li><a class="gr" href="/strategies?s=${s.id}" style="color: inherit; text-decoration: none"><b>${esc(s.title)}</b><span class="mu bl">${dots(s.evidence)} ${EV[s.evidence][0]}${u.days7 ? `, used ${plural(u.days7, "day")} this week` : ""}</span></a>${u.today ? `<span class="pill on" aria-label="Done today">Done today</span>` : `<button type="button" class="pill" data-a="used" data-v="${s.id}">I used it</button>`}</li>`; }).join("")}</ul>` : `<p class="mu">Pick strategies with the quiz, or from All strategies.</p>`;
  const pick = me.pick ? byId(me.pick.sid) : null;
  const sp = me.spin;
  const surprise = sp.sid ? `<p style="margin-bottom: 8px"><b>${esc(byId(sp.sid)?.title || "")}</b></p><p class="mu" style="margin-bottom: 12px">${esc(H.spinNames || spinTask(sp, ""))}</p>${sp.done ? `<span class="tag gt">Done today</span>` : `<div style="display: flex; gap: 8px; flex-wrap: wrap"><button type="button" class="bt" data-a="spinDone" data-v="${sp.sid}">I did it</button>${sp.spins_left ? `<button type="button" class="bt q" data-a="spin">Spin again (${sp.spins_left})</button>` : ""}</div>`}`
    : `<p class="mu" style="margin-bottom: 12px">A small task for +5 EP, once a day.</p><div class="seg" role="group" aria-label="Kind of task" style="margin: 0 0 10px; width: max-content">${[["any", "Any"], ["mine", "My strategies"], ["quick", "Quick"]].map(([k, l]) => `<button type="button" aria-pressed="${(H as unknown as { mode?: string }).mode === k || (!(H as unknown as { mode?: string }).mode && k === "any")}" data-a="mode" data-v="${k}">${l}</button>`).join("")}</div><button type="button" class="bt q" data-a="spin"${sp.spins_left ? "" : " disabled"}>${IC("sparkle", 16)}Pick one for me</button>`;
  return `${banner}<div class="gm"><div class="st1">${card("siu", "Strategies I am using", using, `<button type="button" class="tx" data-a="tab" data-v="all">See all</button>`)}
${pick ? card("pfy", "Picked for you", `<ul class="rl"><li><span class="gr"><b>${esc(pick.title)}</b><span class="mu bl">${esc(me.pick!.reason)}</span></span><a class="pill" href="/strategies?s=${pick.id}">How it works</a></li></ul>`) : ""}
${card("fw", "Focus this week", `<div style="display: flex; align-items: flex-end; gap: 8px; height: 90px">${me.focus.week.map((d) => { const mx = Math.max(25, ...me.focus.week.map((x) => x.minutes)); return `<span style="flex: 1; text-align: center"><i style="display: block; height: ${Math.max(3, (d.minutes / mx) * 70)}px; border-radius: 4px 4px 0 0; background: ${d.day === me.today ? "#4361EE" : "#C9D2F7"}"></i><span class="mu" style="font-size: 11px">${new Date(d.day + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })}</span></span>`; }).join("")}</div><p class="mu" style="margin-top: 8px">${me.focus.week_minutes} minutes of focus this week.</p>`)}</div>
<aside class="st1"><section class="card" style="text-align: center"><b class="bl" style="font-size: 15px">Focus timer</b><span class="mu">One 25-minute block</span><p class="big2" style="margin: 10px 0">25:00</p><a class="bt" style="width: 100%; justify-content: center" href="/strategies?timer=1">Start focus</a><p class="mu" style="margin-top: 8px">${me.focus.ep_blocks_left ? `+2 EP a block, ${plural(me.focus.ep_blocks_left, "more block")} today` : "Today's EP for focus is done"}</p></section>
${card("sm", "Surprise me", surprise)}${card("wss", "Which strategies suit you?", `<p class="mu" style="margin-bottom: 12px">5 questions, 1 minute.</p><a class="bt q" href="/strategies?quiz=1">Take the quiz</a>`)}</aside></div>`;
}
// ---------------------------------------------------------------- All strategies
function all() {
  const list = STRATS.filter((s) => !H.cat || s.category === H.cat);
  return `<div class="chs" style="margin-bottom: 14px">${[["", "All"], ...Object.entries(CAT).filter(([k]) => k !== "general")].map(([k, l]) => `<button type="button" class="ch" aria-pressed="${H.cat === k}" data-a="cat" data-v="${k}">${l}</button>`).join("")}</div>
<div class="g3p eqh">${list.map((s) => { const using = H.me?.using.some((u) => u.sid === s.id); return `<a class="card" href="/strategies?s=${s.id}" style="display: flex; flex-direction: column; gap: 4px; color: inherit; text-decoration: none"><div class="hb"><i class="tile" style="width: 40px; height: 40px; background: #EEF1FE; color: #4361EE">${fa(s.icon, 17)}</i>${using ? `<span class="tag gt">Using</span>` : ""}</div><b style="font-size: 15.5px; margin-top: 8px">${esc(s.title)}</b><span class="mu">${dots(s.evidence)} ${EV[s.evidence][0]}, ${TIME[s.timeRequired] || s.timeRequired}</span><span style="margin-top: 6px">${esc(s.description)}</span><span class="mu" style="margin-top: auto; padding-top: 8px">${plural(H.likes.counts[s.id] || 0, "learner likes", "learners like")} it</span></a>`; }).join("")}</div>`;
}
// ---------------------------------------------------------------- Study tools
const FL = { qs: [] as (Question & { from: string })[], at: 0, flip: false };
function tools() {
  const games = [["braindump", "Brain dump", "edit", "Write all you remember in 3 minutes"], ["lucky", "Lucky dip", "sparkle", "Fast questions from any course"], ["charades", "Learning charades", "users", "Act it out with friends"], ["pitch", "2-minute pitch", "chat", "Sell an idea to a friend"], ["tps", "Think, pair, share", "users", "Compare ideas and improve them"], ["muddy", "Muddiest point", "help", "Write down what confuses you"]];
  const q = FL.qs[FL.at];
  const flash = q ? `<button type="button" class="card" data-a="flip" style="width: 100%; min-height: 170px; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; border: 1px solid #4361EE"><span class="mu" style="font-size: 12px">${esc(q.from)}</span><b style="font-size: 17px; line-height: 23px">${esc(FL.flip ? q.options[q.correct] : q.question)}</b><span class="mu">${FL.flip ? (q.explanation ? esc(q.explanation) : "The answer") : "Press to turn the card"}</span></button><div style="display: flex; gap: 8px; justify-content: center; margin-top: 10px"><button type="button" class="bt" data-a="flip">${FL.flip ? "Hide answer" : "Show answer"}</button><button type="button" class="bt q" data-a="nextCard">Next card</button></div><p class="mu" style="text-align: center; margin-top: 6px">Card ${FL.at + 1} of ${FL.qs.length}</p>`
    : `<p class="mu" style="margin-bottom: 10px">Cards from the modules you passed.</p><button type="button" class="bt q" data-a="loadCards">Make my cards</button>`;
  const opts = Object.entries(H.me?.passed || {}).flatMap(([c, ms]) => ms.map((m) => `<option value="${esc(c)}:${m}">${esc(cn(c))}, module ${m + 1}</option>`));
  return `<div class="gm"><div class="st1"><h2 style="font-size: 16px; margin-bottom: 10px">Games, +2 EP a day each</h2><div class="g3p">${games.map(([id, t, ic, sub]) => `<a class="card" href="/courses?game=${id}" style="color: inherit; text-decoration: none"><i class="tile" style="width: 36px; height: 36px; background: #EEF1FE; color: #4361EE">${IC(ic, 17)}</i><b class="bl" style="margin-top: 10px">${t}</b><span class="mu">${sub}</span></a>`).join("")}</div>
<section class="card" id="explain" aria-labelledby="eis"><h2 id="eis" style="margin-bottom: 12px">Explain it simply</h2><label class="lab">Topic<select id="exTopic">${opts.length ? opts.join("") : `<option value="">Something you learned this week</option>`}</select></label><label class="lab" style="margin-top: 14px">Teach it to a younger learner<textarea id="exText" maxlength="2000" placeholder="Atoms hold hands by sharing…"></textarea></label><div class="act2"><button type="button" class="bt" data-a="explain">Save to my notes</button><span class="mu">Where you get stuck is what to study next.</span></div></section></div>
<aside class="st1"><section id="flash" aria-labelledby="fc"><div class="hb" style="margin-bottom: 10px"><h2 id="fc">Flashcards</h2></div>${flash}</section>${card("ft", "Focus timer", `<p class="mu" style="margin-bottom: 12px">25-minute blocks with short breaks.</p><a class="bt q" href="/strategies?timer=1">Open the timer</a>`)}</aside></div>`;
}
// ---------------------------------------------------------------- Community tips
const TP = { feed: null as Feed | null, tag: "", sort: "new", tap: "" };
async function loadTips(more = false) {
  const p = new URLSearchParams({ ...(TP.tag ? { tag: TP.tag } : {}), sort: TP.sort, limit: "20", offset: String(more ? TP.feed?.opinions.length || 0 : 0) });
  const d = await api.old<Feed>(`/api/opinions?${p}`);
  TP.feed = more && TP.feed ? { ...d, opinions: [...TP.feed.opinions, ...d.opinions] } : d;
}
function tips() {
  const f = TP.feed;
  if (!f) return `<p class="mu">Loading tips…</p>`;
  const me = Number(H.s.user_id);
  return `<div class="gm"><div class="st1"><div class="hb" style="flex-wrap: wrap; gap: 8px"><div class="chs">${[["", "All"], ["reading", "Reading"], ["memorization", "Remembering"], ["mastery", "Understanding"], ["general", "General"]].map(([k, l]) => `<button type="button" class="ch" aria-pressed="${TP.tag === k}" data-a="tag" data-v="${k}">${l}${f.counts?.[k || "all"] ? ` (${f.counts[k || "all"]})` : ""}</button>`).join("")}</div><div class="seg" role="group" aria-label="Sort">${[["new", "Newest"], ["top", "Most liked"]].map(([k, l]) => `<button type="button" aria-pressed="${TP.sort === k}" data-a="sort" data-v="${k}">${l}</button>`).join("")}</div></div>
${f.opinions.length ? `<ul class="rl card" style="margin-top: 12px">${f.opinions.map((t) => `<li style="align-items: flex-start"><span class="gr"><span class="mu bl" style="font-size: 12.5px">${esc(t.anonymous ? "A learner" : t.author)}${t.date ? `, ${new Date(t.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}${t.tag ? ` · ${esc(CAT[t.tag] || t.tag)}` : ""}</span><span style="display: block; margin-top: 3px">${esc(t.text)}</span></span><span style="display: flex; gap: 6px; flex: none"><button type="button" class="pill${t.liked_by_current_user ? " on" : ""}" data-a="likeTip" data-v="${t.id}" aria-pressed="${t.liked_by_current_user}" aria-label="Like this tip, ${t.likes} likes">${IC("heart", 14)}${t.likes || ""}</button>${t.user_id === me ? `<button type="button" class="pill rd" data-a="delTip" data-v="${t.id}">${TP.tap === `d${t.id}` ? "Tap again to delete" : "Delete"}</button>` : `<button type="button" class="pill" data-a="reportTip" data-v="${t.id}"${t.reported_by_me ? " disabled" : ""}>${t.reported_by_me ? "Reported" : TP.tap === `r${t.id}` ? "Tap again to report" : "Report"}</button>`}</span></li>`).join("")}</ul>${f.has_more ? `<div style="text-align: center; margin-top: 12px"><button type="button" class="bt q" data-a="moreTips">Show more</button></div>` : ""}` : none2("chat", "No tips here yet", "Be the first to share what helps you study.")}</div>
<aside class="st1"><form class="card" id="tipF" aria-labelledby="sat"><h2 id="sat" style="margin-bottom: 10px">Share a tip</h2><textarea class="tin" id="tipT" maxlength="500" aria-label="Your tip" style="height: 100px; padding: 10px 12px" placeholder="What helps you study?"></textarea><label class="lab" style="margin-top: 10px">Kind of tip<select id="tipG">${[["general", "General tip"], ["reading", "Reading"], ["memorization", "Remembering"], ["mastery", "Understanding"]].map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></label><label style="display: flex; gap: 8px; align-items: center; margin-top: 10px"><input type="checkbox" id="tipA"> Post without my name</label><div class="act2"><button class="bt">Post my tip</button></div><p class="mu" style="margin-top: 8px">Be kind. Tips are checked by Eschool.</p></form></aside></div>`;
}

// ---------------------------------------------------------------- one strategy
function one(s: St) {
  const using = H.me?.using.find((u) => u.sid === s.id);
  const liked = H.likes.liked.includes(s.id);
  return back("/strategies?tab=all", "All strategies") + head(esc(s.title), esc(s.description), `${using?.today ? `<span class="tag gt" style="align-self: center">Used today</span>` : `<button type="button" class="bt" data-a="used" data-v="${s.id}">I used it today</button>`}<button type="button" class="bt q" data-a="use" data-v="${s.id}">${using ? "Stop using it" : "I'll use this"}</button>`)
    + `<div class="gm"><div class="st1">${card("ab", "What it is", `<p>${esc(s.longDescription)}</p>`)}${card("hd", "How to do it", `<ol class="rl" style="list-style: none; padding: 0">${s.steps.map((t, i) => `<li><i style="width: 24px; height: 24px; border-radius: 50%; background: #EEF1FE; color: #2F49C9; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600; flex: none">${i + 1}</i><span class="gr">${esc(t)}</span></li>`).join("")}</ol>`)}
${card("ex", "An example", `<p>${esc(s.example)}</p>`)}${card("tp", "Tips", `<ul class="rl">${s.tips.map((t) => `<li><span class="gr">${esc(t)}</span></li>`).join("")}</ul>`)}</div>
<aside class="st1">${card("aag", "At a glance", `<ul class="rl"><li><span class="gr mu">Evidence</span><b>${EV[s.evidence][0].replace(" evidence", "")}</b></li><li><span class="gr mu">Difficulty</span><b>${esc(s.difficulty[0].toUpperCase() + s.difficulty.slice(1))}</b></li><li><span class="gr mu">Time</span><b>${TIME[s.timeRequired] || s.timeRequired}</b></li><li><span class="gr mu">Best for</span><b>${CAT[s.category] || s.category}</b></li></ul>`)}
${doIt[s.id] ? card("din", "Do it now", `<div style="display: flex; flex-direction: column; gap: 8px">${doIt[s.id].map(([l, h], i) => `<a class="bt${i ? " q" : ""}" style="justify-content: center" href="${h}">${l}</a>`).join("")}</div>`) : ""}
${card("dih", "Did it help you?", `<p class="hb"><span class="mu">${plural(H.likes.counts[s.id] || 0, "learner likes", "learners like")} it</span><button type="button" class="pill${liked ? " on" : ""}" data-a="likeS" data-v="${s.id}" aria-pressed="${liked}">${IC("heart", 14)}${liked ? "Liked" : "Like"}</button></p><p class="mu" style="margin-top: 10px">${esc(s.research)}</p>`)}</aside></div>`;
}

// ---------------------------------------------------------------- the fit quiz
function quizPage(main: HTMLElement) {
  const st = { at: 0, picks: FIT.map(() => -1) };
  const draw = () => {
    if (st.at >= FIT.length) {
      const pts: Record<number, number> = {};
      st.picks.forEach((p, i) => { if (p < 0) return; for (const [k, v] of Object.entries(FIT[i][1][p][1])) pts[Number(k)] = (pts[Number(k)] || 0) + v; });
      const top = fitTop(pts);
      main.innerHTML = back("/strategies", "Strategies") + head("These suit you", "Start with these three. You can change them any time.")
        + `<div class="gm"><div class="st1">${top.map((id, i) => { const s = byId(id)!; return `<a class="card" href="/strategies?s=${id}" style="display: flex; gap: 14px; align-items: center; color: inherit; text-decoration: none"><b style="font-size: 22px; color: #4361EE; width: 24px">${i + 1}</b><span class="gr"><b class="bl">${esc(s.title)}</b><span class="mu">${esc(s.description)}</span></span></a>`; }).join("")}<div class="act2"><button type="button" class="bt" data-a="useTop" data-v="${top.join(",")}">Use these three</button><button type="button" class="tx" data-a="redo">Take it again</button></div></div><aside class="st1">${card("gk", "Good to know", `<p class="mu">They show under Strategies I am using. Tap “I used it” on days you do.</p>`)}</aside></div>`;
      return;
    }
    const [q, opts] = FIT[st.at];
    main.innerHTML = back("/strategies", "Strategies") + head("Which strategies suit you?", `${FIT.length} questions, 1 minute.`)
      + `<div class="gm"><section class="card"><p class="mu">Question ${st.at + 1} of ${FIT.length}</p><span class="bar" style="margin: 10px 0 18px"><i style="width: ${((st.at + 1) / FIT.length) * 100}%; background: #4361EE"></i></span><h2 style="font-size: 20px; line-height: 27px; white-space: normal; margin-bottom: 14px">${q}</h2><div role="radiogroup" aria-label="Answers" style="display: flex; flex-direction: column; gap: 9px">${opts.map(([t], j) => `<button type="button" class="op" role="radio" aria-checked="${st.picks[st.at] === j}" data-a="fit" data-v="${j}" style="${st.picks[st.at] === j ? "border-color: #4361EE; background: #EEF2FE" : ""}"><i>${"ABCD"[j]}</i>${t}</button>`).join("")}</div><div class="act2"><button type="button" class="bt" data-a="fitNext"${st.picks[st.at] < 0 ? " disabled" : ""}>${st.at === FIT.length - 1 ? "See what suits me" : "Next"}</button>${st.at ? `<button type="button" class="bt q" data-a="fitBack">Back</button>` : ""}</div></section><aside class="st1">${card("hw", "How it works", `<p class="mu">Answer for how you study now, not how you'd like to. We pick the three that fit best.</p>`)}</aside></div>`;
  };
  draw();
  onAct(main, async (a, v) => {
    if (a === "fit") st.picks[st.at] = Number(v);
    else if (a === "fitNext") st.at += 1;
    else if (a === "fitBack") st.at -= 1;
    else if (a === "redo") { st.at = 0; st.picks = FIT.map(() => -1); }
    else if (a === "useTop") { try { await api.old("/api/strategies/use", { method: "POST", body: { sids: v.split(",").map(Number), on: true } }); toast("Added to your strategies"); location.href = "/strategies"; } catch (e) { toast(errMsg(e)); } return; }
    else return;
    draw();
  });
}

// ---------------------------------------------------------------- a spaced review
async function reviewPage(main: HTMLElement, which: string) {
  const me = H.me!;
  const r = which === "next" ? me.reviews.find((x) => x.due) : me.reviews.find((x) => `${x.course}:${x.module}` === which);
  if (!r) { main.innerHTML = back("/strategies", "Strategies") + none2("clock", "Nothing to review right now", me.next_review ? `Your next review is on ${new Date(me.next_review + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}.` : "Pass module tests and they come back here to review.", `<a class="bt q" href="/strategies">Back to strategies</a>`); return; }
  const c = await course(r.course);
  const qs = shuffle((c?.modules?.[r.module]?.mcQuestions ?? []).filter((q) => q && q.question && Array.isArray(q.options) && typeof q.correct === "number")).slice(0, 5);
  if (!qs.length) { main.innerHTML = back("/strategies", "Strategies") + none2("clock", "This module has no review questions", "Open the lesson instead.", `<a class="bt q" href="/courses?c=${encodeURIComponent(r.course)}&m=${r.module}">Open the lesson</a>`); return; }
  const st = { at: 0, picks: qs.map(() => -1), checked: false, result: null as null | { passed: boolean; ep: number; message: string } };
  const need = Math.ceil(qs.length * 0.6);
  const days = me.review_days;
  const draw = () => {
    if (st.result) {
      const score = st.picks.filter((p, i) => p === qs[i].correct).length;
      main.innerHTML = back("/strategies", "Strategies") + head(st.result.passed ? "Review passed" : "Not passed this time", esc(st.result.message || `${score} of ${qs.length} right.`))
        + none2(st.result.passed ? "ok" : "clock", `${score} of ${qs.length} right${st.result.ep ? `, +${st.result.ep} EP` : ""}`, st.result.passed ? "It comes back later, a little further away each time." : "It stays in your reviews. Try again tomorrow.", `<span style="display: flex; gap: 8px">${me.reviews.some((x) => x.due && !(x.course === r.course && x.module === r.module)) ? `<a class="bt" href="/strategies?review=next">Next review</a>` : ""}<a class="bt q" href="/strategies">Back to strategies</a></span>`);
      return;
    }
    const q = qs[st.at], shown = st.checked;
    main.innerHTML = back("/strategies", "Strategies") + head("Review today", `From ${esc(modName(c, r.module))}, ${plural(r.days_since, "day")} after you passed it.`)
      + `<div class="gm"><section class="card"><p class="hb mu"><span>Question ${st.at + 1} of ${qs.length}</span><span>${esc(SHORT(r.cname))}</span></p><span class="bar" style="margin: 10px 0 18px"><i style="width: ${((st.at + 1) / qs.length) * 100}%; background: #4361EE"></i></span><h2 style="font-size: 20px; line-height: 27px; white-space: normal; margin-bottom: 14px">${esc(q.question)}</h2>
<div role="radiogroup" aria-label="Answers" style="display: flex; flex-direction: column; gap: 9px">${q.options.map((o, j) => `<button type="button" class="op" role="radio" aria-checked="${st.picks[st.at] === j}" data-a="rv" data-v="${j}"${shown ? " disabled" : ""} style="${shown && j === q.correct ? "border-color: #0F7A60; background: #E3F5EE" : shown && j === st.picks[st.at] ? "border-color: #C42B2B; background: #FDECEC" : st.picks[st.at] === j ? "border-color: #4361EE; background: #EEF2FE" : ""}"><i>${"ABCDEF"[j]}</i>${esc(o)}</button>`).join("")}</div>
${shown && q.explanation ? `<p class="mu" style="margin-top: 12px">${esc(q.explanation)}</p>` : ""}<div class="act2">${shown ? `<button type="button" class="bt" data-a="rvNext">${st.at === qs.length - 1 ? "See my result" : "Next question"}</button>` : `<button type="button" class="bt" data-a="rvCheck"${st.picks[st.at] < 0 ? " disabled" : ""}>Check answer</button>`}</div></section>
<aside class="st1">${card("qn", "Questions", `<p class="mu">${st.picks.filter((p) => p >= 0).length} answered. You need ${need} to pass.</p>`)}${card("wicb", "When it comes back", `<div style="display: grid; grid-template-columns: repeat(${days.length}, 1fr); gap: 6px">${days.map((d, i) => `<span style="text-align: center; padding: 8px 0; border-radius: 9px; background: ${i === r.stage ? "#4361EE" : "#F1F3F8"}; color: ${i === r.stage ? "#FFFFFF" : "#191E33"}"><b class="bl">${d}</b><span style="font-size: 11.5px">${d === 1 ? "day" : "days"}</span></span>`).join("")}</div><p class="mu" style="margin-top: 10px">${r.stage + 1 < days.length ? `Pass it today and it comes back in ${plural(days[r.stage + 1], "day")}.` : "This is the last review of this module."}</p>`)}</aside></div>`;
  };
  draw();
  onAct(main, async (a, v) => {
    if (a === "rv") st.picks[st.at] = Number(v);
    else if (a === "rvCheck") st.checked = true;
    else if (a === "rvNext") {
      if (st.at < qs.length - 1) { st.at += 1; st.checked = false; }
      else {
        const score = st.picks.filter((p, i) => p === qs[i].correct).length;
        try { st.result = await api.old<{ passed: boolean; ep: number; message: string }>("/api/strategies/review", { method: "POST", body: { course: r.course, module: r.module, score, total: qs.length } }); }
        catch (e) { toast(errMsg(e)); return; }
      }
    } else return;
    draw();
  });
}

// ---------------------------------------------------------------- the focus timer
function timerPage(main: HTMLElement) {
  const T = { len: 25, brk: 5, mode: "focus" as "focus" | "break", block: 1, ends: 0, left: 25 * 60, running: false, subject: "", t: 0 };
  const subjects = H.me?.courses.slice(0, 30) || [];
  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const total = () => 60 * (T.mode === "focus" ? T.len : T.block > 4 ? 15 : T.brk);
  const draw = () => {
    const pct = 1 - T.left / total(), r = 96, circ = 2 * Math.PI * r;
    main.innerHTML = back("/strategies", "Strategies") + head("Focus timer", T.mode === "focus" ? `Block ${Math.min(T.block, 4)} of 4. Phone away, one task.` : "Break. Stand up, drink water, look out of the window.")
      + `<div class="gm"><section class="card" style="display: flex; flex-direction: column; align-items: center; gap: 16px; padding: 30px"><span style="position: relative; width: 220px; height: 220px"><svg width="220" height="220" viewBox="0 0 220 220" aria-hidden="true"><circle cx="110" cy="110" r="${r}" fill="none" stroke="#E6E9F0" stroke-width="14"></circle><circle cx="110" cy="110" r="${r}" fill="none" stroke="${T.mode === "focus" ? "#4361EE" : "#12A07C"}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${(circ * pct).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 110 110)"></circle></svg><b id="tmL" aria-live="off" style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 46px">${fmt(T.left)}</b></span>
<div style="display: flex; gap: 8px">${T.running ? `<button type="button" class="bt q" data-a="pause">Pause</button>` : `<button type="button" class="bt" data-a="start">${T.left < total() ? "Carry on" : T.mode === "focus" ? "Start focus" : "Start the break"}</button>`}<button type="button" class="bt q" data-a="reset">Start again</button></div></section>
<aside class="st1">${card("set", "Settings", `<label class="lab">What you'll study<select id="tmS"${T.running ? " disabled" : ""}><option value="">Anything</option>${subjects.map((c) => `<option value="${esc(c.id)}"${T.subject === c.id ? " selected" : ""}>${esc(SHORT(c.name))}</option>`).join("")}</select></label><label class="lab" style="margin-top: 12px">Focus block<select id="tmF"${T.running ? " disabled" : ""}>${[15, 25, 45].map((n) => `<option value="${n}"${n === T.len ? " selected" : ""}>${n} minutes</option>`).join("")}</select></label>`)}${card("ep", "Points", `<p class="mu">+2 EP for each block you finish, up to ${H.me?.focus.ep_blocks_left ?? 4} more today. After 4 blocks you get a 15-minute break.</p>`)}</aside></div>`;
  };
  const tick = async () => {
    T.left = Math.max(0, Math.round((T.ends - Date.now()) / 1000));
    const l = document.getElementById("tmL"); if (l) l.textContent = fmt(T.left);
    if (T.left > 0) return;
    clearInterval(T.t); T.running = false;
    if (T.mode === "focus") {
      try { const d = await api.old<{ ep: number }>("/api/strategies/focus", { method: "POST", body: { minutes: T.len, subject: T.subject } }); toast(d.ep ? `Block done! +${d.ep} EP` : "Block done!"); } catch { toast("Block done!"); }
      T.mode = "break"; T.block += 1;
    } else { T.mode = "focus"; if (T.block > 4) T.block = 1; toast("Break over. Ready for the next block?"); }
    T.left = total(); draw();
  };
  draw();
  main.addEventListener("change", (ev) => { const el = ev.target as HTMLSelectElement; if (el.id === "tmS") T.subject = el.value; if (el.id === "tmF") { T.len = Number(el.value); if (T.mode === "focus") T.left = total(); draw(); } });
  onAct(main, (a) => {
    if (a === "start") { T.ends = Date.now() + T.left * 1000; T.running = true; clearInterval(T.t); T.t = window.setInterval(() => void tick(), 500); }
    else if (a === "pause") { clearInterval(T.t); T.running = false; }
    else if (a === "reset") { clearInterval(T.t); T.running = false; T.mode = "focus"; T.left = total(); }
    draw();
  });
  window.addEventListener("beforeunload", (ev) => { if (T.running) ev.preventDefault(); });
}

function draw(main: HTMLElement) {
  const body = { me: forMe, all, tools, tips }[H.tab]();
  main.innerHTML = head("Strategies", "Learn how to study, then do it here with your own courses.") + tabs() + body;
}
export async function renderStrategiesWeb(root: HTMLElement, s: Shell) {
  H.s = s;
  const main = learnerFrame(root, s, "strategies", "strategies", "Strategies");
  const q = new URLSearchParams(location.search);
  try { await loadMe(); H.likes = await api.old<{ counts: Record<string, number>; liked: number[] }>("/api/strategies/likes").catch(() => H.likes); } catch (e) { failPage(main, "Strategies", e); return; }
  if (q.get("quiz")) return quizPage(main);
  if (q.get("review")) return reviewPage(main, q.get("review")!);
  if (q.get("timer")) return timerPage(main);
  const sid = Number(q.get("s") || 0);
  const t = (q.get("tab") || (location.hash === "#tools" ? "tools" : "")) as Tab; if (["me", "all", "tools", "tips"].includes(t)) H.tab = t;
  const redraw = () => (sid ? (main.innerHTML = byId(sid) ? one(byId(sid)!) : back("/strategies", "Strategies") + none2("search", "That strategy isn't here", "Pick one from All strategies.")) : draw(main));
  if (H.tab === "tips" && !sid) await loadTips().catch(() => undefined);
  redraw();
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  main.addEventListener("submit", async (ev) => {
    if ((ev.target as HTMLElement).id !== "tipF") return; ev.preventDefault();
    const text = (document.getElementById("tipT") as HTMLTextAreaElement).value.trim();
    if (text.length < 10) { toast("Write a little more (10 letters or more)."); return; }
    try { await api.old("/api/opinions", { method: "POST", body: { text, tag: (document.getElementById("tipG") as HTMLSelectElement).value, anonymous: (document.getElementById("tipA") as HTMLInputElement).checked } }); toast("Tip posted. Thank you!"); await loadTips(); redraw(); }
    catch (e) { toast(errMsg(e)); }
  });
  onAct(main, async (a, v) => {
    try {
      const n = Number(v);
      if (a === "tab") { H.tab = v as Tab; history.replaceState(null, "", H.tab === "me" ? "/strategies" : `/strategies?tab=${H.tab}`); if (H.tab === "tips") await loadTips(); }
      else if (a === "cat") H.cat = v;
      else if (a === "used") { await api.old("/api/strategies/used-today", { method: "POST", body: { sid: n } }); toast("Nice. Marked as used today."); await loadMe(); }
      else if (a === "use") { const on = !H.me?.using.some((u) => u.sid === n); await api.old("/api/strategies/use", { method: "POST", body: { sid: n, on } }); toast(on ? "Added to your strategies" : "Removed from your strategies"); await loadMe(); }
      else if (a === "likeS") { const was = H.likes.liked.includes(n); const d = await api.old<{ liked: boolean; likes: number }>(`/api/strategies/${n}/like`, { method: was ? "DELETE" : "POST" }); H.likes.liked = d.liked ? [...H.likes.liked, n] : H.likes.liked.filter((x) => x !== n); H.likes.counts[n] = d.likes; }
      else if (a === "mode") (H as unknown as { mode?: string }).mode = v;
      else if (a === "spin") {
        const d = await api.old<{ spin: Spin }>("/api/strategies/spin", { method: "POST", body: { mode: (H as unknown as { mode?: string }).mode || "any" } });
        H.me!.spin = d.spin;
        const c = d.spin.course ? await course(d.spin.course) : null;
        H.spinNames = spinTask(d.spin, d.spin.module != null && c ? modName(c, d.spin.module) : "");
      } else if (a === "spinDone") { const d = await api.old<{ surprise_ep: number }>("/api/strategies/used-today", { method: "POST", body: { sid: n } }); toast(d.surprise_ep ? `Done! +${d.surprise_ep} EP` : "Done!"); await loadMe(); }
      else if (a === "loadCards") {
        const pairs = Object.entries(H.me?.passed || {}).flatMap(([cid, ms]) => ms.map((m) => [cid, m] as const));
        const picks = shuffle(pairs).slice(0, 4);
        const got = await Promise.all(picks.map(async ([cid, m]) => { const c = await course(cid); return (c?.modules?.[m]?.mcQuestions ?? []).filter((x) => x && x.question && typeof x.correct === "number").map((x) => ({ ...x, from: `${cn(cid)}, ${modName(c, m)}` })); }));
        FL.qs = shuffle(got.flat()).slice(0, 20); FL.at = 0; FL.flip = false;
        if (!FL.qs.length) toast("Pass a module test first, then your cards appear here.");
      } else if (a === "flip") FL.flip = !FL.flip;
      else if (a === "nextCard") { FL.at = (FL.at + 1) % Math.max(1, FL.qs.length); FL.flip = false; }
      else if (a === "explain") {
        const text = (document.getElementById("exText") as HTMLTextAreaElement).value.trim(); if (text.length < 10) { toast("Write your explanation first."); return; }
        const sel = document.getElementById("exTopic") as HTMLSelectElement; const topic = sel.selectedOptions[0]?.textContent || "a topic";
        await api.old("/api/notes", { method: "POST", body: { title: `Explain: ${topic}`, body: text, context_key: "strategies", context_label: "Strategies · Explain it", context_url: "/strategies?tab=tools" } });
        await api.old("/api/strategies/used-today", { method: "POST", body: { sid: 6 } }).catch(() => undefined);
        toast("Saved to your notes"); (document.getElementById("exText") as HTMLTextAreaElement).value = ""; return;
      } else if (a === "tag") { TP.tag = v; await loadTips(); }
      else if (a === "sort") { TP.sort = v; await loadTips(); }
      else if (a === "moreTips") await loadTips(true);
      else if (a === "likeTip") { const t = TP.feed!.opinions.find((x) => x.id === n)!; const d = await api.old<{ liked: boolean; likes: number }>(`/api/opinions/${n}/like`, { method: t.liked_by_current_user ? "DELETE" : "POST" }); t.liked_by_current_user = d.liked; t.likes = d.likes; }
      else if (a === "delTip") { if (TP.tap !== `d${n}`) { TP.tap = `d${n}`; redraw(); return; } await api.old(`/api/opinions/${n}`, { method: "DELETE" }); TP.tap = ""; toast("Tip deleted"); await loadTips(); }
      else if (a === "reportTip") { if (TP.tap !== `r${n}`) { TP.tap = `r${n}`; redraw(); return; } await api.old(`/api/opinions/${n}/report`, { method: "POST", body: {} }); TP.tap = ""; toast("Reported. Eschool will look at it."); await loadTips(); }
      else return;
      redraw();
    } catch (e) { toast(errMsg(e)); }
  });
}
