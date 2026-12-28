import { learnerPage } from "@/legacy/shell/learner";
import * as Settings from "@/legacy/shell/Settings";
import { kitPage } from "@/legacy/shell/kitPage";
import { forwardToOldApp } from "@/lib/legacy";

/** Settings: the learner design's screens (see legacy/shell/kitPage.ts). The old page is still at /settings?old=1. */
async function old(request: Request) {
  const r = await forwardToOldApp(request, "/settings" + new URL(request.url).search);
  if (!r.headers.get("x-eschool-template")) return r;   // signed out, or a parent (the old route sends them on)
  return learnerPage(Settings, "/settings", { othersToTheirHome: false });
}
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("old") === "1") return old(request);
  return kitPage("settings", "/settings", "Settings", "student", () => old(request));
}
