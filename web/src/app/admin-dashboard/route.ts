import { kitPage } from "@/legacy/shell/kitPage";

/** The admin overview, as the admin design's "Overview (website)" screen draws it (see legacy/shell/kitPage.ts). */
export async function GET() {
  return kitPage("admin-dashboard", "/admin-dashboard", "Overview", "admin");
}
