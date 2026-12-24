import * as Page from "@/legacy/shell/Points";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";
import { apiFetch } from "@/lib/session";

/** Eschool Points: the old page (templates/Learner/points.html on body.html), unchanged. */
export const GET = (request: Request) =>
  oldLearnerRoute(request, "/points", Page, async () => {
    const s = (await (await apiFetch("/learner-shell")).json()) as { firstname?: string; lastname?: string };
    // the old page's avatar initials: the first character of each name ([:1], as Jinja took it)
    return { json: { first_initial: Array.from(s.firstname || "")[0] ?? "", last_initial: Array.from(s.lastname || "")[0] ?? "" } };
  });
