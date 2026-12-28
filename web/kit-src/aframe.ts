// The admin website's frame, as the admin design's website screens draw it (Web-Overview.dc.html and the rest): the
// side menu (People and money, Learning, Community), the top bar (search people, payments and tickets, Write an
// announcement, the bell, the account menu) and the toast. Every admin page made from the design is drawn inside it.
import { dt, initials } from "@/lib/teacher";

import { api, type Shell } from "./api";
import { DI } from "./dicons";
import { AI } from "./adicons";
import { esc } from "./ui";

export const ICON = (k: string) => AI[k] ?? DI[k] ?? "";

/** Where each part of the design lives on the website. Pages not rebuilt yet are the original ones. */
export const ANAV: [string, string, string, string?][][] = [
  [["overview", "Overview", "/admin-dashboard"], ["messages", "Messages", "/admin_messages", "messages"], ["support", "Support", "/admin_support", "support"]],
  [["users", "Users", "/admin-users"], ["payments", "Payments", "/admin-payments", "payments"]],
  [["live", "Live classes", "/admin-live", "live"], ["planner", "Learning planner", "/admin-planner"], ["resources", "Resources", "/admin_resources"]],
  [["reviews", "Reviews and posts", "/admin-reviews", "reviews"], ["announce", "Announcements", "/admin-announcements"]],
];

export type Found = { name: string; sub: string; href: string; color: string; kind: "People" | "Payments" | "Tickets" };
type Notif = { id: number; title: string; read: boolean; time: string };
type Note = { id: number; body: string; context_key: string; context_label: string; pinned: boolean; updated_at: string };

const F = {
  shell: null as unknown as Shell,
  page: "", label: "",
  pop: "" as "" | "search" | "bell" | "me",
  q: "", show: "Everything",
  found: [] as Found[],
  notifs: [] as Notif[],
  notes: [] as Note[], notesOpen: false, notesTab: "page" as "page" | "pinned" | "all",
};
const $ = (id: string) => document.getElementById(id);
export const put = (id: string, html: string) => { const el = $(id); if (el) el.innerHTML = html; };

export function when(iso?: string | null): string {
  const d = dt(iso);
  if (!d) return "";
  const key = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi" }).format(x);
  const time = d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Nairobi" });
  if (key(d) === key(new Date())) return `Today, ${time}`;
  if (key(d) === key(new Date(Date.now() - 86400000))) return `Yesterday, ${time}`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Africa/Nairobi" });
}

function sidebar(active: string) {
  const li = ([k, l, h, b]: [string, string, string, string?]) =>
    `<li><a class="si" href="${h}"${k === active ? ' aria-current="page"' : ""}>${ICON(k)}<span>${l}</span>${b ? `<em data-ab="${b}" hidden></em>` : ""}</a></li>`;
  return `<aside class="side" aria-label="Main menu">
<div class="brand"><a href="/admin-dashboard" aria-label="Eschool admin, overview">${ICON("logo")}<span>Eschool</span></a><button type="button" class="ib shut" aria-label="Close menu" data-f="menu">${ICON("close")}</button></div>
<nav aria-label="Pages"><ul>${ANAV[0].map(li).join("")}</ul><p class="gh"><span>People and money</span></p><ul>${ANAV[1].map(li).join("")}</ul><p class="gh"><span>Learning</span></p><ul>${ANAV[2].map(li).join("")}</ul><p class="gh"><span>Community</span></p><ul>${ANAV[3].map(li).join("")}</ul></nav>
<ul class="low">${li(["activity", "Activity log", "/admin-activity"])}${li(["settings", "Settings", "/admin-settings"])}</ul></aside>`;
}
function topbar() {
  const s = F.shell;
  const name = `${s.firstname ?? ""} ${s.lastname ?? ""}`.trim() || "You";
  return `<header class="top"><button type="button" class="veil" aria-label="Close" data-f="shut" hidden id="tfVeil"></button>
<button type="button" class="ib burger" aria-label="Open menu" data-f="menu">${ICON("burger")}</button>
<div class="find"><label>${ICON("search")}<input type="search" id="tfQ" aria-label="Search people, payments and tickets" placeholder="Search people, payments, tickets" autocomplete="off"></label>
<button type="button" class="flt" aria-label="Filter the search" aria-expanded="false" data-f="search" id="tfFlt">${ICON("filter")}</button><div id="tfSearch"></div></div>
<div class="acts"><a class="ib" aria-label="Write an announcement" href="/admin-announcements">${ICON("write")}</a>
<button type="button" class="ib" aria-label="Notifications" aria-expanded="false" data-f="bell" id="tfBell" style="position: relative">${ICON("bell")}<i class="dot" id="tfDot" hidden></i></button>
<button type="button" class="me" aria-label="${esc(s.firstname || "Your")}'s account" aria-expanded="false" data-f="me" id="tfMe"><span class="av">${esc(initials(name))}</span><span class="mn"><b>${esc(name)}</b><span class="mu bl">Admin</span></span>${ICON("chevDown")}</button></div>
<div id="tfBellPop"></div><div id="tfMePop"></div></header>`;
}
function searchPop() {
  if (F.pop !== "search") return "";
  const q = F.q.trim().toLowerCase();
  const all = F.found.filter((f) => (F.show === "Everything" || f.kind === F.show) && (!q || f.name.toLowerCase().includes(q) || f.sub.toLowerCase().includes(q)));
  const list = all.slice(0, q ? 8 : 4);
  return `<div class="pop" role="region" aria-label="Search results" style="left: 0; right: 0; top: 46px">
<div class="hb" style="padding: 0 4px 6px 8px"><span class="mu">${q ? `${all.length} found` : "People, payments and tickets"}</span>
<select class="inp" aria-label="Show" id="tfShow">${["Everything", "People", "Payments", "Tickets"].map((g) => `<option${g === F.show ? " selected" : ""}>${g}</option>`).join("")}</select></div>
${list.map((f) => `<a class="rw" href="${esc(f.href)}"><i style="width: 10px; height: 26px; border-radius: 3px; background: ${esc(f.color)}; flex: none"></i><span style="flex: 1">${esc(f.name)}</span><span class="mu">${esc(f.sub)}</span></a>`).join("")}
${list.length ? "" : `<p style="margin: 0; padding: 6px 8px">${F.found.length ? "Nothing matches. Try a name, an email or an M-Pesa code." : "Type a name, an email or an M-Pesa code."}</p>`}</div>`;
}
function bellPop() {
  if (F.pop !== "bell") return "";
  return `<div class="pop pr" role="dialog" aria-label="Notifications" style="width: min(340px, calc(100vw - 40px))">
<div class="hb" style="padding: 0 8px 4px"><h2>Notifications</h2>${F.notifs.some((n) => !n.read) ? `<button type="button" class="tx" data-f="readAll">Mark all as read</button>` : ""}</div>
${F.notifs.slice(0, 4).map((x) => `<a class="rw" href="/notifications"><i style="width: 6px; height: 6px; border-radius: 50%; background: ${x.read ? "#BCC3D4" : "#4361EE"}; flex: none"></i><span style="flex: 1">${esc(x.title)}<span class="mu bl">${esc(when(x.time))}</span></span></a>`).join("") || `<p class="mu" style="padding: 6px 8px">No notifications yet.</p>`}
<a class="tx" href="/notifications" style="padding: 6px 8px; display: inline-block">View all notifications</a></div>`;
}
function mePop() {
  if (F.pop !== "me") return "";
  const s = F.shell;
  const rows: [string, string, string][] = [["details", "Your details", "/admin-settings"], ["team", "Admin team", "/admin-settings#team"], ["paySettings", "Payment settings", "/admin-settings#payments"], ["settings", "Settings", "/admin-settings"], ["signout", "Sign out", "/logout"]];
  return `<div class="pop pr" role="dialog" aria-label="Account" style="width: 230px"><p style="margin: 4px 8px 8px"><b>${esc(`${s.firstname ?? ""} ${s.lastname ?? ""}`.trim())}</b><span class="mu bl">${esc(s.email)}</span></p>
${rows.map(([i, l, h]) => `<a class="rw" href="${h}">${ICON(i)}${l}</a>`).join("")}</div>`;
}
function paintPops() {
  put("tfSearch", searchPop());
  put("tfBellPop", bellPop());
  put("tfMePop", mePop());
  const veil = $("tfVeil");
  if (veil) veil.hidden = !F.pop;
  $("tfFlt")?.setAttribute("aria-expanded", String(F.pop === "search"));
  $("tfBell")?.setAttribute("aria-expanded", String(F.pop === "bell"));
  $("tfMe")?.setAttribute("aria-expanded", String(F.pop === "me"));
  const g = $("tfShow") as HTMLSelectElement | null;
  g?.addEventListener("change", () => { F.show = g.value; paintPops(); });
}
/** A count beside a menu item: "messages", "support", "payments", "live" or "reviews". */
export function setCount(k: string, n: number) {
  document.querySelectorAll<HTMLElement>(`[data-ab="${k}"]`).forEach((el) => { el.textContent = n > 9 ? "9+" : String(n); el.hidden = !n; });
}
/** What the top bar's search box looks through. */
export function setFound(list: Found[]) { F.found = list; if (F.pop === "search") paintPops(); }

// ------------------------------------------------------------------ notes (the same notes as the app)
const plain = (h: string) => h.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
function notesPanel() {
  if (!F.notesOpen) return "";
  const key = `page:${F.page}`;
  const list = F.notesTab === "page" ? F.notes.filter((n) => n.context_key === key) : F.notesTab === "pinned" ? F.notes.filter((n) => n.pinned) : F.notes;
  const tabs = ([["page", "This page"], ["pinned", "Pinned"], ["all", "All"]] as const).map(([k, l]) => `<button type="button" class="nt" aria-pressed="${F.notesTab === k}" data-f="ntab" data-v="${k}">${l}</button>`).join("");
  const empty = F.notesTab === "page" ? "No notes on this page yet." : F.notesTab === "pinned" ? "Pin a note to keep it here." : "No notes yet.";
  return `<section class="notes" aria-label="Notes"><div class="hb" style="gap: 0; padding: 6px 6px 6px 14px; border-bottom: 1px solid #E6E9F0"><h2 style="flex: 1">Notes</h2><button type="button" class="ib" aria-label="Close notes" data-f="notes">${ICON("close")}</button></div>
<div style="padding: 8px 14px 14px"><div style="display: flex; gap: 14px">${tabs}</div><div style="max-height: 260px; overflow: auto">
${list.map((n) => `<div style="padding: 10px 0 2px; border-bottom: 1px solid #E6E9F0"><textarea aria-label="Note" data-note="${n.id}" placeholder="Write a note">${esc(plain(n.body))}</textarea>
<div style="display: flex; align-items: center"><span class="mu" style="flex: 1">${esc(n.context_label || "Note")}, ${esc(when(n.updated_at))}</span>
<button type="button" class="ib" aria-label="Add the time" data-f="ntime" data-v="${n.id}">${ICON("clock")}</button><button type="button" class="ib" aria-label="${n.pinned ? "Unpin note" : "Pin note"}" data-f="npin" data-v="${n.id}" style="color: ${n.pinned ? "#4361EE" : "#3F475E"}">${ICON("pin")}</button><button type="button" class="ib" aria-label="Delete note" data-f="ndel" data-v="${n.id}">${ICON("trash")}</button></div></div>`).join("")}
${list.length ? "" : `<p class="mu" style="margin: 12px 0">${empty}</p>`}</div><button type="button" class="bt" style="width: 100%; margin-top: 12px" data-f="nnew">New note</button></div></section>`;
}
let toastT = 0;
export function toast(t: string) {
  put("tfToast", `<p role="status" class="toast">${esc(t)}</p>`);
  clearTimeout(toastT);
  toastT = window.setTimeout(() => put("tfToast", ""), 2600);
}

/** Draws the frame into root and returns the page's <main>. */
export function adminFrame(root: HTMLElement, s: Shell, active: string, page: string, label: string): HTMLElement {
  F.shell = s; F.page = page; F.label = label;
  root.innerHTML = `<div class="app ${page === "/admin-dashboard" ? "dsh" : "pg"}" id="tfApp" data-open="false">${sidebar(active)}<div class="body">${topbar()}<main id="main"></main></div><div id="tfNotes"></div><div id="tfToast"></div></div>`;
  wire(root);
  Promise.all([
    api.old<Notif[]>("/api/notifications").catch(() => [] as Notif[]),
    api.old<{ messages?: number; support?: number; payments?: number; live?: number; reviews?: number }>("/api/admin/badges").catch(() => null),
    Promise.resolve(null),
    api.old<{ notes: Note[] }>("/api/notes").catch(() => ({ notes: [] as Note[] })),
  ]).then(([n, c, r, notes]) => {
    F.notifs = Array.isArray(n) ? n : [];
    const k = F.notifs.filter((x) => !x.read).length;
    const dot = $("tfDot");
    if (dot) dot.hidden = !k;
    $("tfBell")?.setAttribute("aria-label", k ? `Notifications, ${k} unread` : "Notifications");
    void r;
    if (c) for (const k of ["messages", "support", "payments", "live", "reviews"] as const) setCount(k, Number(c[k] || 0));
    F.notes = notes.notes || [];
  });
  return $("main")!;
}

function wire(root: HTMLElement) {
  const notesPut = () => put("tfNotes", notesPanel());
  const saveNote = async (id: number, body: Partial<{ body: string; pinned: boolean }>) => {
    const d = await api.old<{ note?: Note }>(`/api/notes/${id}`, { method: "PATCH", body });
    const i = F.notes.findIndex((n) => n.id === id);
    if (i >= 0) F.notes[i] = { ...F.notes[i], ...(d.note ?? body) } as Note;
  };
  root.addEventListener("click", async (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-f]");
    if (!el) return;
    const a = el.dataset.f!, v = el.dataset.v ?? "";
    const togglePop = (k: typeof F.pop) => { F.pop = F.pop === k ? "" : k; paintPops(); };
    switch (a) {
      case "menu": { const app = $("tfApp")!; app.dataset.open = String(app.dataset.open !== "true"); return; }
      case "shut": F.pop = ""; paintPops(); return;
      case "search": togglePop("search"); return;
      case "bell": togglePop("bell"); return;
      case "me": togglePop("me"); return;
      case "readAll":
        await api.old("/notifications/read-all", { method: "POST" }).catch(() => {});
        F.notifs = F.notifs.map((n) => ({ ...n, read: true }));
        paintPops(); { const dot = $("tfDot"); if (dot) dot.hidden = true; }
        return;
      case "notes": F.notesOpen = !F.notesOpen; notesPut(); return;
      case "ntab": F.notesTab = v as typeof F.notesTab; notesPut(); return;
      case "nnew":
        try {
          const d = await api.old<{ note?: Note }>("/api/notes", { method: "POST", body: { body: "", context_key: `page:${F.page}`, context_label: F.label, context_url: F.page } });
          F.notes = (await api.old<{ notes: Note[] }>("/api/notes")).notes || [];
          F.notesTab = "page"; notesPut();
          (document.querySelector(`[data-note="${d.note?.id}"]`) as HTMLTextAreaElement | null)?.focus();
        } catch (e) { toast(e instanceof Error ? e.message : "Couldn't add the note."); }
        return;
      case "npin": {
        const n = F.notes.find((x) => String(x.id) === v);
        if (n) await saveNote(n.id, { pinned: !n.pinned }).catch(() => toast("Couldn't pin the note."));
        notesPut(); return;
      }
      case "ntime": {
        const ta = document.querySelector<HTMLTextAreaElement>(`[data-note="${v}"]`);
        if (!ta) return;
        const t = new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Nairobi" });
        ta.value = `${ta.value}${ta.value && !ta.value.endsWith("\n") ? "\n" : ""}${t}: `;
        ta.focus(); return;
      }
      case "ndel":
        if (el.dataset.sure !== "1") { el.dataset.sure = "1"; el.setAttribute("aria-label", "Tap again to delete"); el.style.color = "#A82424"; toast("Tap the bin again to delete this note"); return; }
        try { await api.old(`/api/notes/${v}`, { method: "DELETE" }); F.notes = F.notes.filter((n) => String(n.id) !== v); toast("Note deleted"); } catch { toast("Couldn't delete the note."); }
        notesPut(); return;
    }
  });
  root.addEventListener("input", (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.id === "tfQ") { F.q = t.value; if (t.value) F.pop = "search"; paintPops(); }
  });
  root.addEventListener("focusin", (ev) => { if ((ev.target as HTMLElement).id === "tfQ" && F.pop !== "search") { F.pop = "search"; paintPops(); } });
  root.addEventListener("change", async (ev) => {
    const t = ev.target as HTMLTextAreaElement;
    const id = Number(t.dataset.note);
    if (!id) return;
    await saveNote(id, { body: esc(t.value).replace(/\n/g, "<br>") }).then(() => toast("Note saved")).catch(() => toast("Couldn't save the note."));
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (F.pop) { const was = F.pop; F.pop = ""; paintPops(); ({ search: $("tfQ"), bell: $("tfBell"), me: $("tfMe") } as Record<string, HTMLElement | null>)[was]?.focus(); }
    else if ($("tfApp")?.dataset.open === "true") $("tfApp")!.dataset.open = "false";
  });
}
