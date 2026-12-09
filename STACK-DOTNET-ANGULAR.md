# BookEase — Angular + .NET + SQL Server Stack

**This file overrides every technology choice in `SPEC.md`.** Keep both files in the project root. `SPEC.md` still defines the product: goals, screens, trade themes, payment rules, availability logic, and phases. Where `SPEC.md` mentions Next.js, Supabase, Drizzle, Vercel or Resend, use the equivalents below.

---

## 1. Stack

| Layer | Choice |
|---|---|
| Frontend | Angular 18+ (standalone components, signals, lazy-loaded routes), TypeScript strict |
| UI | Tailwind CSS + Angular CDK + Angular Material (only for date picker, dialogs, overlays) |
| Calendar | FullCalendar (`@fullcalendar/angular`, free core plugins) |
| Animations | Angular animations |
| Backend | ASP.NET Core 8 Web API (C#), Clean Architecture |
| Patterns | MediatR (CQRS), FluentValidation, AutoMapper or Mapperly, Serilog |
| ORM | Entity Framework Core 8 (SQL Server provider), code-first migrations |
| Database | Microsoft SQL Server (Express / LocalDB / Docker for dev) |
| Auth | ASP.NET Core Identity + JWT access token + refresh token (HttpOnly cookie) |
| Background jobs | Hangfire with SQL Server storage (reminders, slot-hold release) |
| Payments | Razorpay (official .NET SDK), manual UPI, Pay at venue; Stripe adapter optional |
| Email | MailKit via SMTP (Brevo/Gmail SMTP free tier) behind `IEmailSender` |
| Secrets at rest | ASP.NET Core Data Protection API for payment keys |
| Tests | xUnit + FluentAssertions + Moq; Playwright for Angular smoke tests |
| API docs | Swagger / OpenAPI, plus generated TypeScript client (NSwag or openapi-typescript-codegen) |
| Containers | Docker Compose: `api`, `sqlserver`, `web` for local dev |

**Free hosting ideas (verify current free offers):** Angular on Azure Static Web Apps, Netlify, or Cloudflare Pages. API on Azure App Service free tier, or a free .NET host. Database on Azure SQL free offer or a free SQL Server host. Develop locally with Docker first.

---

## 2. Solution structure

```
/BookEase
  /src
    /BookEase.Domain           entities, enums, value objects, domain events
    /BookEase.Application      commands/queries (MediatR), DTOs, validators,
                               interfaces (IPaymentProvider, IEmailSender, ITenantProvider)
    /BookEase.Infrastructure   EF Core DbContext, migrations, repositories,
                               payment adapters, email, Hangfire jobs, encryption
    /BookEase.Api              controllers, middleware, auth, webhooks, Program.cs
  /tests
    /BookEase.UnitTests, /BookEase.IntegrationTests
  /web  (Angular workspace)
    /src/app
      /core          auth, interceptors, guards, ThemeService, TenantService, api client
      /shared        ui components (button, card, chip, slot-grid, payment-method-picker)
      /themes        registry: salon.ts physio.ts tutor.ts driving.ts detailing.ts pet.ts
      /features
        /public-booking    business home, wizard, confirmation, manage booking
        /dashboard         overview, calendar, bookings, clients, services, staff,
                           payments, reminders, settings, billing
        /auth, /onboarding, /marketing, /admin
  docker-compose.yml, README.md, .env.example
```

---

## 3. Multi-tenancy

- Every tenant-owned table has `BusinessId` (uniqueidentifier).
- `ITenantProvider` reads `business_id` from the JWT claim for dashboard calls.
- EF Core **global query filters** on every tenant entity: `e => e.BusinessId == _tenant.BusinessId`. A `SaveChanges` interceptor stamps `BusinessId` on new rows.
- Public booking endpoints resolve the business from the URL slug and expose only safe DTOs.
- Roles: `Owner`, `Staff`, `SuperAdmin`. Customers book without accounts (identified by phone + booking reference).

---

## 4. SQL Server schema

Translate the tables in `SPEC.md` section 5 into EF Core entities with these SQL Server conventions:

- Keys: `uniqueidentifier` (use `NEWSEQUENTIALID()` default) or `bigint IDENTITY` for high-volume tables.
- Text: `nvarchar(n)`; flexible data (`ThemeOverrides`, `Intake`, `CustomFields`, `PaymentRaw`) as `nvarchar(max)` with `CHECK (ISJSON(col) = 1)`.
- Time: `datetimeoffset` for `StartAt`, `EndAt`, `CreatedAt`; store business `TimeZoneId` (IANA/Windows) and convert in the application layer.
- Money: `decimal(18,2)`, currency as `char(3)`.
- Enums: stored as `tinyint` with EF value conversion (or `nvarchar` + CHECK).
- Uniques: `Businesses(Slug)`, `Bookings(Ref)`, `Clients(BusinessId, Phone)`.
- Indexes: `Bookings(BusinessId, StartAt)`, `Bookings(StaffId, StartAt)` including `Status`.
- Add `RowVersion` (`rowversion`) to `Bookings` and `Payments` for optimistic concurrency.
- Add `WebhookEvents(Id, Provider, ExternalEventId UNIQUE, ReceivedAt, ProcessedAt)` for idempotency.
- **Double-booking prevention:** create the booking inside a `SERIALIZABLE` transaction (or `sp_getapplock` per staff/day), re-check overlap for the staff member, then insert. Cover this with an integration test that fires parallel requests.
- **Slot hold:** `Status = PendingPayment` with `HoldExpiresAt = now + 10 min`; a Hangfire recurring job cancels expired holds.
- Seed data: six trades with demo businesses, services, staff, and clients.

---

## 5. REST API (v1)

```
Public
GET    /api/public/b/{slug}                         business + theme + services + staff
GET    /api/public/b/{slug}/availability?serviceIds=&staffId=&date=
POST   /api/public/b/{slug}/bookings                create booking (+ payment intent)
GET    /api/public/bookings/{ref}                   view
POST   /api/public/bookings/{ref}/cancel | /reschedule
POST   /api/public/payments/razorpay/verify         client callback (secondary check)

Auth
POST   /api/auth/register | /login | /refresh | /logout

Dashboard (JWT, tenant-scoped)
CRUD   /api/services, /api/staff, /api/clients, /api/packages
GET    /api/bookings?from=&to=&status=&staffId=     POST (manual booking), PATCH status
GET    /api/dashboard/summary
POST   /api/payments/{bookingId}/mark-paid          for COD / manual UPI
POST   /api/payments/{id}/refund
GET/PUT /api/settings/(profile|theme|payments|hours|policies)

Webhooks
POST   /api/webhooks/razorpay                       signature verified, idempotent
POST   /api/webhooks/stripe                         optional
```

Use ProblemDetails for errors, FluentValidation on every command, rate limiting on public endpoints, CORS locked to the Angular origin.

---

## 6. Payments (C#)

```csharp
public interface IPaymentProvider
{
    string Id { get; }   // "cash" | "upi_manual" | "razorpay" | "stripe"
    Task<CreatePaymentResult> CreateAsync(CreatePaymentRequest r, CancellationToken ct);
    Task<bool> VerifyAsync(VerifyPaymentRequest r, CancellationToken ct);
    Task HandleWebhookAsync(string body, IHeaderDictionary headers, CancellationToken ct);
    Task RefundAsync(Guid paymentId, decimal amount, CancellationToken ct);
}
```

| Method | Behaviour |
|---|---|
| **Pay at venue (COD)** | Booking confirmed/pending per owner setting; owner uses "Mark paid" later |
| **UPI manual** | Show owner's UPI QR and `upi://pay` deep link; owner confirms receipt |
| **Razorpay** | Server creates an Order; Angular opens Checkout (UPI, card, netbanking, wallets); server verifies HMAC-SHA256 signature; webhook `payment.captured` is the source of truth |
| **Stripe** | Optional adapter for international cards |

Rules:
- Each business stores its own Razorpay Key ID and Secret, **encrypted with Data Protection**. Never return secrets to the browser.
- Support full payment, fixed or percent deposit, or venue-only payment.
- Webhooks must be idempotent (`WebhookEvents` table) and verify the signature on the raw body.
- Booking moves `PendingPayment → Confirmed` only after a verified payment event.
- Refunds follow the cancellation policy; write an audit row for every refund and status change.
- Test in Razorpay test mode; document local webhook testing (ngrok or similar).

---

## 7. Theming in Angular

- `themes/*.ts` exports a `TradeTheme` object exactly as defined in `SPEC.md` section 6 (tokens, fonts, layout, vocab, intakeFields, servicePresets, copy).
- `ThemeService` (signal-based) applies tokens as CSS variables (`--primary`, `--surface`, `--radius`, ...) on the business root element; Tailwind config reads `var(--primary)` etc., so no rebuild is needed to switch trade.
- Load fonts per theme (Google Fonts) lazily.
- Components never hard-code trade words; use a `vocab` pipe: `{{ 'staff' | vocab }}` gives "Stylist", "Therapist", "Groomer", and so on.
- The intake form is built dynamically with Angular Reactive Forms from `intakeFields`.
- Dark mode default for car detailing.
- Reference visuals: the published sample screens (salon booking, pet-groomer payment, car-detailing package, physio dashboard). Match their spacing, type, and component style.

---

## 8. Build phases (adapted)

| Phase | Scope |
|---|---|
| 0 | Solution scaffold, Docker Compose (SQL Server), EF Core DbContext, Identity, tenant filters, Angular workspace, Tailwind, theme registry |
| 1 | Auth, onboarding wizard, services/staff/hours CRUD |
| 2 | Availability engine (+ unit tests), public booking wizard, confirmation page |
| 3 | Dashboard: summary, FullCalendar, bookings, clients |
| 4 | Payments: COD, manual UPI, Razorpay, webhooks, refunds, payments dashboard |
| 5 | Hangfire jobs: reminders (email + wa.me links), slot-hold release |
| 6 | Polish six themes, demo pages `/demo/:trade`, landing and pricing |
| 7 | Packages, reviews, analytics, SaaS subscription billing, super admin |
| 8 | Integration + Playwright tests, accessibility pass, deployment guide |

---

## 9. Prompts for Claude Code

### Kickoff (paste first)

```
Read SPEC.md and STACK-DOTNET-ANGULAR.md fully. STACK-DOTNET-ANGULAR.md overrides all
technology choices in SPEC.md. You are building BookEase, a multi-tenant appointment and
client-management SaaS for salons, physiotherapy clinics, tutors/coaching classes, driving
schools, car detailing studios and pet groomers.

Stack: Angular 18+ (standalone, signals, Tailwind), ASP.NET Core 8 Web API with Clean
Architecture (Domain, Application, Infrastructure, Api), EF Core 8, SQL Server, ASP.NET
Identity + JWT, MediatR, FluentValidation, Hangfire, Razorpay. Free tools only.

Rules:
- Follow the solution structure, schema, API, tenancy, payment and theming design exactly.
  Ask me before deviating.
- Work phase by phase (section 8). Start with Phase 0 and Phase 1 only. After each phase:
  build, run tests, summarize what exists, how to run it, and what is next. Wait for "continue".
- Use EF Core migrations, global tenant query filters and a SaveChanges interceptor.
- Never hard-code trade-specific labels; read them from the theme registry.
- Design must look modern and premium and match the sample screens; mobile-first public booking.
- Secrets only in user-secrets / environment variables; provide .env.example and appsettings
  templates. Never commit secrets.
- Provide docker-compose.yml for SQL Server + API + web, seed data for all six trades,
  and a README with setup steps.
```

### Phase prompts

**Phase 0-1**
```
Implement Phase 0 and 1: solution scaffold, Docker Compose with SQL Server, DbContext with
tenant filters, Identity + JWT + refresh tokens, Angular workspace with Tailwind, the full
theme registry for six trades (tokens, fonts, vocab, intake fields, service presets), the
onboarding wizard, and CRUD for services, staff and working hours with FluentValidation.
```

**Phase 2**
```
Implement Phase 2: the availability engine as a tested Application service, the public
booking API, and the Angular public booking wizard at /b/:slug (service, staff, date/time,
dynamic intake form, confirmation with .ics download and WhatsApp share). Apply the trade
theme to every screen. Prevent double booking with a SERIALIZABLE transaction and add a
parallel-request integration test.
```

**Phase 3**
```
Implement Phase 3: dashboard summary endpoint and screen, FullCalendar day/week/staff views
with drag-to-reschedule, bookings table with filters, clients list and client profile showing
trade-specific fields and visit history.
```

**Phase 4 (payments)**
```
Implement Phase 4 payments with IPaymentProvider: cash (pay at venue), upi_manual, razorpay
(order creation, checkout in Angular, HMAC signature verification, idempotent webhook via
WebhookEvents), and a Stripe stub. Add the payment method picker (Pay at venue, UPI, Card,
Netbanking, Wallets), deposit logic, 10-minute slot hold with a Hangfire release job,
refunds, an encrypted per-business Razorpay key store, and the payments dashboard. Document
Razorpay test-mode and local webhook testing.
```

**Phase 5-6**
```
Implement Hangfire reminder jobs (email via MailKit, wa.me links), then polish all six themes,
add /demo/:trade pages, the landing page and pricing. Audit accessibility and responsiveness.
```

**Phase 7-8**
```
Implement packages, reviews, analytics, SaaS subscription billing and a super-admin area.
Add integration tests and Playwright smoke tests for booking and payment flows, then write
a deployment guide.
```

### Tips
- Commit after every phase. Run `dotnet test` and `ng build` before saying "continue".
- If Claude Code drifts, say: "Re-read STACK-DOTNET-ANGULAR.md section X and SPEC.md section Y and fix to match."
- Generate the TypeScript API client from Swagger so frontend and backend never drift.
