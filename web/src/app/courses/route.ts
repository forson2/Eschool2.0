import { forwardToOldApp } from "@/lib/legacy";
import * as Courses from "@/legacy/shell/Courses";
import { learnerPage } from "@/legacy/shell/learner";

type Ctx = {
  learner_grade: string; course_country: string; course_country_name: string;
  courses_ready: boolean; courses_coming: boolean; course_scripts: string[];
};

/**
 * The courses page: the old page (templates/Learner/courses.html on body.html), unchanged.
 * The old /courses route runs on the API and says which case it is (courses ready, choose a country,
 * no courses yet, coming soon) and with which values; the page is that case's old HTML.
 */
export async function GET(request: Request) {
  const r = await forwardToOldApp(request, "/courses");
  if (!r.headers.get("x-eschool-template")) return r;   // signed out, or a redirect: as the old app answered
  const { context: c } = (await r.json()) as { context: Ctx };
  const kase = c.courses_ready ? "ready" : !c.course_country ? "choose" : !c.courses_coming ? "none" : "coming";
  return learnerPage(Courses.VARIANTS[kase], "/courses", {
    othersToTheirHome: false,
    extra: {
      text: {
        course_country_name: c.course_country_name,
        course_country_label: c.course_country !== "OT" ? c.course_country_name : "your country",
      },
      json: { learner_grade: c.learner_grade || "" },
      scripts: { course_scripts: c.course_scripts },
    },
  });
}
