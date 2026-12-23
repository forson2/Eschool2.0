import { forwardToOldApp } from "@/lib/legacy";

/** The old site's other address for the progress page: it sends people to /progres. */
export async function GET(request: Request) {
  return forwardToOldApp(request, "/progress");
}
