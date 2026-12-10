using System.Linq.Expressions;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Bookings;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace BookEase.Application.Features.Notifications;

// ---------------------------------------------------------------- settings

internal static class ReminderSettingsMapping
{
    public static ReminderSettingsDto ToDto(ReminderSettingsModel s, EmailDeliveryInfo delivery) => new(
        s.EmailConfirmations, s.EmailReminders, s.ReminderHours.OrderByDescending(h => h).ToList(),
        s.EmailCancellations, s.EmailReceipts, s.OwnerDailySummary, s.DailySummaryHour,
        s.Template ?? ReminderTemplate.Default, s.Template is not null, ReminderTemplate.Variables, delivery, s.EmailReviewRequests);
}

public sealed class GetReminderSettingsHandler(CurrentBusiness current, IEmailSender email)
    : IRequestHandler<GetReminderSettingsQuery, ReminderSettingsDto>
{
    public async Task<ReminderSettingsDto> Handle(GetReminderSettingsQuery q, CancellationToken ct) =>
        ReminderSettingsMapping.ToDto(BookingSettingsModel.Parse((await current.GetAsync(ct)).BookingSettings).Reminders, email.Delivery);
}

/// <summary>Rules for reminder wording, shared by settings and onboarding.</summary>
public static class ReminderTemplateRules
{
    public static IRuleBuilderOptions<T, string?> ValidReminderTemplate<T>(this IRuleBuilder<T, string?> rule) =>
        rule.Must(t => t is null || !string.IsNullOrWhiteSpace(t)).WithMessage("Write a message, or reset to the default.")
            .Must(t => t is null || t.Length <= ReminderTemplate.MaxLength).WithMessage($"Keep it under {ReminderTemplate.MaxLength} characters.")
            .Must(t => t is null || ReminderTemplate.UnknownVariables(t).Count == 0)
            .WithMessage((_, t) => $"Unknown variable {{{ReminderTemplate.UnknownVariables(t!).First()}}}. Use {string.Join(" ", ReminderTemplate.Variables.Select(v => "{" + v + "}"))}.");
}

public sealed class UpdateReminderSettingsValidator : AbstractValidator<UpdateReminderSettingsCommand>
{
    public UpdateReminderSettingsValidator()
    {
        RuleFor(x => x.ReminderHours).NotNull()
            .Must(h => h.Count <= 3).WithMessage("Choose up to three reminder times.")
            .Must(h => h.All(x => x is >= 1 and <= 168)).WithMessage("Reminders can go out 1 to 168 hours (7 days) before.")
            .Must(h => h.Distinct().Count() == h.Count).WithMessage("Each reminder time can be used once.");
        RuleFor(x => x.ReminderHours).Must(h => h.Count > 0).When(x => x.EmailReminders)
            .WithMessage("Choose at least one reminder time, or turn reminders off.");
        RuleFor(x => x.DailySummaryHour).InclusiveBetween(0, 23);
        RuleFor(x => x.Template).ValidReminderTemplate();
    }
}

public sealed class UpdateReminderSettingsHandler(IAppDbContext db, CurrentBusiness current, IEmailSender email, TimeProvider clock)
    : IRequestHandler<UpdateReminderSettingsCommand, ReminderSettingsDto>
{
    public async Task<ReminderSettingsDto> Handle(UpdateReminderSettingsCommand c, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        var settings = BookingSettingsModel.Parse(business.BookingSettings);
        var r = settings.Reminders;
        r.EmailConfirmations = c.EmailConfirmations;
        r.EmailReminders = c.EmailReminders;
        r.ReminderHours = c.ReminderHours.Distinct().OrderByDescending(h => h).ToList();
        r.EmailCancellations = c.EmailCancellations;
        r.EmailReceipts = c.EmailReceipts;
        r.EmailReviewRequests = c.EmailReviewRequests;
        r.OwnerDailySummary = c.OwnerDailySummary;
        r.DailySummaryHour = c.DailySummaryHour;
        r.Template = c.Template?.Trim();
        business.BookingSettings = settings.ToJson();

        // Queued automatic reminders that no longer match the schedule are withdrawn; new ones are planned next run.
        var keep = c.EmailReminders ? r.ReminderHours.Select(h => $":{h}h").ToList() : [];
        var queued = await db.Reminders
            .Where(x => x.Status == ReminderStatus.Scheduled && x.Kind == ReminderKind.Reminder && x.DedupeKey.StartsWith("reminder:"))
            .ToListAsync(ct);
        foreach (var row in queued.Where(x => !keep.Any(k => x.DedupeKey.EndsWith(k, StringComparison.Ordinal))))
        {
            row.Status = ReminderStatus.Cancelled;
            row.LastError = "Reminder schedule changed.";
        }

        db.AuditLogs.Add(new AuditLog
        {
            BusinessId = business.Id, UserId = current.UserId, EntityType = nameof(Business), EntityId = business.Id.ToString(),
            Action = "reminder_settings_updated", CreatedAt = clock.GetUtcNow(),
            Data = System.Text.Json.JsonSerializer.Serialize(new { r.EmailConfirmations, r.EmailReminders, r.ReminderHours, r.OwnerDailySummary }, BookingSettingsModel.Json)
        });
        await db.SaveChangesAsync(ct);
        return ReminderSettingsMapping.ToDto(r, email.Delivery);
    }
}

public sealed class SendTestEmailHandler(
    IAppDbContext db, CurrentBusiness current, IIdentityService identity, IEmailSender email,
    Microsoft.Extensions.Options.IOptions<NotificationOptions> options, TimeProvider clock)
    : IRequestHandler<SendTestEmailCommand, TestEmailResultDto>
{
    public async Task<TestEmailResultDto> Handle(SendTestEmailCommand c, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        var user = current.UserId is { } id ? await identity.FindByIdAsync(id, ct) : null;
        if (user is null || string.IsNullOrWhiteSpace(user.Email)) throw new ForbiddenException();

        var service = await db.Services.AsNoTracking().Where(s => s.Active).OrderBy(s => s.SortOrder).Select(s => s.Name).FirstOrDefaultAsync(ct);
        var tz = Availability.AvailabilityService.TimeZoneOf(business);
        var start = TimeZoneInfo.ConvertTime(clock.GetUtcNow().AddDays(1), tz);
        start = new DateTimeOffset(start.Year, start.Month, start.Day, 10, 0, 0, start.Offset);
        var template = BookingSettingsModel.Parse(business.BookingSettings).Reminders.Template ?? ReminderTemplate.Default;
        var link = options.Value.ManageLink("BE-SAMPLE");
        var text = ReminderTemplate.Render(template, new Dictionary<string, string>
        {
            ["client_name"] = MessageFormat.FirstName(user.FullName),
            ["service"] = service ?? "Sample service",
            ["date"] = MessageFormat.Date(start),
            ["time"] = MessageFormat.Time(start),
            ["business"] = business.Name,
            ["link"] = link
        });
        var content = new EmailContent(business, $"See you tomorrow at {MessageFormat.Time(start)}", text,
            [("What", service ?? "Sample service"), ("When", $"{MessageFormat.Date(start)}, {MessageFormat.Time(start)}")],
            ("View or reschedule", link), "This is a test of your reminder email. Your clients get the same layout.");
        await email.SendAsync(new EmailMessage(user.Email, user.FullName, $"[Test] Reminder from {business.Name}",
            EmailLayout.Html(content), EmailLayout.Text(content), FromName: business.Name,
            ReplyTo: string.IsNullOrWhiteSpace(business.Email) ? null : business.Email), ct);
        return new TestEmailResultDto(user.Email, email.Delivery);
    }
}

// ---------------------------------------------------------------- delivery log

internal static class ReminderProjections
{
    public static readonly Expression<Func<Reminder, ReminderLogItemDto>> ToItem = r => new ReminderLogItemDto(
        r.Id, r.Kind, r.Channel, r.Status, r.Recipient, r.Subject,
        r.Template == null ? null : (r.Template.Length > 240 ? r.Template.Substring(0, 240) : r.Template),
        r.SendAt, r.SentAt, r.Attempts, r.LastError, r.BookingId,
        r.Booking != null ? r.Booking.Ref : null,
        r.Booking != null ? r.Booking.Client.Name : null,
        r.Booking != null ? r.Booking.Service.Name : null,
        r.BookingStartAt);

    public static Task<ReminderLogItemDto> ItemAsync(IAppDbContext db, Guid id, CancellationToken ct) =>
        db.Reminders.AsNoTracking().Where(r => r.Id == id).Select(ToItem).FirstAsync(ct);
}

public sealed class ListRemindersValidator : AbstractValidator<ListRemindersQuery>
{
    public ListRemindersValidator()
    {
        RuleFor(x => x.Page).GreaterThanOrEqualTo(1);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 200);
        RuleFor(x => x.Search).MaximumLength(100);
    }
}

public sealed class ListRemindersHandler(IAppDbContext db) : IRequestHandler<ListRemindersQuery, PagedResult<ReminderLogItemDto>>
{
    public async Task<PagedResult<ReminderLogItemDto>> Handle(ListRemindersQuery q, CancellationToken ct)
    {
        var rows = db.Reminders.AsNoTracking().AsQueryable();
        if (q.Status is { Count: > 0 } statuses) rows = rows.Where(r => statuses.Contains(r.Status));
        if (q.Channel is { } channel) rows = rows.Where(r => r.Channel == channel);
        if (q.Kind is { } kind) rows = rows.Where(r => r.Kind == kind);
        if (q.BookingId is { } bookingId) rows = rows.Where(r => r.BookingId == bookingId);
        if (q.Search.NullIfBlank() is { } s)
            rows = rows.Where(r => r.Recipient.Contains(s) || (r.Subject != null && r.Subject.Contains(s))
                                   || (r.Booking != null && (r.Booking.Ref.Contains(s) || r.Booking.Client.Name.Contains(s))));

        var total = await rows.CountAsync(ct);
        var queueOnly = q.Status is { Count: 1 } only && only[0] == ReminderStatus.Scheduled;
        var ordered = queueOnly
            ? rows.OrderBy(r => r.SendAt).ThenBy(r => r.Id)
            : rows.OrderByDescending(r => r.SentAt ?? r.SendAt).ThenByDescending(r => r.Id);
        var items = await ordered.Skip((q.Page - 1) * q.PageSize).Take(q.PageSize).Select(ReminderProjections.ToItem).ToListAsync(ct);
        return new PagedResult<ReminderLogItemDto>(items, total, q.Page, q.PageSize);
    }
}

public sealed class GetReminderSummaryHandler(IAppDbContext db, IEmailSender email, TimeProvider clock)
    : IRequestHandler<GetReminderSummaryQuery, ReminderSummaryDto>
{
    public async Task<ReminderSummaryDto> Handle(GetReminderSummaryQuery q, CancellationToken ct)
    {
        var since = clock.GetUtcNow().AddDays(-7);
        var counts = await db.Reminders.AsNoTracking()
            .Where(r => r.Status == ReminderStatus.Scheduled || (r.SendAt >= since || r.SentAt >= since))
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Scheduled = g.Count(r => r.Status == ReminderStatus.Scheduled),
                Sent = g.Count(r => r.Status == ReminderStatus.Sent && r.Channel == ReminderChannel.Email && r.SentAt >= since),
                Failed = g.Count(r => r.Status == ReminderStatus.Failed && r.SendAt >= since),
                WhatsApp = g.Count(r => r.Status == ReminderStatus.Sent && r.Channel == ReminderChannel.WhatsApp && r.SentAt >= since)
            }).FirstOrDefaultAsync(ct);
        return new ReminderSummaryDto(counts?.Scheduled ?? 0, counts?.Sent ?? 0, counts?.Failed ?? 0, counts?.WhatsApp ?? 0, email.Delivery);
    }
}

public sealed class RetryReminderHandler(IAppDbContext db, TimeProvider clock) : IRequestHandler<RetryReminderCommand, ReminderLogItemDto>
{
    public async Task<ReminderLogItemDto> Handle(RetryReminderCommand c, CancellationToken ct)
    {
        var row = await db.Reminders.FirstOrDefaultAsync(r => r.Id == c.Id, ct) ?? throw new NotFoundException("Reminder", c.Id);
        if (row.Status != ReminderStatus.Failed) throw new ConflictException("Only failed messages can be retried.", "not_failed");
        row.Status = ReminderStatus.Scheduled;
        row.Attempts = 0;
        row.SendAt = clock.GetUtcNow();
        row.LastError = null;
        await db.SaveChangesAsync(ct);
        return await ReminderProjections.ItemAsync(db, row.Id, ct);
    }
}

// ---------------------------------------------------------------- per booking

public sealed class SendEmailReminderHandler(IAppDbContext db, NotificationService notifications, TimeProvider clock)
    : IRequestHandler<SendEmailReminderCommand, ReminderLogItemDto>
{
    public async Task<ReminderLogItemDto> Handle(SendEmailReminderCommand c, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var booking = await db.Bookings.AsNoTracking().Include(b => b.Client).FirstOrDefaultAsync(b => b.Id == c.BookingId, ct)
                      ?? throw new NotFoundException("Booking", c.BookingId);
        if (booking.Status is not (BookingStatus.Confirmed or BookingStatus.Pending) || booking.StartAt <= now)
            throw new ConflictException("Reminders can only be sent for upcoming active bookings.", "not_remindable");
        if (string.IsNullOrWhiteSpace(booking.Client.Email))
            throw new ConflictException("This client has no email address. Add one, or send the reminder on WhatsApp.", "no_email");

        var row = new Reminder
        {
            BusinessId = booking.BusinessId, BookingId = booking.Id, Kind = ReminderKind.Reminder, Channel = ReminderChannel.Email,
            SendAt = now, Recipient = booking.Client.Email.Trim(), BookingStartAt = booking.StartAt,
            DedupeKey = NotificationKeys.Manual("manual"), Status = ReminderStatus.Scheduled
        };
        db.Reminders.Add(row);
        await db.SaveChangesAsync(ct);
        await notifications.SendAsync(row, now, ct); // a failure leaves it queued for retry, with the error shown
        return await ReminderProjections.ItemAsync(db, row.Id, ct);
    }
}

public sealed class LogWhatsAppReminderValidator : AbstractValidator<LogWhatsAppReminderCommand>
{
    public LogWhatsAppReminderValidator() => RuleFor(x => x.Text).NotEmpty().MaximumLength(2000);
}

public sealed class LogWhatsAppReminderHandler(IAppDbContext db, TimeProvider clock)
    : IRequestHandler<LogWhatsAppReminderCommand, ReminderLogItemDto>
{
    public async Task<ReminderLogItemDto> Handle(LogWhatsAppReminderCommand c, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var booking = await db.Bookings.AsNoTracking().Include(b => b.Client).FirstOrDefaultAsync(b => b.Id == c.BookingId, ct)
                      ?? throw new NotFoundException("Booking", c.BookingId);
        var row = new Reminder
        {
            BusinessId = booking.BusinessId, BookingId = booking.Id, Kind = ReminderKind.Reminder, Channel = ReminderChannel.WhatsApp,
            SendAt = now, SentAt = now, Status = ReminderStatus.Sent, Attempts = 1, Recipient = booking.Client.Phone,
            BookingStartAt = booking.StartAt, Template = c.Text.Trim(), DedupeKey = NotificationKeys.Manual("whatsapp")
        };
        db.Reminders.Add(row);
        await db.SaveChangesAsync(ct);
        return await ReminderProjections.ItemAsync(db, row.Id, ct);
    }
}

// ---------------------------------------------------------------- job

public sealed class DispatchNotificationsHandler(NotificationService notifications, TimeProvider clock, ILogger<DispatchNotificationsHandler> logger)
    : IRequestHandler<DispatchNotificationsCommand, DispatchResult>
{
    public async Task<DispatchResult> Handle(DispatchNotificationsCommand c, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var planned = await notifications.PlanAsync(now, ct);
        var (sent, failed, skipped) = await notifications.SendDueAsync(now, ct);
        if (planned + sent + failed + skipped > 0)
            logger.LogInformation("Notifications: planned {Planned}, sent {Sent}, failed {Failed}, skipped {Skipped}", planned, sent, failed, skipped);
        return new DispatchResult(planned, sent, failed, skipped);
    }
}
