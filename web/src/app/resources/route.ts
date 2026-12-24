import { forwardToOldApp } from "@/lib/legacy";

/** /resources: the old app's redirect (to its page), as it answered. */
export const GET = (request: Request) => forwardToOldApp(request, "/resources");
