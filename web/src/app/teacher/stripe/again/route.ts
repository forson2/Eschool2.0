import { forwardToOldApp } from "@/lib/legacy";

/** /teacher/stripe/again: where Stripe sends a teacher whose payout setup link ran out; the old code makes a new one. */
export const GET = (request: Request) => forwardToOldApp(request, "/teacher/stripe/again");
