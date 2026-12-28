import * as Page from "@/legacy/shell/Resourses";
import { kitPage } from "@/legacy/shell/kitPage";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";

/** Resources: the learner design's screens, drawn in the browser (see legacy/shell/kitPage.ts). The old page is still at /resourses?old=1. */
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("old") !== "1") return kitPage("resourses", "/resourses", "Resources");
  return oldLearnerRoute(request, "/resourses", Page);
}
