# Old vs new: are the pages the same?

These scripts open every ported page on the **old Flask site** and on the **new site**, do the same things on both,
take screenshots at desktop (1440 px) and phone (390 px) size, and count the pixels that differ.
For Part 1 and the learner dashboard every page and every step comes out **0 pixels different**.
Several scripts use fixed emails: start both sites with empty databases. Live numbers (home page counts) must match
on both sites to compare the home page.

| Script | Checks |
| --- | --- |
| `compare.py / /Login /register` | whole pages, after scrolling so every "reveal on scroll" section has appeared |
| `states.py` | phone menu, "How it works" tabs and arrow keys, sign-in error and kept email, show-password eye, "remember me" on the Google button, sign-up checks (no role, strength, passwords match), the 3 welcome steps, redirects when signed in, sign out |
| `signed_in.py /dashboard` | a signed-in page: the same new learner signs up on both sites, then the page is photographed (desktop and phone) |
| `dash_steps.py` | clicks on the learner dashboard: notifications, account menu, add a second account, switch to it, notes, search. `PHONE=1`: phone menu, notifications, notes |
| `api_parity.py` | the same calls to the old endpoints on both sites, answers compared (status, type, JSON) |
| `anim.py` | the list of running animations (name, duration, delay, repeat) and hover effects on buttons, links and cards |

Set up: run the old app (`python backen.py`, port 5000, fresh `users.db`) and the new one (API on 8000, website on 3000,
empty database), then:

```bash
pip install playwright numpy pillow && playwright install chromium
mkdir -p /tmp/cmp /tmp/st /tmp/hv
# the pages load Google Fonts and Font Awesome; offline_assets.py serves the same files from npm instead
(cd /tmp/assets && npm i @fontsource/poppins @fontsource/inter @fontsource/manrope @fontsource/open-sans @fontsource/source-code-pro fa640@npm:@fortawesome/fontawesome-free@6.4.0 fa600@npm:@fortawesome/fontawesome-free@6.0.0)
python compare.py / /Login /register
python states.py
python anim.py
```

One deliberate difference: the old site let a second account sign up with an email that was already used
(it relied on a database rule that was never created). The new site refuses it with the old site's own message,
"An account with this email already exists. Please log in or use a different email."
