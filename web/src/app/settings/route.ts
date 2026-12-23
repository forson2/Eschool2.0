import { learnerPage } from "@/legacy/shell/learner";
import * as Settings from "@/legacy/shell/Settings";
import { forwardToOldApp } from "@/lib/legacy";

/** The settings page: the old page (templates/Learner/settings.html on body.html), unchanged. */
export async function GET(request: Request) {
  const r = await forwardToOldApp(request, "/settings" + new URL(request.url).search);
  if (!r.headers.get("x-eschool-template")) return r;   // signed out, or a parent (the old route sends them on)
  return learnerPage(Settings, "/settings", { othersToTheirHome: false });
}
