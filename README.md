# BookEase

Multi-tenant appointment and client-management SaaS for salons, physiotherapy clinics, tutors/coaching classes, driving schools, car-detailing studios and pet groomers. Each business gets a branded booking page and dashboard whose theme, wording, intake fields and default services follow its trade.

- **Product spec:** [SPEC.md](SPEC.md)
- **Technology (overrides SPEC.md):** [STACK-DOTNET-ANGULAR.md](STACK-DOTNET-ANGULAR.md)

| Layer | Tech |
|---|---|
| Web | Angular 21 (standalone, signals), Tailwind CSS v4, Angular CDK/Material |
| API | ASP.NET Core 8, Clean Architecture, MediatR 12, FluentValidation, Mapperly, Serilog |
| Data | EF Core 8 + SQL Server, code-first migrations, global tenant filters |
| Auth | ASP.NET Core Identity, JWT access token (15 min) + rotating refresh token in an HttpOnly cookie |

## Repository layout

```
src/BookEase.Domain           entities, enums
src/BookEase.Application      MediatR commands/queries, DTOs, validators, interfaces
src/BookEase.Infrastructure   EF Core DbContext, configurations, migrations, tenant interceptor, Identity/JWT, demo seeder
src/BookEase.Api              controllers, ProblemDetails, auth, CORS, rate limiting, Swagger, Program.cs
tests/BookEase.UnitTests      xUnit + FluentAssertions + Moq (EF InMemory)
tests/BookEase.IntegrationTests  WebApplicationFactory against a throwaway SQL Server database
web/                          Angular workspace (core, shared, themes, features)
docker/, docker-compose.yml   SQL Server + API + web
```

## Prerequisites

- .NET SDK 8 or newer (projects target `net8.0`; the .NET 8 runtime must be installed)
- Node.js 20+ and npm
- SQL Server: **LocalDB** (ships with Visual Studio / SQL Server Express) *or* Docker

## Run locally (LocalDB, no Docker)

**Quick start (Windows):** double-click `run.cmd`, or run `run.cmd` in the project folder. It creates your JWT signing key in user-secrets the first time, installs web packages if needed, starts the API (http://localhost:5080) and the web app (http://localhost:4200) in their own windows, and opens the browser. Running it again only starts what isn't running; close a window to stop that part. The steps below do the same by hand.

1. **Restore tools and set the JWT signing key** (stored in user-secrets, outside the repo):

   ```bash
   dotnet tool restore
   dotnet user-secrets set "Jwt:SigningKey" "$(openssl rand -base64 48)" --project src/BookEase.Api
   ```

   On PowerShell without openssl, any random string of 32+ characters works.

2. **Start the API** (http://localhost:5080, Swagger at `/swagger`). In Development it applies migrations to `(localdb)\MSSQLLocalDB`, database `BookEase`, and seeds demo data on startup:

   ```bash
   dotnet run --project src/BookEase.Api --launch-profile http
   ```

3. **Start the web app** (http://localhost:4200; `/api` is proxied to the API so the refresh cookie is same-origin):

   ```bash
   cd web
   npm install
   npm start
   ```

To use a different SQL Server, override the connection string, e.g. `dotnet user-secrets set "ConnectionStrings:Default" "<conn>" --project src/BookEase.Api` or the `ConnectionStrings__Default` env var.

## Run with Docker Compose

```bash
cp .env.example .env      # then edit the values
docker compose up --build
```

- Web: http://localhost:8080 (nginx proxies `/api` to the API)
- API + Swagger: http://localhost:5080/swagger
- SQL Server: `localhost,14333` (user `sa`, password from `.env`)

This is the local stack (Development, demo data, Mailpit). For a real server use `docker-compose.prod.yml`; see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

**No budget?** [deploy/windows](deploy/windows/README.md) runs BookEase from a Windows PC as a service behind a free Cloudflare tunnel (SQL Server Express, nightly backups, `.cmd` scripts only).

## Demo accounts

Seeded when `Seed:Enabled` is true (Development, Docker). The password is `Seed:DemoPassword` — `Demo@12345` in `appsettings.Development.json` / `.env.example`. **Demo data only; never enable seeding in production.**

| Trade | Business | Owner login |
|---|---|---|
| Salon | Glow Studio | `owner@glow-studio.demo` |
| Physiotherapy | Revive Physio | `owner@revive-physio.demo` |
| Tutor / coaching | BrightMinds Coaching | `owner@brightminds.demo` |
| Driving school | RoadReady Driving School | `owner@roadready.demo` |
| Car detailing | Aqua Armour Studio | `owner@aqua-armour.demo` |
| Pet groomer | Pawfect Grooming | `owner@pawfect.demo` |
| Super admin | — | `admin@bookease.demo` |

Each demo business has 2–3 staff with weekly hours, 3–5 services (some with deposits) and clients with trade-specific fields.
On first start the seeder also adds about 25 extra clients and 200–480 bookings per business (45 days back to 2 days ahead, mixed statuses), so the dashboard, calendar and client profiles have data. It never overlaps existing bookings and runs once per business.
Demo businesses are on the Pro plan, with two session packages (a few sold) and client reviews on most completed bookings (one low rating hidden by the owner). `admin@bookease.demo` opens the platform admin area at `/admin`.

## Tests

```bash
dotnet test                       # unit + integration (integration needs LocalDB, or set BOOKEASE_TEST_SQL)
cd web && npx ng test --watch=false
cd web && npx ng build
```

Integration tests create a database named `BookEase_IT_<guid>` and drop it afterwards. For a non-LocalDB server set `BOOKEASE_TEST_SQL`, e.g. `Server=localhost,14333;User Id=sa;Password=...;TrustServerCertificate=True`.

### End-to-end tests (Playwright)

```bash
dotnet build                      # the suite runs the built API
cd web
npm run e2e                       # all suites, desktop + mobile (Pixel 7)
npx playwright test booking.e2e.ts --project=desktop   # one file
npm run e2e:report                # open the last HTML report (traces and screenshots of failures)
```

Playwright starts its own API on **:5180** (LocalDB database `BookEase_E2E`, demo data, Hangfire off, mail to `App_Data/mail-e2e`) and `ng serve` on **:4300**, so it doesn't touch your dev servers on 5080/4200. Locally it reuses them if they're already running.

| File | Covers |
| --- | --- |
| `booking.e2e.ts` | Book online (pay at venue), cancel with the phone number, wrong phone refused, reschedule |
| `payments.e2e.ts` | Manual UPI → owner confirms → Paid; pay at venue → owner marks paid |
| `owner.e2e.ts` | Every dashboard page loads; sell and redeem a package; client review shows on the dashboard and public page |
| `admin.e2e.ts` | Admin overview, businesses, detail, subscriptions; owners can't open `/admin` |
| `marketing.e2e.ts` | Landing, pricing, the six demo pages, each business page links to booking |
| `mobile.e2e.ts` | Booking on a phone; public, dashboard and admin pages never scroll sideways |
| `a11y.e2e.ts` | axe-core WCAG 2.1 A/AA scan of public pages, all six booking wizards, a booking page, every dashboard page, a dark theme and admin; fails on serious or critical issues |

Options: `E2E_CHANNEL` (`chrome` by default, `msedge`, or `chromium` after `npx playwright install chromium`), `E2E_SQL` (another SQL Server for the E2E database), `E2E_BASE_URL` (test an already running site).

## API types for the web app

`web/src/app/core/api/api.generated.ts` is generated from the API's Swagger by NSwag, and `models.ts` re-exports it. If the API changes in a way the web app doesn't match, `ng build` fails. After changing a DTO:

```bash
dotnet run --project src/BookEase.Api --launch-profile http   # keep running in another terminal
curl -o web/openapi/bookease.json http://localhost:5080/swagger/v1/swagger.json
cd web && npm run gen:api && npx ng build
```

> `web/.npmrc` sets `legacy-peer-deps=true`: npm 11.3.0 crashed during `npm install` on the dev machine without it.

## Database migrations

```bash
dotnet ef migrations add <Name> -p src/BookEase.Infrastructure -s src/BookEase.Api -o Persistence/Migrations
dotnet ef database update -p src/BookEase.Infrastructure -s src/BookEase.Api
```

## Multi-tenancy

- Every tenant-owned table has `BusinessId`; the JWT carries a `business_id` claim.
- `AppDbContext` adds a global query filter to every `ITenantEntity` (`BusinessId == current tenant`). With no tenant, filtered queries return nothing.
- `TenantSaveChangesInterceptor` stamps `BusinessId` on new rows, blocks writes to another tenant's rows, prevents changing `BusinessId`, and maintains `CreatedAt`/`UpdatedAt`.
- Dashboard endpoints require the `BusinessMember` policy; mutations require `Owner`.

## API (Phases 1–7)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/register`, `/login`, `/refresh`, `/logout` | refresh token in HttpOnly `be_refresh` cookie (path `/api/auth`) |
| GET | `/api/auth/me` | |
| GET | `/api/onboarding/slug-check?slug=` | availability + suggestion |
| POST | `/api/onboarding/business` | trade, details, hours, imported service presets → new token |
| CRUD | `/api/services`, `PUT /api/services/reorder` | |
| CRUD | `/api/staff`, `GET/PUT /api/staff/{id}/hours` | |
| GET/PUT | `/api/settings/profile`, `/api/settings/hours` | default opening hours (+ apply to all staff) |
| GET | `/api/public/b/{slug}` | public business page: services, staff, hours, booking rules, theme overrides |
| GET | `/api/public/demos` | live demo businesses for `/demo/:trade` (the seeded ones when demo seed data is on, or `Demo:Slugs` in config) |
| GET | `/api/public/b/{slug}/availability?serviceIds=&staffId=&date=` | free start times (one service; omit `staffId` = any) |
| POST | `/api/public/b/{slug}/bookings` | create booking (honeypot `website` must be empty) |
| GET | `/api/public/bookings/{ref}` | view booking |
| POST | `/api/public/bookings/{ref}/cancel`, `/reschedule` | customer proves ownership with the booking phone number |
| GET | `/api/dashboard/summary?date=&periodDays=` | today's timeline, next up, stat cards vs the previous period |
| GET | `/api/bookings?from=&to=&status=&staffId=&serviceId=&clientId=&search=&sort=&page=&pageSize=` | bookings table and calendar ranges |
| GET/POST | `/api/bookings/{id}`, `/api/bookings` | booking detail with history; manual booking |
| PATCH | `/api/bookings/{id}/status`, `/schedule`, `/notes` | status change, drag-to-reschedule, notes |
| GET/POST/PUT/DELETE | `/api/clients`, `/api/clients/{id}` | clients list (search, tag, last visit), profile with visit history |
| GET | `/api/clients/tags`, `/api/clients/export` | tag list; CSV export of the filtered list |
| GET/PUT | `/api/settings/payments` | pay at venue, deposits, online methods, UPI ID, Razorpay keys (secrets write-only) |
| POST | `/api/settings/payments/razorpay/check` | checks the stored Razorpay keys (no money moves) |
| GET/PUT | `/api/settings/policies` | lead time, booking window, slot step, auto-confirm, cancellation window, auto-refund, keep deposit, hold minutes |
| POST | `/api/public/bookings/{ref}/pay` | start (or retry) an online payment: deposit or balance |
| POST | `/api/public/bookings/{ref}/upi-reference` | customer's UTR for a manual UPI payment |
| POST | `/api/public/payments/razorpay/verify` | Checkout success callback (secondary to the webhook) |
| POST | `/api/webhooks/razorpay` | signed, idempotent; `/api/webhooks/stripe` answers 501 (stub) |
| GET | `/api/payments?from=&to=&status=&provider=&method=&search=&page=&pageSize=` | transactions |
| GET | `/api/payments/summary?from=&to=` | collected / refunded / net, by method, daily cash summary, balances to collect, UPI awaiting confirmation |
| GET | `/api/bookings/{id}/payments` | total, deposit, paid, due and payments of one booking |
| POST | `/api/payments/{bookingId}/mark-paid` | record cash / UPI / card-machine money, or confirm a pending manual UPI payment |
| POST | `/api/payments/{id}/refund` | owner only; partial or full; Razorpay payments are refunded through Razorpay |
| GET/PUT | `/api/settings/theme` | owner brand colour, accent and appearance (`auto`/`light`/`dark`) on top of the trade theme; PUT owner only |
| GET/PUT | `/api/settings/reminders` | which emails go out, reminder hours (up to 3, 1–168 h before), wording, daily summary hour, email delivery mode |
| POST | `/api/settings/reminders/test` | owner only; sends a sample reminder to your own email now |
| GET | `/api/reminders?status=&channel=&kind=&bookingId=&search=&page=&pageSize=` | delivery log (queue = `status=scheduled`, soonest first) |
| GET | `/api/reminders/summary` | queued, sent / failed / WhatsApp in the last 7 days |
| POST | `/api/reminders/{id}/retry` | re-queue a failed email |
| GET | `/api/bookings/{id}/reminders` | messages for one booking |
| POST | `/api/bookings/{id}/reminders/email` | email the client a reminder now |
| POST | `/api/bookings/{id}/reminders/whatsapp` | log a wa.me reminder the owner opened |
| CRUD | `/api/packages` | session packages (name, optional service, sessions, price, validity days, active); write = owner; a sold package can't be deleted (`in_use`) |
| GET/POST | `/api/clients/{id}/packages` | a client's packages; POST sells one (`packageId`, `method` cash/upi/card/other, `reference`) and records the money as a payment with no booking |
| GET | `/api/bookings/{id}/package-options` | the client's packages that can pay for this booking |
| POST/DELETE | `/api/bookings/{id}/redeem-package` | use one session to pay for the booking / undo; cancelling the booking gives the session back |
| GET | `/api/reviews?rating=&published=&page=&pageSize=` | all reviews with the rating summary |
| PUT | `/api/reviews/{id}/published` | owner only; hide a review from the public page or show it again |
| GET | `/api/public/b/{slug}/reviews?page=&pageSize=` | published reviews (first name + initial only); the business page also carries `reviews` (average, count, breakdown, recent) and `showBadge` (Free plan) |
| POST | `/api/public/bookings/{ref}/review` | client rates a completed booking once (`phone`, `rating` 1–5, `comment`) |
| GET | `/api/analytics?from=&to=` | owner only; totals vs the previous period, daily series, by service / staff / source, weekday × hour heatmap, rating |
| GET | `/api/billing` | plan, usage against Free limits, current subscription, whether online upgrade is configured |
| POST | `/api/billing/subscribe`, `/verify`, `/cancel` | owner only; Razorpay Subscriptions checkout for BookEase Pro; cancel keeps Pro to the end of the paid period |
| GET | `/api/admin/stats`, `/api/admin/businesses`, `/api/admin/businesses/{id}`, `/api/admin/subscriptions` | super admin only |
| PATCH | `/api/admin/businesses/{id}` | super admin; `isActive` (suspend hides the public page) and/or `plan`, with an audited `reason` |

409 responses carry a `code` (`slot_taken`, `time_off`, `outside_hours`, `not_changeable`, `duplicate_phone`, `has_bookings`, `payment_required`, `deposit_required`, `hold_expired`, `payment_pending`, `nothing_due`, `not_pending`, `not_refundable`, `provider_unavailable`, `no_email`, `not_remindable`, `not_failed`, `in_use`, `already_redeemed`, `already_paid`, `wrong_service`, `package_unusable`, `package_payment`, `already_reviewed`, `not_completed`, `plan_limit`, `billing_unavailable`, `already_subscribed`, `not_subscribed`); a Razorpay failure is a 502 with `code: gateway_error`, a refused test email a 502 with `code: email_error`. Owner bookings and moves may go outside working hours with `allowOutsideHours: true`, but never over another booking (buffers included) or time off. Dashboard "revenue" and a client's "total spent" are money actually collected (payments net of refunds).

### Availability and double-booking protection

- `AvailabilityCalculator` (pure, unit-tested) turns staff hours, bookings (+ service buffers), time off, lead time, max advance days and the business time zone into start times on a 15-minute grid. DST gaps are skipped; ambiguous fall-back times use the standard offset.
- Creating or rescheduling runs in a **SERIALIZABLE** transaction that also takes an exclusive `sp_getapplock` per staff member per day (in a fixed order), then re-computes availability before inserting. Deadlock victims are retried.
- `PublicBookingTests` fires parallel requests at one slot: exactly one wins for a single-staff service, and one per staff member for "any available". Removing the lock makes those tests fail.

Errors are RFC 7807 ProblemDetails; validation errors return `errors` keyed by camelCase field.

## Payments (Phase 4)

Providers implement `IPaymentProvider` (`cash`, `upi_manual`, `razorpay`, `stripe` stub); all state changes go through `PaymentLedger`, which writes an audit row for every payment, refund and status change.

| Customer picks | What happens |
|---|---|
| Pay at venue | Booking is confirmed (or pending, per "auto-confirm"). The owner taps **Mark paid** when money arrives. |
| UPI without Razorpay | Booking is confirmed; the customer sees a QR / `upi://pay` link to the business's UPI ID and may submit the UTR. The owner confirms receipt (Payments → Awaiting confirmation). |
| UPI / card / netbanking / wallet with Razorpay | Booking is `pendingPayment` and the slot is **held for 10 minutes** (`HoldExpiresAt`). The server creates a Razorpay Order; Angular opens Checkout. The booking becomes confirmed only after a verified payment: the **webhook** `payment.captured` / `order.paid` (source of truth), or the Checkout callback, which re-checks the HMAC signature *and* fetches the payment from Razorpay. |

- **Deposits:** services have none, a fixed amount or a percentage. Customers can pay the deposit now and the rest at the venue, or pay in full; "require deposit" removes pay-at-venue for services that have one. The balance can be paid later from the booking page.
- **Slot hold:** a Hangfire recurring job (`release-expired-holds`, every minute) cancels unpaid holds. A payment that arrives after release re-books the slot if it is still free, otherwise it is refunded automatically. Availability already ignores expired holds, so a slow job never blocks a slot.
- **Refunds:** owners refund any succeeded payment, partly or fully (Razorpay via its Refunds API; cash/UPI are recorded). When a customer cancels inside the free-cancellation window, Razorpay payments are refunded automatically (policy: *auto-refund on cancel*, optionally *keep the deposit*).
- **Webhooks:** the signature is checked on the exact raw body with the business's webhook secret; each event id is stored in `WebhookEvents`, so retries and duplicates are applied once. Unsigned or wrongly signed calls get 400.
- **Keys:** each business stores its own Razorpay Key ID, Key Secret and Webhook Secret. Secrets are encrypted with ASP.NET Core Data Protection and never returned by the API (only "is set"). Set `DataProtection__KeysPath` to a persistent folder in hosting (the default on Windows is your user profile); if the keys are lost, re-enter the secrets in Settings → Payments.
- **Why not the Razorpay .NET SDK:** it keeps the API key and secret in static fields, which would mix up accounts when several businesses take payments at once. `RazorpayGateway` calls the same documented REST endpoints (Orders, Payments, Capture, Refunds) with per-request credentials.

### Razorpay test mode

1. Create a free Razorpay account and switch the dashboard to **Test mode**.
2. *Account & Settings → API Keys → Generate Test Key*: copy the Key ID (`rzp_test_…`) and Key Secret.
3. Sign in as an owner (e.g. `owner@revive-physio.demo`), open **Settings → Payments**, paste both keys, turn on the online methods you want, save and click **Check connection**.
4. Book from the public page with UPI or a card. Test cards (e.g. `4111 1111 1111 1111`, any future expiry, any CVV) and test UPI IDs (`success@razorpay`, `failure@razorpay`) are listed in Razorpay's test-mode docs. Keep payments on *auto-capture* (the default); BookEase also captures authorised payments in the Checkout callback.

Only use **test** keys locally. Never put keys in `appsettings*.json`; they belong in the per-business settings screen (stored encrypted).

### Testing webhooks locally

Razorpay must reach your API over HTTPS, so tunnel `localhost:5080`:

```bash
ngrok http 5080          # or: cloudflared tunnel --url http://localhost:5080
```

1. Set `Payments__PublicApiBaseUrl` to the tunnel URL (user-secrets or an environment variable) and restart the API, so Settings → Payments shows the exact webhook URL (`https://<tunnel>/api/webhooks/razorpay`).
2. In Razorpay (test mode): *Account & Settings → Webhooks → Add new webhook*, paste that URL, choose a secret, and select `payment.captured`, `payment.failed`, `order.paid` and `refund.processed`.
3. Paste the same secret into **Settings → Payments → Webhook secret**.
4. Make a test payment, then check the API log (`Razorpay webhook …`) and Razorpay's webhook delivery log. Re-delivering an event from Razorpay is safe: it is answered `duplicate`.

To exercise the endpoint without Razorpay, sign the raw body yourself:

```bash
BODY='{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_test1","order_id":"order_XXXX","amount":80000,"currency":"INR","status":"captured","method":"upi"}}}}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "your-webhook-secret" | cut -d' ' -f2)
curl -X POST http://localhost:5080/api/webhooks/razorpay -H "Content-Type: application/json" \
  -H "X-Razorpay-Signature: $SIG" -H "X-Razorpay-Event-Id: evt_local_1" -d "$BODY"
```

(`order_id` must be an order BookEase created; integration tests do the same against an in-memory fake Razorpay.)

### Background jobs

Hangfire uses the same SQL Server database (schema `HangFire`, created on first start). The dashboard is at `/hangfire` in Development, local requests only. Turn the server off with `Hangfire__Enabled=false` (tests do). Two recurring jobs run every minute: `release-expired-holds` (Phase 4) and `dispatch-notifications` (Phase 5); `expire-subscriptions` (Phase 7) runs daily at 01:00 UTC and moves businesses whose paid Pro period ended back to Free.

## Reminders and notifications (Phase 5)

Every minute `dispatch-notifications` looks at bookings and payments and sends, to clients who gave an email address:

| Message | When |
|---|---|
| Confirmation | a booking becomes confirmed; again ("Updated") if it moves |
| Reminder | at each configured time before the start (default 24 h and 2 h); a reminder whose time already passed when the booking was made is skipped |
| Cancellation | a confirmed booking is cancelled (mentions any refund) |
| Receipt | any successful payment, online or recorded by the owner |
| Daily summary | to each owner, once a day from the chosen local hour: today's bookings, expected money, what's left to collect, UPI to confirm |

Each message is a row in `Reminders` (the outbox and delivery log) with a per-business unique dedupe key, so it is planned once however often the job runs; a moved or cancelled booking withdraws its queued messages. Failed sends retry after 2, 4 and 8 minutes, then show as failed with the server's error (retry from the Reminders page). WhatsApp is click-to-send (`wa.me` links, free): the owner's click is logged in the same table. Reminder wording supports `{client_name} {service} {date} {time} {business} {link}`; new businesses start with their trade theme's wording.

### Email delivery

Email goes out through any SMTP server via MailKit, as "*Business* via BookEase" from your platform address, with replies going to the business email.

- **No SMTP configured (default):** messages are written as `.eml` files to `src/BookEase.Api/App_Data/mail` (open them in any mail app). Nothing leaves your machine.
- **Mailpit (local inbox, free):** `docker compose up mailpit`, then set `Email:Host=localhost`, `Email:Port=1025`, `Email:Security=None` and open http://localhost:8025. Docker Compose wires the API to Mailpit already.
- **Brevo free tier (real email, 300/day):** verify a sender in Brevo, then

```bash
cd src/BookEase.Api
dotnet user-secrets set "Email:Host" "smtp-relay.brevo.com"
dotnet user-secrets set "Email:Port" "587"
dotnet user-secrets set "Email:User" "<your Brevo SMTP login>"
dotnet user-secrets set "Email:Password" "<your Brevo SMTP key>"
dotnet user-secrets set "Email:FromAddress" "bookings@yourdomain.com"
```

Gmail SMTP works the same way (`smtp.gmail.com`, port 587, an app password). Set `Notifications:PublicWebBaseUrl` to the public web address so `{link}` and buttons point to it. Use **Reminders → Send test email** to check the setup.

## Themes, demos and marketing pages (Phase 6)

- **Six trade themes** live in `web/src/app/themes/` (colours, fonts, layout, vocabulary, booking questions, service presets, wording). Every label in the app is read from there.
- **Contrast is tested.** `registry.spec.ts` checks every theme, in light and dark, for WCAG AA: button text on the brand colour, body and muted text on backgrounds. Brand colours that are too light to use as text (orange, green) get a darker "ink" version (`--primary-ink`, Tailwind `text-primary-ink`) for links and focus rings, derived automatically.
- **Owner branding:** Settings → Theme & branding sets a brand colour, an accent and light/dark (`/api/settings/theme`). Button text colour is picked automatically so it stays readable. The preview can show any of the six trades. Logo and cover stay in Business profile.
- **Public pages:** `/` (landing), `/pricing` (plans in `web/src/app/features/marketing/plans.ts`), `/demo/:trade` (a themed sales demo; links to the live demo business when `/api/public/demos` lists one). "Create your … page" links go to `/auth/register?trade=…`, and onboarding starts with that trade picked.

## Packages, reviews, analytics, billing and admin (Phase 7)

- **Packages:** Packages (sidebar) defines bundles such as "10 lessons". Sell one from a client's profile (cash, UPI, card or other — it shows in Payments as a package sale). In a booking's drawer, "Use a package session" pays for it; cancelling the booking gives the session back.
- **Reviews:** a couple of hours after a booking is marked completed, the client gets a "How was your …?" email (Reminders settings → Ask for a review) linking to their booking page, where they rate it with the phone number on the booking. Reviews show on the public page; owners can hide one in Reviews.
- **Analytics:** owner-only page with the selected period compared with the one before it.
- **Plan & billing (Settings):** Free vs Pro (₹499/month or ₹4,990/year). Pro is sold through **your own** Razorpay account with Razorpay Subscriptions:
  1. In the Razorpay dashboard (test mode first) create two plans: ₹499 monthly and ₹4,990 yearly.
  2. Set `Billing:RazorpayKeyId`, `Billing:RazorpayPlanMonthly`, `Billing:RazorpayPlanYearly` in config, and the secrets with user-secrets (`dotnet user-secrets set "Billing:RazorpayKeySecret" "…" --project src/BookEase.Api`, same for `Billing:RazorpayWebhookSecret`) or the `BILLING_*` variables in `.env` for Docker.
  3. Add a webhook to `<public API URL>/api/webhooks/razorpay-billing` with the `subscription.*` events and that webhook secret.
  Without these the page shows plan and usage but no Upgrade button. Free limits (1 staff, 50 bookings a month) are shown as usage only; set `Billing:EnforceFreeLimits=true` to enforce them (Free businesses then also can't sell packages). Free public pages show a small "Powered by BookEase" badge.
- **Super admin:** `/admin` (role SuperAdmin): platform stats, businesses (suspend/reactivate, change plan — each audited with a reason) and subscriptions.

## Hardening, accessibility and deployment (Phase 8)

- **End-to-end tests** for booking, payments, packages, reviews, admin, mobile layout and accessibility (see Tests above).
- **Accessibility:** every page scanned with axe (WCAG 2.1 AA): text contrast fixed across themes (brand colours get a readable ink on light and dark surfaces, avatars choose white or dark text), accessible names match visible labels, sort state on table headers, screen-reader-only tables no longer widen the page.
- **Search fix:** searching bookings or clients by a booking ref no longer also matches phone numbers that contain the ref's digits (phone matching applies only to input without letters).
- **Suspension is immediate:** tokens that name a suspended business stop working within 30 seconds (cached check on each request), not when they expire.
- **Production setup:** `docker-compose.prod.yml` (Caddy HTTPS → nginx → API → SQL Server), `.env.production.example`, forwarded-header support (`ForwardedHeaders:Enabled`, `ForwardLimit`) so rate limits see the real client IP, security and cache headers in nginx, `/health` checks the database, and `Seed:PromoteSuperAdminEmail` makes your own signed-up account the platform admin.
- **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**: step-by-step deployment, Razorpay webhooks, backups (database and Data Protection keys), updates, a security checklist, running without Docker and scaling notes.

## Secrets

Never commit secrets. Locally use `dotnet user-secrets`; in Docker/hosting use environment variables (`Jwt__SigningKey`, `ConnectionStrings__Default`, `Email__Password`, …). `appsettings.json` is the template and holds no secrets. `.env` is git-ignored; `.env.example` lists what to set. Per-business Razorpay secrets are entered in the app and stored encrypted (Data Protection), never in configuration. BookEase's own billing keys (`Billing:RazorpayKeySecret`, `Billing:RazorpayWebhookSecret`) go in user-secrets or environment variables only.

## Build phases

See STACK-DOTNET-ANGULAR.md §8. **Done: Phases 0–8** (foundation, onboarding, availability + public booking, owner dashboard, payments, reminders, themes + demo/landing/pricing pages, packages + reviews + analytics + SaaS billing + super admin, end-to-end tests + accessibility + deployment guide).
