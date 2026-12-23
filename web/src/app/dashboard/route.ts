import * as Dashboard from "@/legacy/shell/Dashboard";
import { learnerPage } from "@/legacy/shell/learner";

/** The learner dashboard: the old page (templates/Learner/dashboard.html on body.html), unchanged. */
export async function GET() {
  return learnerPage(Dashboard, "/dashboard");
}
