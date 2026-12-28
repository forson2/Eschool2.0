# Eschool v2

The Eschool app moved to a new stack, **looking and working the same as before**:

```
Website  (Next.js 16 + React 19 + TypeScript)  ─┐
                                                 ├──>  FastAPI backend  ──>  PostgreSQL
Mobile app (React Native + Expo + TypeScript)  ─┘
```

Everything the old site did is built, on the website and in the app (see "The plan, part by part" at the end).
**To put it online, follow [LAUNCH.md](LAUNCH.md)**: a server, a domain, one command from your PC, and the app build.

**See it:** [example/](example/) has a picture of every learner page, in the app and on the website.

## Folders

| Folder | What it is |
| --- | --- |
| `backend/` | FastAPI API, SQLAlchemy models, Alembic migrations, tests. `app/legacy/` holds old Python code copied unchanged |
| `web/` | Next.js website. `src/legacy/` and `public/legacy/` hold the old pages, moved over unchanged |
| `mobile/` | Expo / React Native app for Android and iPhone |
| `packages/shared/` | TypeScript shared by the website and app: API calls, types, password rules, country list |
| `tools/` | scripts that move old code over without changing it: `port_public.py` + `html2jsx.py` (public pages), `port_learner.py` (signed-in learner pages), `port_backend.py` (old endpoint code), `legacy_schema.py` (old tables) |
| `e2e/` | browser tests, and `parity/`: the old site vs the new site, pixel by pixel |
| `deploy/` | running it on a server: `docker-compose.prod.yml` (with Caddy for https, nightly backups, an optional TURN relay for calls), `upload.ps1` (from your PC), `setup-server.sh`, `deploy.sh`, `restore.sh`, `make-admin.sh`, `move-old-data.sh`, `env.production.example`. See LAUNCH.md |

## Run everything with Docker

```bash
cp .env.example .env          # then fill in POSTGRES_PASSWORD and JWT_SECRET
docker compose up --build
```

- Website: http://localhost:3000
- API docs: http://localhost:8000/docs

The mobile app runs on its own (see below).

## Updating from a new zip (Windows)

Put the newest `eschool-v2-complete.zip` in Downloads, then in PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File C:\Users\hp\Desktop\Danproject\eschool-v2\update.ps1
```

It copies the new files (keeping `.env` files and databases), rebuilds only the parts of Docker whose files changed,
and opens a second window for the app (running `npm install` only when the app's packages changed).

## Run each part for development

You need Python 3.12+, Node 22+ and PostgreSQL 16.

**Backend**

```bash
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env                                   # set DATABASE_URL and JWT_SECRET
alembic upgrade head                                   # creates the tables
uvicorn app.main:app --reload
```

**Website**

```bash
cd web
npm install
cp .env.example .env.local        # API_URL=http://localhost:8000
npm run dev                       # http://localhost:3000
```

**Mobile app**

```bash
cd mobile
npm install
cp .env.example .env              # EXPO_PUBLIC_API_URL=http://<your computer's IP>:8000
npx expo start                    # scan the QR code with Expo Go, or press a / i
```

With Docker, the website is also reachable from a phone on the same Wi-Fi at `http://<computer's IP>:3000`
(`COOKIE_SECURE=0`, the default in docker-compose). Set `COOKIE_SECURE=1` when the site runs on https.

On a real phone, `localhost` means the phone itself. Use your computer's network address (for example `http://192.168.1.20:8000`).

## Tests and checks

```bash
cd backend && TEST_DATABASE_URL=postgresql+psycopg://USER:PASS@localhost:5432/eschool_test pytest   # 113 tests, real PostgreSQL
cd backend && ruff check .
cd web && npx tsc --noEmit && npx eslint src && npm run build
cd mobile && npx tsc --noEmit && npx expo lint
python e2e/test_web_flow.py          # clicks through the website (empty database)
python e2e/parity/compare.py / /Login /register   # old site vs new site (see e2e/parity/README.md)
python e2e/parity/signed_in.py /dashboard         # the learner dashboard, old vs new
python e2e/parity/dash_steps.py                   # clicks on the dashboard, old vs new (PHONE=1 for phone)
python e2e/parity/api_parity.py                   # the old endpoints' answers, old vs new
python e2e/parity/signed_in.py /courses           # the courses page, old vs new
python e2e/parity/courses_steps.py                # clicks on the courses page, old vs new (PHONE=1 for phone)
python e2e/test_mobile_courses.py                 # the app's courses at phone size (Expo web on 8082)
python e2e/test_mobile_courses_more.py            # coming-soon country, finishing a course, the website sees it
python e2e/test_mobile_quizzes.py                 # the app's Daily Quiz and a course quiz; the website agrees
python e2e/test_mobile_activities.py              # the app's six Activities, sharing with a friend; the website agrees
python e2e/parity/messages_steps.py               # the messages page with a real chat, old vs new (PHONE=1 for phone)
python e2e/test_mobile_messages.py                # the app's Messages: chat, a reply arriving, a file, mute, block, report
python e2e/parity/settings_steps.py               # every section of the settings page, old vs new (PHONE=1 for phone)
python e2e/test_mobile_settings.py                # the app's Settings: details, career, privacy, a parent link, devices, new password
python e2e/parity/progress_steps.py               # the progress page with real progress, every tab, old vs new (PHONE=1 for phone)
python e2e/test_mobile_progress.py                # the app's Progress: the same numbers as the website, the weekly EP goal
python e2e/test_mobile_leaderboard.py             # the app's Leaderboard (podium, your place, search, tabs) and Achievements
python e2e/test_mobile_points.py                  # the app's Eschool Points: balance, redeem a title, wear it, history
python e2e/test_mobile_schedule.py                # the app's Schedule: events, done, repeating, marked days, plans, a goal
python e2e/test_mobile_career.py                  # the app's Career growth: readiness, a mission, explore and save, the interest test
python e2e/test_mobile_resources.py               # the app's Resources: list, kinds, search, save, like, a PDF, a picture, a video
python e2e/test_mobile_live.py                    # the app's Live classes: a real class streamed from a fake-camera studio, chat, hand, rating
python e2e/test_mobile_strategies.py              # the app's Strategies: a review quiz, the focus timer, the quiz, Surprise me, a guide, flashcards, tips
python e2e/test_mobile_help.py                    # the app's Help & Support: questions, a ticket sent, the team's reply, more info, solved
python e2e/test_mobile_teachers.py                # the app's Teachers and Plans: ask a teacher, accepted, pay window, withdraw; the plans
python e2e/test_mobile_parent.py                  # the app for parents: dashboard, report, access, pay, goals, progress, linking, a chat
python e2e/test_mobile_parent_more.py             # parents: settings, privacy, a ticket, controls (save, pause), teachers (request, accept, pay)
python e2e/parity/teacher_pages.py                # every teacher page, old vs new (PHONE=1 for phone)
python e2e/parity/teacher_api.py                  # every address the teacher pages read, old vs new
python e2e/test_web_teacher.py                    # the teacher website: every page, a to-do, accepting a parent's lesson request
python e2e/parity/admin_pages.py                  # every admin page, old vs new (PHONE=1 for phone; empty databases)
python e2e/parity/admin_api.py                    # every address the admin pages read, old vs new
python e2e/test_web_admin.py                      # the admin website: every page, an announcement, answering a support ticket
python e2e/test_mobile_forgot.py                  # forgot password in the app (signed out)
python e2e/test_mobile_admin.py                   # the admin app: suspend and lift, a plan, a ticket, a message, an announcement, a payment, a quiz day, an upload
python e2e/test_mobile_teacher.py                 # the app for teachers: dashboard, a task, accept/decline, book a lesson, notes, payments, stop teaching
python e2e/test_mobile_teacher_more.py            # teachers: schedule (shared class, did these happen), help (safety ticket), settings (lessons, M-Pesa, privacy, policies)
python e2e/test_mobile_teacher_profile.py         # teachers: rankings (rank, legends, badges, leaderboard), profile (edit About, answer a review)
python e2e/test_mobile_teacher_live.py            # teachers: progress, plan a live class, go live (fake camera), a learner watches, chat, hands, recording, end
python e2e/test_web_calls.py                      # website calls: a learner video-calls a parent from Messages, then a group call
python e2e/fake_google.py &                       # a stand-in for Google, for the two tests below (see their notes for the API settings)
python e2e/test_web_google.py                     # Google sign-in on the website (new learner, a forged answer refused)
python e2e/test_mobile_google.py                  # "Continue with Google" in the app (signed out)
python e2e/test_mobile_calls.py                   # app calls: app to app video, website to app voice, a group call
python e2e/parity/signed_in.py /profile           # your own profile, old vs new
python e2e/test_web_profile.py                    # website profiles: a friend request sent and accepted, each viewer's layout, private and parent
python e2e/test_mobile_profile.py                 # app profiles: bio, a friend request accepted from the profile, tabs, block, private, parent, teacher
python e2e/test_mobile_shell.py                   # app: the Notes button, a reward pop-up, Switch account (add Brian, switch, back)
SITE=https://your-domain python e2e/test_production.py   # the live site: https, hidden API docs, a real sign-up, secure cookies (see LAUNCH.md)
```

## Moving users from the old app

```bash
cd backend
python -m scripts.migrate_from_sqlite /path/to/old/users.db           # dry run
python -m scripts.migrate_from_sqlite /path/to/old/users.db --apply   # copy
```

It copies **every table and row** of the old `users.db` (all 118 tables, same ids), so people keep their passwords,
messages, notifications and everything else. Running it twice is safe: tables that already have rows are skipped.
Old plain-text passwords are hashed on the way; two accounts whose emails differ only in capital letters are kept,
the later one renamed to `name+dup<id>@domain` (it is listed in the output).

## What Part 1 includes

**Website: the same as the old site, detail for detail**

- The public top bar and phone menu, the home page (live numbers, "How it works" tabs, every section), Sign in,
  Create account and the new-learner welcome steps (grade, dream career, badge picture) are the **old pages
  themselves**, moved over unchanged. Screenshots of the old and new site, desktop and phone, in every state
  (menu open, errors, password strength, each welcome step), differ by **0 pixels**. The same animations run with
  the same timings. See `e2e/parity/`.
- Same addresses as before: `/`, `/Login` (and `/login`), `/register`, `/welcome`, `/logout`, `/dashboard`,
  `/teacher-dashboard`, `/parent-dashboard`, `/admin-dashboard`, and every old `/api/...` address (passed to the old
  code on the API by `web/src/lib/legacy.ts`).
- The forms still post to `/Login` and `/register`, and the page comes back with the message, like before.
- Tokens are kept in `httpOnly` cookies that page scripts can't read. Only the Next.js server talks to the API.
- Every dashboard is now the old page: learner, parent, teacher and admin.

How the old pages were moved, so nothing is changed by hand: `tools/port_public.py` copies each old template's
`<style>` byte for byte to `web/public/legacy/css/`, renders the markup with Jinja itself and converts it to JSX
(`tools/html2jsx.py`), and keeps each page's `<script>` as it was, inside a small client component. The CSS is
served as plain files on purpose: the Next.js CSS optimiser would round colours and drop `backdrop-filter`, which
Firefox needs. Font Awesome 6.4.0 and the Poppins, Inter and Manrope fonts are the same files, served from this site.
Run `python tools/port_public.py /path/to/old/templates` again if an old template changes.

**Backend (`/api/v1`)**

- `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/logout-all`,
  `GET /auth/me`: the same password rules and messages as before, the same lock after 5 wrong passwords per email
  (20 per device) for 15 minutes, and signing in reactivates a deactivated account.
- `GET /welcome`, `GET /learner-shell`, `POST /page-extras` (for the website's learner pages); the rest are the old
  endpoints at their old addresses (see Part 2).
- Sign-in uses the old tables (`users`, `account_state`, `account_devices`…) and the old code for devices and
  wrong passwords. Old passwords keep working.
- The 59 course files are in `backend/content/courses/` (the home page counts them, as before).

**Mobile app**

- **Its own design** (not a copy of the website): the "Eschool learner app" design kit. Page #F1F4FC and white
  cards (60%), Eschool blue #4361EE and navy #14193B (30%), tassel amber #F9B233 for progress and rewards (10%).
  Gabarito for headings and Open Sans for text, both bundled in `mobile/assets/fonts` (SIL Open Font License). The
  design system is in `mobile/src/constants/theme.ts`; the progress thread, tags and message boxes are in
  `mobile/src/components/kit.tsx`. The opening animation, the cap logo and the badge pictures keep their own look.
- **Opening animation**: the app opens on Eschool blue, the logo eases in (cap first, then the name), then the blue
  folds up into the sign-in screen's header and the logo glides into its corner. Signed in, it fades to home.
- **Sign in**: "Forgot?" inside the password box, show/hide password, "keep me signed in" ticked by default,
  errors under the field that say what to do.
- **Create account in 3 steps** with a progress bar: who you are (learner, teacher, parent); name and email;
  country (searchable list, countries with courses first) and password with a checklist that turns green as you
  type. Server problems send you back to the step to fix (e.g. an email already in use).
- Motion: springs that settle without bouncing, press feedback on touch-down, light haptics on success and errors,
  and plain fades when the phone's "reduce motion" setting is on.
- **Learner home** (the old dashboard's content, in the app's design): greeting for the time of day, today's quote,
  the badge picture, Active courses / Avg. progress / Module streak, Getting started (each step +10 EP), My courses
  (progress and status), Friends (count, waiting requests, people you may know with Add friend / Requested /
  Accept / Friends) and sign out. The numbers are worked out exactly as the old dashboard did, from the same
  saved progress; checked side by side with the website's dashboard for the same learner (4 courses, 44%,
  4-day streak, same courses in the same order).
- **Notifications** (accept or decline friend requests, mark one or all as read) and **Find learners** (search by
  name, send friend requests).
- Not yet in the app: password reset (it says so), Google sign-in, the learner welcome steps, the course pages
  and the teacher / parent / admin homes (they keep a simple screen).
- Tokens are kept in the phone's secure storage.

## What Part 2 includes so far

**The old database and the old endpoint code, on the new stack**

- PostgreSQL holds the **same 118 tables** as the old `users.db`, with the same names and columns
  (`tools/legacy_schema.py` → `backend/app/legacy/schema.sql`, migration `0003`).
- The old endpoints run on FastAPI **as the old code itself**: `tools/port_backend.py` copies each endpoint and
  everything it uses, unchanged, from the old `backen.py` into `backend/app/legacy/oldapp.py`. Two small layers let
  that code run as it did: `flaskshim.py` (Flask's `request`, `session`, `jsonify`, cookies…) and `sqlite_compat.py`
  (the old SQLite calls, translated to PostgreSQL, tested against real SQLite in `tests/test_sqlite_compat.py`).
- Served at their old addresses: notifications, notes, people and friend requests, follow stats, saved browser data
  (`/api/storage`), settings, the "Getting started" card, rewards, added accounts and switching between them, calls
  polling, time zone, badge pictures, home stats, profile details. The answers are compared with the old app's
  by `e2e/parity/api_parity.py`: **42 of 42 identical**.
- Before the change, the old code checked sign-in with Flask's session cookie; now the website sends the signed-in
  person as a token, and the old code sees the same `session` values as before.

**Website: the pages before sign-in**

- About us, Services, Earn, Contact, Support, Forgot password and Reset password are the old pages, moved over by
  `tools/port_pages.py`. The old route code still decides which page to show and with what (it runs on the API
  and answers with the template's name and values), and the website sends that template's own HTML.
- Compared with the old site using the same data: the HTML is identical (only the font and icon files are served
  from this site), and screenshots differ by **0 pixels** on desktop and phone, for every page and for the
  "Forgot password" answers (bad email, unknown email).
- The contact form and "Forgot password" emails work as before once `MAIL_USERNAME` and `MAIL_PASSWORD` are set
  in `.env` (a Gmail address and an App Password, like the old app). Reset links point to whichever address the
  person used (localhost, the computer's IP, or the real domain), work for 60 minutes and only once, and sign out
  every device.

**Website: the learner dashboard**

- `/dashboard` is the old page (`templates/Learner/dashboard.html` on `Learner/body.html`), moved over by
  `tools/port_learner.py`: every style and script kept as it was and in the same order. The HTML the new site sends
  is the same as the old site's, character for character, except the two font addresses (served from this site).
- What the old app added to every signed-in page (saved browser data, the calls script, the time-zone script) is
  added by the same old code.
- Screenshots of the old and new dashboard differ by **0 pixels** at each step tried: opening it (desktop and phone),
  notifications, the account menu, adding a second account (wrong password, then right), switching to it, notes
  (write one, reload, all notes), people search, and on a phone the side menu, notifications and notes.
- Links to pages that come in later parts (schedule, progress, messages…) don't open yet.

**Courses (website and app)**

- `/courses` is the old courses page (`templates/Learner/courses.html`), moved over by `tools/port_learner.py` in each
  of its four cases (courses ready, choose a country, none for this country, coming soon). The old `/courses`
  route picks the case and the learner's course files; the files themselves (`backend/content/courses/<country>/`,
  59 for Kenya) are served at their old address, `/static/courses/…`.
- The endpoints the page calls run as the old code: EP for modules and quizzes (`/api/ep/sync`, `/api/ep/summary`),
  the Daily Quiz, activity EP, and sending a result to a friend.
- Compared with the old site with the same learner: the page is **0 pixels** different on desktop and phone, and
  after 19 clicks (search, start a course, a test answered wrong, retake, next module, a locked module, My learning,
  a course quiz, Activities) every screen matches, the saved progress is identical and the EP is the same.
- The app gets the courses as data from `GET /api/v1/courses` and `GET /api/v1/courses/{id}`: the course files are
  read without running them (`app/courses/jsdata.py`, checked against Node for all 59 files).
- The app's Courses screen, course page and lessons are a new design with the old rules (`mobile/src/lib/courses.ts`):
  the same modules open in the same order, a test is passed at 60%, a failed test can be retaken, the last module
  has Finish course, answers are shown in the same order as on the website. Progress is saved where the website
  keeps it (`myCoursesData_<email>` in `/api/storage`) and EP is sent to the same endpoint, so a module finished on
  the phone shows as finished on the website and the other way round.
- Quizzes in the app follow the website's rules too: a course quiz once a day (Nairobi days), passed at 60%; the
  Daily Quiz Test keeps the quiz streak. When Eschool hasn't planned the day's quiz, the website makes one for each
  learner from their courses; `app/courses/daily.py` is that code line for line (checked against the website's own
  JavaScript), and the day's pick is kept in the saved data, so the app and the website show the same 5 questions.
- The six Activities (Lucky Dip, Brain Dump, Muddiest Point, 2-Minute Pitch, Learning Charades, Think-Pair-Share) are
  in the app too. Their questions, topics and key points come from `app/courses/activities.py`: the page's own rules
  for picking topics from module names and lesson headings, giving the same topics as the browser for all 59 courses.
  Results are kept under the website's keys (`activity.<name>.<email>`), and sharing sends a real Eschool message.

**Messages (website and app)**

- `/messages` is the old page (`templates/Learner/messages.html`), with the old script that adds the paperclip and
  file cards (`/eschool-files.js`). The message endpoints run as the old code: conversations, a thread (and only
  the newer messages, for live updates), sending, files (only the two people in a chat can download them), people
  search, block, mute and report.
- Compared with the old site, with the same chat on both: every step matches except the round badge pictures,
  which are drawn from the account number (different in the two databases), and message times a minute apart.
- Files people send are kept in the `uploads` Docker volume, so rebuilding doesn't lose them.
- The app has a Messages tab (unread count on the tab): recent chats, search to start a chat, and a chat screen
  where new messages arrive by themselves, with files (send and open), mute, block and report.

**Settings (website and app)**

- `/settings` is the old page (`templates/Learner/settings.html`) with all its sections: profile, account and
  security, notifications, privacy, appearance, privacy policy and terms. Its endpoints run as the old code:
  personal details, notification choices, privacy, parent access, change password and email, backup email,
  devices and recent sign-ins, deactivate, and a download of your data.
- Compared with the old site: every section matches except the badge pictures (drawn from the account number).
- A new password signs out your other devices and keeps this one signed in, on the website and in the app (the
  server hands back fresh tokens). Signing out a device in Settings really ends that device's sign-in.
- Old profile photos are served from `/static/uploads`, from the same `uploads` volume.
- The app has its own Settings, opened from your badge picture on Home: personal details (with how complete your
  profile is), learning and career, notifications, privacy and safety, parents and guardians (a one-time link code
  with a countdown, allowing or refusing what a parent asks to see), and account and security (safety steps,
  password, email, backup email, devices, recent activity, deactivate).

**Progress (website and app)**

- `/progres` is the old page (`templates/Learner/progres.html`) and `/progress` sends people there, as before. With
  the same saved progress on both sites, every tab (Overview, Courses, Grades, Study time) shows the same numbers and
  looks the same; only pop-ups that arrive a few seconds apart differ.
- The weekly EP goal (set once, then locked) and the leaderboard rank run as the old code. The old leaderboard SQL
  used a SQLite shortcut (`HAVING total > 0` with a name from the SELECT list); the database layer now handles it.
- The app's Progress screen (from the stats on Home, or Profile → Progress & grades) works out the numbers with the
  website's own rules: overall progress, grades (30% module tests + 70% course quizzes), the Daily Quiz Test,
  streaks and study time, plus the weekly EP goal, EP by week and a shareable report.
- Study time now also counts while you use the app (the website's rule: up to 2 minutes after your last touch),
  in the same record as the website's, so both show the total.

**The app's design and layout**

- Clean and calm, for students: Gabarito headings (H1 28, H2 22, H3 18), Open Sans text (16 reading, 14 interface,
  12 small); 24 at the screen edges, 32 between sections, 16 inside cards; corners 12 for controls and 16 for cards;
  buttons 48 high (44 inside cards) that shrink to 97% when pressed. Navy cards mark key moments (pick up where you
  left off, this week's EP, your balance, the leaderboard podium); the amber diamond thread shows progress.
- The app follows the old website's layout: the tabs are the sidebar's Dashboard (labelled Home), Courses, Progress and Messages,
  and **Menu** lists the whole sidebar in its order (with your account at the top and Log Out at the end).
- Home is the old dashboard in its order: welcome and quote, the three numbers, Getting started, Quick Actions
  (Profile, Leaderboard, Achievements, Eschool Points, Teachers, Plans), My Courses, the score numbers (total score,
  overall grade, assessments, quiz streak), Recent Activity, this month's calendar with Schedule events, and Friends.
- Leaderboard (from Quick Actions, or your rank on Progress): this month's EP ranks for all learners, your friends
  or learners with your dream career, a podium for the top three, your own place and how much EP moves you up,
  search by name, last month's winners. Others' names are shortened (e.g. "Zawadi K."), as on the website.
- Achievements (from Quick Actions): all of them by category, with the badges and legendary ones counted, the closest
  one to unlock next, filters (Earned, In progress) and each one's details (progress, when unlocked, how many have it).
- Eschool Points (from Quick Actions, or "How to earn EP" on the Leaderboard): your EP to spend, total earned,
  spent and this month; the rewards (subscription days, profile titles, avatar frames) with a check before each
  redeem (balance, cost, balance after); wear or take off what you own; how to earn EP; the EP history (all, earned,
  spent). Redeeming sends a request id, so a retry after a dropped connection is charged once (the old rule).
- Schedule (from Menu, or "Full calendar" on the Dashboard): a week strip or the month, with your events, lessons and
  live classes, goal study time and marked days; add or edit an event (once, every day, weekdays or every week), mark
  a day done or missed, remove one day of a repeating event, mark a day, make study plans and show one plan; and your
  goals (set one: EP, quizzes, module tests, a course, learning days or a quiz streak, by a date). The schedule is kept
  in the account (the old site's `/api/teacher/schedule` endpoints), so the website and the app show the same; the
  Dashboard calendar shows it too. Getting started steps now open the screen where each step is done.
- Career growth (from Menu, a Getting started step, or the Leaderboard's "My career"): readiness for your dream
  career, the path to it, the subjects it needs with your grades, the steps, the career badge levels, how you compare
  with learners who chose the same career, and the career of the week; this week's missions (each opens after the one
  before; EP for right answers); Explore (the website's career list, saved careers kept with your saved storage);
  and the interest test (the website's 15 questions; the result is saved, and the "test" step is ticked). The app
  sends the grades the Progress page works out, as the website's page does. The list and questions are in
  `mobile/src/data/careers.json`, copied from the old page.
- Resources (from Menu): Eschool's videos, notes, past papers and pictures, as on the old Resources page: the same
  kinds (All, Videos, Documents, Images, Audio, Saved), search, grade and sort, likes and saves (kept on the account,
  so they follow you to the website), and views counted once per person. A resource opens full screen: videos and
  sound in the player (no download button), PDFs page by page with PDF.js, pictures, and Office files through
  Google's viewer, as before. Files are served at their old address (`/uploads/<id>/<file>`) with the old rules:
  pictures are open, everything else needs a sign-in. The app's players get a signed link that works for 6 hours
  (`GET /api/v1/files/sign`), because they can't send the sign-in token. The old `/static/uploads/<id>/...`
  address is closed, as in the old app. PDF.js 3.11.174 is served by the API (`backend/app/static/pdfjs`, from
  npm) instead of a CDN.
- Live classes (from Menu): the old Live Classes page. Live now, Upcoming, My reminders and Recently ended (it opens on
  Upcoming when nothing is live, as before), search, subject and day filters, a "Next up" card, times in East Africa
  Time with countdowns, and reminders (a notification 10 minutes before and when it goes live). Opening a class asks
  once about recording (as before), then shows the countdown, "waiting for the teacher", and the class itself: the
  teacher's camera or screen and voice, how many are watching, REC, the chat (paused when the teacher pauses it),
  raising a hand, and rating the class out of 10 when it ends. Classes are for Basic and Pro, as before.
  The picture comes straight from the teacher's studio over WebRTC, as on the website. The app has no WebRTC of its own
  in Expo Go, so a small player page in a web view does just that part (`components/live/playerHtml.ts`); the app
  itself checks the class every 1.5 s and passes the connection messages in and out, so the player never sees the
  sign-in. The teacher's side (the studio) is the website's.
- Strategies (from Menu): the old Learning Strategies Hub, with its four tabs.
  For me: Review today (a module you passed comes back after 1, 3, 7, 14 and 30 days as a short quiz from that
  module, +3 EP), the focus timer (Pomodoro: 25/40/50 minutes, breaks, a long break after 4 blocks, +2 EP for blocks of
  20 minutes or more, this week's minutes), "Picked for you" with the reason from your own scores, the 5-question
  "Which strategies suit you?" quiz, Surprise me (3 spins a day, +5 EP for doing the task), and Strategies I'm using.
  All strategies: the 10 guides with search, type, difficulty, length and sort, each guide with its example, steps to
  tick off (kept with your account), tips and the research. Study tools: flashcards from your notes, and "Explain it
  simply" saved as a note. Community tips: share (no phone numbers or links, as before), like, report, delete your own.
  The guides are in `mobile/src/data/strategies.json`, copied from the old page.
- Help & Support (from Menu): the old page's three tabs. My tickets (with filters, each ticket's progress from
  Sent to Answered to Resolved, the team's reply marked "New reply" until opened, Add more information, My problem is
  solved, reopening), Questions (the 21 answers with search; the EP numbers come from the server, as before), and
  Contact us (subject with suggested answers, topic, how urgent, the message; a report is made Urgent unless you
  choose otherwise). It opens on Questions when you haven't sent a ticket yet. Every item of the old sidebar is now
  in the app.
- Teachers (Dashboard quick action): the old Find a teacher page. My teachers (each request's status, price, the
  teacher's note, lessons paid/used/to book, booked lessons you can cancel more than 2 hours ahead, past lessons to
  rate, Pay for lessons, End lessons with what's refunded, Withdraw a request, Message) and Teachers you can hire
  (search, subject, sort by best match, score, price or lessons taught; About; Ask for lessons).
- Plans (Dashboard quick action, Teachers, or a locked live class): Free, Basic and Pro with their features and
  prices, buying by card (Stripe's page, then the app waits for it to be confirmed) or with an M-Pesa code, and your
  payments (withdraw one that's still being checked). Paying needs Eschool's M-Pesa or Stripe details in the backend's
  settings, as before; without them the buttons say "Coming soon" and point to the Points page.
- Everything the old learner site had is now in the app.
- The database layer now also handles SQLite's `a IS b` between two columns (PostgreSQL: `IS NOT DISTINCT FROM`).
- Parts that are on the website but not in the app yet open a "coming soon" page and are marked "Soon" in the Menu
  (`mobile/src/lib/pages.ts`).

### Website: the learner pages from the new design

The learner website is being rebuilt from the learner design's website row, one page at a time. A rebuilt page is
drawn in the browser by `web/kit-src` (bundled to `web/public/legacy/kit/learner-web.js`), which uses the phone app's
own data code (`mobile/src/lib`), so the website and the app show the same numbers. The server side is
`web/src/legacy/shell/kitPage.ts`. Rebuilt so far: the learner Dashboard and the teacher Dashboard. Pages not rebuilt yet keep the original page, dressed
with the design's colours and fonts (`web/public/legacy/kit/learner-kit.css`).

The learner Dashboard follows the design's newer "Dashboard (website)" screen (`Web-Dashboard.dc.html`): its own menu
(Study and School groups), top bar with course search, notifications, account menu and Notes, and the one-screen grid of
cards. `web/kit-src/ldash.ts` draws it; its styles are the design's own, copied to `web/public/legacy/kit/learner-web.css`,
and its icons are in `web/kit-src/dicons.ts`; the font is Figtree (`web/public/legacy/kit/fonts`, SIL Open Font License).
The Goals card shows the learner's own goals and the ones a linked parent set (`from_parents` in `GET /api/learner/goals`).
Test: `python e2e/test_web_learner_dashboard.py`.

More learner pages follow the design's website screens inside the shared learner frame (`web/kit-src/lframe.ts`), all
in `web/kit-src/lpages.ts`: Progress (`/progres`, with Overview, Courses, Grades and Study time), Goals (`/goals`, new,
with the "Set a goal" form at `/goals?new=1`), Leaderboard (`/leaderboard`), Eschool Points (`/points`) and
Achievements (`/achievements`). The original page of each replaced address is still at `?old=1` (for example
`/progres?old=1`). Test: `python e2e/test_web_learner_pages.py`.

The admin website follows the admin design's website screens too: `web/kit-src/aframe.ts` draws the frame (menu with
People and money, Learning and Community; search, Write an announcement, the bell, the account menu), with the design's
styles in `web/public/legacy/kit/admin-web.css` and icons in `web/kit-src/adicons.ts`. In `web/kit-src/apages.ts`:
Overview (`/admin-dashboard`), Users (`/admin-users`, one person at `/admin-users?id=`), Payments' Money tab
(`/admin-payments`, Check then Confirm or Reject with a reason) and Support (`/admin_support`). The original pages
stay at `?old=1`; Payments' other tabs (`?tab=`) and one ticket (`/admin_support?t=`) still open the original pages.
Test: `python e2e/test_web_admin.py`.

The teacher website follows the teacher design's website screens the same way. `web/kit-src/tframe.ts` draws their
shared frame (menu with Teaching and Growth groups, search learners and classes, Notes, the bell, the account menu),
with the design's styles in `web/public/legacy/kit/teacher-web.css` and its icons in `web/kit-src/tdicons.ts`. Rebuilt
so far: the Dashboard (`tdash.ts`, `/teacher-dashboard`) and Requests (`treq.ts`, `/teacher-requests`, with the accept
form in the request's card and a second tap to decline). The menu's other items open the original teacher pages until
they are rebuilt. Test: `python e2e/test_web_teacher.py`.

After changing `web/kit-src`, rebuild the script and check it:

```
cd web && node kit-src/build.mjs && npx tsc -p kit-src/tsconfig.json
```

### Website: the rest of the learner pages

The website now has every page of the old learner sidebar, each the old template's own HTML, unchanged
(`tools/port_learner.py` → `web/src/legacy/shell/<Page>.ts`, routes in `web/src/app/<address>/route.ts` through
`legacy/shell/oldLearnerRoute.ts`): /leaderboard, /achievements, /points, /schedule (with the parent-goals card when
there are goals), /careerD, /resourses (and /resources), /live, /strategies, /support (learners get Help & Support;
visitors still get the public page; /policies is back too), /teachers and /plans. Resource files are served at their
old address (/uploads/<id>/<file>) through the website, with video seeking. PDF.js comes from this site
(`web/public/vendor/pdfjs-3.11.174`, the same file as the CDN's, so the page's integrity check still passes).
Compared with the old site by `e2e/parity/learner_pages.py` (PHONE=1 for phones): the same pixels apart from data
(the learner number on the badge, and lists that have more test content in the new database).

### Website: the Docker image

`next.config.ts` has `output: "standalone"`: the build keeps only the files the server needs (about 1,600) and the
image runs `node server.js`, with `public/` and `.next/static` copied next to it. The image used to carry the whole
node_modules (tens of thousands of files), which on a slow hard disk took hours to save and could fail.

### Website: the parent area

The old parent pages (/parent-dashboard, /parent-children, /parent-progress, /parent-goals, /parent-controls,
/parent-message, /parent-teacher, /parent-link, /parent-settings, /parent-support) are drawn from live data on the
server (each child's card, plan, grades, rank...), so they can't be fixed HTML like the learner pages. Instead the
API renders them itself with Jinja, as the old app did: `tools/copy_templates.py` copies templates/Parent into
`backend/app/legacy/templates/Parent` (CDN links pointed at this site's copies, nothing else changed), and
`flaskshim.render_template` renders that folder with the old route's values and the old app's shared values
(`_currency_context`, `inject_user`). The website passes those pages through as they come. All their endpoints
(children, progress, controls, pause and bonus time, contacts and requests, activity, goals, linking) are ported.
Compared with the old site by `e2e/parity/parent_pages.py` (PHONE=1 for phones): the same pixels apart from data
(the child's badge number, and test live classes and teachers that only the new database has).

### Website: the teacher area

The old teacher pages (/teacher-dashboard, /teacher-rankings, /teacher-profile, /teacher-parent (Lesson requests),
/teacher-schedule, /teacher-live and its studio, /teacher-messages, /teacher-progress, /teacher-settings,
/teacher-support, and the old redirects from /teacher-upload, /teacher-resourses and /teacher-tutoring) are rendered
by the API the same way as the parent pages, from `backend/app/legacy/templates/Teacher`. Their endpoints are ported
(dashboard, to-dos, analytics, rankings, payouts, the private-lesson profile, lesson requests and sessions, reviews
and replies, a teacher's and a learner's public profile, the Legend pictures). Pages rendered on the API now also get
what the old app added to every signed-in page after drawing it (the saved browser data, the calls and time-zone
scripts, and the attach-a-document button in a message box), on the parent pages too.
`e2e/parity/teacher_pages.py`: every teacher page is the same pixels as the old site, at desktop and phone size, for
a new teacher on empty databases (a few pixels move between runs: an animation caught at a different moment).
`e2e/parity/teacher_api.py`: every address the pages read gives the same answer.
As on the old site, only Eschool adds learning resources, so a teacher's upload page sends them to Lesson requests.

### Website: the admin area

The old admin pages (/admin-dashboard, /admin-users, /admin-payments, /admin_resources, /admin-live, /admin-planner,
/admin-reviews, /admin_messages, /admin_support, /admin-announcements, /admin-activity, /admin-settings) are rendered
by the API the same way, from `backend/app/legacy/templates/Admin`, with the old sidebar and its numbers. All 110 old
functions they use are ported: the overview, people (search, one person, role, plan, suspend and lift it, reset a
password, sign out everywhere, export), payments, refunds and teacher payouts, resources, live classes and lesson
reports with recordings, the learning planner, reviews and moderation, messages, support tickets, announcements,
the activity log and the admin team. Only admins can open them, as before.
- An admin account is made the old way: a normal sign-up, then its role set to `admin` in the database.
- `e2e/parity/admin_pages.py`: on empty databases every admin page is the same pixels as the old site except two
  overview cards, which on a brand-new old database say "Not available right now" (those tables don't exist there
  yet; the new database has every table, so they show zeros). `e2e/parity/admin_api.py`: every address gives the
  same answer.
- Two fixes found on the way. The old code keeps per-request notes in `g.__dict__`, and on the API that was shared by
  every request, so a picture or plan worked out once stayed until a restart (an account made admin still showed a
  learner badge); it is per request now. The overview's database size read the size of the `users.db` file, which
  PostgreSQL doesn't have; it asks PostgreSQL instead (`ADAPT` in `tools/port_backend.py`, the only change made to
  the copied code).
- Some old pages loaded Font Awesome 6.0.0 from cdnjs (four admin pages and the teacher upload page). That version
  is now served from this site too (`web/public/vendor/fontawesome-6.0.0`), so no page loads anything from a CDN.

### App: the parent side

A parent who signs in gets their own tabs (Dashboard, Children, Goals, Messages, Menu; `components/TabBar.tsx`
`TABS`) and the old parent sidebar in Menu (`lib/pages.ts` `PARENT_SIDEBAR`). The old parent pages were drawn on
the server, so the app asks those same pages for the values they were drawn with: `api.page("/parent-dashboard")`
sends `X-Eschool-Context: 1`, and `flaskshim.render_template` answers with the template's values as JSON instead
of HTML. The screens are drawn from those facts in the app's design, with the old pages' sections, words and
actions; everything else goes to the same old endpoints (`/api/parent/...`).

- **Dashboard** (`components/parent/ParentHome.tsx`): greeting, children linked and teachers hired, link requests
  waiting, quick access, goals and rewards, recent activity (by kind and child), each child's rank, points, grade
  and quiz streak with their Report (shared as text), the calendar (work completed, live classes), progress by
  child or compared, worth your attention, family leaderboard.
- **My children** (`(tabs)/children.tsx`): plan with Upgrade or Renew, numbers, courses, achievements, teachers,
  Manage access (what the parent can see), Message, Unlink, search, filters and sorting, plan payments (withdraw a
  wrong M-Pesa code), link requests (resend, cancel). Paying (`components/parent/PayPlanSheet.tsx`): child, plan and
  length, then card (Stripe) or M-Pesa with its steps; it says so when Eschool's payments aren't set up.
- **Goals & rewards** (`(tabs)/goals.tsx`): running, to reward, history (shared as CSV) and insights; suggested
  goals from the child's results; setting, changing, removing, trying again and rewarding a goal.
- **Link a child** (`parent/link.tsx`): find by name, then a link code (sent to the child's notifications) or an
  email request (checked every 4 seconds), relationship and what to see, review and consent.
- **Learner progress** (`parent/progress.tsx`): status, what stands out, eight key numbers, and Overview, Courses,
  Results (search, type, CSV), Activity, Lessons and Achievements, for 30 days, a term, a year or all time.
- **Messages**: a parent's children and hired teachers as quick contacts above the chats.
- **Teachers** (`parent/teachers.tsx`): find teachers for each child (ranked by the child's weakest subjects, with
  the match reasons), request lessons, pay once the teacher accepts, My teachers grouped by what needs doing, the
  week's timetable and lesson-by-lesson report (rate a lesson, report a problem, cancel, share the report), the
  messages and calls between teacher and child, and Manage teachers (payments, attendance, ending lessons,
  reviews). It shares the About, Pay and End sheets with the learner's Teachers screen.
- **Manage learner** (`parent/controls.tsx`): pause and resume (with a message), rules in place, who can talk to
  the child, reading their messages (asks the child), everyone they talk to (approve, block, their conversation),
  approving or blocking someone ahead of time, contact requests, features, and the activity timeline. Changes wait
  for Save, as on the old page.
- **Settings** (`parent/settings.tsx`, `parent/profile.tsx`, `parent/family.tsx`, `parent/policies.tsx`): profile
  complete, personal details and location, linked children and what each shares, notifications and sign-in &
  security (the shared screens), Privacy & data with the parent's own choices, and the policies word for word.
- **Help & Support** (`parent/support.tsx`): tickets with the team's replies, the parent questions and guides,
  and a new ticket about a child or a payment.
- Teacher pictures (`/teacher-dp/<id>.svg`) are ported too, so they show on the website and in the app.

### App: the teacher side (part 1)

A teacher's tabs are Dashboard, Lesson requests (with the number waiting for an answer, the old sidebar's badge),
Messages and Menu; Menu lists the old teacher sidebar in its order (parts not in the app yet say Soon and open a
page that points to the website).
- **Dashboard** (`components/teacher/TeacherHome.tsx`, from `/api/teacher/dashboard`): the old dashboard's sections in
  its order: the greeting and what's left today, Create live class / Schedule / Messages, the four number cards with
  their 30-day lines, Your week (with the week before and after, and Next up), To do (Eschool's jobs: answer a request,
  book paid lessons, add lesson notes, unread messages; and your own tasks with a date), Eschool score, My learners,
  Recent activity, Earnings (six months) and Ratings.
- **Lesson requests** (`app/(app)/(tabs)/requests.tsx`, the old /teacher-parent page): taking new learners on or off,
  the numbers, and Requests (accept with a fee and lesson length, decline with a reason, ask the parent), My learners
  (book a paid lesson, message the parent or the child, stop teaching), Lessons (needs a report, coming up, past;
  record a lesson, cancel one) and Payments.
- The forms are shared (`components/teacher/sheets.tsx`). As the old server decides, a lesson is marked taught by the
  Eschool call itself, not by the teacher: recording a lesson saves the notes and the app shows the server's message
  saying so (the old page said "Saved. The parent has your report." either way).
- "Stop teaching" (`/api/tutoring/<id>/teacher-end`) was missing from the port and is ported now.

### App: the teacher side (part 2)

- **Schedule** is the learner's Schedule screen, set up for teachers as the old /teacher-schedule page is: the teacher's
  event types (class, practical, exam, assignment due, marking, meeting, office hours, personal, study), a subject,
  grade and online link on an event, sharing it with the learners you teach (they and their parents are told and see it
  on their timetable), and "Did these happen?" for your own events of the last two weeks. Teachers have no study plans
  or goals, so those parts don't show.
- **Help & Support** is the learner's Help screen with the old teacher questions word for word, the teacher topics and
  urgency, and the safety note. One answer pointed to "Settings > Teaching" for parents' requests; the old site moved
  them to Lesson requests, so the answer points there.
- **Settings** (`app/(app)/teacher/settings.tsx`): your account and the old "Profile complete", Personal details,
  Private lessons (`teacher/teaching.tsx`: requests and learners, taking new learners, fee, where you're based, when
  you're available, the teaching profile as families see it, what they can and can't see), Earnings
  (`teacher/earnings.tsx`: this month, waiting to be sent, pay day and Eschool's share, Stripe where Eschool has it,
  your M-Pesa number, pay history), Notifications, Privacy & data (the teacher's wording), Sign-in & security and the
  teacher policies word for word (`data/teacherPolicies.json`). The old page's Appearance is the website's look; the
  app has its own.
- The old Settings page offered a lesson length and "how you teach", but the server keeps every lesson online on
  Eschool and 60 minutes long, so those choices were never saved. The app says so instead; a different length can
  still be set when accepting a request.

### App: the teacher side (part 3)

- **Rankings** (`app/(app)/teacher/rankings.tsx`, the old /teacher-rankings): your Eschool score and place, your level
  and what the next one needs, how your score is made, the Teacher Legends (their emblems, from /teacher-legend/<key>.svg,
  locked until earned, with each requirement), your badges and their five tiers, the leaderboard (search, by subject,
  sorted by rank, learners, lessons, parent reviews, time on Eschool or badges) and how ranking works.
- **Profile** (`app/(app)/teacher/profile.tsx`, the old /teacher-profile as you see it): the header (counts, level, rank,
  headline, subjects), and the tabs Overview (level and rank, the numbers, badges, profile strength, About, private
  lessons, latest reviews), Badges (the Legends, your picture, badges earned and still to earn), Rankings (overall and by
  subject) and Reviews (the summary, sorting, and answering, editing or removing your answer to each review).
- Editing About (headline, about you, subjects, grades, fee, qualifications, taking new learners) sends the whole
  teaching profile. The old page's editor left out where you're based and when you're available, so saving there
  wiped them; the app keeps them.
- The badge pieces are shared (`components/teacher/badges.tsx`).

### App: the teacher side (part 4)

- **Progress** (`app/(app)/teacher/progress.tsx`, the old /teacher-progress): 7 days to all time; earnings, lessons,
  hours and new requests over time against the period before; highlights; the learners you teach; when you teach;
  who pays you; learners by grade; live classes; reviews; payments; and saving it all as a CSV file.
- **Create Live** (`app/(app)/teacher/live.tsx`, the old /teacher-live): go live now, plan a class (title, subject,
  grade, now or a date and time, length, description, topics), your upcoming and past classes, teach a planned
  class now, plan one again, delete one.
- **The studio** (`app/(app)/teacher/studio/[id].tsx`): your camera and microphone, with checks before you go live
  (camera, microphone, the sound bar, connection), mic, camera and flip camera, the time live, who is watching and how
  well, the class chat (pause it, remove a message), raised hands (lower them) and End class with a summary. It sends
  your camera to each learner directly (WebRTC) using the same connection messages as the old studio, so learners on
  the website and in the app see it.
- The camera runs in a small web page inside the app (`components/live/studioHtml.ts`). That page asks the server
  from the address `https://eschool.local`, so the API allows that one extra address (`backend/app/main.py`).
- **Recording**: the server records every live class, and asks the teacher to agree when they press Go live. The
  old teacher studio never asked or sent the recording (only the admin studio did), so going live failed there; the
  app asks with the admin studio's words and sends the recording in 10-second pieces the same way. The pieces are
  kept in the `recordings` Docker volume, never in the website's files.
- Sharing your screen isn't possible from a phone app, so the studio doesn't offer it (it says so in "How a live
  class works"). "Copy watch link" is left out because the app doesn't know your website's address.

### App: the admin side

Everything on the old admin website is in the app, in the same places: the old admin sidebar is the Menu, in its
groups (Overview, People, Money, Content, Help desk, Account) with its numbers, and its first items are the tabs.
- **Tabs**: Overview, Users, Messages (the help-desk inbox) and Menu (with tickets and payments waiting).
- **Overview** (`components/admin/AdminHome.tsx`): what needs your action, people, new sign-ups, countries, courses,
  careers, strategies, engagement, live classes, payments, resources, safety and support, recent admin activity, the
  newest accounts (with search) and system health; 7, 30 or 90 days.
- **Users** (`app/(app)/(tabs)/people.tsx`) and **a person** (`app/(app)/admin/person/[id].tsx`): search and the old
  filters; the person file (overview, activity, money, reports and safety, support, family, sign-ins) and every
  action: message, send a notice, plan, account type, reset password (shows the temporary one), sign out everywhere,
  suspend (with a reason they see) or lift it, delete (typing their email).
- **Messages**: the inbox (waiting and unread first, how fast the team replies, new message to anyone); a chat shows
  who the person is, anything open about them, and the saved replies (`components/admin/ChatExtras.tsx`).
- **Support** and **a ticket**: need you, waiting on them, solved; reply, reply and solve, private notes, solve or
  reopen, priority and kind, their other tickets.
- **Payments**: the money flow, money in (confirm or reject an M-Pesa code), held for lessons, teacher payouts (each
  teacher, mark paid with the code, their M-Pesa number, send), missed lessons to decide, refunds, and the settings.
- **Live classes** and **a report**: the old numbers and tabs, and the full report for a class or a paid lesson (who
  was there, what happened, the chat, ratings, the recording to watch) with the decision.
- **Learning planner**: the month of Daily Quizzes, planning a day from questions admins wrote (and writing new ones),
  drafts and publishing, the career of each week, and the reminders. Picking questions from inside the course files
  needs the course pages, so that part stays on the website.
- **Reviews & community**, **Resources** (including adding a file from the phone), **Announcements**, the **Activity
  log** and **Settings** (your details, password and security through the Security screen, the admin team).
- **Forgot password** (`app/forgot-password.tsx`, for everyone, signed out): "Forgot?" on sign-in now opens it. It
  sends the reset email through the old /forgot-password step, with its checks, limits and words; the email's link
  opens the website to choose the new password. Without the MAIL_* settings the server says it can't send emails now.
- Shared pieces: `lib/admin.ts` (the data and helpers) and `components/admin/parts.tsx` (numbers, filters, rows and
  one form sheet for every "give a reason" step, which shows the server's own message when it says no).

### Calls and Google sign-in

- **Calls on the website**: the old call addresses (`/api/call/*`, `/api/group-call/*`) are now on FastAPI, so the
  phone and camera buttons in Messages, the ringing card on every page and group calls work as on the old site.
- **Calls in the app**: phone and camera buttons at the top of a chat; a ringing card on any screen (Answer or
  Decline, the phone vibrates); the call screen with Mute, Camera, Flip and End, and the time. "Group call" on the
  Messages tab (learners and teachers): up to 7 people from your chats, voice or video, with a name; Add during the
  call. App and website call each other both ways. Files: `lib/calls.tsx`, `components/calls/*`.
- Calls connect directly between the two devices. Some networks (mobile data, school Wi-Fi) block that; a TURN relay
  (`TURN_URLS`, `TURN_USERNAME`, `TURN_PASSWORD` in `.env`) fixes it.
- **Google sign-in**: the website's "Sign in with Google" uses the old addresses (`/login/google` and
  `/login/google/callback`); the app has "Continue with Google" on sign-in. A new Google account becomes a learner,
  a returning one signs in, a suspended one is refused with the reason, as on the old site.
- **Setting it up**: in Google Cloud Console make an OAuth client ("Web application"), add the two redirect
  addresses shown in `.env.example`, and put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`. Google only
  sends people back to https addresses (or localhost), so on a phone the app's Google button works once the API is
  online with https; at home over Wi-Fi (`http://192.168...`) use email and password.

### Profiles

- **Website**: `/profile` (your own) and `/profile/<id>` (anyone's) are the old pages, unchanged. The API draws
  `templates/Learner/profile.html` itself with Jinja, like the parent and teacher pages, so each viewer gets it inside
  their own layout (a parent sees their child's profile in the parent menu, a teacher in the teacher menu), and the
  old "private", "preview" and "is a parent" pages come back as they were.
- **App**: Profile on the dashboard, "View profile" on notifications, a chat's ⋯ menu, leaderboard rows, people you
  may know, the friend requests link and Settings > Open my profile all open it. A learner's profile has the badge
  picture, counts, the friend button (Add friend, Request sent and Cancel, Accept or Decline, Friends and Remove),
  Message, ⋯ (Block, Report), the bio (add or edit on your own), and Progress, Career, Achievements and Leaderboard;
  the friends sheet has requests, friends, sent requests and teachers. A teacher's has Uploads, Live classes and
  Ratings (with a review once you've had a lesson or a class with them). Teachers' own profile stays on
  Menu > Profile; parents have none (their details are in Settings), as on the old site.
- As on the old site, "Follow teacher" answers that teachers are hired on the Teachers page, not followed.

### App: what every old learner page had

- **Notes button**: in the corner of every learner screen (above the tab bar, and above a screen's own bottom bar;
  hidden while typing and in chats). The panel has This page, All notes (with search) and Pinned; a note saves as you
  type and can be pinned or deleted. They are the same notes as the website's Notes button, filed under the same page
  (a note written on Courses in the app shows under Courses on the website). Settings > Preferences > "Show the Notes
  button" hides it, like the website's Settings > Appearance. Formatting from the website (bold, lists) is shown as
  plain words in the app, and a note edited in the app keeps its words but not that formatting.
- **Reward pop-ups**: "+10 EP" and "New badge" cards, and a full-screen moment for a Legendary badge, from the old
  /api/rewards/check: when the app opens, every 90 seconds while it is open, and after moving to another screen.
- **Switch account** (the old header menu, learners): Settings > Switch account lists the learner accounts added on
  this phone; Add account signs in with another account's email and password (the old checks and limits). The list is
  the old site's `eschool_accounts` cookie: the app keeps it itself and sends it in an `X-Eschool-Cookie` header,
  because the app has no browser cookie jar on the web (`backend/app/legacy/routes.py`, only that one cookie).

## Things that work differently on purpose

- Signed out, the old `/progres` page opened with no name and no data. The new site asks you to sign in first.

## One thing that works differently on purpose

The old site let a second account sign up with an email that was already used: it relied on a database rule that
was never created, so two accounts could share one email. The new site refuses it with the old site's own message,
"An account with this email already exists. Please log in or use a different email."

## Security notes

- The old repo has `.secret_key`, `.env` and `users.db` committed in a **public** repo. Treat that secret key and the
  mail password as leaked: change them, and remove those files from the repo and its history (for example with
  `git filter-repo`). This project's `.gitignore` keeps `.env` files and databases out.
- Set `ENVIRONMENT=production` in production. It turns off `/docs`, and the website's cookies become HTTPS-only.
- `TRUSTED_PROXIES` lists the servers allowed to pass on a visitor's real IP address (the website server, your load
  balancer). Don't add anything else.

## The plan, part by part

1. ✅ **Foundation and accounts**: project setup, database, sign-up, sign-in, devices, moving the old data (every
   table, `scripts/migrate_from_sqlite.py`), and the old public layout, home page, sign-in, sign-up and welcome pages
   moved over unchanged
2. ✅ **Dashboards and the mobile app**: the old endpoint code on FastAPI; every learner, parent, teacher and admin
   page on the website (the old pages, unchanged) and in the app (the same things in the same places, in the new design)
3. ✅ **Profile and settings**: settings, forgot password, Google sign-in, profiles (your own and other people's,
   friends), Switch account, on the website and in the app
4. ✅ **Messages and notifications**: direct messages, files, block, mute and report, notifications, voice and video
   calls and group calls, on the website and in the app
5. ✅ **Resources**: the list, search, saves, likes, views and the viewer for learners; uploads and management for
   admins
6. ✅ **Courses**: courses, lessons, module tests, course quizzes, the Daily Quiz and Activities
7. ✅ **Motivation**: progress, EP, points and rewards, achievements, leaderboard, goals, study plans, the planner,
   notes and the reward pop-ups
8. ✅ **Parents**: linking children, controls, child progress, goals and rewards, teachers and plans
9. ✅ **Teachers**: dashboard, lesson requests, schedule, rankings, badges, profile, progress, settings and help
10. ✅ **Live classes and calls**: the studio, watching, chat, raised hands, recordings, 1-to-1 and group calls
11. ◐ **Tutoring and payments**: ✅ lesson requests, bookings, plans, refunds and payouts, with M-Pesa and Stripe in the
    code; to go live they need the real M-Pesa and Stripe keys (no real payment has been made from this project)
12. ◐ **Admin, public pages and launch**: ✅ the admin area, the public pages (about, services, contact, earn,
    policies); still to do: putting it online (a domain with https, the production settings in `.env`, Google's and
    the payment providers' live keys, then building the app for the stores)


### Learner website: Courses (new design)

`/courses` now uses the learner design: Browse, My learning, Quizzes, a course page (`?c=`), the lesson (`?c=&m=`), the module test (`&test=1`), course quizzes and the Daily Quiz Test (`?quiz=`). The old page is still at `/courses?old=1`. Test: `python e2e/test_web_learner_courses.py`.


### Learner website: every page on the new design

All learner pages now use the learner design (drawn in the browser from `web/kit-src/*.ts`, bundled to
`web/public/legacy/kit/learner-web.js`). Each old page is still at `?old=1`.

| Page | Address | Code | Test |
| --- | --- | --- | --- |
| Schedule, add/change event, mark a day, study plans, weekly EP goal | `/schedule`, `/progres?weekly=1` | `lschedule.ts` | `test_web_learner_schedule.py` |
| Messages, chat options, group call, Friends | `/messages`, `/messages?tab=friends` | `lmessages.ts` | `test_web_learner_messages.py`, `test_web_calls.py` |
| Live classes, a class, rating | `/live` (the classroom is still `/live?watch=`) | `llive.ts` | `test_web_learner_live.py` |
| Career growth, explore, compare, missions, insights, interest test | `/careerD` | `lcareer.ts` | `test_web_learner_career.py` |
| Resources and the resource page | `/resourses` | `lresources.ts` | `test_web_learner_study.py` |
| Strategies, fit quiz, review, focus timer, study tools, community tips | `/strategies` | `lstrategies.ts` | `test_web_learner_study.py` |
| Course activities (6 games) | `/courses?tab=activities`, `/courses?game=` | `lactivities.ts` | `test_web_learner_study.py` |
| Teachers, ask for lessons, My lessons, pay for lessons, Plans | `/teachers`, `/plans` | `lteachers.ts` | `test_web_learner_teachers.py` |
| Profile, Settings, Help, Notifications, Search | `/profile`, `/settings`, `/support`, `/notifications`, `/search` | `laccount.ts` | `test_web_learner_account.py` |
| Sign in, create account, forgot and reset password, welcome steps | `/Login`, `/register`, `/forgot-password`, `/reset-password/<token>`, `/welcome` | `AuthShell.tsx`, `authPage.ts`, `welcome-skin.css` | `test_web_flow.py` |

Every new page also loads the call engine (`/eschool-calls.js`), so calls ring on every page.
