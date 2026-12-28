import * as Page from "@/legacy/shell/Plans";
import { kitPage } from "@/legacy/shell/kitPage";
import { oldLearnerRoute, siteCurrency } from "@/legacy/shell/oldLearnerRoute";

/** Plans: the learner design's screens, drawn in the browser (see legacy/shell/kitPage.ts). The old page is still at /plans?old=1. */
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("old") !== "1") return kitPage("plans", "/plans", "Plans");
  return oldLearnerRoute(request, "/plans", Page, async (c) => ({ text: { currency: await siteCurrency() }, flags: { has_parent: Boolean(c.has_parent) } }));
}
