import { forwardToOldApp } from "@/lib/legacy";

/** /teacher-live/studio/<class>: the old live studio page for a teacher's class, unchanged. */
export const GET = (request: Request) => forwardToOldApp(request);
