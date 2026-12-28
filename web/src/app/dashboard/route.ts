import { kitPage } from "@/legacy/shell/kitPage";

/** The learner dashboard, as the learner design's "Dashboard (website)" screen draws it (see legacy/shell/kitPage.ts). */
export async function GET() {
  return kitPage("dashboard", "/dashboard", "Dashboard");
}
