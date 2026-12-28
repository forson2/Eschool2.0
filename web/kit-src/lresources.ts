// Resources from the learner design (Web-Resources, Web-Resources-saved, Web-Resources-empty, Web-Resource-view,
// Web-Video-player, Web-Audio-player, Web-Image-view). Same list, filters, likes, saves and view counts as the app
// and the old page (/api/resources). Files open on the page; they aren't offered as downloads.
//   /resourses   ?tab=videos|documents|images|audio|saved   ?id=<id> one resource
import { api, type Shell } from "./api";
import { learnerFrame, toast } from "./lframe";
import { IC, back, card, errMsg, failPage, head, none2, onAct } from "./licons";
import { esc } from "./ui";

type R = {
  id: number; title: string; description: string | null; category: string | null; type: string | null; author?: string;
  file_name: string; file_size: number | null; file_category: string | null; file_extension: string | null;
  difficulty: string | null; views: number; views_count?: number; likes: number; likes_count?: number;
  duration: string | null; pages: number | null; upload_date: string | null;
  liked_by_current_user: boolean; saved_by_current_user?: boolean; file_url: string;
};
type List = { resources: R[]; total: number; has_more: boolean; counts: { all: number; saved: number } | null };
type Tab = "all" | "videos" | "documents" | "images" | "audio" | "saved";
type Kind = "video" | "audio" | "image" | "pdf" | "doc" | "other";

// ---- the same rules as mobile/src/lib/resources.ts
const COURSE_LABELS: Record<string, string> = { mathematics: "Mathematics", science: "Science", programming: "Physics", business: "Business", arts: "Chemistry", languages: "Languages", general: "General" };
const cap = (v: string) => (v ? v.charAt(0).toUpperCase() + v.slice(1) : "");
const courseLabel = (v?: string | null) => { const s = String(v || "").toLowerCase(); return COURSE_LABELS[s] || cap(s); };
const levelLabel = (v?: string | null) => { const s = String(v || "").toLowerCase().trim(); const m = s.match(/^grade[-_ ]?(\d{1,2})$/); return m ? `Grade ${m[1]}` : cap(s); };
const EXT: Record<string, Kind> = { mp4: "video", mov: "video", webm: "video", m4v: "video", mkv: "video", avi: "video", mp3: "audio", wav: "audio", ogg: "audio", m4a: "audio", aac: "audio", flac: "audio", jpg: "image", jpeg: "image", png: "image", gif: "image", webp: "image", svg: "image", pdf: "pdf", doc: "doc", docx: "doc", odt: "doc", rtf: "doc", txt: "doc", md: "doc", ppt: "doc", pptx: "doc", odp: "doc", xls: "doc", xlsx: "doc", ods: "doc", csv: "doc" };
const extOf = (r: R) => { const e = String(r.file_extension || "").replace(/^\./, "").toLowerCase(); if (e) return e; const s = String(r.file_url || r.file_name || "").toLowerCase().split("?")[0]; return s.includes(".") ? s.split(".").pop() || "" : ""; };
function kindOf(r: R): Kind {
  const raw = String(r.file_category || "").toLowerCase().trim();
  if (["video", "audio", "image", "pdf", "doc"].includes(raw)) return raw as Kind;
  if (raw === "presentation" || raw === "spreadsheet") return "doc";
  for (const k of ["pdf", "video", "audio", "image"] as const) if (raw.includes(k)) return k;
  if (raw.includes("word") || raw.includes("doc")) return "doc";
  return EXT[extOf(r)] || "other";
}
function size(b?: number | null) { if (!b || b <= 0) return ""; const u = ["B", "KB", "MB", "GB"]; const i = Math.min(3, Math.floor(Math.log(b) / Math.log(1024))); const n = b / 1024 ** i; return `${n >= 10 || i === 0 ? Math.round(n) : n.toFixed(1)} ${u[i]}`; }
const n0 = (n: number) => n.toLocaleString("en-GB");
// ----

const KIND: Record<Kind, { label: string; icon: string; bg: string }> = {
  video: { label: "Video", icon: "play", bg: "#B45309" }, audio: { label: "Audio", icon: "headphones", bg: "#0F766E" }, image: { label: "Image", icon: "image", bg: "#4361EE" },
  pdf: { label: "PDF", icon: "file", bg: "#6D3FC4" }, doc: { label: "Document", icon: "file", bg: "#B4306B" }, other: { label: "File", icon: "file", bg: "#475569" },
};
const HEAD: Record<string, string> = {
  play: '<polygon points="6 3 20 12 6 21 6 3"></polygon>',
  headphones: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"></path>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"></rect><circle cx="9" cy="9" r="2"></circle><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"></path>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"></path><path d="M14 2v4a2 2 0 0 0 2 2h4"></path><path d="M10 9H8"></path><path d="M16 13H8"></path><path d="M16 17H8"></path>',
};
const kIcon = (k: Kind, w: number) => `<svg aria-hidden="true" width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex: none; display: block">${HEAD[KIND[k].icon]}</svg>`;
const TABS: [Tab, string][] = [["all", "All"], ["videos", "Videos"], ["documents", "Documents"], ["images", "Images"], ["audio", "Audio"], ["saved", "Saved"]];
const SORTS: [string, string][] = [["newest", "Newest"], ["popular", "Most viewed"], ["liked", "Most liked"], ["oldest", "Oldest"]];

const S = { tab: "all" as Tab, q: "", grade: "", sort: "newest", list: [] as R[], more: false, total: 0, counts: null as List["counts"], busy: false };

function meta(r: R) {
  const k = kindOf(r);
  const bits = [KIND[k].label, k === "video" || k === "audio" ? r.duration : size(r.file_size), r.pages ? `${r.pages} pages` : "", `${n0(r.views_count ?? r.views ?? 0)} views`].filter(Boolean);
  return bits.join(", ");
}
function tile(r: R) {
  const k = kindOf(r), saved = !!r.saved_by_current_user;
  return `<section class="cc" style="cursor: default"><a href="/resourses?id=${r.id}" style="color: inherit; text-decoration: none"><span class="cv" style="background: ${KIND[k].bg}; height: 84px">${kIcon(k, 26)}${kIcon(k, 104)}</span></a>
<span class="cb"><a href="/resourses?id=${r.id}" style="color: inherit; text-decoration: none"><b>${esc(r.title)}</b></a><span class="mu">${esc([courseLabel(r.category), levelLabel(r.difficulty)].filter(Boolean).join(", "))}</span><span class="mu">${esc(meta(r))}</span>
<span class="lb2" style="justify-content: space-between"><a class="tx" href="/resourses?id=${r.id}">Open</a><button type="button" class="ib s" data-a="save" data-v="${r.id}" aria-pressed="${saved}" aria-label="${saved ? "Unsave" : "Save"} ${esc(r.title)}" style="color: ${saved ? "#4361EE" : "#5A6278"}">${IC("bookmark", 16).replace('fill="none"', saved ? 'fill="currentColor"' : 'fill="none"')}</button></span></span></section>`;
}
function listHtml() {
  const empty = S.tab === "saved" ? none2("bookmark", "Nothing saved yet", "Tap the bookmark on a resource to keep it here.", `<button type="button" class="bt q" data-a="tab" data-v="all">See all resources</button>`)
    : S.q || S.grade ? none2("search", "Nothing matches", "Try another word, or All grades.", `<button type="button" class="bt q" data-a="clear">Clear the search</button>`)
      : none2("file", "No resources here yet", "Eschool adds videos, notes and past papers every week.");
  return S.list.length ? `<div class="g4 eqh">${S.list.map(tile).join("")}</div>${S.more ? `<div style="text-align: center; margin-top: 16px"><button type="button" class="bt q" data-a="more">Show more</button></div>` : ""}` : empty;
}
function query(offset = 0) {
  const p = new URLSearchParams();
  if (S.q.trim()) p.set("search", S.q.trim());
  if (S.grade) p.set("difficulty", S.grade);
  p.set("sort", S.sort);
  if (S.tab === "saved") p.set("saved", "1"); else if (S.tab !== "all") p.set("type", S.tab);
  p.set("limit", "24"); if (offset) p.set("offset", String(offset)); if (!offset) p.set("counts", "1");
  return `/api/resources?${p}`;
}
async function loadList(more = false) {
  const d = await api.old<List>(query(more ? S.list.length : 0));
  S.list = more ? [...S.list, ...d.resources] : d.resources; S.more = d.has_more; S.total = d.total; if (d.counts) S.counts = d.counts;
}
function drawList(main: HTMLElement) {
  main.innerHTML = head("Resources", "Videos, notes and past papers, prepared by Eschool.")
    + `<div class="fbar" style="flex-wrap: wrap"><label class="fld">${IC("search", 16)}<input type="search" id="rsQ" aria-label="Search resources" placeholder="Subject, title or topic" value="${esc(S.q)}" autocomplete="off"></label>
<div class="chs" role="group" aria-label="Type">${TABS.map(([k, l]) => `<button type="button" class="ch" aria-pressed="${S.tab === k}" data-a="tab" data-v="${k}">${l}${k === "saved" && S.counts?.saved ? ` (${S.counts.saved})` : ""}</button>`).join("")}</div>
<select class="inp" id="rsG" aria-label="Grade"><option value="">All grades</option>${Array.from({ length: 12 }, (_, i) => `<option value="grade-${i + 1}"${S.grade === `grade-${i + 1}` ? " selected" : ""}>Grade ${i + 1}</option>`).join("")}</select>
<select class="inp" id="rsS" aria-label="Sort">${SORTS.map(([k, l]) => `<option value="${k}"${S.sort === k ? " selected" : ""}>${l}</option>`).join("")}</select></div>
<div id="rsList" aria-live="polite">${listHtml()}</div>`;
}

async function toggle(r: R, what: "like" | "save") {
  const was = what === "like" ? r.liked_by_current_user : !!r.saved_by_current_user;
  const d = await api.old<{ liked?: boolean; likes?: number; saved?: boolean; saved_total?: number }>(`/api/resources/${r.id}/${what}`, { method: was ? "DELETE" : "POST" });
  if (what === "like") { r.liked_by_current_user = d.liked ?? !was; if (d.likes != null) { r.likes = d.likes; r.likes_count = d.likes; } }
  else { r.saved_by_current_user = d.saved ?? !was; if (S.counts && d.saved_total != null) S.counts.saved = d.saved_total; toast(r.saved_by_current_user ? "Saved" : "Removed from saved"); }
}

function player(r: R) {
  const k = kindOf(r), url = esc(r.file_url);
  const block = 'oncontextmenu="return false"';
  if (k === "video") return `<div style="background: #12172A; border-radius: 14px; overflow: hidden"><video src="${url}" controls controlsList="nodownload" playsinline ${block} style="display: block; width: 100%; max-height: 70vh; background: #000"></video></div>`;
  if (k === "audio") return `<section class="card" style="display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 28px"><i class="tile" style="width: 120px; height: 120px; border-radius: 24px; background: ${KIND.audio.bg}; color: #FFFFFF">${kIcon("audio", 48)}</i><b style="font-size: 17px">${esc(r.title)}</b><audio src="${url}" controls controlsList="nodownload" ${block} style="width: 100%"></audio></section>`;
  if (k === "image") return `<section class="card" style="padding: 12px; text-align: center"><img src="${url}" alt="${esc(r.title)}" ${block} style="max-width: 100%; max-height: 70vh; border-radius: 10px"></section>`;
  if (k === "pdf") return `<div style="background: #E9ECF3; border-radius: 14px; overflow: hidden"><iframe src="${url}#toolbar=0&navpanes=0" title="${esc(r.title)}" style="display: block; width: 100%; height: 72vh; border: 0"></iframe></div>`;
  return none2("file", `${KIND[k].label}: ${esc(r.file_name)}`, "This kind of file can't be shown on the page. Open it in its own app.", `<a class="bt q" href="${url}" target="_blank" rel="noopener">Open the file</a>`);
}
async function viewPage(main: HTMLElement, id: number) {
  let r: R;
  try { r = (await api.old<{ resource: R }>(`/api/resources/${id}`)).resource; } catch (e) { main.innerHTML = back("/resourses", "Resources") + none2("file", "This resource isn't here", errMsg(e, "It may have been removed."), `<a class="bt q" href="/resourses">See resources</a>`); return; }
  api.old<{ views: number }>(`/api/resources/${id}/view`, { method: "POST" }).then((d) => { if (d?.views != null) { r.views = d.views; r.views_count = d.views; } }).catch(() => undefined);
  const k = kindOf(r);
  const draw = () => {
    main.innerHTML = back("/resourses", "Resources") + head(esc(r.title), esc([courseLabel(r.category), levelLabel(r.difficulty), `${n0(r.views_count ?? r.views ?? 0)} views`, r.author ? `by ${r.author}` : ""].filter(Boolean).join(", ")) + ".")
      + `<div class="gm"><div class="st1">${player(r)}${r.description ? card("ab", "About this", `<p>${esc(r.description)}</p>`) : ""}</div>
<aside class="st1"><div style="display: flex; gap: 8px"><button type="button" class="pill${r.liked_by_current_user ? " on" : ""}" data-a="like" aria-pressed="${r.liked_by_current_user}">${IC("heart", 15).replace('fill="none"', r.liked_by_current_user ? 'fill="currentColor"' : 'fill="none"')}${r.liked_by_current_user ? "Liked" : "Like"} ${(r.likes_count ?? r.likes) ? `(${r.likes_count ?? r.likes})` : ""}</button><button type="button" class="pill${r.saved_by_current_user ? " on" : ""}" data-a="save1" aria-pressed="${!!r.saved_by_current_user}">${IC("bookmark", 15).replace('fill="none"', r.saved_by_current_user ? 'fill="currentColor"' : 'fill="none"')}${r.saved_by_current_user ? "Saved" : "Save"}</button></div>
${card("dt", "Details", `<ul class="rl"><li><span class="gr mu">Type</span><b>${KIND[k].label}</b></li>${size(r.file_size) ? `<li><span class="gr mu">Size</span><b>${size(r.file_size)}</b></li>` : ""}${r.upload_date ? `<li><span class="gr mu">Added</span><b>${new Date(r.upload_date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</b></li>` : ""}</ul>`)}
${card("gk", "Good to know", `<p class="mu">Resources open here only. They can't be downloaded. Use My notes at the top to write down what you learn.</p>`)}</aside></div>`;
  };
  draw();
  onAct(main, async (a) => { try { if (a === "like") await toggle(r, "like"); else if (a === "save1") await toggle(r, "save"); else return; draw(); } catch (e) { toast(errMsg(e)); } });
}

export async function renderResourcesWeb(root: HTMLElement, s: Shell) {
  const main = learnerFrame(root, s, "resources", "resourses", "Resources");
  const q = new URLSearchParams(location.search);
  if (q.get("id")) return viewPage(main, Number(q.get("id")));
  const t = q.get("tab") as Tab | null; if (t && TABS.some(([k]) => k === t)) S.tab = t;
  try { await loadList(); } catch (e) { failPage(main, "Resources", e); return; }
  drawList(main);
  const refresh = async () => { try { await loadList(); } catch (e) { toast(errMsg(e)); } const l = document.getElementById("rsList"); if (l) l.innerHTML = listHtml(); };
  let tq = 0;
  main.addEventListener("input", (ev) => { const el = ev.target as HTMLInputElement; if (el.id !== "rsQ") return; S.q = el.value; clearTimeout(tq); tq = window.setTimeout(() => void refresh(), 300); });
  main.addEventListener("change", (ev) => { const el = ev.target as HTMLSelectElement; if (el.id === "rsG") S.grade = el.value; else if (el.id === "rsS") S.sort = el.value; else return; void refresh(); });
  onAct(main, async (a, v) => {
    try {
      if (a === "tab") { S.tab = v as Tab; history.replaceState(null, "", S.tab === "all" ? "/resourses" : `/resourses?tab=${S.tab}`); await loadList(); drawList(main); }
      else if (a === "clear") { S.q = ""; S.grade = ""; await loadList(); drawList(main); }
      else if (a === "more") { await loadList(true); document.getElementById("rsList")!.innerHTML = listHtml(); }
      else if (a === "save") {
        const r = S.list.find((x) => x.id === Number(v)); if (!r) return;
        await toggle(r, "save");
        if (S.tab === "saved" && !r.saved_by_current_user) S.list = S.list.filter((x) => x !== r);
        drawList(main);
      }
    } catch (e) { toast(errMsg(e)); }
  });
}
