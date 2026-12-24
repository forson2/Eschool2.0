import { forwardToOldApp } from "@/lib/legacy";
import { serveOldPage } from "@/legacy/pages/render";
import { learnerPage } from "@/legacy/shell/learner";
import * as LearnerSupport from "@/legacy/shell/Support";

/**
 * /support, as the old route decides: visitors get the public support page (templates/Home), parents and teachers
 * are sent to their own, and learners get Help & Support (templates/Learner/support.html on body.html), unchanged,
 * with the real EP rules the old route passed to it.
 */
async function handle(request: Request) {
  const r = await forwardToOldApp(request, "/support");
  if (r.headers.get("x-eschool-template") === "Learner/support.html") {
    const { context } = (await r.json()) as { context: { ep_rules?: unknown } };
    return learnerPage(LearnerSupport, "/support", { othersToTheirHome: false, extra: { json: { ep_rules: context.ep_rules ?? {} } } });
  }
  return serveOldPage(request, r);
}
export const GET = handle;
export const POST = handle;
