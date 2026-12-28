// The website's pages drawn from the newer website designs (learner, teacher and admin), in the browser, from the
// same data as the app. Each page draws its own frame (ldash.ts, lframe.ts, tframe.ts, aframe.ts).
import { renderHelpWeb, renderNotificationsWeb, renderProfileWeb, renderSearchWeb, renderSettingsWeb } from "./laccount";
import { renderPlansWeb, renderTeachersWeb } from "./lteachers";
import { renderStrategiesWeb } from "./lstrategies";
import { renderActivitiesWeb } from "./lactivities";
import { renderResourcesWeb } from "./lresources";
import { renderCareerWeb } from "./lcareer";
import { renderLiveWeb } from "./llive";
import { renderMessagesWeb } from "./lmessages";
import { renderScheduleWeb } from "./lschedule";
import { boot, type Shell } from "./api";
import { renderAdminOverviewWeb, renderAdminPaymentsWeb, renderAdminSupportWeb, renderAdminUsersWeb } from "./apages";
import { renderCoursesWeb } from "./lcourses";
import { renderLearnerDashboard } from "./ldash";
import { renderAchievementsWeb, renderGoalsWeb, renderLeaderboardWeb, renderPointsWeb, renderProgressWeb } from "./lpages";
import { renderTeacherDashboardWeb } from "./tdash";
import { renderTeacherRequestsWeb } from "./treq";

const DESIGNED: Record<string, (root: HTMLElement, s: Shell) => Promise<void>> = {
  dashboard: renderLearnerDashboard,
  courses: (root: HTMLElement, sh: Shell) => { const q = new URLSearchParams(location.search); return q.get("tab") === "activities" || q.get("game") ? renderActivitiesWeb(root, sh) : renderCoursesWeb(root, sh); },
  resourses: renderResourcesWeb,
  strategies: renderStrategiesWeb,
  teachers: renderTeachersWeb,
  plans: renderPlansWeb,
  profile: renderProfileWeb,
  settings: renderSettingsWeb,
  support: renderHelpWeb,
  notifications: renderNotificationsWeb,
  search: renderSearchWeb,
  progres: renderProgressWeb,
  goals: renderGoalsWeb,
  schedule: renderScheduleWeb,
  messages: renderMessagesWeb,
  live: renderLiveWeb,
  careerD: renderCareerWeb,
  leaderboard: renderLeaderboardWeb,
  points: renderPointsWeb,
  achievements: renderAchievementsWeb,
  "teacher-dashboard": renderTeacherDashboardWeb,
  "teacher-requests": renderTeacherRequestsWeb,
  "admin-dashboard": renderAdminOverviewWeb,
  "admin-users": renderAdminUsersWeb,
  "admin-payments": renderAdminPaymentsWeb,
  admin_support: renderAdminSupportWeb,
};

function start() {
  const s = boot();
  const root = document.getElementById("kwRoot");
  const own = DESIGNED[root?.dataset.page ?? ""];
  if (!root || !own) return;
  own(root, s).catch((e) => {
    document.getElementById("main")?.insertAdjacentHTML("beforeend", `<p role="alert" class="err" style="margin-top:12px">Couldn't load this page. ${String(e?.message ?? "")} Refresh to try again.</p>`);
  });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
else start();
