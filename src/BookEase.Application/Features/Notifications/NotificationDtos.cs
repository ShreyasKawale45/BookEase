using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Models;
using BookEase.Domain.Enums;
using MediatR;

namespace BookEase.Application.Features.Notifications;

// ---------- Settings ----------

/// <summary>Reminder and notification settings. <see cref="Template"/> is the effective wording (custom or default).</summary>
public sealed record ReminderSettingsDto(
    bool EmailConfirmations,
    bool EmailReminders,
    IReadOnlyList<int> ReminderHours,
    bool EmailCancellations,
    bool EmailReceipts,
    bool OwnerDailySummary,
    int DailySummaryHour,
    string Template,
    bool CustomTemplate,
    IReadOnlyList<string> Variables,
    EmailDeliveryInfo Delivery,
    bool EmailReviewRequests);

public sealed record GetReminderSettingsQuery : IRequest<ReminderSettingsDto>;

/// <summary>Template null resets the wording to the default.</summary>
public sealed record UpdateReminderSettingsCommand(
    bool EmailConfirmations,
    bool EmailReminders,
    IReadOnlyList<int> ReminderHours,
    bool EmailCancellations,
    bool EmailReceipts,
    bool OwnerDailySummary,
    int DailySummaryHour,
    string? Template,
    bool EmailReviewRequests = true) : IRequest<ReminderSettingsDto>;

public sealed record TestEmailResultDto(string SentTo, EmailDeliveryInfo Delivery);

/// <summary>Sends a sample reminder (current settings) to the signed-in user's email, right away.</summary>
public sealed record SendTestEmailCommand : IRequest<TestEmailResultDto>;

// ---------- Delivery log ----------

public sealed record ReminderLogItemDto(
    Guid Id,
    ReminderKind Kind,
    ReminderChannel Channel,
    ReminderStatus Status,
    string Recipient,
    string? Subject,
    string? Preview,
    DateTimeOffset SendAt,
    DateTimeOffset? SentAt,
    int Attempts,
    string? LastError,
    Guid? BookingId,
    string? BookingRef,
    string? ClientName,
    string? ServiceName,
    DateTimeOffset? BookingStartAt);

/// <summary>Delivery log. Scheduled-only queries are ordered soonest first, everything else newest first.
/// search matches recipient, subject, client name and booking ref.</summary>
public sealed record ListRemindersQuery(
    IReadOnlyList<ReminderStatus>? Status,
    ReminderChannel? Channel,
    ReminderKind? Kind,
    Guid? BookingId,
    string? Search,
    int Page = 1,
    int PageSize = 50) : IRequest<PagedResult<ReminderLogItemDto>>;

/// <summary>Counts for the reminders page header (last 7 days, and what is queued).</summary>
public sealed record ReminderSummaryDto(int Scheduled, int SentLast7Days, int FailedLast7Days, int WhatsAppLast7Days, EmailDeliveryInfo Delivery);
public sealed record GetReminderSummaryQuery : IRequest<ReminderSummaryDto>;

/// <summary>Puts a failed message back in the queue.</summary>
public sealed record RetryReminderCommand(Guid Id) : IRequest<ReminderLogItemDto>;

// ---------- Per booking ----------

/// <summary>Emails the client a reminder now (409 no_email / not_remindable).</summary>
public sealed record SendEmailReminderCommand(Guid BookingId) : IRequest<ReminderLogItemDto>;

/// <summary>Text of a wa.me reminder the owner just opened, for the delivery log.</summary>
public sealed record WhatsAppReminderRequest(string Text);
public sealed record LogWhatsAppReminderCommand(Guid BookingId, string Text) : IRequest<ReminderLogItemDto>;

// ---------- Job ----------

public sealed record DispatchResult(int Planned, int Sent, int Failed, int Skipped);

/// <summary>Plans due notifications across all businesses and sends what is due. Runs every minute.</summary>
public sealed record DispatchNotificationsCommand : IRequest<DispatchResult>;
