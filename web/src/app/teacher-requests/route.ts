import { kitPage } from "@/legacy/shell/kitPage";

/** The teacher's lesson requests, as the teacher design's "Requests (website)" screen draws it (see legacy/shell/kitPage.ts). */
export async function GET() {
  return kitPage("teacher-requests", "/teacher-requests", "Requests", "teacher");
}
