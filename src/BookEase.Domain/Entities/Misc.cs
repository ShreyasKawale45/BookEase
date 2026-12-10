using BookEase.Domain.Common;
using BookEase.Domain.Enums;

namespace BookEase.Domain.Entities;

/// <summary>
/// Notification outbox and delivery log: one row per message (email or WhatsApp), each sent at most once
/// per <see cref="DedupeKey"/>. Booking-less rows (the owner's daily summary) have no BookingId.
/// </summary>
public class Reminder : TenantEntity
{
    public Guid? BookingId { get; set; }
    public ReminderKind Kind { get; set; } = ReminderKind.Reminder;
    public ReminderChannel Channel { get; set; }
    /// <summary>When to send; pushed back after a failed attempt.</summary>
    public DateTimeOffset SendAt { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public ReminderStatus Status { get; set; } = ReminderStatus.Scheduled;
    /// <summary>The message as sent (plain text). Filled when the row is sent.</summary>
    public string? Template { get; set; }
    /// <summary>Email address or phone number.</summary>
    public string Recipient { get; set; } = default!;
    public string? Subject { get; set; }
    /// <summary>The booking start this message refers to; a moved booking makes older rows stale.</summary>
    public DateTimeOffset? BookingStartAt { get; set; }
    public byte Attempts { get; set; }
    public string? LastError { get; set; }
    /// <summary>Unique per business, e.g. "reminder:{booking}:{start}:24h". Makes planning idempotent.</summary>
    public string DedupeKey { get; set; } = default!;
    public Booking? Booking { get; set; }
}

/// <summary>A bundle of sessions sold up front, e.g. "10-lesson pack" (physio, driving, tutor).</summary>
public class Package : TenantEntity
{
    public string Name { get; set; } = default!;
    /// <summary>The service a session can be used for; null = any service.</summary>
    public Guid? ServiceId { get; set; }
    public int Sessions { get; set; }
    public decimal Price { get; set; }
    public int ValidityDays { get; set; }
    /// <summary>Inactive packages can't be sold; ones already sold keep working.</summary>
    public bool Active { get; set; } = true;
    public Service? Service { get; set; }
}

public class ClientPackage : TenantEntity
{
    public Guid ClientId { get; set; }
    public Guid PackageId { get; set; }
    /// <summary>Sessions bought (copied from the package at sale time).</summary>
    public int SessionsTotal { get; set; }
    public int SessionsLeft { get; set; }
    /// <summary>Price the client paid (copied at sale time).</summary>
    public decimal PricePaid { get; set; }
    public DateTimeOffset? ExpiresAt { get; set; }
    public Client Client { get; set; } = default!;
    public Package Package { get; set; } = default!;
}

public class Review : TenantEntity
{
    public Guid BookingId { get; set; }
    public byte Rating { get; set; }
    public string? Comment { get; set; }
    /// <summary>Shown on the public page. Owners can hide abusive reviews.</summary>
    public bool IsPublished { get; set; } = true;
    public Booking Booking { get; set; } = default!;
}

/// <summary>Audit trail for refunds and status changes. bigint identity (high volume).</summary>
public class AuditLog : ITenantEntity
{
    public long Id { get; set; }
    public Guid BusinessId { get; set; }
    public Guid? UserId { get; set; }
    public string EntityType { get; set; } = default!;
    public string EntityId { get; set; } = default!;
    public string Action { get; set; } = default!;
    /// <summary>JSON payload describing the change.</summary>
    public string? Data { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
