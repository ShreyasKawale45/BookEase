using BookEase.Domain.Common;
using BookEase.Domain.Enums;

namespace BookEase.Domain.Entities;

public class Reminder : TenantEntity
{
    public Guid BookingId { get; set; }
    public ReminderChannel Channel { get; set; }
    public DateTimeOffset SendAt { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public ReminderStatus Status { get; set; } = ReminderStatus.Scheduled;
    public string? Template { get; set; }
    public Booking Booking { get; set; } = default!;
}

public class Package : TenantEntity
{
    public string Name { get; set; } = default!;
    public int Sessions { get; set; }
    public decimal Price { get; set; }
    public int ValidityDays { get; set; }
}

public class ClientPackage : TenantEntity
{
    public Guid ClientId { get; set; }
    public Guid PackageId { get; set; }
    public int SessionsLeft { get; set; }
    public DateTimeOffset? ExpiresAt { get; set; }
    public Client Client { get; set; } = default!;
    public Package Package { get; set; } = default!;
}

public class Review : TenantEntity
{
    public Guid BookingId { get; set; }
    public byte Rating { get; set; }
    public string? Comment { get; set; }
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
