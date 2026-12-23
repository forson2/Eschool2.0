import "@/legacy/fonts/fronten";

import { ROLE_LABELS, type Role } from "@eschool/shared";

import { PublicLayout } from "@/components/PublicLayout";
import { requireRole } from "@/lib/auth";

/**
 * TEMPORARY: each role's dashboard is ported from the old templates (Learner/body.html + dashboard.html,
 * Teacher/teacher-body.html + teacher_dashboard.html, ...) in the next part. Until then this page only
 * confirms the sign-in worked, inside the old site's top bar.
 */
export async function RoleHome({ role }: { role: Role }) {
  const user = await requireRole(role);
  return (
    <PublicLayout here="">
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "110px 20px 60px", fontFamily: "var(--font-body)" }}>
        <div style={{ maxWidth: 520, textAlign: "center", background: "#fff", borderRadius: 22, boxShadow: "var(--shadow-sm)", padding: "40px 32px" }}>
          <h1 style={{ fontFamily: "var(--font-display)", margin: "0 0 10px" }}>Hello, {user.firstname}</h1>
          <p style={{ color: "var(--text-gray)", lineHeight: 1.6, margin: 0 }}>
            You are signed in as a {ROLE_LABELS[role].toLowerCase()}. Your dashboard is being moved to the new Eschool
            and will look exactly like before.
          </p>
        </div>
      </div>
    </PublicLayout>
  );
}
