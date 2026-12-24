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


// ---------------------------------------------------------------- a teacher's (templates/Teacher/teacher-support.html)

export const TEACHER_TOPICS = [
  { key: 'uploads', title: 'Uploads & resources' },
  { key: 'live', title: 'Live classes' },
  { key: 'tutoring', title: 'Private teaching' },
  { key: 'profile', title: 'Profile & reviews' },
  { key: 'schedule', title: 'Schedule & messages' },
  { key: 'account', title: 'Your account' },
] as const;
/** The old teacher questions, word for word. A link to "@page" opens that part of the app (see lib/pages). */
export const TEACHER_FAQ: [string, string, string][] = [
  ["uploads", "Which files can I upload, and how big?", "Documents (PDF, Word, PowerPoint, Excel, text), pictures, videos (MP4, MOV, WEBM and more), audio (MP3, WAV, M4A) and ZIP files, up to 2 GB each. You can add several files at once on Upload; each one gets its own title."],
  ["uploads", "My upload is slow or stuck.", "Large videos take time on slow connections. Keep the Upload page open until the bar reaches 100%; you can press **Stop** on one file without losing the others. If it stops at the same point every time, try a Wi-Fi connection or compress the video, then send us a ticket with the file type and size."],
  ["uploads", "Who can see what I upload?", "**Public** resources show on your profile and in Resources for every learner, parent and teacher. **Only me** resources can only be opened by you. Change it any time under Resources > My uploads with the Public / Private button."],
  ["live", "How do I start a live class?", "On [Live classes](@teacher-live), fill in the title, subject and grade, choose **Now** or a time, and save. Press **Open studio**, allow your camera and microphone, check the list, then press **Go live**. Learners watch inside Eschool on their Live page; no outside link is needed."],
  ["live", "The studio says it can't use my camera or microphone.", "Your browser has blocked them. Press the camera or lock icon in the address bar, allow camera and microphone for Eschool, then reload the studio. Close other apps that use the camera (Zoom, Meet, WhatsApp calls). On a phone, use Chrome or Safari, not an in-app browser."],
  ["live", "Are my live classes recorded?", "Yes. From the moment you press **Go live**, Eschool records what you show and say (your camera or shared screen, and your voice). Learners' cameras and voices are never recorded. Only Eschool admins can watch recordings, to settle complaints fairly, and they are deleted after 90 days. You'll see a red **REC** badge in the studio while it records."],
  ["live", "I closed the studio by mistake. What happens to my class?", "Open it again from [Live classes](@teacher-live) with **Back to studio**, and learners reconnect. If you don't come back, the class ends on its own after 15 minutes. A class whose time passed without going live moves to **Past** as “Not taught”; you can still press **Teach it now** or **Plan again**."],
  ["tutoring", "Where do I see requests from parents?", "In [Lesson requests](@teacher-requests). Each request shows the child, subject, times that suit them, goals and the parent's message. Accept with your fee per session, or decline with a short reason; the parent is told straight away."],
  ["tutoring", "How do I get paid for private lessons?", "The family pays Eschool for a pack of lessons. Eschool holds the money until each lesson happens, then pays you once a month, on pay day, for the lessons of the month before, minus Eschool's share. You get a notification with the amount and the transaction code. Make sure Eschool has your **payout number**; if it doesn't, send a ticket under \"Private teaching, payouts and missed lessons\"."],
  ["tutoring", "What happens when a lesson is missed?", "If the learner didn't come and you waited, Eschool checks it and you are still paid. If you missed it, the family gets that lesson's money back. If you and the family agreed to move it, it goes back to be booked again and nothing is lost. Write what happened in the lesson notes: Eschool reads them, and the parent's note, before deciding."],
  ["tutoring", "A payout is missing or the amount looks wrong.", "Open [your profile](@teacher-profile) to check your lessons, then send a ticket with the month and the lessons you think are missing. Lessons still being checked are paid on the next pay day once they are decided."],
  ["profile", "How do I make my profile stand out?", "Add a one-line headline, the subjects and grades you teach, your qualifications and years of experience on [your profile](@teacher-profile). Profiles that are filled in, with public resources, are chosen far more often by parents."],
  ["profile", "How do badges and rankings work?", "You earn badges by teaching on Eschool: lessons taught, holding lessons as booked, good reviews, live classes and helpful resources. Each badge goes from Bronze up to Diamond, and badges once earned are kept. Your place among teachers is on the **Rankings** tab of [your profile](@teacher-profile)."],
  ["profile", "Can I change my profile picture?", "No. Profile pictures can't be changed on Eschool, so your initials are shown. Your name, headline, subjects and qualifications are what parents look at."],
  ["profile", "Can I remove a bad review?", "You can't delete reviews, but you can reply once to each one on your profile. A calm, helpful reply reads well to parents. If a review is abusive, false or about someone else, send us a ticket and we'll look at it."],
  ["schedule", "How do I plan my week?", "On [Schedule](@teacher-schedule), press **New event** to add classes, private lessons, meetings and marking time. Repeat them weekly, mark them done, and see your live classes alongside. Press **Add to calendar app** to export everything as an .ics file."],
  ["schedule", "How do I message a parent or learner?", "Open [Messages](/messages), search for the person by name and write. Use the filter chips to see only learners or parents, and save quick replies for things you say often. Some learners only accept messages from people they follow; their parents can always be reached."],
  ["account", "How do I change my password?", "Go to [Settings > Sign-in & security](/settings/security) and press **Change password**. Your other devices are signed out; this one stays signed in."],
  ["account", "How do I close my teacher account?", "Send us a ticket under \"My account and sign-in\". We'll confirm the request with you, explain what happens to your resources, reviews and private learners, and close it for you."],
];
export const TEACHER_CATEGORIES = [
  { v: 'uploads', l: 'Uploads and resources', short: 'Uploads' },
  { v: 'live', l: 'Live classes and the studio', short: 'Live classes' },
  { v: 'tutoring', l: 'Private teaching, payouts and missed lessons', short: 'Private teaching' },
  { v: 'profile', l: 'My profile and reviews', short: 'Profile' },
  { v: 'schedule', l: 'Schedule and messages', short: 'Schedule' },
  { v: 'safety', l: 'A learner or safety concern', short: 'Safety' },
  { v: 'account', l: 'My account and sign-in', short: 'Account' },
  { v: 'technical', l: 'Something isn’t working', short: 'Not working' },
  { v: 'feature', l: 'An idea or request', short: 'Idea' },
  { v: 'other', l: 'Something else', short: 'Other' },
];
export const TEACHER_PRIORITIES = [
  { v: 'low', l: 'Low', d: 'A question, no rush', c: '#1F8A6A', bg: '#E3F6EE' },
  { v: 'medium', l: 'Normal', d: 'Something isn’t right', c: '#2F6FC2', bg: '#E6F3FF' },
  { v: 'high', l: 'High', d: 'Stopping me teaching', c: '#9A6A10', bg: '#FFF6DA' },
  { v: 'urgent', l: 'Urgent', d: 'Safety, a live class now, or money', c: '#C4362D', bg: '#FDEDEB' },
];
