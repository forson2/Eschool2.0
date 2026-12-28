// The browser side of the website talks to the same old /api/... addresses as the app, through this site.
import type { EschoolApi, LearnerShell } from "@eschool/shared";

export type Shell = LearnerShell & { country_name?: string; quote_text?: string; quote_author?: string };

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch(path, {
    method: init.method ?? "GET",
    credentials: "same-origin",
    headers: { "X-Requested-With": "XMLHttpRequest", ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (r.status === 401) { location.href = "/session-ended"; throw new ApiError(401, "Please sign in again."); }
  const type = r.headers.get("content-type") ?? "";
  const data = type.includes("json") ? await r.json() : await r.text();
  if (!r.ok) throw new ApiError(r.status, (data && typeof data === "object" && "message" in data ? String((data as { message: unknown }).message) : "") || `Something went wrong (${r.status}).`);
  return data as T;
}

/** Just enough of the app's API client for the app's own data helpers (lib/courses, lib/progress, lib/schedule). */
export const api = {
  old: <T>(path: string, init?: { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown }) => call<T>(path, init),
  oldText: (path: string) => call<string>(path),
} as unknown as EschoolApi;

/** What the page was drawn with (the server puts it in the page). */
export const boot = (): Shell => (window as unknown as { __ES: Shell }).__ES;
