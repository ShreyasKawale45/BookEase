# Deploying BookEase

> **No budget yet?** [deploy/windows/README.md](../deploy/windows/README.md) runs BookEase from a Windows PC as a service, put online with a free Cloudflare tunnel. Use it for a pilot, then move here; backups restore on either.

This guide covers a production install on **one Linux VM with Docker**: the simplest setup and the cheapest one that holds up. A 2 vCPU / 4 GB machine serves hundreds of businesses. Everything used is free: Docker, SQL Server Express, Caddy with Let's Encrypt, and nginx. Running without Docker, and scaling out, are covered at the end.

```
Internet ──443──▶ Caddy (TLS, HSTS) ──▶ web: nginx (Angular files, /api proxy) ──▶ api: ASP.NET Core 8 ──▶ SQL Server
                                                                                    │  Hangfire jobs (holds, reminders)
                                                                                    └─ SMTP, Razorpay
```

The browser only ever talks to one origin (`https://SITE_DOMAIN`). nginx forwards `/api/*` to the API, so the HttpOnly refresh cookie works without cross-site settings.

## 1. Before you start

| You need | Notes |
| --- | --- |
| A Linux VM | Ubuntu 24.04 LTS or similar, with Docker Engine and the Compose plugin 2.17 or newer. Open ports 80 and 443, plus 443/udp for HTTP/3. Keep 1433 closed. |
| A domain | Add an `A` record (and `AAAA` for IPv6) pointing, e.g., `book.example.com` at the VM. Caddy requests the certificate once DNS resolves. |
| An SMTP account | For example the Brevo free tier (300 emails a day), Amazon SES or Postmark. Set up SPF and DKIM for the sender domain, or confirmations land in spam. |
| Razorpay (optional) | **Your own** platform account, for BookEase Pro subscriptions. Each business enters its own Razorpay keys in the app; those keys never go in your config. |

## 2. Configure

```bash
git clone <your repo> bookease && cd bookease
cp .env.production.example .env
chmod 600 .env
openssl rand -base64 48   # paste as JWT_SIGNING_KEY
openssl rand -base64 24   # use for MSSQL_SA_PASSWORD (add a symbol if it has none, e.g. append "!a1")
nano .env
```

Every setting is an environment variable. `docker-compose.prod.yml` maps the `.env` values onto the API's configuration keys (`Section__Key`).

| `.env` | API setting | Purpose |
| --- | --- | --- |
| `SITE_DOMAIN` | `Cors:AllowedOrigins`, `Payments:PublicApiBaseUrl`, `Notifications:PublicWebBaseUrl` | Public HTTPS address. It is also used for links in emails and for the webhook URL shown in Settings → Payments. |
| `MSSQL_SA_PASSWORD` | `ConnectionStrings:Default` | Database password. Use 8 or more characters mixing upper case, lower case, digits and symbols. |
| `JWT_SIGNING_KEY` | `Jwt:SigningKey` | Signs access tokens; at least 32 characters. Changing it signs everyone out. |
| `SUPERADMIN_EMAIL` | `Seed:PromoteSuperAdminEmail` | The account that gets the platform admin area (see step 4). |
| `EMAIL_*` | `Email:*` | SMTP host, port, `StartTls`/`SslOnConnect`/`None`, user, password and the from-address. |
| `BILLING_RAZORPAY_*` | `Billing:*` | Live key id, key secret, webhook secret, and the monthly and yearly plan ids. Leave them empty to hide online upgrades. |
| `BILLING_ENFORCE_FREE_LIMITS` | `Billing:EnforceFreeLimits` | `true` holds Free businesses to 1 staff member and 50 bookings a month. |

Settings fixed by the compose file:
- `ASPNETCORE_ENVIRONMENT=Production` turns off Swagger and the Hangfire dashboard.
- Migrations run on start.
- Demo seeding is off.
- The refresh cookie is `Secure`.
- Forwarded headers are trusted for two hops (Caddy, then nginx).
- `DataProtection:KeysPath=/keys` is a named volume (see section 6).

> **Secrets live only in `.env` on the server** (or your host's secret store). The repository ships `.env.example`, `.env.production.example` and an `appsettings.json` with empty secrets. Never commit a filled-in `.env`.

## 3. Start

```bash
docker compose -f docker-compose.prod.yml --env-file .env up -d --build
docker compose -f docker-compose.prod.yml logs -f api     # wait for "Now listening on"
curl -fsS https://book.example.com/health                  # prints "Healthy"
```

On its first start the API creates the `BookEase` database, applies every migration and creates the roles. Open `https://SITE_DOMAIN`: the landing page loads over HTTPS.

`/health` checks that the API is up and can reach the database. Point an uptime monitor at it, for example UptimeRobot's free plan.

## 4. First admin

1. Sign up at `https://SITE_DOMAIN/auth/register` with the address in `SUPERADMIN_EMAIL`. You don't need to finish onboarding.
2. Restart the API: `docker compose -f docker-compose.prod.yml restart api`. The log shows `Granted SuperAdmin to …`.
3. Log in again. `/admin` now shows the platform overview, businesses (suspend and plan overrides) and subscriptions.

A suspended business goes offline at once. Its public pages answer 404, and its owner's tokens stop working within 30 seconds, without waiting for the 15-minute expiry.

## 5. Payments and webhooks

**Business payments.** Each business enters its own Razorpay keys under Settings → Payments. The keys are encrypted at rest with ASP.NET Data Protection. The webhook URL shown there is `https://SITE_DOMAIN/api/webhooks/razorpay`. Each business adds it in its Razorpay dashboard with these events:
- `payment.captured`
- `order.paid`
- `refund.created`
- `refund.processed`

It also sets the same webhook secret in both places.

**BookEase Pro (your platform account):**
1. In Razorpay, create two plans: ₹499 monthly and ₹4,990 yearly. Copy their ids into `BILLING_RAZORPAY_PLAN_MONTHLY` and `BILLING_RAZORPAY_PLAN_YEARLY`.
2. Add a webhook to `https://SITE_DOMAIN/api/webhooks/razorpay-billing` with all `subscription.*` events and its own secret (`BILLING_RAZORPAY_WEBHOOK_SECRET`).
3. Test with Razorpay **test** keys on a staging domain first, then switch to live keys and restart the API.

Webhooks are verified by signature and de-duplicated, so Razorpay's retries are safe. Unpaid online bookings release their slot when the hold runs out; a background job checks every minute.

## 6. Data that must survive: database and keys

| What | Where | If lost |
| --- | --- | --- |
| Database | volume `sqldata` | Everything. |
| Data Protection keys | volume `dpkeys` | Saved Razorpay secrets can't be decrypted, so every business must re-enter its keys. |
| Caddy certificates | volume `caddy_data` | Re-issued automatically (mind Let's Encrypt rate limits). |

**Nightly database backup.** The `./backups` folder is mounted into the SQL container:

```bash
mkdir -p backups && sudo chown 10001:0 backups      # the mssql user in the container
cat > backup.sh <<'SH'
#!/bin/sh
set -e
cd "$(dirname "$0")"
. ./.env
docker compose -f docker-compose.prod.yml exec -T sqlserver /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P "$MSSQL_SA_PASSWORD" \
  -Q "BACKUP DATABASE [BookEase] TO DISK = N'/var/opt/mssql/backup/BookEase-$(date +%F).bak' WITH COMPRESSION, INIT, CHECKSUM"
docker run --rm -v "$(basename "$PWD")_dpkeys:/keys:ro" -v "$PWD/backups:/out" alpine tar czf /out/dpkeys-$(date +%F).tgz -C /keys .
find backups -name '*.bak' -mtime +14 -delete; find backups -name 'dpkeys-*.tgz' -mtime +14 -delete
SH
chmod +x backup.sh
( crontab -l 2>/dev/null; echo "30 2 * * * $PWD/backup.sh >> $PWD/backups/backup.log 2>&1" ) | crontab -
```

SQL Server Express does not compress backups; on Express, remove `COMPRESSION,` from the command. Copy `backups/` off the machine as well, for example with `rclone` to object storage. A backup on the same disk is not a backup.

**Restore:**
1. Stop the API.
2. Run `RESTORE DATABASE [BookEase] FROM DISK = N'/var/opt/mssql/backup/BookEase-YYYY-MM-DD.bak' WITH REPLACE`.
3. Untar the matching `dpkeys-*.tgz` into the `dpkeys` volume.
4. Start the API.

Test a restore once before you need it.

## 7. Updating

```bash
git pull
docker compose -f docker-compose.prod.yml --env-file .env up -d --build
```

Migrations apply automatically when the new API starts. Take a backup first (`./backup.sh`). Expect a few seconds of 502s while the API container restarts. Because the Angular build files are hashed, browsers pick up the new web app on the next page load.

## 8. Security checklist

- [ ] `.env` is `chmod 600`, not in git, and backed up separately (for example in a password manager).
- [ ] The SQL port isn't published (the production compose file doesn't publish it), and only 80 and 443 are open.
- [ ] `ASPNETCORE_ENVIRONMENT=Production`, so Swagger and `/hangfire` aren't exposed.
- [ ] Unattended OS security updates are on: `sudo apt install unattended-upgrades`.
- [ ] SPF and DKIM are set for the email sender domain.
- [ ] Razorpay webhook secrets are set (without one, card payments confirm only through the checkout callback).
- [ ] Nightly backups run, are copied off the machine, and a restore has been tested.
- [ ] Rate limits as shipped:
  - log in and sign up: 10 a minute per IP;
  - public pages: 120;
  - booking changes: 10.

  Change them under `RateLimiting:*` if real users behind one office IP hit them.

Already in place: HSTS (Caddy), and nosniff, frame and referrer headers (nginx). Also: an HttpOnly, SameSite refresh cookie with rotation and reuse detection; tenant isolation through EF query filters; per-business secrets encrypted at rest; signed webhooks; and honeypot and rate limits on public booking.

## 9. Operating

- Logs: `docker compose -f docker-compose.prod.yml logs -f api` (Serilog writes to stdout; ship it to Loki, Seq or similar if you like).
- Email delivery: the owner's Reminders page lists every message with its status; failed sends retry with back-off, and owners can retry them by hand.
- Background jobs: Hangfire stores its jobs in the same database, and they run in the API process. The jobs are:
  - hold release, every minute;
  - notification dispatch, every minute;
  - billing period end.

  The dashboard is development-only. To look at production jobs, use the `HangFire.*` tables.
- Times: bookings are stored in UTC and shown in each business's time zone, so the server's time zone doesn't matter.

## 10. Without Docker

**Database.** Use SQL Server 2019 or newer (Express is free), or Azure SQL. Put the connection string in `ConnectionStrings__Default`.

**API:**
1. Build it with `dotnet publish src/BookEase.Api -c Release -o /srv/bookease/api`.
2. Run `dotnet BookEase.Api.dll` under systemd, or host it in IIS with the ASP.NET Core Hosting Bundle.
3. Give it the same settings as the compose file, as environment variables in the systemd unit or the IIS app pool, never in `appsettings.json`:
   - `ASPNETCORE_ENVIRONMENT=Production`
   - `ConnectionStrings__Default`
   - `Jwt__SigningKey`
   - `Database__MigrateOnStartup=true`
   - `Cors__AllowedOrigins__0`
   - `Payments__PublicApiBaseUrl`
   - `Notifications__PublicWebBaseUrl`
   - `DataProtection__KeysPath` (a folder that persists)
   - `Email__*`
   - `Billing__*`
   - `ForwardedHeaders__Enabled=true`
   - `ForwardedHeaders__ForwardLimit` (number of proxies in front); behind Cloudflare, `ForwardedHeaders__ForHeaderName=CF-Connecting-IP`
   - `Seed__PromoteSuperAdminEmail`

**Web.** Either set `SpaHost__RootPath` to the built `web/dist/web/browser` folder so the API serves the app itself on one port (what the Windows kit does), or build it with `cd web && npm ci && npx ng build --configuration production`, and serve `web/dist/web/browser` from nginx, IIS or Caddy. Use an SPA fallback to `index.html` and proxy `/api/` to the API on the **same host name**. See `docker/nginx.conf`.

**Managed hosting** (Azure App Service, Azure SQL, Static Web Apps, or similar) works with the same settings. Keep `/api` on the web's origin through the platform's reverse proxy or linked backend; otherwise the refresh cookie needs `SameSite=None` and a cross-site setup.

## 11. Scaling past one machine

One API instance handles a lot, because booking is light work. If you run several instances:

- **Data Protection keys:** share them. Point `DataProtection:KeysPath` at shared storage, or switch to Azure Blob or Redis.
- **Rate limits and the suspended-business cache:** both are in memory per instance. Limits become "per instance", and a suspension can take up to 30 seconds to reach every instance.
- **Hangfire:** it is safe with many instances. Its jobs are distributed through SQL locks, so each job runs once. Set `Hangfire__Enabled=false` on instances that should only serve requests.
- **Database:** scale SQL Server first; it is the bottleneck long before the API.

## 12. Checking a build before release

```bash
dotnet test                                      # unit + integration (LocalDB on Windows or SQL Server via ConnectionStrings__Default)
cd web && npx ng build && npx ng test --watch=false
npm run e2e                                      # uses the installed Chrome; or: npx playwright install chromium && E2E_CHANNEL=chromium npm run e2e
```

The end-to-end suite starts its own API on :5180 (database `BookEase_E2E`, demo data) and web on :4300. See the README's "End-to-end tests" section.
