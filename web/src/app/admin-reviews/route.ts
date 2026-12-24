import { forwardToOldApp } from "@/lib/legacy";

/** /admin-reviews: the old admin page (Reviews & community), rendered by the API from templates/Admin (with Jinja, as the old app did), unchanged. */
export const GET = (request: Request) => forwardToOldApp(request, "/admin-reviews");
