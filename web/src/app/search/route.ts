import { kitPage } from "@/legacy/shell/kitPage";

/** Search: the learner design's search page (courses, people, pages), drawn in the browser (see legacy/shell/kitPage.ts). */
export const GET = () => kitPage("search", "/search", "Search");
