# BookEase — Multi-Trade Appointment & Client Management SaaS

A multi-tenant SaaS where each business (salon, physio clinic, tutor/coaching class, driving school, car detailing studio, pet groomer) gets its own branded booking page and dashboard. The UI theme, wording, intake forms, and default services adapt to the business's trade.

> Put this file in your project root as `SPEC.md`. Then give Claude Code the kickoff prompt in section 14.

---

## 1. Goals and non-goals

**Goals (MVP)**
- Customers book online from a shareable link (`app.com/b/{slug}`), no login needed.
- Owners manage calendar, clients, services, staff, payments, and reminders.
- Theme, terminology, and intake fields change per trade.
- Payments: Pay at venue (COD), UPI, Card, Netbanking, Wallets.
- Runs fully on free tiers.

**Non-goals (later)**
- Native mobile apps, marketplace/discovery, multi-location chains, payroll, POS hardware.

---

## 2. Tech stack (all free-tier friendly)

| Layer | Choice |
|---|---|
| Framework | Next.js 14+ (App Router, TypeScript) |
| UI | Tailwind CSS + shadcn/ui + Framer Motion + lucide-react |
| Database + Auth + Storage | Supabase (Postgres, Row Level Security, Auth, Storage) |
| ORM / validation | Drizzle ORM (or Supabase client) + Zod |
| Payments | Razorpay (UPI, cards, netbanking, wallets) + manual UPI QR + Pay at venue; Stripe adapter optional |
| Email | Resend or Brevo free tier |
| WhatsApp reminders | `wa.me` click-to-send links in v1 (free); official API later |
| Scheduled jobs | Supabase pg_cron or Vercel Cron |
| Hosting | Vercel (free) |
| Testing | Vitest + Playwright (smoke tests) |
| Fonts | Google Fonts (free) |

---

## 3. High-level architecture

```
                    ┌──────────────────────────────┐
  Customer ───────► │  Public Booking Site /b/slug │
                    └──────────────┬───────────────┘
                                   │
  Owner/Staff ────► Dashboard /app │   Next.js (Vercel)
                                   │   Server Actions + Route Handlers
                    ┌──────────────▼───────────────┐
                    │        Application layer      │
                    │  booking • availability •     │
                    │  clients • payments • theming │
                    └───┬─────────┬──────────┬──────┘
                        │         │          │
                 ┌──────▼───┐ ┌───▼─────┐ ┌──▼──────────┐
                 │ Supabase │ │ Payment │ │ Email /     │
                 │ Postgres │ │ Provider│ │ WhatsApp    │
                 │ Auth+RLS │ │ Adapters│ │ reminders   │
                 └──────────┘ └────┬────┘ └─────────────┘
                                   │ webhooks
                            Razorpay / Stripe
```

**Multi-tenancy:** every table has `business_id`. Supabase Row Level Security restricts rows to members of that business. Public booking reads go through server routes that only expose safe fields.

**Roles:** `owner`, `staff`, `super_admin` (you). Customers have no account in v1; they are identified by phone + OTP-free booking reference.

---

## 4. Folder structure

```
/src
  /app
    /(marketing)            landing page, pricing
    /(auth)/login, signup, onboarding
    /b/[slug]               public booking flow
      /page.tsx             business home
      /book/page.tsx        service > staff > slot > details > pay
      /booking/[ref]/page.tsx   confirmation / manage / cancel
    /app                    owner dashboard (protected)
      /dashboard, /calendar, /bookings, /clients/[id],
      /services, /staff, /payments, /reminders, /settings/(profile|theme|payments|hours)
    /admin                  super admin (businesses, plans)
    /api
      /webhooks/razorpay, /webhooks/stripe
      /cron/reminders
  /components
    /ui                     shadcn primitives
    /booking                ServicePicker, SlotGrid, PaymentMethodPicker, ...
    /dashboard              CalendarView, StatCards, ClientTable, ...
  /lib
    /themes                 registry + one file per trade
    /payments               provider interface + adapters
    /availability           slot engine
    /reminders
    /db                     schema, queries, RLS SQL
    /validators
  /styles/globals.css
/supabase/migrations
/tests
```

---

## 5. Database schema (Postgres)

```
businesses(id, slug UNIQUE, name, trade ENUM(salon,physio,tutor,driving,detailing,pet),
  logo_url, cover_url, phone, whatsapp, email, address, city, timezone, currency,
  theme_overrides JSONB, booking_settings JSONB, plan, created_at)

business_members(id, business_id, user_id, role ENUM(owner,staff))

staff(id, business_id, name, photo_url, bio, active, color)
staff_hours(id, staff_id, weekday, start_time, end_time)
time_off(id, business_id, staff_id NULL, start_at, end_at, reason)

services(id, business_id, name, description, duration_min, buffer_min,
  price, deposit_type ENUM(none,fixed,percent), deposit_value,
  category, image_url, active, sort_order)
service_staff(service_id, staff_id)

clients(id, business_id, name, phone, email, notes, tags TEXT[],
  custom_fields JSONB,           -- trade-specific (pet breed, vehicle reg, ...)
  created_at, UNIQUE(business_id, phone))

bookings(id, business_id, ref UNIQUE, client_id, service_id, staff_id,
  start_at, end_at,
  status ENUM(pending,confirmed,completed,cancelled,no_show),
  source ENUM(online,manual), intake JSONB, notes,
  total_amount, paid_amount, payment_status ENUM(unpaid,partial,paid,refunded),
  created_at)

payments(id, business_id, booking_id, provider ENUM(cash,upi_manual,razorpay,stripe),
  method ENUM(cash,upi,card,netbanking,wallet,other),
  amount, currency, status ENUM(created,pending,succeeded,failed,refunded),
  provider_order_id, provider_payment_id, raw JSONB, created_at)

payment_settings(business_id, enabled_methods TEXT[], upi_id, razorpay_key_id,
  razorpay_key_secret_encrypted, razorpay_webhook_secret_encrypted,
  accept_cod BOOLEAN, require_deposit BOOLEAN)

reminders(id, business_id, booking_id, channel ENUM(email,whatsapp),
  send_at, sent_at, status, template)

packages(id, business_id, name, sessions, price, validity_days)   -- physio/driving/tutor
client_packages(id, client_id, package_id, sessions_left, expires_at)

reviews(id, business_id, booking_id, rating, comment)   -- phase 3
```

Required indexes: `bookings(business_id, start_at)`, `bookings(staff_id, start_at)`, `clients(business_id, phone)`.
Add a DB-level exclusion constraint (or transaction + check) so a staff member can never be double-booked.

---

## 6. Theming system (adapts to profession)

A theme is a TypeScript config in `/lib/themes/{trade}.ts`, applied via CSS variables at the business page root. The owner picks a trade at onboarding and can override primary color, logo, and cover image.

```ts
type TradeTheme = {
  id: 'salon'|'physio'|'tutor'|'driving'|'detailing'|'pet';
  tokens: { primary; primaryFg; accent; surface; surfaceAlt; text; muted; radius; shadow };
  fonts: { display: string; body: string };
  layout: { heroStyle: 'split'|'fullbleed'|'cardstack'; cardStyle: 'soft'|'sharp'|'glass'; density: 'airy'|'compact' };
  vocab: { staff; client; service; booking };        // e.g. Stylist / Guest / Treatment
  icon: string;                                       // lucide icon set
  intakeFields: FieldDef[];                           // shown in booking + client profile
  servicePresets: { name; duration; price }[];       // 1-click onboarding
  copy: { heroTagline; ctaLabel; reminderTemplate };
};
```

| Trade | Look & feel | Palette (primary / accent / surface) | Fonts | Vocab | Intake fields | Service presets |
|---|---|---|---|---|---|---|
| **Salon** | Elegant, editorial, large photography, soft rounded cards | `#C2185B` rose / `#F5C26B` gold / `#FFF8F6` | Playfair Display + Inter | Stylist, Guest, Treatment | hair type, allergies, preferred stylist, patch-test done | Haircut, Colour, Facial, Bridal |
| **Physiotherapy** | Calm, clinical, trustworthy, generous whitespace | `#0E7C86` teal / `#7DD3C0` mint / `#F4FAFB` | DM Sans + Inter | Therapist, Patient, Session | chief complaint, body area, pain level 1-10, referral, medical notes | Initial Assessment, Follow-up, Sports Rehab, 6-session pack |
| **Tutor / Coaching** | Energetic, structured, batch-oriented | `#4F46E5` indigo / `#F59E0B` amber / `#F8F8FF` | Poppins + Inter | Teacher, Student, Class/Batch | grade, subject, parent name & phone, school, goals | Trial Class, Monthly Batch, Doubt Session |
| **Driving school** | Bold, high-contrast, road/signage motifs | `#F97316` orange / `#111827` charcoal / `#FFFBF5` | Montserrat + Inter | Instructor, Learner, Lesson | licence/learner no., car type (manual/auto), test date, pickup address | 10-lesson Pack, Single Lesson, Mock Test |
| **Car detailing** | Dark, premium, glassy, sharp edges, neon accent | `#22D3EE` cyan / `#A3E635` lime / `#0B0F14` (dark mode default) | Rajdhani or Sora + Inter | Detailer, Customer, Package | vehicle reg no., make/model, colour, pickup/drop, add-ons | Exterior Wash, Interior Detail, Ceramic Coating, PPF |
| **Pet groomer** | Playful, warm, rounded, illustrated paw motifs | `#16A34A` green / `#FDBA74` peach / `#FFFBEB` | Nunito + Inter | Groomer, Pet Parent, Grooming | pet name, species, breed, weight, age, vaccination date, temperament, allergies | Bath & Brush, Full Groom, Nail Trim, De-shedding |

Requirements:
- Use CSS variables (`--primary`, `--radius`, ...) + Tailwind config reading them, so theme switching needs no rebuild.
- Support light/dark; detailing defaults to dark.
- Every component reads labels from `vocab`, so "Book a Stylist" becomes "Book a Therapist" automatically.
- Intake form is rendered dynamically from `intakeFields` and stored in `bookings.intake` and `clients.custom_fields`.
- Provide a theme preview switcher in `/app/settings/theme` and a `/demo/[trade]` page for sales demos.

---

## 7. Screens

### 7.1 Public booking flow (mobile-first, `/b/{slug}`)

1. **Business home**: cover image, logo, rating, address, hours, "Book now" sticky button, service cards grouped by category, team strip, gallery, WhatsApp/Call buttons.
2. **Choose service**: multi-select cards with duration, price, deposit badge.
3. **Choose staff**: "Any available" plus staff avatars.
4. **Pick date & time**: horizontal date scroller, time-slot chips grouped (Morning / Afternoon / Evening), disabled slots greyed.
5. **Your details**: name, phone, email (optional) + trade-specific intake fields.
6. **Payment**: summary card (service, time, total, deposit due) and **method picker**:
   - 💵 Pay at venue (COD) — books as `pending/confirmed` per owner setting
   - 📱 UPI (GPay, PhonePe, Paytm intent + QR)
   - 💳 Credit / Debit card
   - 🏦 Netbanking
   - 👛 Wallets
   - Option: "Pay deposit now, rest at venue"
7. **Confirmation**: animated tick, booking ref, add-to-calendar (.ics), share on WhatsApp, manage/cancel link.
8. **Manage booking** `/booking/{ref}`: reschedule, cancel (with policy), pay balance.

```
┌──────────────────────────┐
│ ← Book at Glow Salon     │
│ ● ● ● ○ ○   Step 3 of 5  │
│ Wed 10  Thu 11  Fri 12 → │
│ Morning                  │
│ [10:00] [10:30] [11:00]  │
│ Afternoon                │
│ [2:00 ] [2:30 ] [3:00 ]  │
│ ─────────────────────────│
│ Haircut · ₹500 · 45 min  │
│ [      Continue       ]  │
└──────────────────────────┘
```

### 7.2 Owner dashboard (`/app`)

| Screen | Contents |
|---|---|
| **Onboarding wizard** | Pick trade → business name/slug → hours → import service presets → connect payments → share link & QR |
| **Dashboard** | Today's appointments timeline, stat cards (bookings, revenue, no-shows, new clients), quick actions, "Share your booking link" card |
| **Calendar** | Day / week / staff-column views, drag-to-reschedule, click-to-create, color by staff/status |
| **Bookings** | Filterable table, status chips, bulk actions, "Mark paid" and "Send reminder" buttons |
| **Client profile** | Contact, tags, trade-specific fields, visit history, notes, packages left, total spent, WhatsApp button |
| **Clients** | Search, filter by tag/last visit, export CSV |
| **Services** | Drag-sort list, price/duration/deposit editor, staff assignment |
| **Staff** | Profiles, weekly hours, time off |
| **Payments** | Transactions list, method breakdown chart, pending COD to collect, refunds, daily cash summary |
| **Reminders** | Template editor with variables, schedule (24h, 2h before), delivery log |
| **Settings** | Business profile, theme/branding, payment methods, cancellation policy, booking rules (lead time, max advance days) |
| **Billing** | Your SaaS plan (Free / Pro), upgrade via Razorpay Subscriptions |

### 7.3 Design language

- Modern: 8px spacing grid, large type scale, soft shadows, subtle gradients, glass accents only for detailing theme.
- Micro-interactions via Framer Motion: slot select ripple, step transitions, confetti on confirmation.
- Skeleton loaders, empty states with illustrations, toast feedback.
- Accessibility: WCAG AA contrast, keyboard navigation, focus rings, 44px touch targets.
- Responsive: bottom-sheet modals and sticky CTA on mobile; sidebar dashboard on desktop with collapsible nav.

---

## 8. Payments

### 8.1 Provider abstraction

```ts
interface PaymentProvider {
  id: 'cash'|'upi_manual'|'razorpay'|'stripe';
  createPayment(input: {bookingId; amount; currency; method?}): Promise<{orderId?; checkoutPayload?}>;
  verify(payload): Promise<{ok: boolean; providerPaymentId?}>;
  handleWebhook(req): Promise<void>;
  refund(paymentId, amount): Promise<void>;
}
```

### 8.2 Supported methods

| Method | How it works | Fees |
|---|---|---|
| **Pay at venue (COD)** | Booking created; owner taps "Mark paid" when cash/UPI is received at the shop | None |
| **UPI manual** | Show owner's UPI QR + `upi://pay?pa=...` deep link; customer pays; owner confirms (or customer uploads screenshot/UTR) | None |
| **Razorpay Checkout** | UPI intent, cards, netbanking, wallets, EMI in one hosted modal; server verifies signature + webhook | Per-transaction only, no setup cost |
| **Stripe** (optional) | International cards, same adapter interface | Per-transaction |

### 8.3 Rules and flow

1. Owner enables methods in `/app/settings/payments`; each business can use **its own Razorpay keys** (stored encrypted) so money goes straight to them.
2. Owner chooses policy: pay in full, deposit (fixed/percent), or pay at venue only.
3. Flow: create booking `pending` → create payment order server-side → open checkout → webhook `payment.captured` → mark payment `succeeded`, booking `confirmed`.
4. Always trust the **webhook signature**, never the client callback alone. Make handlers **idempotent**.
5. Hold slot for 10 minutes while payment is pending, then release.
6. Support refunds (full/partial) according to cancellation policy.
7. Log everything in `payments.raw`.
8. Plan billing for your own SaaS (Free / Pro) uses Razorpay Subscriptions or Payment Links.

---

## 9. Availability (slot) engine

- Input: service duration + buffer, staff hours, time off, existing bookings, business lead time, max advance days, timezone.
- Output: list of start times in 15/30-minute steps.
- Computed server-side; re-validated inside the booking transaction to prevent double booking.
- Unit-test edge cases: overlapping bookings, DST/timezones, buffer times, "any staff" assignment.

---

## 10. Reminders and notifications

- Scheduled job every 5 minutes picks due reminders.
- Email via Resend: confirmation, 24h reminder, 2h reminder, cancellation, receipt.
- WhatsApp v1: dashboard "Send reminder" button opens `https://wa.me/{phone}?text={encoded template}`.
- Template variables: `{client_name} {service} {date} {time} {business} {link}`.
- Owner gets a daily summary email.

---

## 11. Security and compliance

- Supabase RLS on every table; never expose service key to the browser.
- Validate all inputs with Zod; rate-limit public booking endpoints; add honeypot/captcha-lite against spam.
- Encrypt payment secrets at rest (AES-GCM with env key).
- Verify webhook signatures; idempotency keys.
- Privacy policy, terms, data export and delete for clients (DPDP/GDPR-friendly).
- Audit log for refunds and payment status changes.

---

## 12. Monetization (for you)

- **Free:** 1 staff, 50 bookings/month, "Powered by BookEase" badge.
- **Pro (~₹499-999/month):** unlimited bookings, multiple staff, reminders, packages, remove badge, custom domain.
- Optional: small commission on online payments later.

---

## 13. Build phases

| Phase | Scope |
|---|---|
| **0** | Project setup, Supabase schema + RLS, theme registry, design tokens, base layout |
| **1** | Auth, onboarding wizard, services/staff/hours CRUD |
| **2** | Availability engine, public booking flow (without payments), confirmation page |
| **3** | Dashboard: calendar, bookings, client profiles |
| **4** | Payments: COD, UPI manual, Razorpay, webhooks, refunds |
| **5** | Reminders (email + WhatsApp links), cron |
| **6** | Trade themes polish (all six), demo pages, landing page, pricing |
| **7** | Packages, reviews, analytics, SaaS billing, super-admin |
| **8** | Tests, accessibility pass, deploy to Vercel, seed data |

---

## 14. Prompts for Claude Code

### 14.1 Kickoff prompt (paste this first)

```
Read SPEC.md fully. You are building BookEase, a multi-tenant appointment and
client-management SaaS for salons, physiotherapy clinics, tutors/coaching classes,
driving schools, car detailing studios and pet groomers.

Rules:
- Use Next.js (App Router, TypeScript), Tailwind, shadcn/ui, Framer Motion,
  Supabase (Postgres + Auth + RLS), Zod, and Razorpay. Free tiers only.
- Follow the folder structure, schema, theming system, screens and payment
  architecture in SPEC.md exactly. Ask me before deviating.
- Work phase by phase (section 13). Start with Phase 0 and Phase 1 only.
  After each phase: run type-check, lint and tests, then summarize what was built,
  how to run it, and what is next. Wait for my "continue".
- Design must look modern and premium: use the theme registry so each trade has its
  own colors, fonts, vocabulary and intake fields. Mobile-first.
- Never hard-code trade-specific labels in components; read them from the theme.
- Put secrets in .env.local and provide .env.example. Never commit secrets.
- Write migrations in /supabase/migrations including RLS policies.
- Seed demo data for all six trades.
- Add a README with setup steps (Supabase project, env vars, Razorpay test keys,
  deploy to Vercel).
```

### 14.2 Phase prompts (use one at a time)

**Phase 0-1**
```
Implement Phase 0 and 1 from SPEC.md: project scaffold, design tokens, the full theme
registry for all six trades (tokens, fonts, vocab, intake fields, service presets),
Supabase migrations with RLS, auth, the onboarding wizard (choose trade, business
details, hours, import service presets) and CRUD for services, staff and working hours.
```

**Phase 2**
```
Implement Phase 2: the availability/slot engine with unit tests, and the public booking
flow at /b/[slug] (service, staff, date/time, details with dynamic intake fields,
confirmation page with .ics download and WhatsApp share). Apply the business's trade theme
to every screen. Prevent double booking inside a DB transaction.
```

**Phase 3**
```
Implement Phase 3: owner dashboard with today timeline and stat cards, calendar
(day/week/staff views, drag to reschedule), bookings table with filters, clients list,
and client profile showing trade-specific fields and visit history.
```

**Phase 4 (payments)**
```
Implement Phase 4 payments using the PaymentProvider interface in SPEC.md section 8.
Adapters: cash (pay at venue), upi_manual (QR + deep link + owner confirmation),
razorpay (Orders API + Checkout, signature verification, idempotent webhook), and a
stub for stripe. Add the PaymentMethodPicker to the booking flow (Pay at venue, UPI,
Card, Netbanking, Wallets), deposit logic, 10-minute slot hold, refunds, a payments
dashboard, and encrypted per-business Razorpay keys in settings. Use Razorpay test
mode and document how to test webhooks locally.
```

**Phase 5-6**
```
Implement reminders (email via Resend, wa.me links, cron endpoint), then polish all six
trade themes, add /demo/[trade] pages, a marketing landing page and pricing page.
Audit accessibility and mobile responsiveness.
```

**Phase 7-8**
```
Implement packages (session bundles), reviews, analytics, SaaS subscription billing and a
super-admin area. Add Playwright smoke tests for the booking and payment flows, then
prepare a Vercel deployment checklist.
```

### 14.3 Tips while using Claude Code

- Commit to git after every phase so you can roll back.
- Use Razorpay and Supabase test environments first.
- If Claude Code drifts, say: "Re-read SPEC.md section X and fix to match."
- Test the booking flow on your own phone before showing it to any owner.
