# Putting Eschool online

This is the whole path from your PC to a live site at `https://your-domain` and an app in the Play Store. Do the steps
in order. Everything you type on the server is in a grey box. Nothing here costs money except the server, the domain
and Google Play's one-time registration fee.

**Before anything else:** make the old GitHub repository private (or delete it) and change the Gmail App Password
it contained. That repo has the old secret key, the mail password and real users' data in it.

## 1. Get a server and a domain

- **Server**: any VPS with **Ubuntu 24.04** (or 22.04), at least **2 GB RAM** and 40 GB disk, in a data centre close
  to Kenya if you can (for example in Europe, South Africa or a Kenyan host). DigitalOcean, Hetzner, Vultr, Linode
  and Kenyan VPS hosts all work. Note its **public IP address** and the **root password** (or add your SSH key).
- **Domain**: e.g. `eschool.co.ke` from any registrar. In its DNS settings add three **A records**, all pointing to
  the server's IP:

  | Name  | Type | Value          |
  |-------|------|----------------|
  | `@`   | A    | your server IP |
  | `www` | A    | your server IP |
  | `api` | A    | your server IP |

  DNS can take from a few minutes to a few hours. Check with `ping api.your-domain` on your PC: it should show your
  server's IP.

## 2. Check you can reach the server

In PowerShell on your PC (type `yes` the first time, then the root password):

```powershell
ssh root@YOUR.SERVER.IP
```

Type `exit` to come back.

## 3. Fill in the settings

1. In `C:\Users\hp\Desktop\Danproject\eschool-v2`, copy `deploy\env.production.example` to a new file named
   `.env.production` (in the project folder itself, next to `README.md`).
2. Open it in Notepad and fill in at least:
   - `DOMAIN`: just the name, e.g. `eschool.co.ke` (no `https://`, no `www`)
   - `ACME_EMAIL`: your email (for the https certificates)
   - `POSTGRES_PASSWORD` and `JWT_SECRET`: long random values. Make them in PowerShell:

     ```powershell
     -join ((48..57)+(65..90)+(97..122) | Get-Random -Count 40 | % {[char]$_})
     ```

     Run it twice and paste one result into each line.
   - `MAIL_USERNAME` and `MAIL_PASSWORD` (the **new** Gmail App Password), so password-reset emails work.
3. Leave the rest empty for now: Google, M-Pesa, Stripe and the calls relay can be added later (step 7).

`.env.production` holds every key. Never send it to anyone and never put it on GitHub (the project's `.gitignore`
already leaves `.env` files out).

## 4. Send it to the server and start it

In PowerShell, in the project folder:

```powershell
cd C:\Users\hp\Desktop\Danproject\eschool-v2
powershell -ExecutionPolicy Bypass -File deploy\upload.ps1 -Server root@YOUR.SERVER.IP -Setup
```

`-Setup` is for the first time only: it installs Docker, turns on the firewall (only SSH, web and calls ports
open), adds swap memory and automatic security updates. Then it builds and starts everything. The first time takes
10 to 20 minutes. It asks for the server password twice (once to send, once to start).

When it says **Done**, open `https://your-domain` in your browser. The padlock should show.

## 5. Move the old site's users (optional: only on the new, empty site)

Only if you want the old accounts, messages and progress. On a new, empty site:

```powershell
scp C:\path\to\old\users.db root@YOUR.SERVER.IP:/root/users.db
```

then on the server:

```bash
cd ~/eschool
bash deploy/move-old-data.sh /root/users.db            # shows what would be copied
bash deploy/move-old-data.sh /root/users.db --apply    # copies it
rm /root/users.db
```

People keep their passwords and everything else. It must happen before anyone signs up on the new site (tables that
already have rows are skipped), so do it right after step 4.

## 6. Make yourself the admin

1. Sign up on `https://your-domain/register` with your own email (or use your old account if you moved the old data).
2. On the server (`ssh root@YOUR.SERVER.IP`):

   ```bash
   cd ~/eschool && bash deploy/make-admin.sh you@example.com
   ```

3. Sign out and sign in again: you land on the admin dashboard.

## 7. Turn on the extras (each one is optional)

After changing `.env.production`, send it again with the update command in step 9.

- **Google sign-in**: Google Cloud Console > APIs & Services > Credentials > Create OAuth client ID > Web
  application. Add both redirect URIs: `https://your-domain/login/google/callback` and
  `https://api.your-domain/api/v1/auth/google/callback`. Put the client ID and secret in `GOOGLE_CLIENT_ID` and
  `GOOGLE_CLIENT_SECRET`.
- **Calls on mobile data and school Wi-Fi**: set `COMPOSE_PROFILES=turn`, `SERVER_IP=` your server's IP, a random
  `TURN_PASSWORD`, and `TURN_URLS=turn:your-domain:3478?transport=udp,turn:your-domain:3478?transport=tcp`.
- **M-Pesa**: create an app on Safaricom Daraja, test with `MPESA_ENV=sandbox` and the sandbox keys, then apply
  for "Go Live" and switch to `MPESA_ENV=production` with the live keys. Set a long random `MPESA_CALLBACK_SECRET`:
  Safaricom reports results to `https://your-domain/api/mpesa/callback/<that secret>`.
- **Stripe (cards)**: start with the **test** keys (`sk_test_...`). In Stripe Dashboard > Developers > Webhooks add
  the endpoint `https://your-domain/api/stripe/webhook` and paste its signing secret into `STRIPE_WEBHOOK_SECRET`.
  Make one small real payment yourself before switching to the live keys.

## 8. Check the live site

From the project folder on your PC (Python with Playwright, as for the other tests):

```powershell
$env:SITE="https://your-domain"; python e2e\test_production.py
```

It checks https, the hidden API docs, a sign-up through the real form, secure cookies and the app's sign-in, then
deletes its test account. Run it after every update too.

## 9. Updating later

Change the code on your PC (or unzip a new version as before), then:

```powershell
powershell -ExecutionPolicy Bypass -File deploy\upload.ps1 -Server root@YOUR.SERVER.IP
```

The database, uploaded files, recordings and certificates are kept. The site is down for a few seconds while the
new version starts.

## 10. Backups

A copy of the database is made every night at about 02:00 (the last 14 are kept) in `~/eschool/backups` on the
server. Download one to your PC now and then:

```powershell
scp "root@YOUR.SERVER.IP:eschool/backups/*.dump" C:\Users\hp\Desktop\eschool-backups\
```

To put a backup back (the site is stopped for a moment; a safety copy is made first):

```bash
cd ~/eschool && bash deploy/restore.sh backups/eschool-YYYYMMDD-HHMM.dump
```

Your host's own snapshot backups are a good extra (most VPS hosts offer them for a small fee).

## 11. The phone app

1. In `mobile\eas.json` replace both `https://api.YOUR-DOMAIN` with your API address, e.g.
   `https://api.eschool.co.ke`.
2. Make a free Expo account at expo.dev, then in PowerShell:

   ```powershell
   npm install -g eas-cli
   cd C:\Users\hp\Desktop\Danproject\eschool-v2\mobile
   eas login
   eas build -p android --profile preview
   ```

   When it finishes it gives a link to an **APK**. Install it on a few phones and test sign-in, a call (it asks
   for the camera and microphone), a lesson, messages and Google sign-in.
3. For the Play Store: `eas build -p android --profile production` makes the **.aab** file. Create a Google Play
   Console developer account, create the app "Eschool", upload the .aab, fill in the store listing, the privacy
   policy link (`https://your-domain/policies`) and the content rating, then send it for review.
4. Each new store version: raise `"versionCode"` (and `"version"`) in `mobile\app.json`, build again, upload.

iPhone builds work the same way with `eas build -p ios`, but need an Apple Developer account.

## If something goes wrong

On the server:

```bash
cd ~/eschool
docker compose -f deploy/docker-compose.prod.yml --env-file .env.production ps          # what is running
docker compose -f deploy/docker-compose.prod.yml --env-file .env.production logs --tail=100 api    # or web, caddy, db
```

- **No padlock / "site can't be reached"**: DNS isn't pointing to the server yet (step 1), or ports 80/443 are closed
  in your host's own firewall panel. Caddy's log says which.
- **"Something went wrong on our side"**: read the `api` log.
- **Emails don't arrive**: check `MAIL_USERNAME` / `MAIL_PASSWORD` (a Gmail App Password, not your normal password).
