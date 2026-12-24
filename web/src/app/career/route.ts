import { forwardToOldApp } from "@/lib/legacy";

/** /career: the old app's redirect (to its page), as it answered. */
export const GET = (request: Request) => forwardToOldApp(request, "/career");
