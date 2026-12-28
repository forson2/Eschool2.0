// Messages and Friends from the learner design (Web-Messages, Web-Messages-empty, Web-Chat, Web-Chat-options,
// Web-Friends). The same chats as the app and the old page (/messages/... endpoints): only the two people in a chat
// can read it; blocks, "who can message me" and parental controls are checked on the server.
// Calls use the site's call engine (/eschool-calls.js, loaded on every page), so they ring wherever the other person is.
//   /messages              chats; ?u=<id> opens one; ?u=<id>&options=1 its options; ?group=1 starts a group call
//   /messages?tab=friends  friends, requests, people you may know
import type { ChatMessage, ChatUser, Conversation, Person } from "@/lib/messages";

import { api, type Shell } from "./api";
import { learnerFrame, setCount, toast } from "./lframe";
import { IC, avatar, back, card, errMsg, failPage, head, onAct, plural } from "./licons";
import { esc } from "./ui";

// the same helpers as mobile/src/lib/messages.ts (that file also loads phone-only modules, so not imported here)
const REPORT_REASONS = ["Unkind or bullying", "Made me feel unsafe or uncomfortable", "Asked for personal details, photos or to meet", "Spam or someone I don\u2019t know", "Something else"];
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
function dayLabel(iso: string, now = new Date()) {
  const d = new Date(iso); const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}
function shortTime(iso: string | null, now = new Date()) {
  if (!iso) return "";
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso.replace(" ", "T") + "Z");
  const s = (now.getTime() - d.getTime()) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
  if (s < 6 * 86400) return dayLabel(d.toISOString(), now) === "Yesterday" ? "Yesterday" : d.toLocaleDateString("en-GB", { weekday: "long" });
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

type Calls = { start: (p: { id: number; name: string; avatar_url?: string | null }, kind: "audio" | "video") => void; startGroup: (p: { id: number; name: string; avatar_url?: string | null }[], kind: "audio" | "video", title: string) => void; supported: () => boolean; maxGroup: number };
const calls = () => (window as unknown as { EschoolCalls?: Calls }).EschoolCalls;
const roleWord = (r?: string) => ({ teacher: "Teacher", parent: "Parent", admin: "Eschool team", student: "Learner", learner: "Learner" } as Record<string, string>)[r || ""] || "";

type Conv = Conversation & { role?: string; blocked?: boolean; muted?: boolean; online?: boolean };
const M = {
  me: 0, convs: [] as Conv[], q: "", found: [] as Person[], open: 0, user: null as ChatUser | null,
  msgs: [] as ChatMessage[], draft: "", timer: 0, ctimer: 0, sending: false,
};

function convRow(c: Conv) {
  return `<button type="button" class="mc" aria-pressed="${c.id === M.open}" data-a="open" data-v="${c.id}">${avatar(c.name, c.avatar_url)}<span class="gr" style="min-width: 0"><span class="hb"><b>${esc(c.name)}</b><span class="mu">${esc(shortTime(c.lastTimestamp))}</span></span><span class="mu bl" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${esc(c.lastMessage || "No messages yet")}</span></span>${c.unread ? `<em class="un" aria-label="${c.unread} unread">${c.unread}</em>` : ""}</button>`;
}
function listHtml() {
  const q = M.q.trim().toLowerCase();
  const list = M.convs.filter((c) => !q || c.name.toLowerCase().includes(q));
  const known = new Set(M.convs.map((c) => c.id));
  const extra = M.found.filter((p) => !known.has(p.id));
  return `${list.map(convRow).join("")}${extra.length ? `<p class="mu" style="padding: 10px 8px 4px">Start a new chat</p>${extra.map((p) => `<button type="button" class="mc" data-a="open" data-v="${p.id}">${avatar(p.name, p.avatar_url)}<span class="gr"><b>${esc(p.name)}</b><span class="mu bl">${esc(roleWord(p.role))}</span></span></button>`).join("")}` : ""}${!list.length && !extra.length ? `<p class="mu" style="padding: 12px 8px">${q ? (q.length < 2 ? "Keep typing to find someone." : "No one with that name.") : "No chats yet."}</p>` : ""}`;
}
function fileHtml(m: ChatMessage) {
  const f = m.file!;
  const img = /^image\//.test(f.mime || "");
  return img ? `<a href="${esc(f.url)}" target="_blank" rel="noopener"><img src="${esc(f.url)}" alt="${esc(f.name)}" style="max-width: 260px; max-height: 220px; border-radius: 12px; display: block"></a>`
    : `<a href="${esc(f.url)}" download="${esc(f.name)}" style="display: flex; align-items: center; gap: 10px; color: inherit; text-decoration: none">${IC("file", 20)}<span><b class="bl">${esc(f.name)}</b><span class="mu">${esc(f.size_text || "")}</span></span>${IC("download", 16)}</a>`;
}
function bubbles() {
  let day = "";
  return M.msgs.map((m) => {
    const mine = m.sender_id === M.me;
    const d = dayLabel(m.timestamp);
    const div = d !== day ? `<p class="mu" style="text-align: center; font-size: 12px; margin: 6px 0">${(day = d)}</p>` : "";
    if (m.kind === "call") return `${div}<p class="mu" style="text-align: center; font-size: 13px">${IC("phone", 13).replace("display: block", "display: inline-block; vertical-align: -2px")} ${esc(m.text)}, ${clock(m.timestamp)}</p>`;
    const body = m.kind === "file" && m.file ? fileHtml(m) : esc(m.text).replace(/\n/g, "<br>");
    const st = m.failed ? " Not sent" : m.pending ? " Sending…" : mine && m.read ? " Read" : "";
    return `${div}<div class="bb${mine ? " me2" : ""}"><p${mine ? ' style="background: #4361EE; color: #FFFFFF; border-color: #4361EE; border-radius: 14px 4px 14px 14px"' : ""}>${body}</p><span class="mu">${clock(m.timestamp)}${st}</span></div>`;
  }).join("");
}
function chatHtml() {
  if (!M.open) {
    return M.convs.length ? `<div style="margin: auto; text-align: center; padding: 40px" class="mu">${IC("chat", 28).replace("display: block", "display: block; margin: 0 auto 10px")}Pick a chat, or search for a friend, teacher or family member.</div>`
      : `<div style="margin: auto; text-align: center; padding: 40px; max-width: 360px">${IC("chat", 30).replace("display: block", "display: block; margin: 0 auto 12px; color: #4361EE")}<b class="bl" style="font-size: 16px">No messages yet</b><p class="mu" style="margin: 6px 0 14px">Chat with friends, your teachers and your family. Add friends first, then say hello.</p><a class="bt" href="/messages?tab=friends">Find friends</a></div>`;
  }
  const u = M.user;
  const c = M.convs.find((x) => x.id === M.open);
  const name = u?.user.name || c?.name || "";
  const can = u ? u.can_message && !u.blocked : true;
  const why = u?.blocked ? "You blocked this person. Unblock them in the chat options to write again." : u && !u.can_message ? u.reason || "You can't message this person." : "";
  return `<div class="mh">${avatar(name, u?.user.avatar_url ?? c?.avatar_url)}<span class="gr"><b>${esc(name)}</b><span class="mu bl">${esc(roleWord(u?.user.role || c?.role))}</span></span>
<button type="button" class="ib" aria-label="Voice call" data-a="call" data-v="audio"${can ? "" : " disabled"}>${IC("phone")}</button><button type="button" class="ib" aria-label="Video call" data-a="call" data-v="video"${can ? "" : " disabled"}>${IC("video")}</button><a class="ib" href="/messages?u=${M.open}&options=1" aria-label="Chat options">${IC("dots")}</a></div>
<div class="mb2" id="msBody" aria-live="polite"><p class="mu" style="text-align: center; margin: auto auto 10px">Only the two of you can read this chat, and Eschool staff if it is reported.</p>${bubbles()}</div>
${why ? `<p class="mu" role="status" style="padding: 12px 18px; background: #FFFFFF; border-top: 1px solid #E8EBF2">${IC("lock", 14).replace("display: block", "display: inline-block; vertical-align: -2px")} ${esc(why)}</p>` : `<form class="mf" id="msForm"><button type="button" class="ib" aria-label="Attach a file" data-a="attach">${IC("clip")}</button><input type="file" id="msFile" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,image/*"><input class="tin" id="msInput" style="margin: 0; flex: 1" aria-label="Message" placeholder="Type a message" maxlength="2000" autocomplete="off" value="${esc(M.draft)}"><button class="bt"${M.sending ? " disabled" : ""}>${IC("send", 16)}Send</button></form>`}`;
}
function paint(main: HTMLElement, all = true) {
  if (all) {
    main.innerHTML = `<section class="ml" aria-label="Chats"><div class="hb" style="margin-bottom: 12px"><h1>Messages</h1><a class="tx" href="/messages?group=1">Group call</a></div><label class="fld" style="flex: none">${IC("search", 16)}<input type="search" id="msQ" aria-label="Search chats" placeholder="Search friends, teachers, family" value="${esc(M.q)}" autocomplete="off"></label><div class="mlist" id="msList">${listHtml()}</div></section><section class="mr" aria-label="Chat" id="msChat">${chatHtml()}</section>`;
  } else {
    const l = document.getElementById("msList"); if (l) l.innerHTML = listHtml();
  }
  const b = document.getElementById("msBody"); if (b) b.scrollTop = b.scrollHeight;
}
function paintBody() {
  const b = document.getElementById("msBody");
  if (!b) return;
  const atEnd = b.scrollHeight - b.scrollTop - b.clientHeight < 80;
  b.innerHTML = `<p class="mu" style="text-align: center; margin: auto auto 10px">Only the two of you can read this chat, and Eschool staff if it is reported.</p>${bubbles()}`;
  if (atEnd) b.scrollTop = b.scrollHeight;
}
async function loadConvs() {
  const c = await api.old<Conv[]>("/messages/conversations");
  M.convs = Array.isArray(c) ? c : [];
  setCount("msgs", M.convs.reduce((t, x) => t + (x.unread || 0), 0));
}
async function openChat(main: HTMLElement, id: number) {
  M.open = id; M.msgs = []; M.user = null; M.draft = "";
  history.replaceState(null, "", `/messages?u=${id}`);
  paint(main);
  try {
    const [u, t] = await Promise.all([api.old<ChatUser>(`/messages/user/${id}`), api.old<ChatMessage[]>(`/messages/conversation/${id}?limit=200`)]);
    if (M.open !== id) return;
    M.user = u; M.msgs = Array.isArray(t) ? t : [];
    const c = M.convs.find((x) => x.id === id); if (c) c.unread = 0;
    setCount("msgs", M.convs.reduce((s, x) => s + (x.unread || 0), 0));
    document.getElementById("msChat")!.innerHTML = chatHtml(); paint(main, false);
    const b = document.getElementById("msBody"); if (b) b.scrollTop = b.scrollHeight;
    document.getElementById("msInput")?.focus();
  } catch (e) {
    document.getElementById("msChat")!.innerHTML = `<p role="alert" class="err" style="margin: auto; padding: 20px">${esc(errMsg(e, "Couldn't open this chat."))}</p>`;
  }
}
async function poll() {
  if (!M.open || document.hidden) return;
  const last = M.msgs.filter((m) => !m.pending && !m.failed).reduce((a, m) => Math.max(a, m.id), 0);
  try {
    const t = await api.old<ChatMessage[]>(`/messages/conversation/${M.open}${last ? `?after=${last}` : "?limit=200"}`);
    const add = (Array.isArray(t) ? t : []).filter((m) => !M.msgs.some((x) => x.id === m.id));
    if (add.length) { M.msgs.push(...add); paintBody(); }
  } catch { /* try again next time */ }
}
async function sendText(main: HTMLElement) {
  const input = document.getElementById("msInput") as HTMLInputElement | null;
  const text = (input?.value || "").trim();
  if (!text || M.sending) return;
  const temp: ChatMessage = { id: -Date.now(), sender_id: M.me, receiver_id: M.open, text, timestamp: new Date().toISOString(), read: false, is_broadcast: false, kind: "text", pending: true };
  M.msgs.push(temp); M.draft = ""; if (input) input.value = ""; paintBody();
  try {
    const r = await api.old<{ success: boolean; message?: ChatMessage }>("/messages/send", { method: "POST", body: { receiver_id: M.open, text } });
    const i = M.msgs.indexOf(temp);
    if (r.message) M.msgs[i] = r.message; else temp.pending = false;
    await loadConvs(); paint(main, false);
  } catch (e) { temp.pending = false; temp.failed = true; toast(errMsg(e, "Not sent. Check your connection.")); }
  paintBody();
}
async function sendFile(file: File) {
  if (file.size > 10 * 1024 * 1024) { toast("That file is bigger than 10 MB."); return; }
  const form = new FormData(); form.append("receiver_id", String(M.open)); form.append("file", file, file.name);
  toast(`Sending ${file.name}…`);
  const r = await fetch("/messages/send-file", { method: "POST", body: form, credentials: "same-origin", headers: { "X-Requested-With": "XMLHttpRequest" } });
  const d = (await r.json().catch(() => ({}))) as { success?: boolean; message?: ChatMessage | string };
  if (!r.ok || !d.success) { toast(typeof d.message === "string" ? d.message : "The file could not be sent."); return; }
  if (d.message && typeof d.message !== "string") M.msgs.push(d.message);
  paintBody();
}

// ---------------------------------------------------------------- chat options (Web-Chat-options)
async function optionsPage(main: HTMLElement, id: number) {
  let u: ChatUser;
  try { u = await api.old<ChatUser>(`/messages/user/${id}`); } catch (e) { failPage(main, "Chat options", e); return; }
  const first = u.user.name.split(" ")[0];
  const S = { tap: "", reason: "", reportOpen: false };
  const draw = () => {
    const rows: [string, string, string, string, string, string][] = [
      ["ban", u.blocked ? `Unblock ${first}` : `Block ${first}`, u.blocked ? "They can message and call you again." : "They can't message or call you. You can undo it any time.", "block", u.blocked ? "Unblock" : S.tap === "block" ? "Tap again to block" : "Block", u.blocked ? "pill" : "pill rd"],
      ["flag", `Report ${first}`, "They won't be told who reported them.", "reportOpen", S.reportOpen ? "Close" : "Report", "pill rd"],
    ];
    main.innerHTML = `${back(`/messages?u=${id}`, "Messages")}${head(`Chat with ${esc(first)}`, "Choose what happens in this chat.")}
<div class="gm"><div class="st1">${card("tc", "This chat", `<ul class="rl"><li><span class="gr"><b>Notifications</b><span class="mu bl">Tell me when ${esc(first)} writes</span></span><button type="button" role="switch" class="togl" aria-label="Notifications" aria-checked="${!u.muted}" data-a="mute"></button></li></ul>`)}
${card("sw", "If something is wrong", `<ul class="rl">${rows.map(([ic, b, s, a, t, c]) => `<li><i class="tile" style="width: 36px; height: 36px; background: #F1F3F8; color: #5A6278">${IC(ic, 17)}</i><span class="gr"><b>${b}</b><span class="mu bl">${s}</span></span><button type="button" class="${c}" data-a="${a}">${t}</button></li>`).join("")}</ul>
${S.reportOpen ? `<form id="rpF" style="margin-top: 12px"><p class="lab" style="margin-bottom: 8px">What happened?</p><div class="chs">${REPORT_REASONS.map((r) => `<button type="button" class="ch" aria-pressed="${S.reason === r}" data-a="reason" data-v="${esc(r)}">${esc(r)}</button>`).join("")}</div><label style="display: flex; gap: 8px; align-items: center; margin-top: 12px"><input type="checkbox" id="rpBlock" checked> Also block ${esc(first)}</label><div class="act2"><button class="bt"${S.reason ? "" : " disabled"}>Send report</button></div></form>` : ""}`)}</div>
<aside class="st1"><section class="card" style="text-align: center">${avatar(u.user.name, u.user.avatar_url, 72).replace("flex: none", "flex: none; margin: 0 auto 10px")}<b class="bl" style="font-size: 16px">${esc(u.user.name)}</b><span class="mu">${esc(roleWord(u.user.role))}</span>${u.user.role === "student" || u.user.role === "learner" ? `<div style="margin-top: 12px"><a class="bt q" href="/profile/${id}">View profile</a></div>` : ""}</section>
${card("ct", "Call together", `<div style="display: flex; gap: 8px; flex-wrap: wrap"><button type="button" class="bt q" data-a="call" data-v="audio"${u.can_message && !u.blocked ? "" : " disabled"}>${IC("phone", 16)}Voice</button><button type="button" class="bt q" data-a="call" data-v="video"${u.can_message && !u.blocked ? "" : " disabled"}>${IC("video", 16)}Video</button></div>`)}</aside></div>`;
  };
  draw();
  onAct(main, async (a, v) => {
    try {
      if (a === "mute") { await api.old(`/messages/mute/${id}`, { method: u.muted ? "DELETE" : "POST" }); u.muted = !u.muted; toast(u.muted ? "Notifications off for this chat" : "Notifications on"); }
      else if (a === "block") {
        if (!u.blocked && S.tap !== "block") { S.tap = "block"; draw(); return; }
        await api.old(`/messages/block/${id}`, { method: u.blocked ? "DELETE" : "POST" }); u.blocked = !u.blocked; S.tap = ""; toast(u.blocked ? `${first} is blocked` : `${first} is unblocked`);
      } else if (a === "reportOpen") S.reportOpen = !S.reportOpen;
      else if (a === "reason") S.reason = v;
      else if (a === "call") { callPerson(u.user, v as "audio" | "video"); return; }
      draw();
    } catch (e) { toast(errMsg(e)); }
  });
  main.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const block = (document.getElementById("rpBlock") as HTMLInputElement)?.checked ?? false;
    try { const r = await api.old<{ blocked: boolean }>(`/messages/report/${id}`, { method: "POST", body: { reason: S.reason, block } }); u.blocked = r.blocked || u.blocked; S.reportOpen = false; S.reason = ""; toast("Report sent. Thank you for telling us."); draw(); }
    catch (e) { toast(errMsg(e)); }
  });
}
function callPerson(p: { id: number; name: string; avatar_url?: string | null }, kind: "audio" | "video") {
  const c = calls();
  if (!c) { toast("Calls are still loading. Try again in a moment."); return; }
  if (!c.supported()) { toast("This browser can't make calls. Try Chrome, Edge or Firefox."); return; }
  c.start({ id: p.id, name: p.name, avatar_url: p.avatar_url }, kind);
}

// ---------------------------------------------------------------- group call picker
async function groupPage(main: HTMLElement) {
  let fr: { friends: { id: number; name: string; avatar_url: string | null }[] };
  try { fr = await api.old("/api/friends"); } catch (e) { failPage(main, "Group call", e); return; }
  const people = [...fr.friends, ...M.convs.filter((c) => c.role !== "admin" && !fr.friends.some((f) => f.id === c.id)).map((c) => ({ id: c.id, name: c.name, avatar_url: c.avatar_url }))];
  const max = (calls()?.maxGroup || 8) - 1;
  const pick = new Set<number>(); let kind: "audio" | "video" = "video";
  const draw = () => {
    main.innerHTML = `${back("/messages", "Messages")}${head("Start a group call", `Pick up to ${max} people. They get a Join bar on any page.`)}
<div class="gm"><div class="st1"><section class="card"><label class="lab">Call name<input id="gcT" maxlength="60" placeholder="Maths revision group"></label>
<p class="lab" style="margin: 16px 0 8px">Who to call</p>${people.length ? `<ul class="rl">${people.map((p) => `<li><label style="display: flex; align-items: center; gap: 11px; width: 100%; cursor: pointer">${avatar(p.name, p.avatar_url)}<span class="gr"><b>${esc(p.name)}</b></span><input type="checkbox" data-a="pick" data-v="${p.id}"${pick.has(p.id) ? " checked" : ""}${!pick.has(p.id) && pick.size >= max ? " disabled" : ""} aria-label="Call ${esc(p.name)}"></label></li>`).join("")}</ul>` : `<p class="mu">Add friends first, then you can call them together.</p>`}
<div class="seg" role="group" aria-label="Call type" style="margin: 16px 0 0; width: max-content">${(["video", "audio"] as const).map((k) => `<button type="button" aria-pressed="${kind === k}" data-a="kind" data-v="${k}">${k === "video" ? "Video" : "Voice"}</button>`).join("")}</div>
<div class="act2"><button type="button" class="bt" data-a="go"${pick.size ? "" : " disabled"}>${IC("video", 16)}Start the call${pick.size ? ` with ${plural(pick.size, "person", "people")}` : ""}</button><a class="tx" href="/messages">Cancel</a></div></section></div>
<aside class="st1">${card("gtk", "Good to know", `<p class="mu">Everyone in the call can add more people, up to ${max + 1} in all. Only people you are allowed to message can be called.</p>`)}</aside></div>`;
  };
  draw();
  onAct(main, (a, v) => {
    const t = (document.getElementById("gcT") as HTMLInputElement | null)?.value || "";
    if (a === "pick") { const n = Number(v); if (pick.has(n)) pick.delete(n); else pick.add(n); }
    else if (a === "kind") kind = v as typeof kind;
    else if (a === "go") {
      const c = calls(); if (!c) { toast("Calls are still loading. Try again in a moment."); return; }
      c.startGroup(people.filter((p) => pick.has(p.id)), kind, t.trim() || "Group call"); return;
    } else return;
    draw(); (document.getElementById("gcT") as HTMLInputElement).value = t;
  });
}

// ---------------------------------------------------------------- friends (Web-Friends)
type FP = { id: number; name: string; initials?: string; avatar_url: string | null; request_id?: number | null; state?: string; role?: string };
async function friendsPage(main: HTMLElement) {
  const F = { d: null as null | { friends: FP[]; incoming: FP[]; sent: FP[] }, sug: [] as FP[], q: "", found: [] as FP[], tap: "" };
  const load = async () => {
    const [d, s] = await Promise.all([api.old<{ friends: FP[]; incoming: FP[]; sent: FP[] }>("/api/friends"), api.old<{ people: FP[] }>("/api/people?type=friends").catch(() => ({ people: [] as FP[] }))]);
    F.d = d; F.sug = (s.people || []).filter((p) => p.state !== "friends" && !d.friends.some((f) => f.id === p.id)).slice(0, 6);
    setCount("friends", d.incoming.length);
  };
  const btnFor = (p: FP) => {
    const st = p.state || (F.d!.sent.some((x) => x.id === p.id) ? "sent" : "none");
    if (st === "friends") return `<a class="pill" href="/messages?u=${p.id}">Message</a>`;
    if (st === "sent" || st === "requested") return `<button type="button" class="pill" data-a="cancel" data-v="${p.id}">${F.tap === `c${p.id}` ? "Tap again to cancel" : "Sent"}</button>`;
    if (st === "incoming" || st === "pending") return `<button type="button" class="pill on" data-a="add" data-v="${p.id}">Accept</button>`;
    return `<button type="button" class="pill" data-a="add" data-v="${p.id}">Add</button>`;
  };
  const draw = () => {
    const d = F.d!;
    const q = F.q.trim().toLowerCase();
    const mine = d.friends.filter((f) => !q || f.name.toLowerCase().includes(q));
    const friends = mine.length ? `<div class="g2 fgr" style="gap: 0 28px">${mine.map((p) => `<div class="fx1">${avatar(p.name, p.avatar_url, 42)}<span class="gr"><a href="/profile/${p.id}" style="color: inherit; text-decoration: none"><b>${esc(p.name)}</b></a><span class="mu bl">Friend</span></span>${F.tap === `r${p.id}` ? `<button type="button" class="pill rd" data-a="remove" data-v="${p.id}">Remove</button><button type="button" class="tx" data-a="keep">Keep</button>` : `<a class="ib" style="width: 34px; height: 34px" href="/messages?u=${p.id}" aria-label="Message ${esc(p.name)}">${IC("chat", 17)}</a><button type="button" class="ib" style="width: 34px; height: 34px" aria-label="Remove ${esc(p.name)}" data-a="askRemove" data-v="${p.id}">${IC("userMinus", 17)}</button>`}</div>`).join("")}</div>`
      : `<p class="mu">${q ? "No friend with that name." : "No friends yet. Add learners you know from People you may know, or search by name."}</p>`;
    const found = q.length >= 2 ? card("fnd", "Learners on Eschool", F.found.length ? `<ul class="rl">${F.found.map((p) => `<li>${avatar(p.name, p.avatar_url)}<span class="gr"><b>${esc(p.name)}</b></span>${btnFor(p)}</li>`).join("")}</ul>` : `<p class="mu">No learner with that name.</p>`) : "";
    main.innerHTML = head("Friends", "Learners connect with other learners here.", `<label class="fld" style="flex: 0 1 280px; min-width: 240px">${IC("search", 16)}<input type="search" id="frQ" aria-label="Search learners by name" placeholder="Search learners by name" value="${esc(F.q)}" autocomplete="off"></label>`)
      + `<div class="gm"><div class="st1">${card("yf", d.friends.length ? `Your ${plural(d.friends.length, "friend")}` : "Your friends", friends)}${found}</div>
<aside class="st1">${card("rq", "Requests", d.incoming.length ? `<ul class="rl">${d.incoming.map((p) => `<li style="flex-wrap: wrap">${avatar(p.name, p.avatar_url)}<span class="gr"><b>${esc(p.name)}</b><span class="mu bl">Wants to be your friend</span></span><span style="display: flex; gap: 8px; width: 100%"><button type="button" class="pill on" style="flex: 1; justify-content: center" data-a="accept" data-v="${p.request_id}">Accept</button><button type="button" class="pill" style="flex: 1; justify-content: center" data-a="decline" data-v="${p.request_id}">Decline</button></span></li>`).join("")}</ul>` : `<p class="mu">No requests right now.</p>`)}
${d.sent.length ? card("snt", "Sent", `<ul class="rl">${d.sent.map((p) => `<li>${avatar(p.name, p.avatar_url)}<span class="gr"><b>${esc(p.name)}</b><span class="mu bl">Waiting for them</span></span><button type="button" class="pill" data-a="cancel" data-v="${p.id}">${F.tap === `c${p.id}` ? "Tap again to cancel" : "Cancel"}</button></li>`).join("")}</ul>`) : ""}
${card("pymk", "People you may know", F.sug.length ? `<ul class="rl">${F.sug.map((p) => `<li>${avatar(p.name, p.avatar_url)}<span class="gr"><b>${esc(p.name)}</b></span>${btnFor(p)}</li>`).join("")}</ul>` : `<p class="mu">No suggestions right now.</p>`)}</aside></div>`;
  };
  try { await load(); } catch (e) { failPage(main, "Friends", e); return; }
  draw();
  let tq = 0;
  main.addEventListener("input", (ev) => {
    const t = ev.target as HTMLInputElement; if (t.id !== "frQ") return;
    F.q = t.value; clearTimeout(tq);
    tq = window.setTimeout(async () => {
      if (F.q.trim().length >= 2) F.found = ((await api.old<{ people: FP[] }>(`/api/people?type=friends&q=${encodeURIComponent(F.q.trim())}`).catch(() => ({ people: [] }))).people || []).filter((p) => !F.d!.friends.some((f) => f.id === p.id));
      draw(); const i = document.getElementById("frQ") as HTMLInputElement; i.focus(); i.setSelectionRange(i.value.length, i.value.length);
    }, 300);
  });
  onAct(main, async (a, v) => {
    try {
      if (a === "askRemove") { F.tap = `r${v}`; draw(); return; }
      if (a === "keep") { F.tap = ""; draw(); return; }
      if (a === "remove") { await api.old(`/api/users/${v}/friend`, { method: "DELETE" }); toast("Removed from your friends"); }
      else if (a === "cancel") { if (F.tap !== `c${v}`) { F.tap = `c${v}`; draw(); return; } await api.old(`/api/users/${v}/friend`, { method: "DELETE" }); toast("Request cancelled"); }
      else if (a === "add") { const r = await api.old<{ message?: string }>(`/api/users/${v}/friend`, { method: "POST" }); toast(r.message || "Friend request sent"); }
      else if (a === "accept" || a === "decline") { await api.old(`/api/friend-requests/${v}/respond`, { method: "POST", body: { action: a } }); toast(a === "accept" ? "You are now friends" : "Request declined"); }
      else return;
      F.tap = ""; await load();
      if (F.q.trim().length >= 2) F.found = ((await api.old<{ people: FP[] }>(`/api/people?type=friends&q=${encodeURIComponent(F.q.trim())}`).catch(() => ({ people: [] }))).people || []).filter((p) => !F.d!.friends.some((f) => f.id === p.id));
      draw();
    } catch (e) { toast(errMsg(e)); }
  });
}

export async function renderMessagesWeb(root: HTMLElement, s: Shell) {
  const q = new URLSearchParams(location.search);
  if (location.hash === "#friends") { history.replaceState(null, "", "/messages?tab=friends"); q.set("tab", "friends"); }
  const friends = q.get("tab") === "friends";
  const main = learnerFrame(root, s, friends ? "friends" : "messages", friends ? "friends" : "messages", friends ? "Friends" : "Messages");
  M.me = Number(s.user_id);
  if (friends) return friendsPage(main);
  try { await loadConvs(); } catch (e) { failPage(main, "Messages", e); return; }
  const uid = Number(q.get("u") || q.get("user") || 0);
  if (uid && q.get("options")) return optionsPage(main, uid);
  if (q.get("group")) return groupPage(main);
  document.getElementById("tfApp")?.classList.add("ful");
  paint(main);
  if (uid) await openChat(main, uid);
  M.timer = window.setInterval(() => void poll(), 3000);
  M.ctimer = window.setInterval(async () => { try { await loadConvs(); paint(main, false); } catch { /* next time */ } }, 15000);
  let tq = 0;
  main.addEventListener("input", (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.id === "msInput") M.draft = t.value;
    if (t.id !== "msQ") return;
    M.q = t.value; paint(main, false); clearTimeout(tq);
    tq = window.setTimeout(async () => {
      M.found = M.q.trim().length >= 2 ? await api.old<Person[]>(`/messages/search_users?q=${encodeURIComponent(M.q.trim())}`).catch(() => []) : [];
      paint(main, false);
    }, 300);
  });
  main.addEventListener("submit", (ev) => { if ((ev.target as HTMLElement).id === "msForm") { ev.preventDefault(); void sendText(main); } });
  main.addEventListener("change", (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.id === "msFile" && t.files?.[0]) { void sendFile(t.files[0]); t.value = ""; }
  });
  onAct(main, async (a, v) => {
    if (a === "open") await openChat(main, Number(v));
    else if (a === "attach") document.getElementById("msFile")?.click();
    else if (a === "call" && M.user) callPerson(M.user.user, v as "audio" | "video");
  });
}
