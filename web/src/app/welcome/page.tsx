import "@/legacy/fonts/welcome";

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ROLE_HOME } from "@eschool/shared";

import { css } from "@/legacy/assets";
import { Welcome } from "@/legacy/markup/Welcome";
import { WelcomeBadge } from "@/legacy/markup/WelcomeBadge";
import { WelcomeNote } from "@/legacy/markup/WelcomeNote";
import { WelcomeScript } from "@/legacy/scripts/WelcomeScript";
import { getCurrentUser } from "@/lib/auth";
import { apiFetch } from "@/lib/session";

export const metadata: Metadata = { title: "Welcome to Eschool" };
export const dynamic = "force-dynamic";

type WelcomeData = {
  firstname: string;
  grades: string[];
  careers: unknown[];
  badge_url: string | null;
  country_name: string;
  courses_ready: boolean;
};

/** First steps for a new learner: grade, dream career, then their badge picture (old Learner/welcome.html). */
export default async function WelcomePage() {
  const user = await getCurrentUser();
  if (user.role !== "student") redirect(ROLE_HOME[user.role]);
  const r = await apiFetch("/welcome");
  if (!r.ok) redirect("/session-ended");
  const w: WelcomeData = await r.json();
  const T = (kind: string) => (kind === "firstname" ? w.firstname : kind === "country_name" ? w.country_name : w.badge_url ?? "");
  return (
    <>
      <link rel="stylesheet" href={css("welcome")} precedence="page" />
      <link rel="stylesheet" href="/legacy/kit/welcome-skin.css?v=1" precedence="page" />
      <Welcome
        T={T}
        grades={w.grades}
        note={w.country_name && !w.courses_ready ? <WelcomeNote T={T} /> : null}
        badge={w.badge_url ? <WelcomeBadge T={T} /> : null}
      />
      <WelcomeScript careers={w.careers} coursesReady={w.courses_ready} />
    </>
  );
}
