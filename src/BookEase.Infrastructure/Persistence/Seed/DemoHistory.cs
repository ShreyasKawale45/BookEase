using System.Text.Json;
using BookEase.Application.Common;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Availability;
using BookEase.Application.Features.Notifications;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace BookEase.Infrastructure.Persistence.Seed;

/// <summary>Demo booking history so the dashboard, calendar and client profiles have something to show:
/// ~45 days back and 2 days ahead, never overlapping (buffers included) existing bookings. Deterministic per business.
/// Runs once per business (skipped when bookings older than a week already exist).</summary>
public sealed partial class DemoSeeder
{
    private const int HistoryDaysBack = 45;
    private const int HistoryDaysAhead = 2; // integration tests book from day +3 onwards

    private static readonly string[] FirstNames =
        ["Aditi", "Rahul", "Sneha", "Vikram", "Pooja", "Arjun", "Divya", "Siddharth", "Riya", "Manish", "Tanvi", "Harsh",
         "Neha", "Kunal", "Shreya", "Aakash", "Meghna", "Varun", "Anjali", "Yash", "Isha", "Gaurav", "Nidhi", "Omkar"];
    private static readonly string[] LastNames =
        ["Sharma", "Patil", "Iyer", "Kulkarni", "Reddy", "Gupta", "Pillai", "Deshpande", "Chopra", "Banerjee", "Naik", "Malhotra"];
    private static readonly string[][] TagSets = [[], [], ["regular"], ["vip"], ["referral"], ["regular", "vip"], ["new"]];

    private async Task SeedHistoryAsync(string slug, int index, CancellationToken ct)
    {
        var business = await db.Businesses.FirstOrDefaultAsync(b => b.Slug == slug, ct);
        if (business is null) return;
        var now = clock.GetUtcNow();
        var bid = business.Id;
        if (await db.Bookings.IgnoreQueryFilters().AnyAsync(b => b.BusinessId == bid && b.StartAt < now.AddDays(-7), ct)) return;

        var rng = new Random(7919 * (index + 1));
        var tz = AvailabilityService.TimeZoneOf(business);
        var today = AvailabilityService.LocalDate(now, tz);

        var staff = await db.Staff.IgnoreQueryFilters().Where(s => s.BusinessId == bid && s.Active).OrderBy(s => s.SortOrder).ToListAsync(ct);
        var hours = await db.StaffHours.IgnoreQueryFilters().Where(h => h.BusinessId == bid).ToListAsync(ct);
        var services = await db.Services.IgnoreQueryFilters().Where(s => s.BusinessId == bid && s.Active).ToListAsync(ct);
        var links = await db.ServiceStaff.IgnoreQueryFilters().Where(x => x.BusinessId == bid).ToListAsync(ct);
        var clients = await db.Clients.IgnoreQueryFilters().Where(c => c.BusinessId == bid).ToListAsync(ct);
        if (staff.Count == 0 || services.Count == 0) return;

        // More clients so lists, filters and stats look realistic.
        var phones = clients.Select(c => c.Phone).ToHashSet();
        for (var i = 0; i < 22; i++)
        {
            var phone = $"+9188{index:00}{i:000000}";
            if (!phones.Add(phone)) continue;
            var name = $"{FirstNames[rng.Next(FirstNames.Length)]} {LastNames[rng.Next(LastNames.Length)]}";
            var client = new Client
            {
                BusinessId = bid, Name = name, Phone = phone,
                Email = rng.Next(3) == 0 ? null : $"{name.ToLowerInvariant().Replace(' ', '.')}{i}@example.com",
                Tags = JsonSerializer.Serialize(TagSets[rng.Next(TagSets.Length)]), CustomFields = "{}",
                CreatedAt = now.AddDays(-rng.Next(0, 120)).AddMinutes(-rng.Next(0, 600))
            };
            db.Clients.Add(client);
            clients.Add(client);
        }

        var windowStart = AvailabilityService.LocalMidnight(today.AddDays(-HistoryDaysBack), tz);
        var windowEnd = AvailabilityService.LocalMidnight(today.AddDays(HistoryDaysAhead + 1), tz);
        var busy = (await db.Bookings.IgnoreQueryFilters()
                .Where(b => b.BusinessId == bid && b.StartAt < windowEnd && b.EndAt > windowStart && b.Status != BookingStatus.Cancelled)
                .Select(b => new { b.StaffId, b.StartAt, End = b.EndAt.AddMinutes(b.Service.BufferMin) }).ToListAsync(ct))
            .Select(b => (b.StaffId, b.StartAt, b.End)).ToList();

        var created = 0;
        for (var offset = -HistoryDaysBack; offset <= HistoryDaysAhead; offset++)
        {
            var date = today.AddDays(offset);
            foreach (var s in staff)
            {
                if (rng.NextDouble() < 0.1) continue; // occasional quiet day
                var offered = services.Where(sv => links.Any(l => l.ServiceId == sv.Id && l.StaffId == s.Id)).ToList();
                if (offered.Count == 0) continue;
                foreach (var range in hours.Where(h => h.StaffId == s.Id && h.Weekday == (byte)date.DayOfWeek).OrderBy(h => h.StartTime))
                {
                    var cursor = range.StartTime.Hour * 60 + range.StartTime.Minute;
                    var rangeEnd = range.EndTime.Hour * 60 + range.EndTime.Minute;
                    while (true)
                    {
                        cursor += new[] { 0, 15, 30, 45, 60, 90, 120 }[rng.Next(7)];
                        cursor = (cursor + 14) / 15 * 15;
                        var service = offered[rng.Next(offered.Count)];
                        if (cursor + service.DurationMin > rangeEnd) break;

                        var local = date.ToDateTime(new TimeOnly(cursor / 60, cursor % 60));
                        if (tz.IsInvalidTime(local)) { cursor += 15; continue; }
                        var start = new DateTimeOffset(local, tz.GetUtcOffset(local));
                        var end = start.AddMinutes(service.DurationMin);
                        var blockedEnd = end.AddMinutes(service.BufferMin);
                        if (busy.Any(b => b.StaffId == s.Id && b.StartAt < blockedEnd && start < b.End)) { cursor += 15; continue; }

                        var client = clients[rng.Next(clients.Count)];
                        var status = PickStatus(rng, start, end, now);
                        db.Bookings.Add(new Booking
                        {
                            BusinessId = bid, Ref = BookingRef.New(), ClientId = client.Id, ServiceId = service.Id, StaffId = s.Id,
                            StartAt = start, EndAt = end, Status = status,
                            Source = rng.NextDouble() < 0.65 ? BookingSource.Online : BookingSource.Manual,
                            Intake = client.CustomFields is { Length: > 2 } ? client.CustomFields : null,
                            TotalAmount = service.Price, PaymentStatus = PaymentStatusSummary.Unpaid,
                            CreatedAt = Min(start.AddDays(-rng.Next(0, 10)).AddHours(-rng.Next(1, 12)), now)
                        });
                        if (status != BookingStatus.Cancelled) busy.Add((s.Id, start, blockedEnd));
                        created++;
                        cursor += service.DurationMin + service.BufferMin;
                    }
                }
            }
        }

        await db.SaveChangesAsync(ct);
        logger.LogInformation("Seeded {Count} demo bookings for {Slug}", created, slug);
    }

    /// <summary>Demo money for past visits: most completed bookings paid at the venue (cash or UPI to the owner), a few
    /// still owing so "To collect" has entries. Runs once per business (skipped when it already has payments).</summary>
    private async Task SeedPaymentsAsync(string slug, int index, CancellationToken ct)
    {
        var business = await db.Businesses.FirstOrDefaultAsync(b => b.Slug == slug, ct);
        if (business is null) return;
        var bid = business.Id;
        if (await db.Payments.IgnoreQueryFilters().AnyAsync(p => p.BusinessId == bid, ct)) return;

        var now = clock.GetUtcNow();
        var rng = new Random(104729 * (index + 1));
        var done = await db.Bookings.IgnoreQueryFilters()
            .Where(b => b.BusinessId == bid && b.Status == BookingStatus.Completed && b.PaidAmount == 0 && b.EndAt <= now)
            .OrderBy(b => b.StartAt).ToListAsync(ct);

        var created = 0;
        foreach (var b in done)
        {
            if (b.TotalAmount <= 0 || rng.NextDouble() < 0.08) continue; // a few left to collect
            var upi = rng.NextDouble() < 0.45;
            db.Payments.Add(new Payment
            {
                BusinessId = bid, BookingId = b.Id, Provider = upi ? PaymentProviderType.UpiManual : PaymentProviderType.Cash,
                Method = upi ? PaymentMethod.Upi : PaymentMethod.Cash, Amount = b.TotalAmount, Currency = business.Currency,
                Status = PaymentStatus.Succeeded, PaidAt = b.EndAt, CreatedAt = b.EndAt,
                PaymentRaw = """[{"source":"demo_seed"}]"""
            });
            b.PaidAmount = b.TotalAmount;
            b.PaymentStatus = PaymentStatusSummary.Paid;
            created++;
        }
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Seeded {Count} demo payments for {Slug}", created, slug);
    }

    private static BookingStatus PickStatus(Random rng, DateTimeOffset start, DateTimeOffset end, DateTimeOffset now)
    {
        var roll = rng.NextDouble();
        if (end <= now) return roll < 0.84 ? BookingStatus.Completed : roll < 0.91 ? BookingStatus.NoShow : BookingStatus.Cancelled;
        if (start <= now) return BookingStatus.Confirmed;
        return roll < 0.88 ? BookingStatus.Confirmed : roll < 0.95 ? BookingStatus.Pending : BookingStatus.Cancelled;
    }

    private static DateTimeOffset Min(DateTimeOffset a, DateTimeOffset b) => a < b ? a : b;

    /// <summary>
    /// Delivery history for the demo: the confirmations, 24-hour reminders and receipts the seeded bookings would
    /// have produced. Also stops the dispatcher from re-announcing seeded bookings and payments on first run.
    /// Once per business; fills in the trade's reminder wording for databases seeded before reminders existed.
    /// </summary>
    private async Task SeedNotificationsAsync(DemoBusiness demo, CancellationToken ct)
    {
        var business = await db.Businesses.FirstOrDefaultAsync(b => b.Slug == demo.Slug, ct);
        if (business is null) return;
        var bid = business.Id;
        if (await db.Reminders.IgnoreQueryFilters().AnyAsync(r => r.BusinessId == bid, ct)) return;

        var settings = BookingSettingsModel.Parse(business.BookingSettings);
        if (settings.Reminders.Template is null)
        {
            settings.Reminders.Template = DemoData.ReminderTemplates[demo.Trade];
            business.BookingSettings = settings.ToJson();
        }

        var now = clock.GetUtcNow();
        var tz = AvailabilityService.TimeZoneOf(business);
        string Local(DateTimeOffset t)
        {
            var l = TimeZoneInfo.ConvertTime(t, tz);
            return $"{MessageFormat.ShortDate(l)}, {MessageFormat.Time(l)}";
        }

        var bookings = await db.Bookings.IgnoreQueryFilters().AsNoTracking()
            .Where(b => b.BusinessId == bid && b.Client.Email != null && b.Client.Email != ""
                        && (b.Status == BookingStatus.Confirmed || b.Status == BookingStatus.Completed || b.Status == BookingStatus.NoShow))
            .Select(b => new { b.Id, b.StartAt, b.CreatedAt, b.Status, Email = b.Client.Email!, Service = b.Service.Name })
            .ToListAsync(ct);
        var rows = new List<Reminder>();
        foreach (var b in bookings)
        {
            var confirmedAt = Min(b.CreatedAt.AddMinutes(1), now);
            rows.Add(new Reminder
            {
                BusinessId = bid, BookingId = b.Id, Kind = ReminderKind.Confirmation, Channel = ReminderChannel.Email,
                Recipient = b.Email, BookingStartAt = b.StartAt, SendAt = confirmedAt, SentAt = confirmedAt, Attempts = 1,
                Status = ReminderStatus.Sent, Subject = $"Confirmed: {b.Service} on {Local(b.StartAt)}",
                DedupeKey = NotificationKeys.Confirmation(b.Id, b.StartAt), CreatedAt = confirmedAt
            });
            var remindAt = b.StartAt.AddHours(-24);
            if (b.Status != BookingStatus.Confirmed && remindAt > b.CreatedAt && remindAt < now)
                rows.Add(new Reminder
                {
                    BusinessId = bid, BookingId = b.Id, Kind = ReminderKind.Reminder, Channel = ReminderChannel.Email,
                    Recipient = b.Email, BookingStartAt = b.StartAt, SendAt = remindAt, SentAt = remindAt, Attempts = 1,
                    Status = ReminderStatus.Sent, Subject = $"Reminder: {b.Service} tomorrow at {MessageFormat.Time(TimeZoneInfo.ConvertTime(b.StartAt, tz))}",
                    DedupeKey = NotificationKeys.Reminder(b.Id, b.StartAt, 24), CreatedAt = remindAt
                });
        }

        var payments = await db.Payments.IgnoreQueryFilters().AsNoTracking()
            .Where(p => p.BusinessId == bid && p.Status == PaymentStatus.Succeeded && p.PaidAt != null
                        && p.BookingId != null && p.Booking!.Client.Email != null && p.Booking.Client.Email != "")
            .Select(p => new { p.Id, p.BookingId, p.Amount, p.PaidAt, p.Booking!.StartAt, Email = p.Booking.Client.Email! })
            .ToListAsync(ct);
        foreach (var p in payments)
            rows.Add(new Reminder
            {
                BusinessId = bid, BookingId = p.BookingId, Kind = ReminderKind.Receipt, Channel = ReminderChannel.Email,
                Recipient = p.Email, BookingStartAt = p.StartAt, SendAt = p.PaidAt!.Value, SentAt = p.PaidAt, Attempts = 1,
                Status = ReminderStatus.Sent, Subject = $"Receipt: {MessageFormat.Money(p.Amount, business.Currency)} paid to {business.Name}",
                DedupeKey = NotificationKeys.Receipt(p.Id), CreatedAt = p.PaidAt.Value
            });

        db.Reminders.AddRange(rows);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Seeded {Count} demo notifications for {Slug}", rows.Count, demo.Slug);
    }
}
