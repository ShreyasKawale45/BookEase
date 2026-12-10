using BookEase.Domain.Common;
using BookEase.Domain.Enums;

namespace BookEase.Domain.Entities;

public class Booking : TenantEntity
{
    /// <summary>Public, human-friendly reference (e.g. "BE-7K3Q9X"). Globally unique.</summary>
    public string Ref { get; set; } = default!;
    public Guid ClientId { get; set; }
    public Guid ServiceId { get; set; }
    public Guid StaffId { get; set; }
    public DateTimeOffset StartAt { get; set; }
    public DateTimeOffset EndAt { get; set; }
    public BookingStatus Status { get; set; } = BookingStatus.Pending;
    public BookingSource Source { get; set; } = BookingSource.Online;
    /// <summary>Set while Status = PendingPayment; a recurring job cancels expired holds.</summary>
    public DateTimeOffset? HoldExpiresAt { get; set; }
    /// <summary>JSON answers to the trade intake form.</summary>
    public string? Intake { get; set; }
    public string? Notes { get; set; }
    public decimal TotalAmount { get; set; }
    /// <summary>Deposit required for this booking, fixed at booking time from the service's deposit rule.</summary>
    public decimal DepositAmount { get; set; }
    public decimal PaidAmount { get; set; }
    public PaymentStatusSummary PaymentStatus { get; set; } = PaymentStatusSummary.Unpaid;
    /// <summary>Paid with one session of this client package (no payment row; the package sale was the payment).</summary>
    public Guid? ClientPackageId { get; set; }
    public byte[] RowVersion { get; set; } = default!;

    public Client Client { get; set; } = default!;
    public Service Service { get; set; } = default!;
    public Staff Staff { get; set; } = default!;
}
