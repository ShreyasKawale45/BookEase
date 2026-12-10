using System.Text.Json;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Payments;
using BookEase.Domain.Enums;

namespace BookEase.Application.Features.Public;

// Public (anonymous) booking contract. Only customer-safe fields: no client lists, no secrets, no internal ids
// beyond what the booking flow needs.

public sealed record PublicServiceDto(
    Guid Id, string Name, string? Description, string? Category, int DurationMin, decimal Price,
    DepositType DepositType, decimal DepositValue,
    /// <summary>The deposit in currency (0 when the service has none).</summary>
    decimal DepositAmount,
    string? ImageUrl, IReadOnlyList<Guid> StaffIds);

public sealed record PublicStaffDto(Guid Id, string Name, string? Bio, string? PhotoUrl, string Color);

public sealed record BookingRulesDto(int LeadTimeMinutes, int MaxAdvanceDays, int SlotStepMinutes, int FreeCancellationHours);

public sealed record PublicBusinessDto(
    string Slug, string Name, Trade Trade, string? City, string? Address, string? Phone, string? WhatsApp,
    string? LogoUrl, string? CoverUrl, string TimeZoneId, string Currency,
    /// <summary>JSON object of theme token overrides (e.g. {"primary":"#..."}), or null.</summary>
    string? ThemeOverrides,
    IReadOnlyList<HoursRangeDto> OpeningHours, BookingRulesDto Rules,
    IReadOnlyList<PublicServiceDto> Services, IReadOnlyList<PublicStaffDto> Staff,
    PublicPaymentOptionsDto Payments,
    /// <summary>Published reviews: average, count and a few recent ones with comments.</summary>
    Reviews.ReviewSummaryDto? Reviews = null,
    /// <summary>Free plan: show a small "Powered by BookEase" badge.</summary>
    bool ShowBadge = false);

/// <summary>One bookable start time. <c>Time</c> is local "HH:mm" in the business time zone; <c>StartAt</c> is the exact instant.</summary>
public sealed record SlotDto(string Time, DateTimeOffset StartAt, IReadOnlyList<Guid> StaffIds);

public sealed record AvailabilityDto(string Date, string TimeZoneId, Guid ServiceId, Guid? StaffId, IReadOnlyList<SlotDto> Slots);

public sealed record BookingClientInput(string Name, string Phone, string? Email);

public sealed record CreatePublicBookingRequest(
    Guid ServiceId,
    /// <summary>Null = any available staff member.</summary>
    Guid? StaffId,
    DateTimeOffset StartAt,
    BookingClientInput Client,
    /// <summary>Answers to the trade intake form, keyed by intake field key.</summary>
    Dictionary<string, JsonElement>? Intake,
    string? Notes,
    /// <summary>Honeypot: must be empty. Bots tend to fill every field.</summary>
    string? Website,
    /// <summary>Null = pay at the venue.</summary>
    PaymentChoice? Payment = null);

public sealed record PublicBookingBusinessDto(
    string Slug, string Name, Trade Trade, string? Phone, string? WhatsApp, string? Address, string? City, string TimeZoneId, string Currency,
    string? ThemeOverrides = null);

public sealed record PublicBookingDto(
    string Ref, BookingStatus Status, DateTimeOffset StartAt, DateTimeOffset EndAt,
    PublicBookingBusinessDto Business,
    Guid ServiceId, string ServiceName, int DurationMin,
    Guid StaffId, string StaffName,
    string ClientName, decimal TotalAmount, decimal PaidAmount, PaymentStatusSummary PaymentStatus,
    bool CanCancel, bool CanReschedule, DateTimeOffset? ChangeDeadline,
    /// <summary>Deposit for this booking (0 = none); BalanceDue = total − paid.</summary>
    decimal DepositAmount, decimal BalanceDue,
    /// <summary>While Status = pendingPayment: when the held slot is released if unpaid.</summary>
    DateTimeOffset? HoldExpiresAt,
    IReadOnlyList<PublicPaymentDto> Payments,
    /// <summary>An unfinished payment to complete now (Razorpay checkout or manual UPI), else null.</summary>
    PaymentInstructionsDto? PendingPayment,
    /// <summary>Online payment can be started for the balance (gateway or manual UPI available and something is due).</summary>
    bool CanPayOnline,
    /// <summary>Completed and not reviewed yet.</summary>
    bool CanReview = false,
    /// <summary>The client's own review of this booking, once left.</summary>
    PublicBookingReviewDto? Review = null);

public sealed record PublicBookingReviewDto(int Rating, string? Comment, DateTimeOffset CreatedAt);

public sealed record CancelBookingRequest(string Phone, string? Reason);

public sealed record RescheduleBookingRequest(string Phone, DateTimeOffset StartAt, Guid? StaffId);
