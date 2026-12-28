// Course activities from the learner design (Web-Activities, Web-Lucky-dip, Web-Brain-dump, Web-Pitch, Web-Muddiest,
// Web-Charades, Web-Think-pair): short games made from the learner's own courses. Same rules and saved data as the
// app and the old Courses page: results kept as activity.<name>.<email>, EP from /api/ep/activity (once a day each).
//   /courses?tab=activities          the list      ?game=lucky|braindump|pitch|muddy|charades|tps
import { getCourses, stateFrom } from "@/lib/courses";

import { api, type Shell } from "./api";
import { learnerFrame, toast } from "./lframe";
import { IC, back, card, errMsg, failPage, head, none2, onAct, plural } from "./licons";
import { esc } from "./ui";

type Id = "lucky" | "braindump" | "pitch" | "muddy" | "charades" | "tps";
type Q = { question: string; options: string[]; correct: number; explanation?: string; course: string; module?: number };
type Topic = { title: string; course: string; module: number };
type Log = { a: Id; t: string; at: string };
type Muddy = { id: string; c: string; m: number; mn: string; text: string; at: string; done: boolean; doneAt?: string };
type Friend = { id: number; name: string };

const GAMES: { id: Id; title: string; icon: string; who: "solo" | "friends" | "both"; sub: string }[] = [
  { id: "lucky", title: "Lucky Dip", icon: "sparkle", who: "solo", sub: "Surprise question, 20 seconds" },
  { id: "braindump", title: "Brain Dump", icon: "edit", who: "solo", sub: "Write all you know in 3 minutes" },
  { id: "pitch", title: "2-Minute Pitch", icon: "chat", who: "both", sub: "Sell a topic in 80 words" },
  { id: "muddy", title: "Muddiest Point", icon: "help", who: "solo", sub: "Write what confuses you most" },
  { id: "charades", title: "Learning Charades", icon: "users", who: "friends", sub: "Two teams, one phone" },
  { id: "tps", title: "Think-Pair-Share", icon: "chat", who: "friends", sub: "Think, share, then answer together" },
];
const A = { s: null as unknown as Shell, items: {} as Record<string, string | null>, courses: [] as { id: string; name: string }[], course: "", who: "all", timer: 0 };
const key = (n: string) => `activity.${n}.${A.s.email}`;
const get = <T,>(n: string, d: T): T => { try { const v = JSON.parse(A.items[key(n)] ?? "null"); return v == null ? d : v; } catch { return d; } };
async function set(n: string, v: unknown) { const t = JSON.stringify(v); A.items[key(n)] = t; await api.old("/api/storage", { method: "POST", body: { user: A.s.user_id, items: { [key(n)]: t } } }); }
async function logResult(a: Id, text: string) {
  const log = get<Log[]>("log", []);
  await set("log", [{ a, t: text, at: new Date().toISOString() }, ...(Array.isArray(log) ? log : [])].slice(0, 40)).catch(() => undefined);
  try { const d = await api.old<{ ep?: number }>("/api/ep/activity", { method: "POST", body: { activity: a } }); return Number(d?.ep) || 0; } catch { return 0; }
}
const clean = (t: unknown) => String(t ?? "").replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "").replace(/^\s*(topic\s*)?[\d.]+\s*[:.)-]?\s*/i, "").replace(/\s+/g, " ").trim();
const shuffle = <T,>(a: T[]) => { const o = a.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
const words = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);
const cname = (id: string) => (A.courses.find((c) => c.id === id)?.name || id).replace(/^Grade \d+\s*/, "").replace(/\s*\(.*\)$/, "");
const content = (q = 60, t = 80) => api.old<{ questions: Q[]; topics: Topic[] }>(`/api/v1/courses/activities/content?course=${encodeURIComponent(A.course)}&questions=${q}&topics=${t}`);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;
const done = (ep: number, what: string) => toast(ep ? `${what} +${ep} EP` : what);
const coursePick = () => `<label class="lab" style="max-width: 320px">Course<select id="acC">${A.courses.map((c) => `<option value="${esc(c.id)}"${c.id === A.course ? " selected" : ""}>${esc(cname(c.id))}</option>`).join("")}</select></label>`;
const gameHead = (g: (typeof GAMES)[number], sub: string) => back("/courses?tab=activities", "Activities") + head(g.title, sub);
const stop = () => { clearInterval(A.timer); A.timer = 0; };

function list(main: HTMLElement) {
  const log = get<Log[]>("log", []);
  const muddy = get<Muddy[]>("muddy", []).filter((m) => !m.done);
  const show = GAMES.filter((g) => A.who === "all" || g.who === A.who || g.who === "both");
  main.innerHTML = head("Courses", "Short games made from your own courses. Each one gives +2 EP a day.", `<div class="chs">${[["all", "All"], ["solo", "On your own"], ["friends", "With friends"]].map(([k, l]) => `<button type="button" class="ch" aria-pressed="${A.who === k}" data-a="who" data-v="${k}">${l}</button>`).join("")}</div>`)
    + `<div class="tbs" role="group" aria-label="Sections"><a class="tb" href="/courses">Browse</a><a class="tb" href="/courses?tab=mine">My learning</a><a class="tb" href="/courses?tab=quizzes">Quizzes</a><a class="tb" aria-current="page" href="/courses?tab=activities">Activities</a></div>`
    + `<div class="g3p" style="margin-bottom: 16px">${show.map((g) => `<a class="card" href="/courses?game=${g.id}" style="display: flex; align-items: center; gap: 14px; color: inherit; text-decoration: none"><i class="tile" style="width: 44px; height: 44px; background: #EEF1FE; color: #4361EE">${IC(g.icon, 20)}</i><span class="gr"><b class="bl">${g.title}</b><span class="mu">${g.sub}</span></span>${IC("back", 16).replace("display: block", "display: block; transform: rotate(180deg); color: #8A91A6")}</a>`).join("")}</div>`
    + `<div class="g2" style="gap: 16px">${card("ra", "Your recent activities", log.length ? `<ul class="rl">${log.slice(0, 5).map((l) => { const g = GAMES.find((x) => x.id === l.a); return `<li><i class="tile" style="width: 36px; height: 36px; background: #EEF1FE; color: #4361EE">${IC(g?.icon || "sparkle", 17)}</i><span class="gr"><b>${esc(g?.title || l.a)}</b><span class="mu bl">${new Date(l.at).toLocaleDateString("en-GB", { weekday: "long" })}, ${esc(l.t)}</span></span><a class="tx" href="/courses?game=${l.a}">Play again</a></li>`; }).join("")}</ul>` : `<p class="mu">Play one and it shows here.</p>`)}
${card("mps", "Muddy points to sort", muddy.length ? `<ul class="rl">${muddy.slice(0, 5).map((m) => `<li><span class="gr"><b>${esc(m.text)}</b><span class="mu bl">${esc(cname(m.c))}${m.mn ? `, ${esc(m.mn)}` : ""}</span></span><a class="pill" href="/courses?game=muddy">Open</a></li>`).join("")}</ul>` : `<p class="mu">Nothing confusing written down yet.</p>`)}</div>`;
}

// ---- Lucky Dip: 5 surprise questions, 20 seconds each; faster answers score more
async function lucky(main: HTMLElement, g: (typeof GAMES)[number]) {
  let qs: Q[] = [], at = 0, score = 0, left = 20, picked = -1;
  const start = async () => { qs = shuffle((await content(60, 0)).questions).slice(0, 5); at = 0; score = 0; next(); };
  const next = () => { picked = -1; left = 20; stop(); draw(); A.timer = window.setInterval(() => { left -= 1; if (left <= 0) { stop(); picked = -2; } draw(); }, 1000); };
  const draw = () => {
    if (!qs.length) { main.innerHTML = gameHead(g, "Pull a surprise question. Answer before the timer runs out.") + `<section class="card">${coursePick()}<div class="act2"><button type="button" class="bt" data-a="go">Start</button></div></section>`; return; }
    if (at >= qs.length) { main.innerHTML = gameHead(g, "Done!") + none2("sparkle", `You scored ${score}`, `${qs.length} questions from ${esc(cname(A.course))}.`, `<button type="button" class="bt" data-a="go">Play again</button>`); return; }
    const q = qs[at], shown = picked !== -1;
    main.innerHTML = gameHead(g, `Question ${at + 1} of ${qs.length}. Score ${score}.`) + `<div class="gm"><section class="card"><p class="hb"><span class="mu">${esc(cname(q.course))}</span><b style="font-size: 20px; color: ${left <= 5 ? "#A82424" : "#191E33"}" aria-live="polite">${left}s</b></p><span class="bar" style="margin: 8px 0 16px"><i style="width: ${(left / 20) * 100}%; background: #4361EE"></i></span>
<h2 style="font-size: 20px; line-height: 27px; white-space: normal; margin-bottom: 14px">${esc(q.question)}</h2><div style="display: flex; flex-direction: column; gap: 9px">${q.options.map((o, j) => `<button type="button" class="op" data-a="pick" data-v="${j}"${shown ? " disabled" : ""} style="${shown && j === q.correct ? "border-color: #0F7A60; background: #E3F5EE" : shown && j === picked ? "border-color: #C42B2B; background: #FDECEC" : ""}"><i>${"ABCD"[j]}</i>${esc(o)}</button>`).join("")}</div>
${shown ? `<p style="margin-top: 12px; font-weight: 600; color: ${picked === q.correct ? "#0F7A60" : "#A82424"}">${picked === q.correct ? "Right!" : picked === -2 ? "Time's up." : "Not quite."}</p><div class="act2"><button type="button" class="bt" data-a="next">${at === qs.length - 1 ? "See my score" : "Next question"}</button></div>` : ""}</section><aside class="st1">${card("hw", "How it works", `<p class="mu">Answer fast: a right answer scores 10 plus the seconds left.</p>`)}</aside></div>`;
  };
  draw();
  onAct(main, async (a, v) => {
    try {
      if (a === "go") await start();
      else if (a === "pick" && picked === -1) { stop(); picked = Number(v); if (picked === qs[at].correct) score += 10 + left; draw(); }
      else if (a === "next") { at += 1; if (at >= qs.length) { stop(); draw(); done(await logResult("lucky", `best score ${score}`), `Score ${score}.`); } else next(); }
    } catch (e) { toast(errMsg(e)); }
  });
}

// ---- Brain Dump: 3 minutes to write all you remember about a module, then check the key points
async function braindump(main: HTMLElement, g: (typeof GAMES)[number]) {
  let topic: Topic | null = null, text = "", left = 180, points: { t: string }[] | null = null;
  const draw = () => {
    if (!topic) { main.innerHTML = gameHead(g, "Write everything you remember about one topic in 3 minutes.") + `<section class="card">${coursePick()}<div class="act2"><button type="button" class="bt" data-a="go">Pick a topic</button></div></section>`; return; }
    main.innerHTML = gameHead(g, `${esc(clean(topic.title))}, ${esc(cname(topic.course))}`) + `<div class="gm"><section class="card"><p class="hb"><b>Write all you know</b><b style="font-size: 20px" aria-live="polite">${clock(left)}</b></p><textarea class="tin" id="bdT" aria-label="Everything you remember" style="height: 220px; padding: 12px; margin-top: 10px"${points ? " readonly" : ""}>${esc(text)}</textarea>
<div class="act2">${points ? `<button type="button" class="bt q" data-a="go">Another topic</button>` : `<button type="button" class="bt" data-a="check">I'm done, check it</button>`}</div></section>
<aside class="st1">${points ? card("kp", "Key points to check", `<ul class="rl">${points.map((p) => { const hit = clean(p.t).toLowerCase().split(/\s+/).filter((w) => w.length > 4).some((w) => text.toLowerCase().includes(w)); return `<li><i style="width: 20px; height: 20px; border-radius: 50%; flex: none; background: ${hit ? "#12A07C" : "#E6E9F0"}; color: #FFFFFF; display: flex; align-items: center; justify-content: center">${hit ? IC("check", 12) : ""}</i><span class="gr">${esc(clean(p.t))}</span></li>`; }).join("")}</ul>`) : card("hw", "How it works", `<p class="mu">Don't look anything up. What you leave out is what to study next.</p>`)}</aside></div>`;
  };
  const check = async () => {
    stop(); text = (document.getElementById("bdT") as HTMLTextAreaElement | null)?.value || text;
    const d = await api.old<{ points: { t: string; sub: string }[] }>(`/api/v1/courses/${encodeURIComponent(topic!.course)}/modules/${topic!.module}/points`).catch(() => ({ points: [] }));
    points = (d.points || []).filter((p) => clean(p.t) && !/^\d+$/.test(clean(p.t)) && !/key words|reminder|competency/i.test(p.t)).slice(0, 12);
    const hits = points.filter((p) => clean(p.t).toLowerCase().split(/\s+/).filter((w) => w.length > 4).some((w) => text.toLowerCase().includes(w))).length;
    draw(); done(await logResult("braindump", `${clean(topic!.title)}: ${hits} of ${points.length} ideas`), `${hits} of ${points.length} key ideas.`);
  };
  draw();
  main.addEventListener("input", (ev) => { if ((ev.target as HTMLElement).id === "bdT") text = (ev.target as HTMLTextAreaElement).value; });
  onAct(main, async (a) => {
    try {
      if (a === "go") {
        const t = (await content(0, 80)).topics; topic = shuffle(t)[0] || null; text = ""; points = null; left = 180; stop();
        if (!topic) { toast("No topics in this course yet."); return; }
        draw(); A.timer = window.setInterval(() => { left -= 1; if (left <= 0) void check(); else { const c = main.querySelector('b[aria-live]'); if (c) c.textContent = clock(left); } }, 1000);
      } else if (a === "check") await check();
    } catch (e) { toast(errMsg(e)); }
  });
}

// ---- Friends picker, shared by Pitch and Think-Pair-Share
let FRIENDS: Friend[] | null = null;
const friends = async () => (FRIENDS ??= ((await api.old<{ friends?: Friend[] }>("/api/friends").catch(() => ({ friends: [] }))).friends ?? []));
const friendSelect = (fr: Friend[]) => fr.length ? `<label class="lab" style="max-width: 320px; margin-top: 14px">Send to a friend<select id="acF"><option value="">Choose a friend</option>${fr.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join("")}</select></label>` : `<p class="mu" style="margin-top: 14px">Add friends to send it to them. <a class="tx" href="/messages?tab=friends">Find friends</a></p>`;
async function sendFriend(text: string) {
  const id = Number((document.getElementById("acF") as HTMLSelectElement | null)?.value || 0);
  if (!id) { toast("Choose a friend first."); return false; }
  await api.old("/messages/send", { method: "POST", body: { receiver_id: id, text } });
  toast(`Sent to ${FRIENDS?.find((f) => f.id === id)?.name || "your friend"}`); return true;
}

// ---- 2-Minute Pitch: sell a topic in 80 words, keep it, send it to a friend
async function pitch(main: HTMLElement, g: (typeof GAMES)[number]) {
  let topic: Topic | null = null; const fr = await friends();
  const draw = (text = "") => {
    const pitches = get<{ c: string; topic: string; text: string; words: number; at: string }[]>("pitches", []);
    main.innerHTML = gameHead(g, "Explain a topic as if selling it to someone who knows nothing about it.") + `<div class="gm"><section class="card">${topic ? `<p class="mu">Your topic</p><b class="bl" style="font-size: 18px; margin: 2px 0 12px">${esc(clean(topic.title))}</b>` : coursePick()}
${topic ? `<textarea class="tin" id="ptT" aria-label="Your pitch" maxlength="800" style="height: 160px; padding: 12px">${esc(text)}</textarea><p class="mu" id="ptW" style="margin-top: 6px">${words(text)} of 80 words</p>${friendSelect(fr)}<div class="act2"><button type="button" class="bt" data-a="save">Save my pitch</button>${fr.length ? `<button type="button" class="bt q" data-a="send">Save and send</button>` : ""}<button type="button" class="tx" data-a="go">Another topic</button></div>` : `<div class="act2"><button type="button" class="bt" data-a="go">Pick a topic</button></div>`}</section>
<aside class="st1">${card("yp", "Your pitches", pitches.length ? `<ul class="rl">${pitches.slice(0, 5).map((p) => `<li><span class="gr"><b>${esc(p.topic)}</b><span class="mu bl">${p.words} words, ${new Date(p.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span></span></li>`).join("")}</ul>` : `<p class="mu">Saved pitches show here.</p>`)}</aside></div>`;
  };
  draw();
  main.addEventListener("input", (ev) => { const t = ev.target as HTMLTextAreaElement; if (t.id === "ptT") { const w = document.getElementById("ptW"); if (w) w.textContent = `${words(t.value)} of 80 words`; } });
  onAct(main, async (a) => {
    try {
      if (a === "go") { topic = shuffle((await content(0, 80)).topics)[0] || null; if (!topic) toast("No topics in this course yet."); draw(); return; }
      const text = (document.getElementById("ptT") as HTMLTextAreaElement | null)?.value.trim() || "";
      if ((a === "save" || a === "send") && topic) {
        if (words(text) < 10) { toast("Write at least 10 words."); return; }
        if (a === "send" && !(await sendFriend(`My 2-minute pitch on “${clean(topic.title)}”: ${text}`))) return;
        await set("pitches", [{ c: topic.course, topic: clean(topic.title), text, words: words(text), at: new Date().toISOString() }, ...get<unknown[]>("pitches", [])].slice(0, 30));
        done(await logResult("pitch", `${clean(topic.title)}, ${words(text)} words`), "Pitch saved."); draw();
      }
    } catch (e) { toast(errMsg(e)); }
  });
}

// ---- Muddiest Point: write the one thing that confuses you; mark it sorted later
async function muddy(main: HTMLElement, g: (typeof GAMES)[number]) {
  let topics: Topic[] = [];
  const draw = () => {
    const list = get<Muddy[]>("muddy", []);
    main.innerHTML = gameHead(g, "Write down the one thing that confuses you most. It becomes your next study target.") + `<div class="gm"><section class="card">${coursePick()}
<label class="lab" style="margin-top: 14px">Which part<select id="mdM"><option value="-1">Any part of the course</option>${topics.map((t, i) => `<option value="${i}">${esc(clean(t.title))}</option>`).join("")}</select></label>
<label class="lab" style="margin-top: 14px">What confuses you?<textarea id="mdT" maxlength="400" placeholder="When do I flip the sign?"></textarea></label><div class="act2"><button type="button" class="bt" data-a="save">Save it</button></div></section>
<aside class="st1">${card("ms", "Muddy points to sort", list.filter((m) => !m.done).length ? `<ul class="rl">${list.filter((m) => !m.done).map((m) => `<li><span class="gr"><b>${esc(m.text)}</b><span class="mu bl">${esc(cname(m.c))}${m.mn ? `, ${esc(m.mn)}` : ""}</span></span><button type="button" class="pill" data-a="sorted" data-v="${esc(m.id)}">Sorted</button></li>`).join("")}</ul>` : `<p class="mu">Nothing to sort. Well done!</p>`)}
${list.some((m) => m.done) ? card("sd", "Sorted", `<ul class="rl">${list.filter((m) => m.done).slice(0, 5).map((m) => `<li><span class="gr mu">${esc(m.text)}</span></li>`).join("")}</ul>`) : ""}</aside></div>`;
  };
  const loadTopics = async () => { topics = ((await content(0, 150).catch(() => ({ topics: [] as Topic[] }))).topics || []).sort((a, b) => a.module - b.module).filter((t, i, arr) => arr.findIndex((x) => x.module === t.module) === i); };
  await loadTopics(); draw();
  main.addEventListener("change", async (ev) => { if ((ev.target as HTMLElement).id === "acC") { A.course = (ev.target as HTMLSelectElement).value; await loadTopics(); draw(); } });
  onAct(main, async (a, v) => {
    try {
      if (a === "save") {
        const text = (document.getElementById("mdT") as HTMLTextAreaElement).value.trim(); if (!text) { toast("Write what confuses you first."); return; }
        const t = topics[Number((document.getElementById("mdM") as HTMLSelectElement).value)];
        await set("muddy", [{ id: String(Date.now()), c: A.course, m: t?.module ?? -1, mn: t ? clean(t.title) : "", text, at: new Date().toISOString(), done: false }, ...get<Muddy[]>("muddy", [])].slice(0, 60));
        done(await logResult("muddy", text.slice(0, 60)), "Saved. Study it next."); draw();
      } else if (a === "sorted") { await set("muddy", get<Muddy[]>("muddy", []).map((m) => (m.id === v ? { ...m, done: true, doneAt: new Date().toISOString() } : m))); toast("Marked as sorted"); draw(); }
    } catch (e) { toast(errMsg(e)); }
  });
}

// ---- Learning Charades: two teams, one screen; act out a topic, the team guesses
async function charades(main: HTMLElement, g: (typeof GAMES)[number]) {
  const setup = get<{ a: string; b: string; secs: number; rounds: number; c: string }>("charades", { a: "Team A", b: "Team B", secs: 60, rounds: 3, c: A.course });
  let pool: Topic[] = [], turn = 0, sc = [0, 0], left = 0, cur: Topic | null = null, playing = false;
  const total = () => setup.rounds * 2;
  const draw = () => {
    if (!playing) {
      main.innerHTML = gameHead(g, "Act out a topic without speaking while your team guesses.") + `<section class="card">${coursePick()}<div class="g2" style="gap: 14px; margin-top: 14px"><label class="lab">Team 1<input id="chA" value="${esc(setup.a)}" maxlength="20"></label><label class="lab">Team 2<input id="chB" value="${esc(setup.b)}" maxlength="20"></label></div>
<div class="g2" style="gap: 14px; margin-top: 14px"><label class="lab">Seconds a turn<select id="chS">${[30, 60, 90].map((n) => `<option${n === setup.secs ? " selected" : ""}>${n}</option>`).join("")}</select></label><label class="lab">Rounds<select id="chR">${[2, 3, 5].map((n) => `<option${n === setup.rounds ? " selected" : ""}>${n}</option>`).join("")}</select></label></div><div class="act2"><button type="button" class="bt" data-a="play">Start the game</button></div></section>`; return;
    }
    if (turn >= total()) { const w = sc[0] === sc[1] ? "It's a draw!" : `${sc[0] > sc[1] ? setup.a : setup.b} wins!`; main.innerHTML = gameHead(g, "Game over") + none2("users", w, `${esc(setup.a)} ${sc[0]}, ${esc(setup.b)} ${sc[1]}.`, `<button type="button" class="bt" data-a="again">Play again</button>`); return; }
    const team = turn % 2 ? setup.b : setup.a;
    main.innerHTML = gameHead(g, `Round ${Math.floor(turn / 2) + 1} of ${setup.rounds}. ${esc(setup.a)} ${sc[0]}, ${esc(setup.b)} ${sc[1]}.`) + `<section class="card" style="text-align: center; padding: 30px"><p class="mu">${esc(team)}, your actor reads this</p>${cur ? `<b class="bl" style="font-size: 26px; line-height: 34px; margin: 10px 0">${esc(clean(cur.title))}</b><p class="big2" aria-live="polite">${left}s</p><div class="act2" style="justify-content: center"><button type="button" class="bt" data-a="got">They got it</button><button type="button" class="bt q" data-a="skip">Pass</button></div>` : `<div class="act2" style="justify-content: center"><button type="button" class="bt" data-a="turn">Show the topic and start</button></div>`}</section>`;
  };
  const endTurn = (got: boolean) => { stop(); if (got) sc[turn % 2] += 1; turn += 1; cur = null; draw(); if (turn >= total()) void logResult("charades", `${setup.a} ${sc[0]}, ${setup.b} ${sc[1]}`).then((ep) => done(ep, "Game over.")); };
  draw();
  onAct(main, async (a) => {
    try {
      if (a === "play") {
        setup.a = (document.getElementById("chA") as HTMLInputElement).value.trim() || "Team A"; setup.b = (document.getElementById("chB") as HTMLInputElement).value.trim() || "Team B";
        setup.secs = Number((document.getElementById("chS") as HTMLSelectElement).value); setup.rounds = Number((document.getElementById("chR") as HTMLSelectElement).value); setup.c = A.course;
        await set("charades", setup).catch(() => undefined);
        pool = shuffle((await content(0, 120)).topics); if (!pool.length) { toast("No topics in this course yet."); return; }
        turn = 0; sc = [0, 0]; playing = true; draw();
      } else if (a === "turn") { cur = pool[turn % pool.length]; left = setup.secs; draw(); A.timer = window.setInterval(() => { left -= 1; if (left <= 0) endTurn(false); else { const c = main.querySelector('[aria-live]'); if (c) c.textContent = `${left}s`; } }, 1000); }
      else if (a === "got") endTurn(true);
      else if (a === "skip") endTurn(false);
      else if (a === "again") { playing = false; draw(); }
    } catch (e) { toast(errMsg(e)); }
  });
}

// ---- Think-Pair-Share: think alone, send your idea to a friend, then write the best answer together
async function tps(main: HTMLElement, g: (typeof GAMES)[number]) {
  let q: Q | null = null, step = 0, mine = ""; const fr = await friends();
  const draw = () => {
    const steps = ["Think", "Pair", "Share"];
    const bar = `<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 16px">${steps.map((s, i) => `<span><i style="display: block; height: 4px; border-radius: 2px; background: ${i <= step ? "#4361EE" : "#E6E9F0"}"></i><b class="bl" style="margin-top: 6px; font-size: 13px; color: ${i <= step ? "#191E33" : "#8A91A6"}">${i + 1}. ${s}</b></span>`).join("")}</div>`;
    if (!q) { main.innerHTML = gameHead(g, "Think about a question alone, share your idea with a friend, then answer together.") + `<section class="card">${coursePick()}<div class="act2"><button type="button" class="bt" data-a="go">Get a question</button></div></section>`; return; }
    const body = step === 0 ? `<label class="lab">Your idea, on your own<textarea id="tpT" maxlength="600" placeholder="I think…">${esc(mine)}</textarea></label><div class="act2"><button type="button" class="bt" data-a="think">Next: pair</button></div>`
      : step === 1 ? `<p class="mu">Your idea: “${esc(mine)}”</p>${friendSelect(fr)}<div class="act2">${fr.length ? `<button type="button" class="bt" data-a="pair">Send it</button>` : ""}<button type="button" class="bt q" data-a="skipPair">Skip</button></div>`
        : `<label class="lab">Your best answer together<textarea id="tpS" maxlength="600"></textarea></label><p class="mu" style="margin-top: 8px">The answer: <b style="color: #191E33">${esc(q.options[q.correct])}</b>${q.explanation ? `. ${esc(q.explanation)}` : ""}</p><div class="act2"><button type="button" class="bt" data-a="share">Finish</button><button type="button" class="tx" data-a="go">Another question</button></div>`;
    main.innerHTML = gameHead(g, esc(cname(q.course))) + `<div class="gm"><section class="card">${bar}<h2 style="font-size: 19px; line-height: 26px; white-space: normal; margin-bottom: 14px">${esc(q.question)}</h2>${body}</section><aside class="st1">${card("ch", "The choices", `<ul class="rl">${q.options.map((o, j) => `<li><b style="width: 20px">${"ABCD"[j]}</b><span class="gr">${esc(o)}</span></li>`).join("")}</ul>`)}</aside></div>`;
  };
  draw();
  onAct(main, async (a) => {
    try {
      if (a === "go") { q = shuffle((await content(60, 0)).questions)[0] || null; step = 0; mine = ""; if (!q) toast("No questions in this course yet."); draw(); }
      else if (a === "think") { mine = (document.getElementById("tpT") as HTMLTextAreaElement).value.trim(); if (!mine) { toast("Write your idea first."); return; } step = 1; draw(); }
      else if (a === "pair") { if (await sendFriend(`Think-Pair-Share: “${q!.question}” My idea: ${mine}`)) { step = 2; draw(); } }
      else if (a === "skipPair") { step = 2; draw(); }
      else if (a === "share") { done(await logResult("tps", q!.question.slice(0, 60)), "Well done."); q = null; draw(); }
    } catch (e) { toast(errMsg(e)); }
  });
}

export async function renderActivitiesWeb(root: HTMLElement, s: Shell) {
  A.s = s;
  const main = learnerFrame(root, s, "courses", "courses", "Courses");
  try {
    const [store, cat] = await Promise.all([api.old<{ items: Record<string, string | null> }>("/api/storage").catch(() => ({ items: {} })), getCourses(api)]);
    A.items = store.items || {};
    const st = stateFrom(A.items, s.email, s.user_id, cat.courses);
    const enrolled = st.enrollments.map((e) => e.courseId);
    A.courses = cat.courses.filter((c) => enrolled.includes(c.id)).map((c) => ({ id: c.id, name: c.name }));
    if (!A.courses.length) A.courses = cat.courses.slice(0, 12).map((c) => ({ id: c.id, name: c.name }));
  } catch (e) { failPage(main, "Activities", e); return; }
  A.course = A.courses[0]?.id || "";
  main.addEventListener("change", (ev) => { if ((ev.target as HTMLElement).id === "acC") A.course = (ev.target as HTMLSelectElement).value; });
  const id = new URLSearchParams(location.search).get("game") as Id | null;
  const g = GAMES.find((x) => x.id === id);
  if (!g) { list(main); onAct(main, (a, v) => { if (a === "who") { A.who = v; list(main); } }); return; }
  if (!A.courses.length) { main.innerHTML = back("/courses?tab=activities", "Activities") + none2("sparkle", "Start a course first", "The games are made from your own courses.", `<a class="bt" href="/courses">Browse courses</a>`); return; }
  await ({ lucky, braindump, pitch, muddy, charades, tps } as Record<Id, typeof lucky>)[g.id](main, g);
  void plural;
}
