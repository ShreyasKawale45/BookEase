using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Availability;
using BookEase.Application.Features.Payments;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace BookEase.Application.Features.Notifications;

/// <summary>
/// The notification outbox. <see cref="PlanAsync"/> derives what should be sent from booking and payment state
/// (so every status change, from any code path, is covered without hooks) and inserts one row per message,
/// deduplicated per business. <see cref="SendDueAsync"/> composes each due row from fresh data, re-checks it still
/// applies, sends it, and records the outcome. Runs outside any tenant: every query ignores the tenant filters
/// and every new row carries its own BusinessId.
/// </summary>
public sealed class NotificationService(
    IAppDbContext db,
    IEmailSender email,
    IIdentityService identity,
    IOptions<NotificationOptions> options,
    ILogger<NotificationService> logger)
{
    public const int MaxAttempts = 4;
    /// <summary>Changes older than this are not announced (e.g. after a long outage).</summary>
    private static readonly TimeSpan Recent = TimeSpan.FromDays(2);
    /// <summary>Reminder rows are created up to this long before they are due, so the queue is visible.</summary>
    private static readonly TimeSpan Lookahead = TimeSpan.FromHours(24);
    private static readonly TimeSpan Grace = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan ReviewDelay = TimeSpan.FromHours(2);

    private readonly Dictionary<Guid, Business> _businesses = [];
    private NotificationOptions Options => options.Value;

    // ---------------------------------------------------------------- planning

    public async Task<int> PlanAsync(DateTimeOffset now, CancellationToken ct)
    {
        var businesses = await db.Businesses.AsNoTracking().Where(b => b.IsActive).ToListAsync(ct);
        var settings = businesses.ToDictionary(b => b.Id, b => BookingSettingsModel.Parse(b.BookingSettings));
        foreach (var b in businesses) _businesses[b.Id] = b;

        var planned = new List<Reminder>();
        var recent = now - Recent;

        // Confirmations: confirmed, upcoming, changed recently. A moved booking gets a new key, so a new message.
        var confirmed = await db.Bookings.IgnoreQueryFilters().AsNoTracking()
            .Where(b => b.Status == BookingStatus.Confirmed && b.StartAt > now && (b.UpdatedAt ?? b.CreatedAt) >= recent
                        && b.Client.Email != null && b.Client.Email != "")
            .Select(b => new Candidate(b.Id, b.BusinessId, b.StartAt, b.CreatedAt, b.Client.Email!))
            .Take(2000).ToListAsync(ct);
        foreach (var c in confirmed)
            if (settings.TryGetValue(c.BusinessId, out var s) && s.Reminders.EmailConfirmations)
                planned.Add(Row(c.BusinessId, c.Id, ReminderKind.Confirmation, now, c.Email, c.StartAt, NotificationKeys.Confirmation(c.Id, c.StartAt)));

        // Reminders: one row per configured offset, created within the lookahead, never for a time already passed.
        var maxHours = settings.Values.Where(s => s.Reminders.EmailReminders).SelectMany(s => s.Reminders.ReminderHours).DefaultIfEmpty(0).Max();
        if (maxHours > 0)
        {
            var horizon = now + TimeSpan.FromHours(maxHours) + Lookahead;
            var upcoming = await db.Bookings.IgnoreQueryFilters().AsNoTracking()
                .Where(b => b.Status == BookingStatus.Confirmed && b.StartAt > now && b.StartAt <= horizon
                            && b.Client.Email != null && b.Client.Email != "")
                .Select(b => new Candidate(b.Id, b.BusinessId, b.StartAt, b.CreatedAt, b.Client.Email!))
                .Take(5000).ToListAsync(ct);
            foreach (var c in upcoming)
            {
                if (!settings.TryGetValue(c.BusinessId, out var s) || !s.Reminders.EmailReminders) continue;
                foreach (var hours in s.Reminders.ReminderHours)
                {
                    var sendAt = c.StartAt.AddHours(-hours);
                    if (sendAt < now - Grace || sendAt > now + Lookahead || sendAt < c.CreatedAt) continue;
                    planned.Add(Row(c.BusinessId, c.Id, ReminderKind.Reminder, sendAt, c.Email, c.StartAt, NotificationKeys.Reminder(c.Id, c.StartAt, hours)));
                }
            }
        }

        // Cancellations: only to clients who were told the booking was confirmed (not abandoned payment holds).
        var cancelled = await db.Bookings.IgnoreQueryFilters().AsNoTracking()
            .Where(b => b.Status == BookingStatus.Cancelled && b.StartAt > now && (b.UpdatedAt ?? b.CreatedAt) >= recent
                        && b.Client.Email != null && b.Client.Email != ""
                        && db.Reminders.IgnoreQueryFilters().Any(r => r.BookingId == b.Id && r.Kind == ReminderKind.Confirmation && r.Status == ReminderStatus.Sent))
            .Select(b => new Candidate(b.Id, b.BusinessId, b.StartAt, b.CreatedAt, b.Client.Email!))
            .Take(1000).ToListAsync(ct);
        foreach (var c in cancelled)
            if (settings.TryGetValue(c.BusinessId, out var s) && s.Reminders.EmailCancellations)
                planned.Add(Row(c.BusinessId, c.Id, ReminderKind.Cancellation, now, c.Email, c.StartAt, NotificationKeys.Cancellation(c.Id)));

        // Receipts: every successful payment, online or recorded by the owner.
        var paid = await db.Payments.IgnoreQueryFilters().AsNoTracking()
            .Where(p => p.Status == PaymentStatus.Succeeded && p.Amount > 0 && p.PaidAt != null && p.PaidAt >= recent
                        && p.BookingId != null && p.Booking!.Client.Email != null && p.Booking.Client.Email != "")
            .Select(p => new { p.Id, p.BusinessId, p.BookingId, p.Booking!.StartAt, Email = p.Booking.Client.Email! })
            .Take(2000).ToListAsync(ct);
        foreach (var p in paid)
            if (settings.TryGetValue(p.BusinessId, out var s) && s.Reminders.EmailReceipts)
                planned.Add(Row(p.BusinessId, p.BookingId, ReminderKind.Receipt, now, p.Email, p.StartAt, NotificationKeys.Receipt(p.Id)));

        // Review requests: a couple of hours after a completed booking ends, once, if no review yet.
        var reviewFrom = now - TimeSpan.FromDays(3);
        var reviewTo = now - ReviewDelay;
        var completed = await db.Bookings.IgnoreQueryFilters().AsNoTracking()
            .Where(b => b.Status == BookingStatus.Completed && b.EndAt >= reviewFrom && b.EndAt <= reviewTo
                        && b.Client.Email != null && b.Client.Email != ""
                        && !db.Reviews.IgnoreQueryFilters().Any(r => r.BookingId == b.Id))
            .Select(b => new Candidate(b.Id, b.BusinessId, b.StartAt, b.CreatedAt, b.Client.Email!))
            .Take(1000).ToListAsync(ct);
        foreach (var c in completed)
            if (settings.TryGetValue(c.BusinessId, out var s) && s.Reminders.EmailReviewRequests)
                planned.Add(Row(c.BusinessId, c.Id, ReminderKind.ReviewRequest, now, c.Email, c.StartAt, NotificationKeys.ReviewRequest(c.Id)));

        // Owner's daily summary, in a three-hour window from the chosen local hour.
        var summaryBusinesses = new List<(Business B, DateOnly Date)>();
        foreach (var b in businesses)
        {
            var s = settings[b.Id].Reminders;
            if (!s.OwnerDailySummary) continue;
            var tz = AvailabilityService.TimeZoneOf(b);
            var local = TimeZoneInfo.ConvertTime(now, tz);
            if (local.Hour >= s.DailySummaryHour && local.Hour < s.DailySummaryHour + 3)
                summaryBusinesses.Add((b, DateOnly.FromDateTime(local.DateTime)));
        }
        if (summaryBusinesses.Count > 0)
        {
            var ids = summaryBusinesses.Select(x => x.B.Id).ToList();
            var owners = await db.BusinessMembers.IgnoreQueryFilters().AsNoTracking()
                .Where(m => ids.Contains(m.BusinessId) && m.Role == MemberRole.Owner)
                .Select(m => new { m.BusinessId, m.UserId }).ToListAsync(ct);
            var keys = summaryBusinesses.SelectMany(x => owners.Where(o => o.BusinessId == x.B.Id)
                .Select(o => (x.B.Id, o.UserId, Key: NotificationKeys.DailySummary(x.Date, o.UserId)))).ToList();
            var keyList = keys.Select(k => k.Key).ToList();
            var existing = (await db.Reminders.IgnoreQueryFilters().AsNoTracking()
                .Where(r => keyList.Contains(r.DedupeKey)).Select(r => r.DedupeKey).ToListAsync(ct)).ToHashSet();
            foreach (var (businessId, userId, key) in keys.Where(k => !existing.Contains(k.Key)))
            {
                var user = await identity.FindByIdAsync(userId, ct);
                if (user is null || string.IsNullOrWhiteSpace(user.Email)) continue;
                planned.Add(Row(businessId, null, ReminderKind.DailySummary, now, user.Email, null, key));
            }
        }

        await WithdrawStaleAsync(ct);
        return await InsertNewAsync(planned, ct);
    }

    /// <summary>Queued confirmations and reminders for bookings that moved or stopped being active are withdrawn,
    /// so the queue shows only what will really go out. (Sending re-checks too.)</summary>
    private async Task WithdrawStaleAsync(CancellationToken ct)
    {
        var stale = await db.Reminders.IgnoreQueryFilters()
            .Where(r => r.Status == ReminderStatus.Scheduled && r.Channel == ReminderChannel.Email && r.BookingId != null
                        && (r.Kind == ReminderKind.Confirmation || r.Kind == ReminderKind.Reminder)
                        && (r.Booking!.StartAt != r.BookingStartAt
                            || (r.Booking.Status != BookingStatus.Confirmed && r.Booking.Status != BookingStatus.Pending)))
            .Select(r => new { Row = r, Moved = r.Booking!.StartAt != r.BookingStartAt })
            .Take(500).ToListAsync(ct);
        if (stale.Count == 0) return;
        foreach (var s in stale)
            Skip(s.Row, s.Moved ? "The booking moved; messages were rescheduled." : "The booking is no longer active.");
        await db.SaveChangesAsync(ct);
    }

    private sealed record Candidate(Guid Id, Guid BusinessId, DateTimeOffset StartAt, DateTimeOffset CreatedAt, string Email);

    private static Reminder Row(Guid businessId, Guid? bookingId, ReminderKind kind, DateTimeOffset sendAt, string recipient,
        DateTimeOffset? start, string key) => new()
    {
        BusinessId = businessId, BookingId = bookingId, Kind = kind, Channel = ReminderChannel.Email, SendAt = sendAt,
        Recipient = recipient.Trim(), BookingStartAt = start, DedupeKey = key, Status = ReminderStatus.Scheduled
    };

    private async Task<int> InsertNewAsync(List<Reminder> planned, CancellationToken ct)
    {
        if (planned.Count == 0) return 0;
        var keys = planned.Select(r => r.DedupeKey).Distinct().ToList();
        var existing = new HashSet<(Guid, string)>();
        foreach (var chunk in keys.Chunk(1000))
        {
            var list = chunk.ToList();
            foreach (var r in await db.Reminders.IgnoreQueryFilters().AsNoTracking()
                         .Where(r => list.Contains(r.DedupeKey)).Select(r => new { r.BusinessId, r.DedupeKey }).ToListAsync(ct))
                existing.Add((r.BusinessId, r.DedupeKey));
        }

        var fresh = planned.Where(r => existing.Add((r.BusinessId, r.DedupeKey))).ToList();
        if (fresh.Count == 0) return 0;
        db.Reminders.AddRange(fresh);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex)
        {
            // Another dispatcher planned the same messages first (unique BusinessId + DedupeKey).
            logger.LogInformation(ex, "Notification planning raced with another run; will retry next run");
            foreach (var r in fresh) db.Reminders.Remove(r); // detaches the unsaved rows
            return 0;
        }
        return fresh.Count;
    }

    // ---------------------------------------------------------------- sending

    public async Task<(int Sent, int Failed, int Skipped)> SendDueAsync(DateTimeOffset now, CancellationToken ct)
    {
        var due = await db.Reminders.IgnoreQueryFilters()
            .Where(r => r.Status == ReminderStatus.Scheduled && r.Channel == ReminderChannel.Email && r.SendAt <= now)
            .OrderBy(r => r.SendAt).Take(100).ToListAsync(ct);
        int sent = 0, failed = 0, skipped = 0;

        // After an outage several reminders for one booking can be due at once: send only the latest.
        var superseded = due.Where(r => r.Kind == ReminderKind.Reminder && r.BookingId != null)
            .GroupBy(r => r.BookingId).SelectMany(g => g.OrderByDescending(r => r.SendAt).Skip(1)).ToHashSet();

        foreach (var row in due)
        {
            if (superseded.Contains(row))
            {
                Skip(row, "Superseded by a later reminder.");
                await db.SaveChangesAsync(ct);
                skipped++;
                continue;
            }
            switch (await SendAsync(row, now, ct))
            {
                case ReminderStatus.Sent: sent++; break;
                case ReminderStatus.Cancelled: skipped++; break;
                default: failed++; break;
            }
        }
        return (sent, failed, skipped);
    }

    /// <summary>Composes and sends one row, then saves its outcome. Returns the new status
    /// (Scheduled again = will retry).</summary>
    public async Task<ReminderStatus> SendAsync(Reminder row, DateTimeOffset now, CancellationToken ct)
    {
        Composed composed;
        try
        {
            composed = await ComposeAsync(row, now, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Could not compose notification {Id}", row.Id);
            composed = Composed.Skip("Could not prepare this message.");
        }

        if (composed.Message is not { } message)
        {
            Skip(row, composed.SkipReason!);
            await db.SaveChangesAsync(ct);
            return row.Status;
        }

        row.Attempts++;
        try
        {
            await email.SendAsync(message, ct);
            row.Status = ReminderStatus.Sent;
            row.SentAt = now;
            row.LastError = null;
        }
        catch (EmailDeliveryException ex)
        {
            logger.LogWarning(ex, "Email {Id} to {Recipient} failed (attempt {Attempt})", row.Id, row.Recipient, row.Attempts);
            row.LastError = Clip(ex.Message, 500);
            if (row.Attempts >= MaxAttempts) row.Status = ReminderStatus.Failed;
            else row.SendAt = now.AddMinutes(Math.Pow(2, row.Attempts)); // 2, 4, 8 minutes
        }
        row.Subject = Clip(message.Subject, 200);
        row.Template = Clip(message.Text, 4000);
        await db.SaveChangesAsync(ct);
        return row.Status;
    }

    private static void Skip(Reminder row, string reason)
    {
        row.Status = ReminderStatus.Cancelled;
        row.LastError = reason;
    }

    private static string Clip(string s, int max) => s.Length <= max ? s : s[..(max - 1)] + "…";

    // ---------------------------------------------------------------- composing

    private sealed record Composed(EmailMessage? Message, string? SkipReason)
    {
        public static Composed Skip(string reason) => new(null, reason);
    }

    private async Task<Business> BusinessAsync(Guid id, CancellationToken ct)
    {
        if (_businesses.TryGetValue(id, out var b)) return b;
        b = await db.Businesses.AsNoTracking().FirstAsync(x => x.Id == id, ct);
        return _businesses[id] = b;
    }

    private async Task<Composed> ComposeAsync(Reminder row, DateTimeOffset now, CancellationToken ct)
    {
        var business = await BusinessAsync(row.BusinessId, ct);
        if (row.Kind == ReminderKind.DailySummary) return await DailySummaryAsync(row, business, now, ct);

        var booking = row.BookingId is { } id
            ? await db.Bookings.IgnoreQueryFilters().AsNoTracking()
                .Include(b => b.Client).Include(b => b.Service).Include(b => b.Staff)
                .FirstOrDefaultAsync(b => b.Id == id, ct)
            : null;
        if (booking is null) return Composed.Skip("The booking no longer exists.");

        var moved = row.BookingStartAt is { } start && start != booking.StartAt;
        var late = now - row.SendAt > TimeSpan.FromMinutes(Options.MaxLateMinutes);
        switch (row.Kind)
        {
            case ReminderKind.Confirmation:
                if (booking.Status != BookingStatus.Confirmed) return Composed.Skip("The booking is no longer confirmed.");
                if (moved) return Composed.Skip("The booking moved; a new confirmation replaces this one.");
                if (booking.StartAt <= now) return Composed.Skip("The booking has already started.");
                return new(await ConfirmationAsync(row, business, booking, ct), null);

            case ReminderKind.Reminder:
                if (booking.Status is not (BookingStatus.Confirmed or BookingStatus.Pending)) return Composed.Skip("The booking is no longer active.");
                if (moved) return Composed.Skip("The booking moved; reminders were rescheduled.");
                if (booking.StartAt <= now) return Composed.Skip("The booking has already started.");
                if (late && row.DedupeKey.StartsWith("reminder:", StringComparison.Ordinal)) return Composed.Skip("Too late to send.");
                return new(ReminderEmail(row, business, booking, now), null);

            case ReminderKind.Cancellation:
                if (booking.Status != BookingStatus.Cancelled) return Composed.Skip("The booking was reinstated.");
                return new(await CancellationAsync(row, business, booking, ct), null);

            case ReminderKind.Receipt:
                return await ReceiptAsync(row, business, booking, ct);

            case ReminderKind.ReviewRequest:
                if (booking.Status != BookingStatus.Completed) return Composed.Skip("The booking is not completed.");
                if (await db.Reviews.IgnoreQueryFilters().AnyAsync(r => r.BookingId == booking.Id, ct)) return Composed.Skip("Already reviewed.");
                return new(ReviewRequestEmail(row, business, booking), null);

            default:
                return Composed.Skip("Unknown message type.");
        }
    }

    private sealed record When(DateTimeOffset Local, string Date, string ShortDate, string Time);

    private static When LocalTime(Business business, DateTimeOffset instant)
    {
        var local = TimeZoneInfo.ConvertTime(instant, AvailabilityService.TimeZoneOf(business));
        return new(local, MessageFormat.Date(local), MessageFormat.ShortDate(local), MessageFormat.Time(local));
    }

    private List<(string, string)> BookingDetails(Business business, Booking booking, When when)
    {
        var details = new List<(string, string)>
        {
            ("What", booking.Service.Name),
            ("When", $"{when.Date}, {when.Time}"),
            ("With", booking.Staff.Name)
        };
        if (!string.IsNullOrWhiteSpace(business.Address))
            details.Add(("Where", string.IsNullOrWhiteSpace(business.City) ? business.Address! : $"{business.Address}, {business.City}"));
        details.Add(("Reference", booking.Ref));
        return details;
    }

    private EmailMessage Message(Reminder row, Business business, string toName, string subject, EmailContent content) =>
        new(row.Recipient, toName, subject, EmailLayout.Html(content), EmailLayout.Text(content),
            FromName: business.Name, ReplyTo: string.IsNullOrWhiteSpace(business.Email) ? null : business.Email);

    private async Task<EmailMessage> ConfirmationAsync(Reminder row, Business business, Booking booking, CancellationToken ct)
    {
        var when = LocalTime(business, booking.StartAt);
        var first = MessageFormat.FirstName(booking.Client.Name);
        var prefix = NotificationKeys.ConfirmationPrefix(booking.Id);
        var rescheduled = await db.Reminders.IgnoreQueryFilters().AnyAsync(r =>
            r.BusinessId == row.BusinessId && r.Id != row.Id && r.Kind == ReminderKind.Confirmation
            && r.Status == ReminderStatus.Sent && r.DedupeKey.StartsWith(prefix), ct);

        var message = rescheduled
            ? $"Hi {first}, your {booking.Service.Name} at {business.Name} has moved to {when.Date} at {when.Time}."
            : $"Hi {first}, your {booking.Service.Name} at {business.Name} is confirmed for {when.Date} at {when.Time}.";
        var details = BookingDetails(business, booking, when);
        var due = booking.TotalAmount - booking.PaidAmount;
        if (booking.PaidAmount > 0) details.Add(("Paid", MessageFormat.Money(booking.PaidAmount, business.Currency)));
        if (due > 0) details.Add(("To pay", MessageFormat.Money(due, business.Currency)));

        var policy = BookingSettingsModel.Parse(business.BookingSettings);
        var footnote = policy.FreeCancellationHours > 0
            ? $"Plans changed? You can cancel or reschedule for free up to {policy.FreeCancellationHours} hours before."
            : null;
        var subject = rescheduled
            ? $"Updated: {booking.Service.Name} moved to {when.ShortDate}, {when.Time}"
            : $"Confirmed: {booking.Service.Name} on {when.ShortDate}, {when.Time}";
        return Message(row, business, booking.Client.Name, subject, new EmailContent(
            business, rescheduled ? "New time confirmed" : "You're booked in", message, details,
            ("View or reschedule", Options.ManageLink(booking.Ref)), footnote));
    }

    private EmailMessage ReminderEmail(Reminder row, Business business, Booking booking, DateTimeOffset now)
    {
        var when = LocalTime(business, booking.StartAt);
        var today = LocalTime(business, now).Local.Date;
        var relative = (when.Local.Date - today).Days switch
        {
            0 => "today",
            1 => "tomorrow",
            _ => $"on {when.ShortDate}"
        };
        var template = BookingSettingsModel.Parse(business.BookingSettings).Reminders.Template ?? ReminderTemplate.Default;
        var text = ReminderTemplate.Render(template, Variables(business, booking, when));
        return Message(row, business, booking.Client.Name, $"Reminder: {booking.Service.Name} {relative} at {when.Time}",
            new EmailContent(business, $"See you {relative} at {when.Time}", text, BookingDetails(business, booking, when),
                ("View or reschedule", Options.ManageLink(booking.Ref))));
    }

    public Dictionary<string, string> Variables(Business business, Booking booking, DateTimeOffset start) =>
        Variables(business, booking, LocalTime(business, start));

    private Dictionary<string, string> Variables(Business business, Booking booking, When when) => new()
    {
        ["client_name"] = MessageFormat.FirstName(booking.Client.Name),
        ["service"] = booking.Service.Name,
        ["date"] = when.Date,
        ["time"] = when.Time,
        ["business"] = business.Name,
        ["link"] = Options.ManageLink(booking.Ref)
    };

    private async Task<EmailMessage> CancellationAsync(Reminder row, Business business, Booking booking, CancellationToken ct)
    {
        var when = LocalTime(business, booking.StartAt);
        var refunded = await db.Payments.IgnoreQueryFilters().Where(p => p.BookingId == booking.Id).SumAsync(p => p.RefundedAmount, ct);
        var message = $"Hi {MessageFormat.FirstName(booking.Client.Name)}, your {booking.Service.Name} at {business.Name} on {when.Date} at {when.Time} has been cancelled.";
        if (refunded > 0)
            message += $"\n\nA refund of {MessageFormat.Money(refunded, business.Currency)} is on its way to your original payment method. It usually arrives within 5–7 working days.";
        return Message(row, business, booking.Client.Name, $"Cancelled: {booking.Service.Name} on {when.ShortDate}",
            new EmailContent(business, "Cancelled", message, BookingDetails(business, booking, when),
                ("Book a new time", $"{Options.PublicWebBaseUrl.TrimEnd('/')}/b/{Uri.EscapeDataString(business.Slug)}")));
    }

    private async Task<Composed> ReceiptAsync(Reminder row, Business business, Booking booking, CancellationToken ct)
    {
        var raw = row.DedupeKey.StartsWith("receipt:", StringComparison.Ordinal) ? row.DedupeKey["receipt:".Length..] : "";
        if (!Guid.TryParseExact(raw, "N", out var paymentId)) return Composed.Skip("Unknown payment.");
        var payment = await db.Payments.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(p => p.Id == paymentId, ct);
        if (payment is null || payment.Status is not (PaymentStatus.Succeeded or PaymentStatus.Refunded))
            return Composed.Skip("The payment did not go through.");

        var when = LocalTime(business, booking.StartAt);
        var amount = MessageFormat.Money(payment.Amount, business.Currency);
        var details = new List<(string, string)>
        {
            ("Amount", amount),
            ("Paid by", MethodLabel(payment.Method)),
            ("For", $"{booking.Service.Name}, {when.Date}, {when.Time}"),
            ("Reference", booking.Ref)
        };
        var reference = payment.ProviderPaymentId ?? PaymentRaw.Reference(payment.PaymentRaw);
        if (!string.IsNullOrWhiteSpace(reference)) details.Add(("Transaction", reference!));
        var due = booking.TotalAmount - booking.PaidAmount;
        details.Add(due > 0 ? ("Still to pay", MessageFormat.Money(due, business.Currency)) : ("Balance", "Fully paid"));

        var message = $"Hi {MessageFormat.FirstName(booking.Client.Name)}, thank you — we've received {amount}.";
        return new(Message(row, business, booking.Client.Name, $"Receipt: {amount} paid to {business.Name}",
            new EmailContent(business, "Payment received", message, details, ("View booking", Options.ManageLink(booking.Ref)))), null);
    }

    private EmailMessage ReviewRequestEmail(Reminder row, Business business, Booking booking)
    {
        var when = LocalTime(business, booking.StartAt);
        var message = $"Hi {MessageFormat.FirstName(booking.Client.Name)}, thanks for visiting {business.Name}. How was your {booking.Service.Name} with {booking.Staff.Name}? "
                      + "A quick rating helps others choose, and takes ten seconds.";
        return Message(row, business, booking.Client.Name, $"How was your {booking.Service.Name}?",
            new EmailContent(business, "How did we do?", message,
                [("What", booking.Service.Name), ("When", $"{when.Date}, {when.Time}"), ("With", booking.Staff.Name)],
                ("Leave a review", Options.ReviewLink(booking.Ref))));
    }

    public static string MethodLabel(PaymentMethod m) => m switch
    {
        PaymentMethod.Cash => "Cash",
        PaymentMethod.Upi => "UPI",
        PaymentMethod.Card => "Card",
        PaymentMethod.Netbanking => "Netbanking",
        PaymentMethod.Wallet => "Wallet",
        _ => "Other"
    };

    private async Task<Composed> DailySummaryAsync(Reminder row, Business business, DateTimeOffset now, CancellationToken ct)
    {
        // Key: summary:yyyy-MM-dd:{user}
        var parts = row.DedupeKey.Split(':');
        if (parts.Length < 2 || !DateOnly.TryParseExact(parts[1], "yyyy-MM-dd", out var date)) return Composed.Skip("Unknown day.");
        if (now - row.SendAt > TimeSpan.FromHours(3)) return Composed.Skip("Too late to send.");

        var tz = AvailabilityService.TimeZoneOf(business);
        var from = AvailabilityService.LocalMidnight(date, tz);
        var to = AvailabilityService.LocalMidnight(date.AddDays(1), tz);
        var bookings = await db.Bookings.IgnoreQueryFilters().AsNoTracking()
            .Where(b => b.BusinessId == business.Id && b.StartAt >= from && b.StartAt < to
                        && b.Status != BookingStatus.Cancelled && b.Status != BookingStatus.PendingPayment)
            .OrderBy(b => b.StartAt)
            .Select(b => new { b.StartAt, Client = b.Client.Name, Service = b.Service.Name, Staff = b.Staff.Name, b.TotalAmount, b.PaidAmount, b.Status })
            .ToListAsync(ct);
        var upiToConfirm = await db.Payments.IgnoreQueryFilters()
            .CountAsync(p => p.BusinessId == business.Id && p.Provider == PaymentProviderType.UpiManual && p.Status == PaymentStatus.Pending, ct);

        var expected = bookings.Sum(b => b.TotalAmount);
        var toCollect = bookings.Sum(b => Math.Max(0, b.TotalAmount - b.PaidAmount));
        var awaiting = bookings.Count(b => b.Status == BookingStatus.Pending);
        var lines = new List<string>
        {
            bookings.Count == 0
                ? "Nothing is booked for today yet."
                : $"{bookings.Count} booked today · {MessageFormat.Money(expected, business.Currency)} expected · {MessageFormat.Money(toCollect, business.Currency)} still to collect."
        };
        if (awaiting > 0) lines.Add($"{awaiting} waiting for you to confirm.");
        if (upiToConfirm > 0) lines.Add($"{upiToConfirm} UPI {(upiToConfirm == 1 ? "payment" : "payments")} to check against your bank.");

        var details = bookings.Take(25)
            .Select(b => (MessageFormat.Time(TimeZoneInfo.ConvertTime(b.StartAt, tz)), $"{b.Client} · {b.Service} · {b.Staff}"))
            .ToList();
        if (bookings.Count > 25) details.Add(("…", $"and {bookings.Count - 25} more"));

        var subject = bookings.Count == 0
            ? $"Today at {business.Name}: nothing booked yet"
            : $"Today at {business.Name}: {bookings.Count} booked, {MessageFormat.Money(expected, business.Currency)} expected";
        var content = new EmailContent(business, $"Your day · {MessageFormat.Date(TimeZoneInfo.ConvertTime(from, tz))}",
            string.Join("\n\n", lines), details, ("Open dashboard", Options.DashboardLink("")),
            "You get this every morning. Turn it off in Reminders.");
        return new(new EmailMessage(row.Recipient, null, subject, EmailLayout.Html(content), EmailLayout.Text(content)), null);
    }
}
