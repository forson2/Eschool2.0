import { forwardToOldApp } from "@/lib/legacy";

/** Every old /api/... address, answered by the old code on the API (see lib/legacy.ts). */
const handle = (request: Request) => forwardToOldApp(request);
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
