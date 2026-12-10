using BookEase.Application.Common.Models;
using BookEase.Application.Features.Public;
using BookEase.Domain.Enums;
using MediatR;

namespace BookEase.Application.Features.Payments;

// ---------- Customer-facing ----------

/// <summary>Deposit = pay the booking's deposit now, the rest at the venue. Full = pay everything (or the balance) now.</summary>
public enum PaymentOption : byte { Deposit = 1, Full = 2 }

/// <summary>How the customer wants to pay. Method <c>cash</c> = pay at the venue (Option ignored).</summary>
public sealed record PaymentChoice(PaymentMethod Method, PaymentOption Option);

/// <summary>What the booking page may offer. Cash is allowed for a service when AcceptCod, unless RequireDeposit and the
/// service has a deposit. OnlineMethods only lists methods that can actually be taken (card/netbanking/wallet need Razorpay;
/// UPI works via Razorpay or, without it, the business's UPI ID with owner confirmation).</summary>
public sealed record PublicPaymentOptionsDto(
    bool AcceptCod, bool RequireDeposit, IReadOnlyList<PaymentMethod> OnlineMethods, bool RazorpayEnabled, bool ManualUpi, int HoldMinutes);

public sealed record PublicPaymentDto(
    Guid Id, PaymentProviderType Provider, PaymentMethod Method, decimal Amount, decimal RefundedAmount, PaymentStatus Status,
    DateTimeOffset CreatedAt, DateTimeOffset? PaidAt);

/// <summary>Everything Razorpay Checkout needs (amount in the currency's smallest unit). Never contains secrets.</summary>
public sealed record RazorpayCheckoutDto(
    string KeyId, string OrderId, long AmountSubunits, string Currency, string Name, string Description, string? Method,
    string PrefillName, string PrefillContact, string? PrefillEmail);

/// <summary>Manual UPI: QR/deep link to the business's UPI ID. The owner confirms receipt; the customer may submit the UTR.</summary>
public sealed record UpiInstructionsDto(string UpiId, string PayeeName, string Uri, string Note, string? SubmittedReference);

/// <summary>An unfinished payment the customer can complete now.</summary>
public sealed record PaymentInstructionsDto(
    Guid PaymentId, PaymentProviderType Provider, PaymentMethod Method, decimal Amount, string Currency, DateTimeOffset? ExpiresAt,
    RazorpayCheckoutDto? Razorpay, UpiInstructionsDto? Upi);

/// <summary>Start (or retry) an online payment for a booking: the deposit or the whole balance.</summary>
public sealed record PayBookingRequest(PaymentMethod Method, PaymentOption Option);
public sealed record PayBookingCommand(string Ref, PayBookingRequest Body) : IRequest<PublicBookingDto>;

/// <summary>Razorpay Checkout success callback. Secondary to the webhook: the server re-checks the signature and fetches the
/// payment from Razorpay before confirming.</summary>
public sealed record RazorpayVerifyRequest(string RazorpayOrderId, string RazorpayPaymentId, string RazorpaySignature);
public sealed record VerifyRazorpayPaymentCommand(RazorpayVerifyRequest Body) : IRequest<PublicBookingDto>;

public sealed record UpiReferenceRequest(Guid PaymentId, string Reference);
public sealed record SubmitUpiReferenceCommand(string Ref, UpiReferenceRequest Body) : IRequest<PublicBookingDto>;

/// <summary>Raw provider webhook. Headers are lower-cased names.</summary>
public sealed record ProcessWebhookCommand(string Provider, string Body, IReadOnlyDictionary<string, string> Headers) : IRequest<WebhookOutcome>;
/// <summary>Rejected = bad/missing signature (answered 400 so the provider retries after the secret is fixed).</summary>
public enum WebhookOutcome : byte { Processed = 1, Duplicate = 2, Ignored = 3, Rejected = 4 }

// ---------- Dashboard ----------

/// <summary>A payment for a booking, or a package sale (BookingId/BookingRef/BookingStartAt null, ServiceName = package name).</summary>
public sealed record PaymentListItemDto(
    Guid Id, Guid? BookingId, string? BookingRef, string ClientName, string ServiceName, DateTimeOffset? BookingStartAt,
    PaymentProviderType Provider, PaymentMethod Method, decimal Amount, decimal RefundedAmount, PaymentStatus Status,
    string? ProviderOrderId, string? ProviderPaymentId, string? Reference, DateTimeOffset CreatedAt, DateTimeOffset? PaidAt,
    Guid? ClientPackageId = null, Guid? ClientId = null);

public sealed record ListPaymentsQuery(
    DateTimeOffset? From, DateTimeOffset? To, IReadOnlyList<PaymentStatus>? Status, PaymentProviderType? Provider, PaymentMethod? Method,
    string? Search, int Page = 1, int PageSize = 50) : IRequest<PagedResult<PaymentListItemDto>>;

public sealed record MethodTotalDto(PaymentMethod Method, decimal Amount, int Count);
public sealed record DailyTotalDto(string Date, decimal Cash, decimal Upi, decimal Online, decimal Refunds);
public sealed record BookingDueDto(Guid BookingId, string Ref, string ClientName, string ClientPhone, string ServiceName, DateTimeOffset StartAt,
    BookingStatus Status, decimal Total, decimal Paid, decimal Due);

/// <summary>Range is business-local dates (inclusive). Collected = succeeded payments by PaidAt; Refunded by refund time is not
/// tracked separately, so refunds count against the day the payment was made. ToCollect = bookings that have started (not
/// cancelled/no-show) with a balance; AwaitingConfirmation = manual UPI payments the owner hasn't confirmed yet.</summary>
public sealed record PaymentsSummaryDto(
    string From, string To, string Currency, decimal Collected, decimal Refunded, decimal Net, int PaymentsCount,
    IReadOnlyList<MethodTotalDto> ByMethod, IReadOnlyList<DailyTotalDto> Daily,
    decimal ToCollectAmount, IReadOnlyList<BookingDueDto> ToCollect,
    IReadOnlyList<PaymentListItemDto> AwaitingConfirmation);

public sealed record GetPaymentsSummaryQuery(string? From, string? To) : IRequest<PaymentsSummaryDto>;

public sealed record BookingPaymentsDto(
    Guid BookingId, string Ref, string Currency, decimal Total, decimal Deposit, decimal Paid, decimal Due, PaymentStatusSummary PaymentStatus,
    BookingStatus BookingStatus, IReadOnlyList<PaymentListItemDto> Payments,
    /// <summary>Set when a package session pays for this booking.</summary>
    Guid? ClientPackageId = null, string? PackageName = null);

public sealed record GetBookingPaymentsQuery(Guid BookingId) : IRequest<BookingPaymentsDto>;

/// <summary>Record money received outside the gateway (cash at the venue, UPI to the owner, card machine). Amount defaults to the
/// balance due. With PaymentId, confirms that pending manual-UPI payment instead of creating a new one.</summary>
public sealed record MarkPaidRequest(decimal? Amount, PaymentMethod Method, string? Reference, Guid? PaymentId);
public sealed record MarkPaidCommand(Guid BookingId, MarkPaidRequest Body) : IRequest<BookingPaymentsDto>;

/// <summary>Refund part or all of a succeeded payment. Razorpay payments are refunded through Razorpay; cash/UPI refunds are
/// recorded (the owner hands the money back).</summary>
public sealed record RefundRequest(decimal Amount, string? Reason);
public sealed record RefundPaymentCommand(Guid PaymentId, RefundRequest Body) : IRequest<BookingPaymentsDto>;

// ---------- Settings ----------

public sealed record PaymentSettingsDto(
    bool AcceptCod, bool RequireDeposit, IReadOnlyList<PaymentMethod> OnlineMethods, string? UpiId,
    string? RazorpayKeyId, bool RazorpayKeySecretSet, bool RazorpayWebhookSecretSet, string? RazorpayMode,
    string WebhookUrl, string Currency);

public sealed record GetPaymentSettingsQuery : IRequest<PaymentSettingsDto>;

/// <summary>Secrets: null = keep the stored value, "" = remove it. They are encrypted at rest and never returned.</summary>
public sealed record UpdatePaymentSettingsCommand(
    bool AcceptCod, bool RequireDeposit, IReadOnlyList<PaymentMethod> OnlineMethods, string? UpiId,
    string? RazorpayKeyId, string? RazorpayKeySecret, string? RazorpayWebhookSecret) : IRequest<PaymentSettingsDto>;

public sealed record RazorpayCheckDto(bool Ok, string Message);
public sealed record CheckRazorpayCommand : IRequest<RazorpayCheckDto>;

public sealed record BookingPoliciesDto(
    int LeadTimeMinutes, int MaxAdvanceDays, int SlotStepMinutes, bool AutoConfirm, int FreeCancellationHours,
    bool AutoRefundOnCancel, bool KeepDepositOnCancel, int PaymentHoldMinutes);

public sealed record GetPoliciesQuery : IRequest<BookingPoliciesDto>;
public sealed record UpdatePoliciesCommand(
    int LeadTimeMinutes, int MaxAdvanceDays, int SlotStepMinutes, bool AutoConfirm, int FreeCancellationHours,
    bool AutoRefundOnCancel, bool KeepDepositOnCancel, int PaymentHoldMinutes) : IRequest<BookingPoliciesDto>;

// ---------- Jobs ----------

/// <summary>Cancels online bookings whose payment hold expired and marks their open gateway payments failed.</summary>
public sealed record ReleaseExpiredHoldsCommand : IRequest<int>;
