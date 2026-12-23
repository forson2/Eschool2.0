import "@/legacy/fonts/fronten";

import { PublicLayout } from "@/components/PublicLayout";
import { css } from "@/legacy/assets";
import { Learn } from "@/legacy/markup/Learn";
import { LearnScript } from "@/legacy/scripts/LearnScript";
import { comma, compact, pick } from "@/legacy/values";
import { apiRaw } from "@/lib/session";

export const dynamic = "force-dynamic";

/** The public home page (old Home/learn.html) with live numbers. Signed-in people are sent home by the proxy. */
export default async function Home() {
  let stats: unknown = {};
  try {
    const r = await apiRaw("/api/home-stats");
    if (r.ok) stats = await r.json();
  } catch {
    // any number the API can't give shows as 0, as before
  }
  const T = (kind: string, key: string) => {
    if (kind === "year") return String(new Date().getFullYear());
    const v = pick(stats, key);
    if (kind === "compact") return compact(v);
    if (kind === "comma") return comma(v);
    return String(Math.trunc(Number(v) || 0)); // "int"
  };
  return (
    <PublicLayout here="/">
      <link rel="stylesheet" href={css("learn")} precedence="page" />
      <Learn T={T} />
      <LearnScript />
    </PublicLayout>
  );
}
