import { kitPage } from "@/legacy/shell/kitPage";

/** Goals: the learner design's "Goals (website)" screen and its "Set a goal" form (see legacy/shell/kitPage.ts). */
export async function GET() {
  return kitPage("goals", "/goals", "Goals");
}
