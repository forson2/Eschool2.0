import { learnerPage } from "@/legacy/shell/learner";
import * as Progres from "@/legacy/shell/Progres";

/**
 * The progress page: the old page (templates/Learner/progres.html on body.html), unchanged. Its numbers come
 * from the learner's saved course progress (/api/storage) and the EP endpoints, as on the old site.
 */
export async function GET() {
  return learnerPage(Progres, "/progres", { othersToTheirHome: false });
}
