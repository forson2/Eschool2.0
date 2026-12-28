import { learnerPage } from "@/legacy/shell/learner";
import * as Messages from "@/legacy/shell/Messages";
import { kitPage } from "@/legacy/shell/kitPage";
import { forwardToOldApp } from "@/lib/legacy";

/**
 * Messages and Friends: the learner design's screens, drawn in the browser (see legacy/shell/kitPage.ts).
 * The old page (templates/Learner/messages.html on body.html) is still at /messages?old=1.
 */
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("old") !== "1") return kitPage("messages", "/messages", "Messages");
  const r = await forwardToOldApp(request, "/messages");
  if (!r.headers.get("x-eschool-template")) return r;   // signed out: the old route's redirect
  return learnerPage(Messages, "/messages");
}
