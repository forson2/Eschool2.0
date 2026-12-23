import { learnerPage } from "@/legacy/shell/learner";
import * as Messages from "@/legacy/shell/Messages";
import { forwardToOldApp } from "@/lib/legacy";

/** The messages page: the old page (templates/Learner/messages.html on body.html), unchanged. */
export async function GET(request: Request) {
  const r = await forwardToOldApp(request, "/messages");
  if (!r.headers.get("x-eschool-template")) return r;   // signed out: the old route's redirect
  return learnerPage(Messages, "/messages");
}
