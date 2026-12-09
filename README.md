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

## Tests

```bash
dotnet test                       # unit + integration (integration needs LocalDB, or set BOOKEASE_TEST_SQL)
cd web && npx ng test --watch=false
cd web && npx ng build
```

Integration tests create a database named `BookEase_IT_<guid>` and drop it afterwards. For a non-LocalDB server set `BOOKEASE_TEST_SQL`, e.g. `Server=localhost,14333;User Id=sa;Password=...;TrustServerCertificate=True`.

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

## API (Phases 1–3)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/register`, `/login`, `/refresh`, `/logout` | refresh token in HttpOnly `be_refresh` cookie (path `/api/auth`) |
| GET | `/api/auth/me` | |
| GET | `/api/onboarding/slug-check?slug=` | availability + suggestion |
| POST | `/api/onboarding/business` | trade, details, hours, imported service presets → new token |
| CRUD | `/api/services`, `PUT /api/services/reorder` | |
| CRUD | `/api/staff`, `GET/PUT /api/staff/{id}/hours` | |
| GET/PUT | `/api/settings/profile`, `/api/settings/hours` | default opening hours (+ apply to all staff) |
| GET | `/api/public/b/{slug}` | public business page: services, staff, hours, booking rules |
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

409 responses carry a `code` (`slot_taken`, `time_off`, `outside_hours`, `not_changeable`, `duplicate_phone`, `has_bookings`). Owner bookings and moves may go outside working hours with `allowOutsideHours: true`, but never over another booking (buffers included) or time off. Until Phase 4 records payments, "revenue" and "total spent" are the value of completed bookings.

### Availability and double-booking protection

- `AvailabilityCalculator` (pure, unit-tested) turns staff hours, bookings (+ service buffers), time off, lead time, max advance days and the business time zone into start times on a 15-minute grid. DST gaps are skipped; ambiguous fall-back times use the standard offset.
- Creating or rescheduling runs in a **SERIALIZABLE** transaction that also takes an exclusive `sp_getapplock` per staff member per day (in a fixed order), then re-computes availability before inserting. Deadlock victims are retried.
- `PublicBookingTests` fires parallel requests at one slot: exactly one wins for a single-staff service, and one per staff member for "any available". Removing the lock makes those tests fail.

Errors are RFC 7807 ProblemDetails; validation errors return `errors` keyed by camelCase field.

## Secrets

Never commit secrets. Locally use `dotnet user-secrets`; in Docker/hosting use environment variables (`Jwt__SigningKey`, `ConnectionStrings__Default`, …). `appsettings.json` is the template and holds no secrets. `.env` is git-ignored; `.env.example` lists what to set.

## Build phases

See STACK-DOTNET-ANGULAR.md §8. **Done: Phase 0 + 1.** Next: Phase 2 (availability engine, public booking wizard at `/b/:slug`, double-booking protection).
