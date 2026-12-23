/**
 * Fills the markers in an old Learner page (made by tools/port_learner.py) with the person's values,
 * written exactly the way Jinja wrote them in the old app.
 */

/** Jinja's autoescape (markupsafe.escape). */
export function jinjaEscape(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&#34;").replace(/'/g, "&#39;");
}

/** Python's json.dumps(sort_keys=True, ensure_ascii=True) with its default ", " / ": " separators. */
function pyJson(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : JSON.stringify(value);
  if (typeof value === "string") {
    return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  }
  if (Array.isArray(value)) return "[" + value.map(pyJson).join(", ") + "]";
  const obj = value as Record<string, unknown>;
  return "{" + Object.keys(obj).sort().map((k) => pyJson(k) + ": " + pyJson(obj[k])).join(", ") + "}";
}

/** Jinja's |tojson in Flask (htmlsafe_json_dumps). */
export function jinjaToJson(value: unknown): string {
  return pyJson(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/'/g, "\\u0027");
}

export type Values = {
  text: Record<string, unknown>; json: Record<string, unknown>; flags: Record<string, boolean>;
  /** lists of script addresses: {% for src in x %}\n<script src="{{ src }}"></script>\n{% endfor %} */
  scripts?: Record<string, string[]>;
};

export function fill(html: string, v: Values): string {
  html = html.replace(/@@if:(\w+)@@([\s\S]*?)@@else:\1@@([\s\S]*?)@@endif:\1@@/g, (_, name, yes, no) =>
    v.flags[name] ? yes : no);
  html = html.replace(/@@scripts:(\w+)@@/g, (_, name) => {
    const list = v.scripts?.[name];
    if (!list) throw new Error(`no value for @@scripts:${name}@@`);
    return list.map((src) => `\n<script src="${jinjaEscape(src)}"></script>\n`).join("");
  });
  return html.replace(/@@(text|json):(\w+)@@/g, (_, kind, name) => {
    const src = kind === "text" ? v.text : v.json;
    if (!(name in src)) throw new Error(`no value for @@${kind}:${name}@@`);
    return kind === "text" ? jinjaEscape(src[name]) : jinjaToJson(src[name]);
  });
}
