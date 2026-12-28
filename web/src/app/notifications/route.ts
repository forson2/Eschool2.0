import { kitPage } from "@/legacy/shell/kitPage";
import { forwardToOldApp } from "@/lib/legacy";

/**
 * /notifications: opened in the browser by a learner, the learner design's Notifications page (see
 * legacy/shell/kitPage.ts); asked for by a page's script (the teacher pages' bell reads it here), the old answer.
 */
export function GET(request: Request) {
  const page = (request.headers.get("accept") || "").includes("text/html") && !request.headers.get("x-requested-with");
  if (!page || new URL(request.url).searchParams.get("old") === "1") return forwardToOldApp(request);
  return kitPage("notifications", "/notifications", "Notifications", "student", () => forwardToOldApp(request));
}
