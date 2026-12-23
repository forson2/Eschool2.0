import { forwardToOldApp } from "@/lib/legacy";

/** The old /notifications/<id>/read, /notifications/read-all and /notifications/clear-read. */
const handle = (request: Request) => forwardToOldApp(request);
export { handle as GET, handle as POST };
