import * as Page from "@/legacy/shell/Teachers";
import { oldLearnerRoute, siteCurrency } from "@/legacy/shell/oldLearnerRoute";

/** Find a teacher: the old page (templates/Learner/teachers.html on body.html), unchanged. */
export const GET = (request: Request) =>
  oldLearnerRoute(request, "/teachers", Page, async (c) => ({ text: { currency: await siteCurrency() }, flags: { has_parent: Boolean(c.has_parent) } }));
