import { forwardToOldApp } from "@/lib/legacy";

/** /admin-live: the old admin page (Live classes), rendered by the API from templates/Admin (with Jinja, as the old app did), unchanged. */
export const GET = (request: Request) => forwardToOldApp(request, "/admin-live");
