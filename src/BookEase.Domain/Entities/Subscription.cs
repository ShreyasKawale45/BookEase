using BookEase.Domain.Common;
using BookEase.Domain.Enums;

namespace BookEase.Domain.Entities;

/// <summary>A business's BookEase Pro subscription (Razorpay Subscriptions on the platform account).
/// <see cref="Business.Plan"/> stays the source of truth for features; this row tracks billing.</summary>
public class Subscription : TenantEntity
{
    public string Provider { get; set; } = "razorpay";
    public string ProviderSubscriptionId { get; set; } = default!;
    public BillingInterval Interval { get; set; }
    public SubscriptionStatus Status { get; set; } = SubscriptionStatus.Created;
    public decimal Amount { get; set; }
    public string Currency { get; set; } = "INR";
    /// <summary>End of the paid period; Pro stays on until then even after cancelling.</summary>
    public DateTimeOffset? CurrentPeriodEnd { get; set; }
    public bool CancelAtPeriodEnd { get; set; }
    public DateTimeOffset? CancelledAt { get; set; }
    public byte[] RowVersion { get; set; } = default!;
}
