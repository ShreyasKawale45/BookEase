using BookEase.Domain.Common;
using BookEase.Domain.Enums;

namespace BookEase.Domain.Entities;

public class Payment : TenantEntity
{
    /// <summary>The booking paid for. Null for a package sale (then <see cref="ClientPackageId"/> is set).</summary>
    public Guid? BookingId { get; set; }
    /// <summary>The client package this payment bought (package sales only).</summary>
    public Guid? ClientPackageId { get; set; }
    public PaymentProviderType Provider { get; set; }
    public PaymentMethod Method { get; set; }
    public decimal Amount { get; set; }
    public string Currency { get; set; } = "INR";
    public PaymentStatus Status { get; set; } = PaymentStatus.Created;
    public string? ProviderOrderId { get; set; }
    public string? ProviderPaymentId { get; set; }
    /// <summary>Total refunded so far (partial refunds accumulate). Status becomes Refunded when it reaches Amount.</summary>
    public decimal RefundedAmount { get; set; }
    /// <summary>When the payment succeeded (cash received, UPI confirmed, gateway captured).</summary>
    public DateTimeOffset? PaidAt { get; set; }
    /// <summary>JSON: raw provider payloads, kept for audit.</summary>
    public string? PaymentRaw { get; set; }
    public byte[] RowVersion { get; set; } = default!;
    public Booking? Booking { get; set; }
    public ClientPackage? ClientPackage { get; set; }
}

/// <summary>One row per business (BusinessId is the key).</summary>
public class PaymentSettings : ITenantEntity, IAuditableEntity
{
    public Guid BusinessId { get; set; }
    /// <summary>JSON array of enabled method ids: cash, upi, card, netbanking, wallet.</summary>
    public string EnabledMethods { get; set; } = "[\"cash\"]";
    public string? UpiId { get; set; }
    public string? RazorpayKeyId { get; set; }
    /// <summary>Encrypted with ASP.NET Core Data Protection. Never returned to the browser.</summary>
    public string? RazorpayKeySecretEncrypted { get; set; }
    public string? RazorpayWebhookSecretEncrypted { get; set; }
    public bool AcceptCod { get; set; } = true;
    public bool RequireDeposit { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
}

/// <summary>Provider webhook idempotency log. Not tenant-scoped (arrives before tenant is known).</summary>
public class WebhookEvent
{
    public long Id { get; set; }
    public string Provider { get; set; } = default!;
    public string ExternalEventId { get; set; } = default!;
    public DateTimeOffset ReceivedAt { get; set; }
    public DateTimeOffset? ProcessedAt { get; set; }
}
