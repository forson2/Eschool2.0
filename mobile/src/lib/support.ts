/**
 * Help & Support, as the old page (templates/Learner/support.html) has it: the questions and answers (with the
 * real EP rules from the server, so they can't drift), the ticket topics and urgency, and how a ticket's status reads.
 */
export type EpRules = { module: number; quiz: number; daily_quiz: number; course: number; module_streak: number; quiz_streak: number; streak_step: number; pass_pct: number; per_level: number; legendary?: number };
export type Ticket = {
  id: number; subject: string; description: string; category: string; priority: string; status: string;
  response: string | null; response_date: string | null; created_at: string; new_reply: boolean;
};

export const TOPICS = [
  { key: 'courses', title: 'Courses & tests' },
  { key: 'points', title: 'EP & rewards' },
  { key: 'streaks', title: 'Streaks' },
  { key: 'progress', title: 'Progress & grades' },
  { key: 'parents', title: 'Parents & privacy' },
  { key: 'account', title: 'Account & problems' },
] as const;

/** Answers are written with a few tags: **bold**, [link text](/app/route), and "- " list lines. */
export function faq(ep: Partial<EpRules>): [string, string, string][] {
  const v = (k: keyof EpRules, d: number) => (ep[k] != null ? (ep[k] as number) : d);
  const PASS = v('pass_pct', 60);
  const STEP = v('streak_step', 10);
  return [
    ['courses', 'How do I start a course?', 'Open [Explore Courses](/courses) and press **Enroll** on a course. Work through the modules in order: read each one, then take its module test. The next module opens when you finish the one before.'],
    ['courses', 'What do I need to pass a module test?', `**${PASS}% or more.** Passing earns **+${v('module', 10)} EP**. You can retake a module test as many times as you like, and your best score is the one that counts.`],
    ['courses', 'How often can I take a course quiz?', `Each course quiz can be taken once a day, and passing it earns **+${v('quiz', 5)} EP**. The **Daily Quiz Test** on the Courses page is a separate quiz you can take once a day for **+${v('daily_quiz', 5)} EP**; it keeps your quiz streak going.`],
    ['courses', 'What happens when I finish a course?', `When every module in a course is passed, the course is marked finished and you earn **+${v('course', 200)} EP**. It also counts towards achievements on [Achievements](/achievements).`],
    ['points', 'How do I earn EP (Eschool Points)?', `- Module test passed (${PASS}%+): **+${v('module', 10)} EP**\n- Course quiz or Daily Quiz Test passed: **+${v('quiz', 5)} EP**\n- Course finished: **+${v('course', 200)} EP**\n- Every ${STEP} modules in a row: **+${v('module_streak', 50)} EP**\n- Every ${STEP} days in a row on the quiz streak: **+${v('quiz_streak', 40)} EP**\n- Each Legendary badge earned on [Achievements](/achievements): **+${v('legendary', 500)} EP**\nThere is no limit on how much you can earn.`],
    ['points', 'What can I spend EP on?', 'In the [Points shop](/points) you can swap EP for profile titles, avatar frames and free days of Eschool Basic. Spending EP never lowers your total EP, your level or your monthly rank.'],
    ['points', 'How does the leaderboard work?', 'The [leaderboard](/leaderboard) ranks everyone by EP earned **this month** (from the 1st to the last day of the month, Kenya time), so everyone starts fresh on the 1st. Learners with the same EP share a place. You can hide yourself from it in [Settings > Privacy](/settings/privacy).'],
    ['points', 'What are levels?', `Every **${v('per_level', 100)} EP** you earn in total takes you up one level. Your level and how far you are to the next one show on your profile and Progress page.`],
    ['streaks', 'How do streaks work?', 'Your **quiz streak** counts the days in a row you pass a quiz or the Daily Quiz Test. Your **module streak** counts module tests passed in a row. A streak breaks if a whole day goes by without that activity.'],
    ['streaks', 'I lost my streak. Can it be restored?', 'Streaks are counted automatically from the days you passed a quiz, so a missed day can’t be added back. The quickest way to rebuild it is the Daily Quiz Test each day. If you think a streak broke because of a fault on Eschool, send a ticket with the dates.'],
    ['progress', 'Where can I see my progress and grades?', 'Open [Progress](/progress). **Overview** shows each course, **Grades** shows your score in each subject and your weekly EP goal, and **Time Tracking** shows how long you studied each day. Press **Export Report** to download a copy.'],
    ['progress', 'How are my grades worked out?', 'Each course is **30% module tests and 70% course quizzes**. The Daily Quiz Test is its own subject. Each subject becomes a grade from A (90%+) to F, and your GPA is the average of those grades out of 4.0.'],
    ['progress', 'How do I set a weekly EP goal?', 'On [Progress](/progress), open **Grades** and set your weekly EP goal. The bar fills up as you earn EP during the week and starts again each Monday.'],
    ['parents', 'How does a parent link to my account?', 'Your parent starts the link from their account. Either a one-time code arrives in your notifications (the bell) for you to read to them, or you get a request to accept. Nobody can link to you unless you say yes. You can unlink a parent any time in [Settings > Parents](/settings/parents).'],
    ['parents', 'What can my parent see?', 'See exactly what each linked parent can see in [Settings > Parents](/settings/parents), under Parent / Guardian Access. You’re told whenever it changes. A parent can never see your password or sign in as you.'],
    ['parents', 'Why is Eschool locked or paused?', 'A linked parent may have set a daily time limit, quiet hours or a pause. The lock screen tells you when Eschool opens again. If you think it’s a mistake, talk to your parent.'],
    ['parents', 'Where do goals from my parents show?', 'Goals a parent sets for you show on your [Schedule](/schedule) page with a progress bar and the reward. Progress updates by itself as you learn, and you get a notification when you reach one.'],
    ['account', 'How do I change my password?', 'Go to [Settings > Account & Security](/settings/security) and press **Change Password**. Your other devices are signed out; this one stays signed in.'],
    ['account', 'How do I choose who can message me or see my profile?', 'In [Settings > Privacy](/settings/privacy) you can choose who can open your profile, who can message you, and whether you show in search and on the leaderboard. Changes save straight away. In a chat you can also mute, block or report someone from the ⋮ menu.'],
    ['account', 'My progress or EP isn’t showing.', 'EP and progress are saved on Eschool’s servers when you pass a module test or quiz. Pull down to refresh and check you are signed in to the right account. If it’s still missing, send a ticket with the course, the module and roughly when you passed it.'],
    ['account', 'Can I download my data?', 'Yes. In [Settings > Privacy](/settings/privacy), under Your Data, press **Download my data** for a copy of your account, EP history, achievements, messages and more.'],
  ];
}

const words = (q: string) => String(q || '').toLowerCase().split(/[^a-z0-9%+]+/).filter((w) => w.length > 2);
const plain = (s: string) => s.replace(/\*\*|\[|\]\([^)]*\)/g, ' ').toLowerCase();
/** FAQ indexes that match the typed words, best first (as on the old page). */
export function matchFaq(list: [string, string, string][], q: string, max = 99) {
  const ws = words(q);
  if (!ws.length) return [];
  return list
    .map((f, i) => {
      const title = f[1].toLowerCase();
      const body = plain(f[2]);
      let score = 0;
      for (const w of ws) score += title.includes(w) ? 3 : body.includes(w) ? 1 : 0;
      return { i, score };
    })
    .filter((x) => x.score >= Math.min(3, ws.length))
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((x) => x.i);
}

export const CATEGORIES = [
  { v: 'course', l: 'Courses, modules and quizzes', short: 'Courses' },
  { v: 'academic', l: 'Progress, grades and EP', short: 'Progress' },
  { v: 'account', l: 'My account, privacy or parents', short: 'Account' },
  { v: 'billing', l: 'Plans and the Points shop', short: 'Plans' },
  { v: 'technical', l: 'Something isn’t working', short: 'Not working' },
  { v: 'content', l: 'Report a person or content', short: 'Report' },
  { v: 'feature', l: 'An idea or request', short: 'Idea' },
  { v: 'other', l: 'Something else', short: 'Other' },
];
export const PRIORITIES = [
  { v: 'low', l: 'Low', d: 'A question, no rush', c: '#1F8A6A', bg: '#E3F6EE' },
  { v: 'medium', l: 'Normal', d: 'Something isn’t right', c: '#2F6FC2', bg: '#E6F3FF' },
  { v: 'high', l: 'High', d: 'I can’t carry on learning', c: '#9A6A10', bg: '#FFF6DA' },
  { v: 'urgent', l: 'Urgent', d: 'I feel unsafe, or lost access', c: '#C4362D', bg: '#FDEDEB' },
];

/** How a ticket's status reads: "in-progress" without a reply means the team is looking at it. */
export function statusOf(t: Ticket): { label: string; tone: 'open' | 'progress' | 'resolved' } {
  if (t.status === 'resolved') return { label: 'Resolved', tone: 'resolved' };
  if (t.response) return { label: 'Answered', tone: 'progress' };
  if (t.status === 'in-progress') return { label: 'Being looked at', tone: 'progress' };
  return { label: 'Waiting for the team', tone: 'open' };
}

/** "2026-11-03 10:00:00" (no zone) is UTC. */
export function parseTime(v?: string | null) {
  if (!v) return new Date(NaN);
  let s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2} \d/.test(s)) s = s.replace(' ', 'T');
  if (/T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) s += 'Z';
  return new Date(s);
}
export function when(iso?: string | null) {
  const d = parseTime(iso);
  if (!iso || Number.isNaN(d.getTime())) return '';
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 120) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const days = Math.floor(s / 86400);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}
