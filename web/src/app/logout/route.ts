import { NextResponse, type NextRequest } from "next/server";

import { ACCESS_COOKIE, FLASH_COOKIE, KEEP_COOKIE, REFRESH_COOKIE, serverApi } from "@/lib/session";
import { redirectTo } from "@/lib/redirect";

/** Sign out (old /logout): ends this device's sign-in and goes to /Login. A GET from another website
 *  (like a hidden image) doesn't sign anyone out; it just goes home, as before. */
async function logout(request: NextRequest) {
  if (request.method === "GET" && request.headers.get("sec-fetch-site") === "cross-site") {
    return redirectTo("/");
  }
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  if (refresh) {
    try {
      await (await serverApi()).logout(refresh);
    } catch {
      // signed out here anyway
    }
  }
  const res = redirectTo("/Login", 303);
  for (const n of [ACCESS_COOKIE, REFRESH_COOKIE, KEEP_COOKIE, FLASH_COOKIE, "es_sticky"]) res.cookies.delete(n); // (old session.clear())
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export { logout as GET, logout as POST };
