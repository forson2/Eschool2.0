// Building blocks of the learner website, drawn exactly as the learner design's website row has them
// (the same inline styles as Web-Dashboard.dc.html and the other Web-*.dc.html screens).
import { ICON } from "./icons";

export const C = {
  page: "#F1F4FC", card: "#FFFFFF", ink: "#14193B", soft: "#555C7D", blue: "#4361EE", link: "#3451D9", tint: "#E4EAFD",
  line: "#DDE2F0", fill: "#EDF0F9", amber: "#F9B233", good: "#14713A", goodBg: "#DDF5E5", bad: "#C42B2B", badBg: "#FDE5E5",
  warn: "#7A4B00", warnBg: "#FFF1D2",
};

export const esc = (v: unknown) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** An icon from the design, recoloured and resized. */
export function icon(name: string, color?: string, size?: number): string {
  let s = ICON[name] ?? "";
  if (color) s = s.replace(/stroke="#[0-9A-Fa-f]{3,6}"/g, `stroke="${color}"`);
  if (size) s = s.replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`);
  return s;
}

/** A Font Awesome icon (the course catalog names its icons that way). */
export const fa = (name: string, style = "fas", color = "#FFFFFF", size = 20) =>
  `<i class="${esc(style)} ${esc(name)}" aria-hidden="true" style="color:${color};font-size:${size}px;line-height:1"></i>`;

// ---------------------------------------------------------------- text
export const h1 = (t: string, big = false) =>
  `<h1 style="margin:0;font-family:Gabarito,sans-serif;font-weight:700;color:${C.ink};font-size:${big ? 40 : 28}px;line-height:${big ? 44 : 32}px">${t}</h1>`;
export const h2 = (t: string) => `<h2 style="margin:0;font-family:Gabarito,sans-serif;font-size:22px;line-height:28px;font-weight:700;color:${C.ink};">${t}</h2>`;
export const h3 = (t: string) => `<h3 style="margin:0;font-family:Gabarito,sans-serif;font-size:18px;line-height:24px;font-weight:700;color:${C.ink};">${t}</h3>`;
export const p = (t: string, o: { size?: number; weight?: number; color?: string; extra?: string } = {}) => {
  const size = o.size ?? 14;
  const lh = size === 12 ? 16 : size === 16 ? 24 : size === 22 ? 28 : 20;
  return `<p style="margin:0;font-size:${size}px;line-height:${lh}px;font-weight:${o.weight ?? 400};color:${o.color ?? C.ink};${o.extra ?? ""}">${t}</p>`;
};
export const sub = (t: string) => p(t, { size: 12, color: C.soft });
export const stack = (inner: string, gap = 2, extra = "") => `<div style="display:flex;flex-direction:column;gap:${gap}px;min-width:0;${extra}">${inner}</div>`;
export const row = (inner: string, extra = "") => `<div style="display:flex;align-items:center;gap:12px;min-width:0;${extra}">${inner}</div>`;

// ---------------------------------------------------------------- blocks
export const card = (inner: string, extra = "") =>
  `<div style="background:${C.card};border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:12px;min-width:0;box-sizing:border-box;${extra}">${inner}</div>`;
export const section = (title: string, inner: string, link?: { label: string; href: string }) =>
  `<section style="display:flex;flex-direction:column;gap:16px;min-width:0">${
    link
      ? `<div style="display:flex;align-items:center;gap:12px;min-width:0;justify-content:space-between;">${h2(title)}<a href="${esc(link.href)}" style="display:flex;align-items:center;min-height:44px;margin:-10px 0;color:${C.link};font-weight:600;text-decoration:none;flex:none">${esc(link.label)}</a></div>`
      : h2(title)
  }${inner}</section>`;
export const tile = (inner: string, bg: string, size = 44) =>
  `<div aria-hidden="true" style="width:${size}px;height:${size}px;flex:none;border-radius:12px;background:${bg};display:flex;align-items:center;justify-content:center">${inner}</div>`;
export const bar = (pct: number, color: string = C.blue, label = "Progress") => {
  const v = Math.max(0, Math.min(100, Math.round(pct)));
  return `<div role="progressbar" aria-label="${esc(label)}" aria-valuenow="${v}" aria-valuemin="0" aria-valuemax="100" style="height:8px;border-radius:8px;background:${C.line};overflow:hidden;width:100%"><div style="width:${v}%;height:100%;border-radius:8px;background:${color}"></div></div>`;
};
export const tag = (t: string, kind: "good" | "warn" | "bad" | "info" | "muted" = "warn") => {
  const [bg, fg] = { good: [C.goodBg, C.good], warn: [C.warnBg, C.warn], bad: [C.badBg, C.bad], info: [C.tint, C.ink], muted: [C.fill, C.soft] }[kind];
  return `<span style="flex:none;padding:4px 8px;border-radius:8px;background:${bg};color:${fg};font-size:12px;line-height:16px;font-weight:600;white-space:nowrap">${esc(t)}</span>`;
};
export const button = (label: string, o: { href?: string; kind?: "primary" | "soft" | "quiet" | "amber"; attrs?: string; full?: boolean } = {}) => {
  const [bg, fg] = { primary: [C.blue, "#FFFFFF"], soft: [C.tint, C.ink], quiet: [C.fill, C.ink], amber: [C.amber, C.ink] }[o.kind ?? "quiet"];
  const style = `min-height:44px;box-sizing:border-box;padding:8px 16px;border:0;border-radius:12px;background:${bg};color:${fg};display:flex;align-items:center;justify-content:center;gap:8px;font:600 14px/20px 'Open Sans',sans-serif;text-align:center;text-decoration:none;cursor:pointer;${o.full ? "width:100%;" : "flex:none;"}`;
  return o.href ? `<a href="${esc(o.href)}" style="${style}" ${o.attrs ?? ""}>${label}</a>` : `<button type="button" style="${style}" ${o.attrs ?? ""}>${label}</button>`;
};
export const note = (t: string, kind: "warn" | "info" | "bad" = "warn") => {
  const [bg, fg] = { warn: [C.warnBg, C.warn], info: [C.tint, C.ink], bad: [C.badBg, C.bad] }[kind];
  return `<div style="display:flex;align-items:flex-start;gap:12px;min-width:0;background:${bg};border-radius:12px;padding:12px;">${kind === "warn" ? icon("flame", fg) : ""}${p(t, { color: fg, extra: "flex:1" })}</div>`;
};
export const empty = (t: string, action?: { label: string; href: string }) =>
  card(`${p(t, { color: C.soft, extra: "text-align:center" })}${action ? `<div style="display:flex;justify-content:center">${button(esc(action.label), { href: action.href, kind: "primary" })}</div>` : ""}`, "align-items:stretch;padding:24px 16px");

/** A person's badge picture (the server draws learners' pictures as badges). */
export const avatar = (url: string | null | undefined, initials: string, size = 40) =>
  url
    ? `<img src="${esc(url)}" alt="" width="${size}" height="${size}" style="width:${size}px;height:${size}px;flex:none;border-radius:50%;object-fit:cover;display:block">`
    : `<div aria-hidden="true" style="width:${size}px;height:${size}px;flex:none;border-radius:50%;background:${C.tint};color:${C.ink};display:flex;align-items:center;justify-content:center;font-weight:600;font-size:${Math.round(size / 2.8)}px">${esc(initials)}</div>`;
