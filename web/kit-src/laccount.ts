// Profile, Settings, Help, Notifications and Search from the learner design (Web-Profile*, Web-Friend-profile,
// Web-Settings*, Web-Change-password, Web-Deactivate, Web-Help, Web-Contact, Web-Tickets, Web-Notifications*,
// Web-Search). Same data and rules as the app: /api/users/<id>/learner-profile, /api/profile/details, /api/privacy,
// /api/student/parent-access, /api/notification-prefs, /api/account/*, /api/complaints, /api/notifications.
// A child is always told when a parent changes what they can see; only the child can say yes to a link.
import { faq, CATEGORIES, PRIORITIES, statusOf, type Ticket } from "@/lib/support";
import { getCourses } from "@/lib/courses";

import { api, type Shell } from "./api";
import { learnerFrame, toast } from "./lframe";
import { IC, avatar, back, card, errMsg, failPage, head, none2, onAct, plural } from "./licons";
import { esc } from "./ui";

const fa = (icon: string, px = 16) => `<i class="fas ${esc(icon || "fa-bell")}" aria-hidden="true" style="font-size: ${px}px; width: ${px + 4}px; text-align: center"></i>`;
const ago = (iso: string) => { const s = (Date.now() - new Date(iso).getTime()) / 1000; if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} h ago`; if (s < 2 * 86400) return "Yesterday"; return new Date(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" }); };
const formObj = (f: HTMLFormElement) => { const o: Record<string, string> = {}; new FormData(f).forEach((v, k) => { o[k] = String(v); }); return o; };
const sw = (label: string, on: boolean, a: string, v = "") => `<button type="button" role="switch" class="togl" aria-label="${esc(label)}" aria-checked="${on}" data-a="${a}" data-v="${esc(v)}"></button>`;

// ================================================================ Profile (yours or a learner's)
type LP = { achievements: { title: string; icon: string; color: string; unlocked: boolean; tier_label: string; description: string }[]; stats: { ep: number; level: number; level_progress: number; ep_to_next: number; ep_month: number; ep_week: number; courses: { id: string; name: string; progress: number }[]; modules_completed: number; avg_score: number; score_grade: string; active_days: number; best_module_streak: number; best_quiz_streak: number; courses_enrolled: number; courses_completed: number }; rank: number | null; ranked_total: number; top_percent: number | null; unlocked_count: number; hidden: string[]; is_learner: boolean; has_data: boolean };
type Rel = { state: string; following: boolean; friends_count: number; request_id: number | null; target_role: string };
const HIDDEN = (what: string) => `<p class="mu" style="display: flex; gap: 8px; align-items: center">${IC("lock", 15)}<b style="color: #191E33">Hidden</b> ${esc(what)} isn't shared.</p>`;
export async function renderProfileWeb(root: HTMLElement, s: Shell) {
  const m = /^\/profile\/(\d+)/.exec(location.pathname);
  const uid = m ? Number(m[1]) : Number(s.user_id);
  const mine = uid === Number(s.user_id);
  const main = learnerFrame(root, s, mine ? "" : "friends", "profile", "Profile");
  let p: LP, rel: Rel | null = null, details: Record<string, string> | null = null, career: { career?: { name: string } | null } | null = null, friends: { friends: unknown[] } | null = null;
  try {
    [p, rel, details, career, friends] = await Promise.all([
      api.old<LP>(`/api/users/${uid}/learner-profile`),
      mine ? Promise.resolve(null) : api.old<{ relationship: Rel }>(`/api/users/${uid}/relationship`).then((r) => r.relationship).catch(() => null),
      mine ? api.old<{ details: Record<string, string> }>("/api/profile/details").then((d) => d.details).catch(() => null) : Promise.resolve(null),
      api.old<{ career?: { name: string } | null }>(mine ? "/api/career/me" : `/api/career/profile/${uid}`).catch(() => null),
      api.old<{ friends: unknown[] }>(`/api/friends?user_id=${uid}`).catch(() => null),
    ]);
  } catch (e) { main.innerHTML = back("/messages?tab=friends", "Friends") + none2("lock", "This profile is private", errMsg(e, "They chose not to share it.")); return; }
  const who = await api.old<{ name?: string; avatar_url?: string | null }>(`/messages/user/${uid}`).then((d) => (d as unknown as { user: { name: string; avatar_url: string | null } }).user).catch(() => null);
  const name = mine ? `${s.firstname || ""} ${s.lastname || ""}`.trim() : who?.name || "Learner";
  const st = { ep: 0, level: 1, level_progress: 0, ep_to_next: 100, ep_month: 0, ep_week: 0, courses: [], modules_completed: 0, avg_score: 0, score_grade: "", active_days: 0, best_module_streak: 0, best_quiz_streak: 0, courses_enrolled: 0, courses_completed: 0, ...((p.stats || {}) as Partial<LP["stats"]>) } as LP["stats"];
  p.hidden = p.hidden || []; p.achievements = p.achievements || [];
  const tabs = ["Progress", "Career", "Badges", "Ranking"];
  let tab = new URLSearchParams(location.search).get("tab") || "Progress";
  const hid = (k: string) => p.hidden.includes(k);
  const draw = () => {
    const act = mine ? `<a class="bt q" href="/settings">${IC("edit", 15)}Edit profile</a>` : rel ? (rel.state === "friends" ? `<a class="bt q" href="/messages?u=${uid}">${IC("chat", 15)}Message</a><span class="tag gt" style="align-self: center">Friends</span>` : rel.state === "requested" || rel.state === "sent" ? `<span class="tag" style="align-self: center">Request sent</span>` : rel.state === "incoming" || rel.state === "pending" ? `<button type="button" class="bt" data-a="add">Accept friend request</button>` : `<button type="button" class="bt" data-a="add">${IC("userPlus", 15)}Add friend</button>`) : "";
    const body = tab === "Progress" ? (hid("progress") ? HIDDEN("Their progress") : card("cip", "Courses in progress", st.courses.length ? `<ul class="rl">${st.courses.map((c) => `<li><span class="gr"><b>${esc(c.name.replace(/^Grade \d+\s*/, ""))}</b></span><span class="bar" style="flex: 0 1 200px; margin: 0 12px"><i style="width: ${c.progress}%; background: #4361EE"></i></span><b style="width: 44px; text-align: right">${c.progress}%</b></li>`).join("")}</ul>` : `<p class="mu">No courses started yet.</p>`, mine ? `<a class="tx" href="/progres">Full progress</a>` : ""))
      : tab === "Career" ? card("cr", "Dream career", career?.career ? `<p style="font-size: 17px"><b>${esc(career.career.name)}</b></p>${mine ? `<a class="tx" href="/careerD">Career growth</a>` : ""}` : hid("career") ? HIDDEN("Their dream career") : `<p class="mu">${mine ? "Choose one in Career growth." : "Not chosen yet."}</p>`)
        : tab === "Badges" ? (hid("achievements") ? HIDDEN("Their badges") : card("bd", `${plural(p.unlocked_count, "badge")} earned`, `<div class="g4">${p.achievements.filter((a) => a.unlocked).slice(0, 24).map((a) => `<div style="text-align: center"><i class="tile" style="width: 52px; height: 52px; margin: 0 auto 6px; border-radius: 50%; background: ${esc(a.color)}; color: #FFFFFF">${fa(a.icon, 20)}</i><b class="bl" style="font-size: 13px">${esc(a.title)}</b><span class="mu" style="font-size: 12px">${esc(a.tier_label)}</span></div>`).join("") || `<p class="mu">No badges yet.</p>`}</div>`, mine ? `<a class="tx" href="/achievements">All achievements</a>` : ""))
          : (hid("rank") ? HIDDEN("Their place on the leaderboard") : p.rank == null ? card("rk", "Ranking", `<p class="mu">${mine ? "Earn EP this month to get a place on the leaderboard." : "Not on the leaderboard yet."}</p>`) : card("rk", "Ranking", `<div class="kpi"><div><b>#${p.rank}</b><span class="mu">of ${p.ranked_total} learners</span></div><div><b>${p.top_percent != null ? `Top ${p.top_percent}%` : "—"}</b><span class="mu">on Eschool</span></div><div><b>${st.ep_month}</b><span class="mu">EP this month</span></div></div>`, `<a class="tx" href="/leaderboard">Leaderboard</a>`));
    main.innerHTML = (mine ? "" : back("/messages?tab=friends", "Friends")) + `<section class="card" style="display: flex; gap: 18px; align-items: center; flex-wrap: wrap; margin-bottom: 16px">${avatar(name, mine ? s.avatar_url : who?.avatar_url, 76)}<span class="gr" style="min-width: 220px"><b class="bl" style="font-size: 22px; line-height: 28px">${esc(name)}</b><span class="mu">Level ${st.level}${details?.grade_level ? `, ${esc(details.grade_level)}` : ""}${mine && details?.city ? `, ${esc(details.city)}` : ""}</span>${mine && details?.bio ? `<span style="display: block; margin-top: 4px">${esc(details.bio)}</span>` : ""}</span>
<div class="kpi" style="flex: 0 1 auto"><div><b>${p.unlocked_count}</b><span class="mu">Badges</span></div><div><b>${hid("follows") ? IC("lock", 14) : (friends?.friends.length ?? "—")}</b><span class="mu">Friends</span></div><div><b>${st.ep.toLocaleString("en-GB")}</b><span class="mu">EP earned</span></div></div>${act}</section>
<div class="tbs" role="group" aria-label="Sections">${tabs.map((t) => `<button type="button" class="tb" aria-pressed="${t === tab}" data-a="tab" data-v="${t}">${t}</button>`).join("")}</div>
<div class="gm"><div class="st1">${body}</div><aside class="st1">${card("ov", "At a glance", `<ul class="rl"><li><span class="gr mu">Modules passed</span><b>${hid("progress") ? IC("lock", 14) : st.modules_completed}</b></li><li><span class="gr mu">Average score</span><b>${hid("progress") ? IC("lock", 14) : `${st.avg_score}%`}</b></li><li><span class="gr mu">Best quiz streak</span><b>${hid("streak") ? IC("lock", 14) : plural(st.best_quiz_streak, "day")}</b></li><li><span class="gr mu">Days active</span><b>${st.active_days}</b></li></ul>`)}${mine ? card("lv", `Level ${st.level}`, `<span class="bar"><i style="width: ${st.level_progress}%; background: #4361EE"></i></span><p class="mu" style="margin-top: 8px">${st.ep_to_next} EP to level ${st.level + 1}.</p>`) : ""}</aside></div>`;
  };
  draw();
  onAct(main, async (a, v) => {
    if (a === "tab") { tab = v; draw(); }
    else if (a === "add") { try { const r = await api.old<{ message?: string; relationship?: Rel }>(`/api/users/${uid}/friend`, { method: "POST" }); if (r.relationship) rel = r.relationship; toast(r.message || "Friend request sent"); draw(); } catch (e) { toast(errMsg(e)); } }
  });
}

// ================================================================ Settings
type Sec = { backup: { email: string; pending: boolean; verified: boolean }; checks: { key: string; label: string; ok: boolean }[]; details: Record<string, string>; devices: { id: number; label: string; kind: string; last_seen: string; this: boolean; forgotten: boolean }[]; password?: { changed_at?: string | null } };
type Priv = { privacy: Record<string, string | boolean>; parents: { link_id: number; name: string; relationship: string; linked_on: string; permissions: { key: string; label: string; allowed: boolean }[]; pending: { key: string; label: string }[] }[]; requests: { link_id: number; name: string; relationship?: string }[] };
type NP = { categories: { key: string; desc: string }[]; prefs: Record<string, boolean> };
const SECTIONS: [string, string, string][] = [["profile", "Profile", "users"], ["security", "Security", "shield"], ["notifications", "Notifications", "bell"], ["privacy", "Privacy and parents", "lock"], ["appearance", "Appearance", "eye"], ["account", "Your account", "card"]];
const PRIV: [string, string, string][] = [["show_progress", "Show my progress", "Your courses and grades on your profile"], ["show_achievements", "Show my badges", "Badges you earn"], ["show_streak", "Show my streaks", ""], ["show_rank", "Show my place", "Your place on the leaderboard on your profile"], ["show_on_leaderboard", "Be on the leaderboard", ""], ["show_follow_counts", "Show how many friends I have", ""], ["searchable", "Let learners find me by name", ""]];
export async function renderSettingsWeb(root: HTMLElement, s: Shell) {
  const main = learnerFrame(root, s, "settings", "settings", "Settings");
  let sec = (new URLSearchParams(location.search).get("s") || location.hash.slice(1) || "profile").replace("notifications", "notifications");
  if (!SECTIONS.some(([k]) => k === sec)) sec = "profile";
  const D = { det: null as null | { details: Record<string, string>; subjects: string[]; countries: Record<string, string> }, sec: null as Sec | null, priv: null as Priv | null, np: null as NP | null, acc: null as null | { account: { loginNotifications?: boolean } }, tap: "" };
  const load = async () => {
    if (sec === "profile") D.det = await api.old("/api/profile/details");
    if (sec === "security") [D.sec, D.acc] = await Promise.all([api.old<Sec>("/api/account/security"), api.old<{ account: { loginNotifications?: boolean } }>("/api/settings")]);
    if (sec === "privacy") D.priv = await api.old<Priv>("/api/privacy");
    if (sec === "notifications") D.np = await api.old<NP>("/api/notification-prefs");
  };
  const section = () => {
    if (sec === "profile" && D.det) {
      const d = D.det.details;
      const f = (k: string, l: string, type = "text", extra = "") => `<label class="lab">${l}<input name="${k}" type="${type}" value="${esc(d[k] || "")}" ${extra}></label>`;
      return `<form class="card" id="detF"><h2 style="margin-bottom: 12px">Personal details</h2><div class="g2" style="gap: 14px">${f("firstname", "First name", "text", 'maxlength="40" required')}${f("lastname", "Last name", "text", 'maxlength="40" required')}${f("phone", "Phone", "tel", 'maxlength="20"')}${f("date_of_birth", "Birthday", "date")}${f("city", "Town", "text", 'maxlength="60"')}${f("school", "School", "text", 'maxlength="80"')}</div><label class="lab" style="margin-top: 14px">About me<textarea name="bio" maxlength="300">${esc(d.bio || "")}</textarea></label>
<h2 style="margin: 20px 0 12px">Learning and career</h2><div class="g2" style="gap: 14px"><label class="lab">Country<select name="country">${Object.entries(D.det.countries).map(([k, v]) => `<option value="${k}"${k === d.country ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label>${f("grade_level", "Grade", "text", 'maxlength="20" placeholder="Grade 10"')}${f("dream_career", "Dream career", "text", 'maxlength="60"')}${f("learning_goal", "Learning goal", "text", 'maxlength="40"')}</div>
<p class="mu" style="margin-top: 12px">Email: <b style="color: #191E33">${esc(d.email)}</b>. You sign in with it.</p><p class="err" role="alert" id="detE" style="margin-top: 8px"></p><div class="act2"><button class="bt">Save changes</button></div></form>`;
    }
    if (sec === "security" && D.sec) {
      const x = D.sec, done = x.checks.filter((c) => c.ok).length;
      return `${card("ap", "Account protection", `<p class="hb"><b>${done} of ${x.checks.length} done</b><span class="mu">${esc(x.checks.find((c) => !c.ok)?.label ? `Next: ${x.checks.find((c) => !c.ok)!.label.toLowerCase()}` : "All done")}</span></p><span class="bar" style="margin: 8px 0 14px"><i style="width: ${(done / x.checks.length) * 100}%; background: #4361EE"></i></span>
${x.backup.email ? `<p>Backup email: <b>${esc(x.backup.email)}</b> ${x.backup.verified ? `<span class="tag gt">Confirmed</span>` : `<span class="tag">Waiting for the code</span>`}</p>${x.backup.pending ? `<form id="bkC" style="display: flex; gap: 8px; margin-top: 10px"><input class="tin" name="code" maxlength="8" placeholder="Code from the email" aria-label="Code from the email" style="margin: 0; max-width: 220px"><button class="bt q">Confirm</button></form>` : ""}<button type="button" class="tx" style="margin-top: 8px" data-a="bkDel">${D.tap === "bk" ? "Tap again to remove it" : "Remove backup email"}</button>` : `<form id="bkF" style="display: flex; gap: 8px"><input class="tin" name="email" type="email" maxlength="120" placeholder="you@example.com" aria-label="Backup email" style="margin: 0"><button class="bt">Add email</button></form>`}`)}
<form class="card" id="pwF" aria-labelledby="cpw"><h2 id="cpw" style="margin-bottom: 12px">Change password</h2><div class="g2" style="gap: 14px"><label class="lab">Current password<input name="current" type="password" autocomplete="current-password" required></label><label class="lab">New password<input name="next" type="password" autocomplete="new-password" minlength="8" required></label></div><p class="mu" style="margin-top: 8px">8 or more characters, with a number and a capital letter.</p><p class="err" role="alert" id="pwE" style="margin-top: 6px"></p><div class="act2"><button class="bt q">Change password</button></div></form>
${card("si", "Sign-in alerts", `<ul class="rl"><li><span class="gr"><b>Tell me about new sign-ins</b><span class="mu bl">An email when your account is used on a new device</span></span>${sw("Sign-in alerts", D.acc?.account.loginNotifications !== false, "alerts")}</li></ul>`)}
${card("yd", "Your devices", `<ul class="rl">${x.devices.filter((d) => !d.forgotten).map((d) => `<li>${IC(d.kind === "phone" ? "phone" : "card", 17)}<span class="gr"><b>${esc(d.label)}</b><span class="mu bl">${d.this ? "This device" : `Last used ${ago(d.last_seen.replace(" ", "T") + "Z")}`}</span></span>${d.this ? `<span class="tag gt">Now</span>` : `<button type="button" class="pill" data-a="devOut" data-v="${d.id}">Sign out</button>`}</li>`).join("")}</ul>${x.devices.filter((d) => !d.this && !d.forgotten).length ? `<div class="act2"><button type="button" class="bt q" data-a="allOut">${D.tap === "all" ? "Tap again to sign out everywhere else" : "Sign out all other devices"}</button></div>` : ""}`)}`;
    }
    if (sec === "notifications" && D.np) return card("nt", "What we tell you about", `<ul class="rl">${D.np.categories.map((c) => `<li><span class="gr"><b>${esc(c.key[0].toUpperCase() + c.key.slice(1))}</b><span class="mu bl">${esc(c.desc)}</span></span>${sw(c.key, D.np!.prefs[c.key] !== false, "np", c.key)}</li>`).join("")}</ul>`) + `<p class="mu">Messages from parents, teachers and Eschool about your safety always reach you.</p>`;
    if (sec === "privacy" && D.priv) {
      const P = D.priv;
      return `${card("wcs", "Who can see what", `<ul class="rl">${PRIV.map(([k, l, d]) => `<li><span class="gr"><b>${l}</b>${d ? `<span class="mu bl">${d}</span>` : ""}</span>${sw(l, P.privacy[k] !== false, "pv", k)}</li>`).join("")}<li><span class="gr"><b>Who can message me</b></span><select class="inp" id="pvMsg" aria-label="Who can message me">${[["everyone", "Everyone"], ["following", "Friends and teachers"], ["nobody", "Only my parents and teachers"]].map(([k, l]) => `<option value="${k}"${P.privacy.messages_from === k ? " selected" : ""}>${l}</option>`).join("")}</select></li></ul>`)}
${P.requests.length ? card("pr", "Parents asking to link", `<ul class="rl">${P.requests.map((r) => `<li><span class="gr"><b>${esc(r.name)}</b><span class="mu bl">Wants to link as your ${esc(r.relationship || "parent")}. Only you can say yes.</span></span><button type="button" class="pill on" data-a="prYes" data-v="${r.link_id}">Accept</button><button type="button" class="pill" data-a="prNo" data-v="${r.link_id}">Decline</button></li>`).join("")}</ul>`) : ""}
${P.parents.map((p) => card(`pa${p.link_id}`, `${esc(p.name)}, ${esc(p.relationship || "parent")}`, `${p.pending.length ? `<div class="say w" style="margin-top: 0">${IC("warn", 18)}<span class="gr"><b>${esc(p.name)} asks to see more</b>${esc(p.pending.map((x) => x.label).join(", "))}. <button type="button" class="tx" data-a="paOk" data-v="${p.link_id}">Allow</button> or <button type="button" class="tx" data-a="paNo" data-v="${p.link_id}">Don't allow</button></span></div>` : ""}<p class="mu" style="margin-bottom: 8px">Linked ${esc(p.linked_on)}. They can always message and call you.</p><ul class="rl">${p.permissions.map((x) => `<li><span class="gr"><b>${esc(x.label)}</b><span class="mu bl">${x.allowed ? "Shared" : `${IC("lock", 12).replace("display: block", "display: inline-block; vertical-align: -1px")} Not shared`}</span></span>${sw(x.label, x.allowed, "perm", `${p.link_id}|${x.key}`)}</li>`).join("")}</ul><p class="mu" style="margin-top: 10px">${esc(p.name)} is told when you change this.</p>`)).join("")}`;
    }
    if (sec === "appearance") {
      const k = (n: string) => `settings.${n}.${s.email}`;
      const mode = localStorage.getItem(k("themeMode")) || "light", size = localStorage.getItem(k("fontSize")) || "16";
      return card("ap", "Appearance", `<p class="lab" style="margin-bottom: 8px">Text size</p><div class="seg" role="group" aria-label="Text size" style="width: max-content; margin: 0">${[["14", "Small"], ["16", "Normal"], ["18", "Large"]].map(([v, l]) => `<button type="button" aria-pressed="${size === v}" data-a="size" data-v="${v}">${l}</button>`).join("")}</div><p class="lab" style="margin: 16px 0 8px">Old pages' colours</p><div class="seg" role="group" aria-label="Light or dark" style="width: max-content; margin: 0">${[["light", "Light"], ["dark", "Dark"], ["auto", "Like my device"]].map(([v, l]) => `<button type="button" aria-pressed="${mode === v}" data-a="mode" data-v="${v}">${l}</button>`).join("")}</div><p class="mu" style="margin-top: 12px">Saved on this device and with your account.</p>`);
    }
    if (sec === "account") return `${card("pt", "Privacy policy and terms", `<ul class="rl"><li><span class="gr"><b>Privacy policy</b></span><a class="pill" href="/policies#privacy">Read</a></li><li><span class="gr"><b>Terms of use</b></span><a class="pill" href="/policies#terms">Read</a></li></ul>`)}
<form class="card" id="deF" aria-labelledby="dea"><h2 id="dea" style="margin-bottom: 8px">Take a break from Eschool</h2><p class="mu" style="margin-bottom: 12px">Your account is hidden and you're signed out. Sign in again any time to come back. Nothing is deleted.</p><label class="lab" style="max-width: 320px">Your password<input name="password" type="password" autocomplete="current-password" required></label><p class="err" role="alert" id="deE" style="margin-top: 8px"></p><div class="act2"><button class="bt" style="background: #C42B2B">${D.tap === "de" ? "Tap again to take a break" : "Take a break"}</button></div></form>`;
    return `<p class="mu">Loading…</p>`;
  };
  const draw = () => {
    main.innerHTML = head("Settings", "Changes are saved to your account on every device.") + `<div style="display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 20px; align-items: start"><nav aria-label="Settings sections" class="card" style="padding: 8px">${SECTIONS.map(([k, l, ic]) => `<button type="button" data-a="sec" data-v="${k}" aria-current="${k === sec ? "page" : "false"}" style="display: flex; gap: 10px; align-items: center; width: 100%; padding: 9px 10px; border-radius: 9px; ${k === sec ? "background: #EEF1FE; color: #2F49C9; font-weight: 600" : ""}">${IC(ic, 16)}${l}</button>`).join("")}</nav><div class="st1">${section()}</div></div>`;
  };
  const go = async () => { try { await load(); } catch (e) { toast(errMsg(e)); } draw(); };
  await go();
  main.addEventListener("change", async (ev) => {
    const el = ev.target as HTMLSelectElement;
    if (el.id === "pvMsg") { try { D.priv = await api.old<Priv>("/api/privacy", { method: "POST", body: { messages_from: el.value } }); toast("Saved"); } catch (e) { toast(errMsg(e)); } }
  });
  main.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const f = ev.target as HTMLFormElement, d = formObj(f);
    try {
      if (f.id === "detF") {
        const ch = Object.fromEntries(Object.entries(d).filter(([k, v]) => (D.det!.details[k] || "") !== v));
        if (!Object.keys(ch).length) { toast("Nothing changed"); return; }
        await api.old("/api/profile/details", { method: "POST", body: ch }); toast("Saved"); await go();
      } else if (f.id === "pwF") {
        const r = await api.old<{ message: string }>("/api/account/change-password", { method: "POST", body: { currentPassword: d.current, newPassword: d.next } }); f.reset(); toast(r.message || "Password changed");
      } else if (f.id === "bkF") { const r = await api.old<{ message: string }>("/api/account/backup-email", { method: "POST", body: { email: d.email.trim() } }); toast(r.message || "We sent a code to that email"); await go(); }
      else if (f.id === "bkC") { const r = await api.old<{ message: string }>("/api/account/backup-email", { method: "POST", body: { code: d.code.trim() } }); toast(r.message || "Confirmed"); await go(); }
      else if (f.id === "deF") { if (D.tap !== "de") { D.tap = "de"; draw(); return; } await api.old("/api/account/deactivate", { method: "POST", body: { password: d.password } }); location.href = "/login"; }
    } catch (e) { const el = f.querySelector(".err"); if (el) el.textContent = errMsg(e); else toast(errMsg(e)); }
  });
  onAct(main, async (a, v, el) => {
    try {
      if (a === "sec") { sec = v; D.tap = ""; history.replaceState(null, "", `/settings?s=${v}`); draw(); await go(); return; }
      if (a === "alerts") { const on = el.getAttribute("aria-checked") !== "true"; await api.old("/api/settings", { method: "POST", body: { account: { loginNotifications: on } } }); D.acc = { account: { loginNotifications: on } }; toast(on ? "Sign-in alerts on" : "Sign-in alerts off"); }
      else if (a === "devOut") { await api.old(`/api/account/devices/${v}/signout`, { method: "POST" }); toast("Signed out on that device"); await load(); }
      else if (a === "allOut") { if (D.tap !== "all") { D.tap = "all"; draw(); return; } await api.old("/api/account/devices/signout-others", { method: "POST" }); D.tap = ""; toast("Signed out everywhere else"); await load(); }
      else if (a === "bkDel") { if (D.tap !== "bk") { D.tap = "bk"; draw(); return; } await api.old("/api/account/backup-email", { method: "DELETE" }); D.tap = ""; toast("Backup email removed"); await load(); }
      else if (a === "np") { const on = el.getAttribute("aria-checked") !== "true"; D.np = await api.old<NP>("/api/notification-prefs", { method: "POST", body: { [v]: on } }); toast("Saved"); }
      else if (a === "pv") { const on = el.getAttribute("aria-checked") !== "true"; D.priv = await api.old<Priv>("/api/privacy", { method: "POST", body: { [v]: on } }); toast("Saved"); }
      else if (a === "perm") { const [id, key] = v.split("|"); const on = el.getAttribute("aria-checked") !== "true"; await api.old(`/api/student/parent-access/${id}`, { method: "POST", body: { action: "set", key, on } }); toast(on ? "Shared. Your parent is told." : "Not shared any more. Your parent is told."); await load(); }
      else if (a === "paOk" || a === "paNo") { await api.old(`/api/student/parent-access/${v}`, { method: "POST", body: { action: a === "paOk" ? "approve" : "decline" } }); toast(a === "paOk" ? "Allowed. Your parent is told." : "Not allowed. Your parent is told."); await load(); }
      else if (a === "prYes" || a === "prNo") { await api.old(`/api/student/parent-requests/${v}/respond`, { method: "POST", body: { action: a === "prYes" ? "accept" : "decline" } }); toast(a === "prYes" ? "Linked" : "Declined"); await load(); }
      else if (a === "size" || a === "mode") {
        const k = `settings.${a === "size" ? "fontSize" : "themeMode"}.${s.email}`; localStorage.setItem(k, v);
        await api.old("/api/settings", { method: "POST", body: { account: { appearance: { [a === "size" ? "fontSize" : "themeMode"]: a === "size" ? Number(v) : v } } } }).catch(() => undefined);
        if (a === "size") document.documentElement.style.fontSize = `${v}px`;
        toast("Saved");
      } else return;
      draw();
    } catch (e) { toast(errMsg(e)); }
  });
}

// ================================================================ Help (questions, contact, my tickets)
export async function renderHelpWeb(root: HTMLElement, s: Shell) {
  const main = learnerFrame(root, s, "help", "support", "Help");
  const H = { tab: new URLSearchParams(location.search).get("tab") || "questions", q: "", topic: "", open: -1, tickets: [] as Ticket[], openT: 0, pri: "medium" };
  const ep = await api.old<{ ep_rules?: Record<string, number> }>(`/api/users/${s.user_id}/learner-profile`).then((d) => d.ep_rules || {}).catch(() => ({}));
  const list = faq(ep as never);
  const loadT = async () => { H.tickets = (await api.old<{ complaints: Ticket[] }>("/api/complaints/mine").catch(() => ({ complaints: [] }))).complaints; };
  await loadT();
  const fmt = (t: string) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\[(.+?)\]\((\/[^)]*)\)/g, '<a class="tx" href="$2">$1</a>').replace(/\n- /g, "<br>• ").replace(/\n/g, "<br>");
  const draw = () => {
    const q = H.q.trim().toLowerCase();
    const shown = list.map((x, i) => ({ x, i })).filter(({ x }) => (!H.topic || x[0] === H.topic) && (!q || `${x[1]} ${x[2]}`.toLowerCase().includes(q)));
    const body = H.tab === "questions" ? `<div class="fbar"><label class="fld">${IC("search", 16)}<input type="search" id="hQ" aria-label="Search help" placeholder="Try streak, password or parent" value="${esc(H.q)}"></label><div class="chs">${[["", "All"], ["courses", "Courses"], ["points", "Points"], ["streaks", "Streaks"], ["parents", "Parents"], ["account", "Account"]].map(([k, l]) => `<button type="button" class="ch" aria-pressed="${H.topic === k}" data-a="topic" data-v="${k}">${l}</button>`).join("")}</div></div>
<section class="card">${shown.length ? shown.map(({ x, i }) => `<div style="border-bottom: 1px solid #EEF0F6"><button type="button" data-a="qa" data-v="${i}" aria-expanded="${H.open === i}" style="display: flex; width: 100%; justify-content: space-between; align-items: center; padding: 13px 2px; font-weight: 600">${esc(x[1])}${IC("back", 15).replace("display: block", `display: block; transform: rotate(${H.open === i ? 90 : -90}deg)`)}</button>${H.open === i ? `<div class="mu" style="padding: 0 2px 14px; line-height: 22px">${fmt(x[2])}</div>` : ""}</div>`).join("") : `<p class="mu">No answer for that. <button type="button" class="tx" data-a="tab" data-v="contact">Ask the Eschool team</button></p>`}</section>`
      : H.tab === "contact" ? `<div class="gm"><form class="card" id="tkF"><h2 style="margin-bottom: 12px">Message the Eschool team</h2><label class="lab">What it's about<select name="category">${CATEGORIES.map((c) => `<option value="${c.v}">${esc(c.l)}</option>`).join("")}</select></label><label class="lab" style="margin-top: 14px">Subject<input name="subject" maxlength="120" required placeholder="My quiz didn't save"></label>
<p class="lab" style="margin: 14px 0 8px">How urgent is it?</p><div class="chs">${PRIORITIES.map((p) => `<button type="button" class="ch" aria-pressed="${H.pri === p.v}" data-a="pri" data-v="${p.v}">${p.l}</button>`).join("")}</div><p class="mu" style="margin-top: 6px">${esc(PRIORITIES.find((p) => p.v === H.pri)?.d || "")}</p>
<label class="lab" style="margin-top: 14px">Tell us more<textarea name="description" maxlength="2000" required style="height: 130px"></textarea></label><p class="err" role="alert" id="tkE" style="margin-top: 8px"></p><div class="act2"><button class="bt">Send</button></div></form>
<aside class="st1">${card("ub", "If you feel unsafe", `<p class="mu">Choose Urgent. The team looks at it first. You can also block and report someone from their chat.</p>`)}${card("rt", "When we answer", `<p class="mu">Usually within a day. The answer shows under My tickets and in your notifications.</p>`)}</aside></div>`
        : (() => { const t = H.tickets.find((x) => x.id === H.openT); return t ? `${card("tk", esc(t.subject), `<p class="mu" style="margin-bottom: 10px">${esc(CATEGORIES.find((c) => c.v === t.category)?.short || t.category)}, sent ${ago(t.created_at)}. <span class="tag">${statusOf(t).label}</span></p><p style="white-space: pre-wrap">${esc(t.description)}</p>${t.response ? `<div class="say g">${IC("chat", 18)}<span class="gr"><b>Eschool replied${t.response_date ? `, ${ago(t.response_date)}` : ""}</b><span style="white-space: pre-wrap">${esc(t.response)}</span></span></div>` : `<p class="mu" style="margin-top: 12px">Waiting for an answer.</p>`}
${t.status !== "resolved" ? `<form id="tkAdd" style="margin-top: 14px"><label class="lab">Add something<textarea name="text" maxlength="1000"></textarea></label><div class="act2"><button class="bt q">Add to my ticket</button><button type="button" class="tx" data-a="close" data-v="${t.id}">Mark as solved</button></div></form>` : ""}`, `<button type="button" class="tx" data-a="openT" data-v="0">All tickets</button>`)}` : (H.tickets.length ? `<section class="card"><ul class="rl">${H.tickets.map((x) => `<li data-a="openT" data-v="${x.id}" style="cursor: pointer"><span class="gr"><b>${esc(x.subject)}${x.new_reply ? ` <span class="tag" style="background: #4361EE; color: #FFFFFF">New reply</span>` : ""}</b><span class="mu bl">Sent ${ago(x.created_at)}</span></span><span class="tag">${statusOf(x).label}</span></li>`).join("")}</ul></section>` : none2("chat", "No tickets yet", "When you message the Eschool team, it shows here with the answer.", `<button type="button" class="bt q" data-a="tab" data-v="contact">Contact us</button>`)); })();
    main.innerHTML = head("Help", "Find a quick answer, or message the Eschool team.") + `<div class="tbs" role="group" aria-label="Sections">${[["questions", "Questions"], ["contact", "Contact us"], ["tickets", `My tickets${H.tickets.some((t) => t.new_reply) ? " •" : ""}`]].map(([k, l]) => `<button type="button" class="tb" aria-pressed="${H.tab === k}" data-a="tab" data-v="${k}">${l}</button>`).join("")}</div>${body}`;
  };
  draw();
  main.addEventListener("input", (ev) => { const el = ev.target as HTMLInputElement; if (el.id === "hQ") { H.q = el.value; H.open = -1; draw(); const i = document.getElementById("hQ") as HTMLInputElement; i.focus(); i.setSelectionRange(i.value.length, i.value.length); } });
  main.addEventListener("submit", async (ev) => {
    ev.preventDefault(); const f = ev.target as HTMLFormElement; const d = formObj(f);
    try {
      if (f.id === "tkF") { if (d.description.trim().length < 10) { document.getElementById("tkE")!.textContent = "Tell us a little more (10 letters or more)."; return; } const r = await api.old<{ complaint?: { id: number } }>("/api/complaints", { method: "POST", body: { subject: d.subject.trim(), category: d.category, priority: H.pri, description: d.description.trim() } }); toast("Sent. We'll answer soon."); await loadT(); H.tab = "tickets"; H.openT = r.complaint?.id || 0; }
      else if (f.id === "tkAdd") { if (!d.text.trim()) return; await api.old(`/api/complaints/${H.openT}/add`, { method: "POST", body: { text: d.text.trim() } }); toast("Added to your ticket"); await loadT(); }
      draw();
    } catch (e) { const el = f.querySelector(".err"); if (el) el.textContent = errMsg(e); else toast(errMsg(e)); }
  });
  onAct(main, async (a, v) => {
    try {
      if (a === "tab") H.tab = v;
      else if (a === "topic") H.topic = v;
      else if (a === "qa") H.open = H.open === Number(v) ? -1 : Number(v);
      else if (a === "pri") H.pri = v;
      else if (a === "openT") { H.openT = Number(v); if (H.openT && H.tickets.find((t) => t.id === H.openT)?.new_reply) api.old(`/api/complaints/${v}/seen`, { method: "POST" }).catch(() => undefined); }
      else if (a === "close") { await api.old(`/api/complaints/${v}/close`, { method: "POST" }); toast("Marked as solved"); await loadT(); }
      else return;
      draw();
    } catch (e) { toast(errMsg(e)); }
  });
}

// ================================================================ Notifications
type N = { id: number; title: string; message: string; time: string; read: boolean; icon: string; link: string | null; link_label: string | null; action: string; ref_id: number | null; request_status: string | null };
export async function renderNotificationsWeb(root: HTMLElement, s: Shell) {
  const main = learnerFrame(root, s, "", "notifications", "Notifications");
  let list: N[] = [], only = false;
  const load = async () => { const d = await api.old<N[]>("/api/notifications"); list = Array.isArray(d) ? d : []; };
  try { await load(); } catch (e) { failPage(main, "Notifications", e); return; }
  const draw = () => {
    const show = list.filter((n) => !only || !n.read);
    const today = new Date().toDateString();
    const groups: [string, N[]][] = [["Today", show.filter((n) => new Date(n.time).toDateString() === today)], ["Earlier", show.filter((n) => new Date(n.time).toDateString() !== today)]];
    const unread = list.filter((n) => !n.read).length;
    main.innerHTML = head("Notifications", unread ? `${unread} unread` : "All caught up.", unread ? `<button type="button" class="bt q" data-a="all">Mark all as read</button>` : "")
      + `<div class="tbs" role="group" aria-label="Show"><button type="button" class="tb" aria-pressed="${!only}" data-a="only" data-v="0">All</button><button type="button" class="tb" aria-pressed="${only}" data-a="only" data-v="1">Unread</button></div>`
      + (show.length ? groups.filter(([, g]) => g.length).map(([t, g]) => `<h2 style="font-size: 15px; margin: 6px 0 10px">${t}</h2><section class="card" style="padding: 4px 16px; margin-bottom: 16px"><ul class="rl">${g.map((n) => `<li data-a="open" data-v="${n.id}" style="cursor: pointer"><i class="tile" style="width: 36px; height: 36px; background: #EEF1FE; color: #4361EE">${fa(n.icon)}</i><span class="gr"><b>${esc(n.title)}</b><span class="mu bl">${esc(n.message)}</span><span class="mu bl" style="font-size: 12px">${ago(n.time)}</span></span>${n.action === "friend_request" && !n.request_status ? `<button type="button" class="pill on" data-a="fr" data-v="${n.id}|accept">Accept</button><button type="button" class="pill" data-a="fr" data-v="${n.id}|decline">Decline</button>` : ""}${n.read ? "" : `<i style="width: 8px; height: 8px; border-radius: 50%; background: #4361EE" aria-label="Unread"></i>`}</li>`).join("")}</ul></section>`).join("") : none2("bell", only ? "Nothing unread" : "No notifications yet", "News about your classes, friends and badges shows here."));
  };
  draw();
  onAct(main, async (a, v, _el, ev) => {
    try {
      if (a === "only") only = v === "1";
      else if (a === "all") { await api.old("/notifications/read-all", { method: "POST" }); list.forEach((n) => (n.read = true)); }
      else if (a === "fr") { ev.stopPropagation(); const [id, what] = v.split("|"); const n = list.find((x) => x.id === Number(id))!; await api.old(`/api/friend-requests/${n.ref_id}/respond`, { method: "POST", body: { action: what } }); n.request_status = what; toast(what === "accept" ? "You are now friends" : "Declined"); }
      else if (a === "open") { if ((ev.target as HTMLElement).closest('[data-a="fr"]')) return; const n = list.find((x) => x.id === Number(v))!; if (!n.read) { await api.old(`/notifications/${n.id}/read`, { method: "POST" }).catch(() => undefined); n.read = true; } if (n.link) { location.href = n.link; return; } }
      else return;
      draw();
    } catch (e) { toast(errMsg(e)); }
  });
}

// ================================================================ Search
export async function renderSearchWeb(root: HTMLElement, s: Shell) {
  const main = learnerFrame(root, s, "", "search", "Search");
  const cat = await getCourses(api).catch(() => ({ courses: [] as { id: string; name: string; grade?: string; code?: string; modules: unknown[] }[] }));
  let q = new URLSearchParams(location.search).get("q") || "";
  let people: { id: number; name: string; avatar_url?: string | null; role?: string }[] = [];
  const recent = (() => { try { return JSON.parse(localStorage.getItem(`recentSearch.${s.email}`) || "[]") as string[]; } catch { return []; } })();
  const draw = () => {
    const t = q.trim().toLowerCase();
    const found = t ? (cat.courses as { id: string; name: string; grade?: string; code?: string; modules: unknown[] }[]).filter((c) => `${c.name} ${c.grade || ""} ${c.code || ""} ${c.id}`.toLowerCase().includes(t)) : [];
    main.innerHTML = head("Search", "Courses, people and pages.") + `<label class="fld" style="max-width: 560px; margin-bottom: 16px">${IC("search", 16)}<input type="search" id="sQ" aria-label="Search" placeholder="Mathematics, a friend's name…" value="${esc(q)}" autocomplete="off"></label>
<div class="gm"><div class="st1">${t ? card("cm", `${plural(found.length, "course matches", "courses match")}`, found.length ? `<ul class="rl">${found.slice(0, 20).map((c) => `<li><span class="gr"><b>${esc(c.name)}</b><span class="mu bl">${esc([c.grade, c.code].filter(Boolean).join(", "))}, ${plural(c.modules.length, "lesson")}</span></span><a class="pill" href="/courses?c=${encodeURIComponent(c.id)}">Open</a></li>`).join("")}</ul>` : `<p class="mu">No course with that name.</p>`) + (t.length >= 2 ? card("pp", "People", people.length ? `<ul class="rl">${people.slice(0, 10).map((p) => `<li>${avatar(p.name, p.avatar_url)}<span class="gr"><b>${esc(p.name)}</b><span class="mu bl">${esc(p.role || "")}</span></span><a class="pill" href="/messages?u=${p.id}">Message</a></li>`).join("")}</ul>` : `<p class="mu">No one with that name.</p>`) : "") : none2("search", "Search Eschool", "Type a subject, a course or a friend's name.")}</div>
<aside class="st1">${recent.length ? card("rs", "Recent searches", `<ul class="rl">${recent.slice(0, 6).map((r) => `<li><span class="gr">${esc(r)}</span><button type="button" class="pill" data-a="again" data-v="${esc(r)}">Search</button></li>`).join("")}</ul>`) : ""}${card("pg", "Pages", `<ul class="rl">${[["Resources", "/resourses"], ["Live classes", "/live"], ["Strategies", "/strategies"], ["Teachers", "/teachers"], ["Help", "/support"]].map(([l, h]) => `<li><a class="gr" href="${h}" style="color: inherit">${l}</a></li>`).join("")}</ul>`)}</aside></div>`;
  };
  let tq = 0;
  const run = async () => { people = q.trim().length >= 2 ? await api.old<typeof people>(`/messages/search_users?q=${encodeURIComponent(q.trim())}`).catch(() => []) : []; draw(); const i = document.getElementById("sQ") as HTMLInputElement; i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
  await run();
  main.addEventListener("input", (ev) => {
    const el = ev.target as HTMLInputElement; if (el.id !== "sQ") return; q = el.value; history.replaceState(null, "", q ? `/search?q=${encodeURIComponent(q)}` : "/search");
    clearTimeout(tq); tq = window.setTimeout(() => { if (q.trim().length >= 3) { const r = [q.trim(), ...recent.filter((x) => x !== q.trim())].slice(0, 8); try { localStorage.setItem(`recentSearch.${s.email}`, JSON.stringify(r)); } catch { /* private window */ } } void run(); }, 300);
  });
  onAct(main, (a, v) => { if (a === "again") { q = v; void run(); } });
}
