import { forwardToOldApp } from "@/lib/legacy";

/** /notifications: the old list of the person's notifications (the teacher pages' bell reads it here), unchanged. */
export const GET = (request: Request) => forwardToOldApp(request);
