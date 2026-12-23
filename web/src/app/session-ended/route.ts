import { NextResponse, type NextRequest } from "next/server";
import { redirectTo } from "@/lib/redirect";

/** The API said this sign-in is no longer valid (signed out on another device, account suspended...).
 *  Clear the cookies here, otherwise /Login would bounce straight back to the dashboard. */
export function GET(request: NextRequest) {
  const res = redirectTo("/Login");
  for (const name of ["es_at", "es_rt", "es_keep", "es_sticky"]) res.cookies.delete(name);
  return res;
}
