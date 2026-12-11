# Host BookEase from a Windows PC (free)

This kit runs BookEase on an ordinary Windows 10/11 PC and puts it on the internet through a free Cloudflare tunnel. It is meant for a first business or a pilot, at no monthly cost. The one optional purchase is a domain name, roughly ₹100–₹800 a year.

What you get:
- BookEase runs as a **Windows service**. It starts with the PC, even before anyone logs in, and restarts itself if it crashes.
- **One process serves both the API and the web app** on `http://127.0.0.1:5090`. Only the tunnel can reach it; no router ports are opened.
- **Nightly backups** of the database and the encryption keys, with a one-command restore.
- Settings and secrets live in `C:\BookEase` (Administrators only) and in the service's environment, **never in this repository**.
- Everything is plain `.cmd` scripts. No PowerShell is needed, so it works on PCs where group policy blocks PowerShell.

**The trade-off:** the site is only up while this PC is on and online. Power cuts, Windows Update restarts and internet outages take it down. When the business depends on it, move to a small server with [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md); your backups restore there.

| File | What it does |
| --- | --- |
| `deploy.cmd` | Builds this repository and installs or updates the service. `deploy.cmd config` applies changed settings without building. |
| `config.example.cmd` | Settings template; the first run copies it to `C:\BookEase\config.cmd`. |
| `backup.cmd` | Nightly backup, scheduled by deploy. |
| `restore.cmd` | Restores a backup. Also works on a new PC. |
| `uninstall.cmd` | Removes the service and the backup task, and keeps your data. |
| `setup.sql` | Creates the database and gives the service access, with no SQL password. |

---

## 1. Prepare the PC

1. **Keep it awake:** Settings → System → Power & sleep → *Sleep: Never* when plugged in. Laptops: Control Panel → Power Options → *When I close the lid: Do nothing*.
2. **Come back after a power cut:** if your BIOS has *Restore on AC power loss* (or *AC Recovery*), set it to *Power On*. A small UPS helps a lot.
3. **Windows Update:** set *Active hours* to the business's opening hours, so restarts happen at night.
4. **Install the free tools** from an Administrator Command Prompt:
   - Start → type `cmd` → right-click → **Run as administrator**.
   - Then run each line:

   ```
   winget install Microsoft.DotNet.SDK.8
   winget install OpenJS.NodeJS.LTS
   winget install Git.Git
   winget install Microsoft.Sqlcmd
   winget install Cloudflare.cloudflared
   ```

   If `winget` isn't available, download them from dotnet.microsoft.com, nodejs.org, git-scm.com and Cloudflare's "Downloads" page.
5. **SQL Server 2022 Express** (free): download it from Microsoft's *SQL Server downloads* page and choose **Basic**. That creates the instance `.\SQLEXPRESS`, which is the default in `config.cmd`.
6. **Get the code:**

   ```
   cd /d C:\
   git clone https://github.com/<you>/BookEase.git BookEase-src
   ```

   Close and reopen the Administrator Command Prompt, so it sees the new tools.

## 2. Install BookEase

```
cd /d C:\BookEase-src\deploy\windows
deploy.cmd
```

The first run creates `C:\BookEase\config.cmd` and opens it in Notepad. Fill in:

- `SITE_URL`: your public `https://` address (step 3). To test before the tunnel exists, use `https://localhost`; you can change it later.
- `SUPERADMIN_EMAIL`: leave it empty for now (step 4).
- Email settings (step 5), or leave `EMAIL_HOST` empty for now. Emails are then saved as files in `C:\BookEase\data\mail` instead of being sent.

Save, then run `deploy.cmd` again. It builds the API and the web app (a few minutes the first time), installs the **BookEase** service, prepares the database, schedules backups, and opens `http://localhost:5090`.

## 3. Put it on the internet

### Option A: try it right now (no domain, address changes)

```
cloudflared tunnel --url http://localhost:5090
```

It prints an address like `https://random-words.trycloudflare.com`:
1. Put it in `SITE_URL` and run `deploy.cmd config`.
2. Keep that window open; closing it takes the site offline.
3. The address **changes every time** you start it, so use this only for testing, not for a link you give to customers.

### Option B: permanent address (recommended, needs a domain)

1. **Buy a domain** from any registrar, for example `yourname.in`.
2. **Add it to Cloudflare** (free plan):
   - Sign up at cloudflare.com → *Add a domain* → choose **Free**.
   - At your registrar, change the domain's nameservers to the two Cloudflare gives you. This can take up to a day.
3. **Create the tunnel:**
   - In the Cloudflare dashboard go to **Zero Trust → Networks → Tunnels → Create a tunnel** → *Cloudflared*, and name it `bookease`.
   - For the environment choose **Windows**. Cloudflare shows a command like `cloudflared.exe service install eyJh...`. Run it in your Administrator Command Prompt. cloudflared becomes a Windows service too, so it also survives restarts.
   - Add a **public hostname**: subdomain `book`, your domain, service type **HTTP**, URL `localhost:5090`. Save.
4. In Cloudflare go to **SSL/TLS → Edge Certificates** and turn on **Always Use HTTPS**.
5. Set `SITE_URL=https://book.yourname.in` in `C:\BookEase\config.cmd` and run `deploy.cmd config`.

Cloudflare's menus move around from time to time. If a name above doesn't match, search their docs for "Create a tunnel (dashboard)".

### Option C: ngrok

ngrok's free plan gives you one fixed `*.ngrok-free.app` address with no domain needed. The limits are 20,000 requests and 1 GB a month, and visitors see an ngrok notice page first. To use it:
1. Set `TUNNEL=ngrok` and `SITE_URL=https://<your-address>.ngrok-free.app`, then run `deploy.cmd config`.
2. Run `ngrok http 5090 --url <your-address>.ngrok-free.app`.

## 4. Make yourself the platform admin

1. Open `SITE_URL/auth/register` and create your own account.
2. Put that email in `SUPERADMIN_EMAIL` in `C:\BookEase\config.cmd` and run `deploy.cmd config`.
3. Log out and back in. `SITE_URL/admin` now shows the platform overview, businesses and subscriptions.

## 5. Email (free)

- **Gmail:** turn on 2-Step Verification for the Google account, then create an **App password**: Google Account → Security → App passwords.

  ```
  set "EMAIL_HOST=smtp.gmail.com"
  set "EMAIL_PORT=587"
  set "EMAIL_SECURITY=StartTls"
  set "EMAIL_USER=yourname@gmail.com"
  set "EMAIL_PASSWORD=the 16-letter app password"
  set "EMAIL_FROM=yourname@gmail.com"
  ```
- **Brevo:** free for 300 emails a day. Use `smtp-relay.brevo.com` with your Brevo SMTP login and key.

Run `deploy.cmd config` after changing them. Each business's **Reminders** page shows whether every message was sent.

## 6. Give it to a business

1. The owner creates **their own account** at `SITE_URL/auth/register` (they own the login) and goes through onboarding:
   - trade, name and link name;
   - hours, services, prices and staff;
   - payments: **pay at venue** and **manual UPI** cost nothing.
2. In `/admin` → Businesses → their business, set the plan to **Pro** with a reason such as "pilot". That's free and lifts the limits.
3. Share `SITE_URL/b/<their-link-name>`: Instagram bio, Google Business Profile, WhatsApp, and a QR code at the counter.

## 7. Backups

- They run every night at `BACKUP_TIME` into `C:\BookEase\backups`:
  - `BookEase-YYYY-MM-DD.bak`, the database;
  - `keys-YYYY-MM-DD.zip`, the keys that decrypt saved Razorpay secrets.

  Old files are deleted after `BACKUP_DAYS` days.
- **Test it once now:** run `schtasks /run /tn "BookEase backup"`, then check `C:\BookEase\backups\backup.log`.
- **Keep a copy off this PC.** Install *Google Drive for desktop* (15 GB free) → Settings → *My computer* → *Add folder* → `C:\BookEase\backups`. Deploy gives your account read access to that folder for this.
- **Restore** (also on a new PC, after `deploy.cmd` has run once):

  ```
  restore.cmd C:\BookEase\backups\BookEase-2026-12-01.bak
  ```

## 8. Day to day

| Task | Command (Administrator Command Prompt) |
| --- | --- |
| Is it running? | `sc query BookEase`, or open `http://localhost:5090/health` (says *Healthy*) |
| Restart | `net stop BookEase` then `net start BookEase` |
| Logs | `C:\BookEase\data\logs\bookease-YYYYMMDD.log` |
| Update to the latest code | `cd /d C:\BookEase-src` → `git pull` → `deploy\windows\deploy.cmd` |
| Changed a setting | `deploy\windows\deploy.cmd config` |
| Remove | `deploy\windows\uninstall.cmd` (keeps the database and `C:\BookEase`) |

Updates apply database changes automatically. Each update takes the site offline for a few seconds.

## 9. Troubleshooting

| Problem | Fix |
| --- | --- |
| `deploy.cmd` says *Run as administrator* | Start → `cmd` → right-click → *Run as administrator*. |
| *Can't connect to SQL Server* | Is SQL Server Express installed? Check *Services* for **SQL Server (SQLEXPRESS)**. Does `SQL_SERVER` in `config.cmd` match the instance? |
| *sqlcmd not found* | `winget install Microsoft.Sqlcmd`, then open a new Administrator Command Prompt. |
| Service starts, then stops | Read the newest log in `C:\BookEase\data\logs` and *Event Viewer → Windows Logs → Application*. |
| Cloudflare shows *Bad gateway* (502) | BookEase isn't running, or the tunnel's URL isn't `localhost:5090`, the `PORT` in `config.cmd`. |
| Login works, then you're logged out again | `SITE_URL` must be the exact `https://` address you open in the browser. Run `deploy.cmd config` after changing it. |
| Emails don't arrive | Check the business's Reminders page for the error. For Gmail, use an *App password*, not your normal password. |
| Backups fail | Read `C:\BookEase\backups\backup.log`. If SQL Server runs under a custom account, give that account *Modify* on `C:\BookEase\backups`. |

## 10. Security notes

- The app listens on `127.0.0.1` only. Cloudflare connects out from the PC, so nothing on your router is opened.
- `C:\BookEase` (settings, JWT key, email password) is readable by Administrators only. The service account can only read the app and write to `C:\BookEase\data`.
- The database uses Windows sign-in for the service account `NT SERVICE\BookEase`, so there is no SQL password anywhere.
- Keep Windows updated. Use a standard (non-admin) account for daily use of this PC, and don't install random software on it.
