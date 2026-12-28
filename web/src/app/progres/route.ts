import { learnerPage } from "@/legacy/shell/learner";
import * as Progres from "@/legacy/shell/Progres";
import { kitPage } from "@/legacy/shell/kitPage";

/**
 * Progress: the learner design's "Progress (website)" screen (drawn in the browser, see legacy/shell/kitPage.ts).
 * The original page is still at /progres?old=1.
 */
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("old") === "1") {
    return learnerPage(Progres, "/progres", { othersToTheirHome: false });
  }
  return kitPage("progres", "/progres", "Progress");
}
