import { kitPage } from "@/legacy/shell/kitPage";

/** The teacher dashboard, as the teacher design's "Dashboard (website)" screen draws it (see legacy/shell/kitPage.ts). */
export async function GET() {
  return kitPage("teacher-dashboard", "/teacher-dashboard", "Dashboard", "teacher");
}
