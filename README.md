# Eschool v2

The Eschool app moved to a new stack, **looking and working the same as before**:

```
Website  (Next.js 16 + React 19 + TypeScript)  ─┐
                                                 ├──>  FastAPI backend  ──>  PostgreSQL
Mobile app (React Native + Expo + TypeScript)  ─┘
```

The move happens in small parts. **Part 1** (foundation, accounts, the old public pages) is done. **Part 2 is under way:**
the whole old database on PostgreSQL, the old endpoint code running on FastAPI, and the learner dashboard.

## Folders

| Folder | What it is |
| --- | --- |
| `backend/` | FastAPI API, SQLAlchemy models, Alembic migrations, tests. `app/legacy/` holds old Python code copied unchanged |
| `web/` | Next.js website. `src/legacy/` and `public/legacy/` hold the old pages, moved over unchanged |
| `mobile/` | Expo / React Native app for Android and iPhone |
| `packages/shared/` | TypeScript shared by the website and app: API calls, types, password rules, country list |
| `tools/` | scripts that move old code over without changing it: `port_public.py` + `html2jsx.py` (public pages), `port_learner.py` (signed-in learner pages), `port_backend.py` (old endpoint code), `legacy_schema.py` (old tables) |
| `e2e/` | browser tests, and `parity/`: the old site vs the new site, pixel by pixel |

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
cd backend && TEST_DATABASE_URL=postgresql+psycopg://USER:PASS@localhost:5432/eschool_test pytest   # 75 tests, real PostgreSQL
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
- The teacher, parent and admin dashboards are still **temporary** pages; the learner dashboard is done (Part 2).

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

- **Its own premium design** (not a copy of the website): warm "paper" neutrals, Eschool blue as the one strong
  colour, Fraunces for headlines and Plus Jakarta Sans for text (both bundled with the app). The design system is
  in `mobile/src/constants/theme.ts`.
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

- Clean and calm, for students: one rounded font (Nunito), white and near-white surfaces, soft pastel tints, one
  friendly blue for actions and mint for success (`mobile/src/constants/theme.ts`).
- The app follows the old website's layout: the tabs are the sidebar's Dashboard, Courses, Progress and Messages,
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
- Parts that are on the website but not in the app yet open a "coming soon" page and are marked "Soon" in the Menu
  (`mobile/src/lib/pages.ts`).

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

1. ✅ **Foundation and accounts**: project setup, database, sign-up, sign-in, devices, user migration, and the old
   public layout, home page, sign-in, sign-up and welcome pages moved over unchanged
2. ◐ **Dashboards and the mobile app**: ✅ whole database, old endpoint code on FastAPI, learner dashboard;
   still to do: teacher, parent and admin dashboards, and the mobile screens rebuilt to match the old site on a phone
3. ◐ **Profile and settings**: ✅ settings page on the website and Settings in the app (details, privacy, password
   and email, devices, parent access); still to do: forgot or reset password by email, Google sign-in
4. ◐ **Messages and notifications**: ✅ direct messages, files, block, mute and report on the website and in the app,
   notifications in the app; still to do: calls from Messages, group calls
5. **Resources**: upload, download, likes, saves, file storage
6. ✅ **Courses**: the courses page on the website; courses, lessons, module tests, course quizzes, the Daily Quiz
   and Activities in the app
7. ◐ **Motivation**: ✅ the Progress page (grades, weekly EP goal, streaks, study time) on the website and in the app;
   still to do: points, achievements, leaderboard, goals, study plans, planner
8. **Parents**: linking children, controls, child progress and goals
9. **Teachers**: schedule, events, to-dos, rankings, badges, analytics
10. **Live classes and calls**: live studio, chat, raised hands, 1-to-1 and group calls (WebRTC)
11. **Tutoring and payments**: tutoring bookings, M-Pesa, Stripe, plans, refunds, payouts
12. **Admin, public pages and launch**: users, moderation, support, announcements, reviews, activity, about,
    services, contact, earn and support pages, friends and follows, moving all the old data, launch
