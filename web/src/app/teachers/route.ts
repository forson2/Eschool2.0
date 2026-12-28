import * as Page from "@/legacy/shell/Teachers";
import { kitPage } from "@/legacy/shell/kitPage";
import { oldLearnerRoute, siteCurrency } from "@/legacy/shell/oldLearnerRoute";

/** Teachers: the learner design's screens, drawn in the browser (see legacy/shell/kitPage.ts). The old page is still at /teachers?old=1. */
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("old") !== "1") return kitPage("teachers", "/teachers", "Teachers");
  return oldLearnerRoute(request, "/teachers", Page, async (c) => ({ text: { currency: await siteCurrency() }, flags: { has_parent: Boolean(c.has_parent) } }));
}
