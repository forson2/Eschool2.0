import * as Page from "@/legacy/shell/Plans";
import { oldLearnerRoute, siteCurrency } from "@/legacy/shell/oldLearnerRoute";

/** Your Eschool plan: the old page (templates/Learner/plans.html on body.html), unchanged. */
export const GET = (request: Request) =>
  oldLearnerRoute(request, "/plans", Page, async (c) => ({ text: { currency: await siteCurrency() }, flags: { has_parent: Boolean(c.has_parent) } }));
