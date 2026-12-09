using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Features.Payments;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace BookEase.Infrastructure.Payments;

public sealed class PaymentProviderRegistry(IServiceProvider services) : IPaymentProviderRegistry
{
    // Resolved on demand so providers may depend on PaymentLedger (which depends on this registry).
    public IPaymentProvider Get(PaymentProviderType type) =>
        services.GetServices<IPaymentProvider>().FirstOrDefault(p => p.Type == type)
        ?? throw new InvalidOperationException($"No payment provider registered for {type}.");
}

internal static class NewPayment
{
    public static Payment For(CreatePaymentRequest r, PaymentProviderType provider, PaymentMethod method) => new()
    {
        Id = Guid.NewGuid(), BusinessId = r.Business.Id, BookingId = r.Booking.Id, Provider = provider, Method = method,
        Amount = r.Amount, Currency = r.Business.Currency, Status = PaymentStatus.Pending
    };
}

/// <summary>Pay at the venue. Payments are created when the owner taps "Mark paid"; refunds are handed back in person.</summary>
public sealed class CashPaymentProvider : IPaymentProvider
{
    public PaymentProviderType Type => PaymentProviderType.Cash;
    public string Id => "cash";
    public Task<Payment> CreateAsync(CreatePaymentRequest request, CancellationToken ct) =>
        Task.FromResult(NewPayment.For(request, Type, request.Method));
    public Task<VerifyPaymentResult> VerifyAsync(VerifyPaymentRequest request, CancellationToken ct) =>
        Task.FromResult(new VerifyPaymentResult(false, false, null, null, null));
    public Task<WebhookOutcome> HandleWebhookAsync(string body, IReadOnlyDictionary<string, string> headers, CancellationToken ct) =>
        Task.FromResult(WebhookOutcome.Ignored);
    public Task<RefundResult> RefundAsync(Payment payment, decimal amount, string? reason, CancellationToken ct) =>
        Task.FromResult(new RefundResult(null, null));
}

/// <summary>UPI straight to the business's UPI ID (QR / upi:// link). No gateway: the owner confirms receipt.</summary>
public sealed class UpiManualPaymentProvider : IPaymentProvider
{
    public PaymentProviderType Type => PaymentProviderType.UpiManual;
    public string Id => "upi_manual";
    public Task<Payment> CreateAsync(CreatePaymentRequest request, CancellationToken ct) =>
        Task.FromResult(NewPayment.For(request, Type, PaymentMethod.Upi));
    public Task<VerifyPaymentResult> VerifyAsync(VerifyPaymentRequest request, CancellationToken ct) =>
        Task.FromResult(new VerifyPaymentResult(false, false, null, null, null));
    public Task<WebhookOutcome> HandleWebhookAsync(string body, IReadOnlyDictionary<string, string> headers, CancellationToken ct) =>
        Task.FromResult(WebhookOutcome.Ignored);
    public Task<RefundResult> RefundAsync(Payment payment, decimal amount, string? reason, CancellationToken ct) =>
        Task.FromResult(new RefundResult(null, null));
}

/// <summary>Stripe adapter placeholder: the interface is ready, no calls are made in this version.</summary>
public sealed class StripePaymentProvider : IPaymentProvider
{
    public PaymentProviderType Type => PaymentProviderType.Stripe;
    public string Id => "stripe";
    public Task<Payment> CreateAsync(CreatePaymentRequest request, CancellationToken ct) =>
        throw new ConflictException("Card payments via Stripe aren't available yet.", "provider_unavailable");
    public Task<VerifyPaymentResult> VerifyAsync(VerifyPaymentRequest request, CancellationToken ct) =>
        Task.FromResult(new VerifyPaymentResult(false, false, null, null, null));
    public Task<WebhookOutcome> HandleWebhookAsync(string body, IReadOnlyDictionary<string, string> headers, CancellationToken ct) =>
        Task.FromResult(WebhookOutcome.Ignored);
    public Task<RefundResult> RefundAsync(Payment payment, decimal amount, string? reason, CancellationToken ct) =>
        throw new PaymentGatewayException("Stripe isn't enabled.");
}

/// <summary>Razorpay Orders + Checkout. The webhook (payment.captured / order.paid) is the source of truth; the checkout
/// callback is a secondary check that re-verifies the signature and fetches the payment server-side.</summary>
public sealed class RazorpayPaymentProvider(
    IRazorpayGateway gateway, PaymentPolicy policy, IAppDbContext db, ITenantScope scope, IServiceProvider services, TimeProvider clock,
    ILogger<RazorpayPaymentProvider> logger) : IPaymentProvider
{
    public PaymentProviderType Type => PaymentProviderType.Razorpay;
    public string Id => "razorpay";

    public async Task<Payment> CreateAsync(CreatePaymentRequest r, CancellationToken ct)
    {
        var credentials = policy.Razorpay(r.Settings) ?? throw new PaymentGatewayException("Online payments aren't set up for this business.");
        var payment = NewPayment.For(r, Type, r.Method);
        payment.Status = PaymentStatus.Created;
        var order = await gateway.CreateOrderAsync(credentials, Money.ToSubunits(r.Amount), r.Business.Currency, r.Booking.Ref,
            new Dictionary<string, string> { ["booking_ref"] = r.Booking.Ref, ["payment_id"] = payment.Id.ToString() }, ct);
        payment.ProviderOrderId = order.Id;
        payment.PaymentRaw = PaymentRaw.Append(null, "order_created", order.Raw, clock.GetUtcNow());
        return payment;
    }

    public async Task<VerifyPaymentResult> VerifyAsync(VerifyPaymentRequest request, CancellationToken ct)
    {
        var p = request.Payment;
        var credentials = policy.Razorpay(await policy.SettingsAsync(p.BusinessId, ct));
        if (credentials is null || p.ProviderOrderId is null
            || !RazorpaySignature.CheckoutValid(p.ProviderOrderId, request.ProviderPaymentId, request.Signature, credentials.KeySecret))
            return new VerifyPaymentResult(false, false, null, null, null);

        RazorpayPaymentInfo info;
        try
        {
            info = await gateway.FetchPaymentAsync(credentials, request.ProviderPaymentId, ct);
            if (info.OrderId != p.ProviderOrderId)
            {
                logger.LogWarning("Razorpay payment {PaymentId} belongs to order {Actual}, not {Expected}", info.Id, info.OrderId, p.ProviderOrderId);
                return new VerifyPaymentResult(false, false, null, null, null);
            }
            if (info.Status == "authorized")
                info = await gateway.CaptureAsync(credentials, info.Id, info.Amount, info.Currency, ct);
        }
        catch (PaymentGatewayException ex)
        {
            // Signature is valid, so the payment is genuine; the webhook will confirm the capture.
            logger.LogWarning(ex, "Could not fetch Razorpay payment {PaymentId}; waiting for the webhook", request.ProviderPaymentId);
            return new VerifyPaymentResult(true, false, null, null, null);
        }

        var captured = info.Status == "captured" && AmountMatches(p, info.Amount);
        return new VerifyPaymentResult(true, captured, info.Amount, info.Method, info.Raw);
    }

    public async Task<WebhookOutcome> HandleWebhookAsync(string body, IReadOnlyDictionary<string, string> headers, CancellationToken ct)
    {
        JsonElement root;
        try { root = JsonDocument.Parse(body).RootElement; }
        catch (JsonException) { return WebhookOutcome.Rejected; }

        var eventName = Str(root, "event") ?? "";
        var paymentEntity = Entity(root, "payment");
        var refundEntity = Entity(root, "refund");
        var orderId = (paymentEntity is { } pe ? Str(pe, "order_id") : null) ?? (Entity(root, "order") is { } oe ? Str(oe, "id") : null);
        var refundPaymentId = refundEntity is { } re ? Str(re, "payment_id") : null;

        // Find our payment first: its business holds the webhook secret needed to verify the signature.
        var payment = orderId is not null
            ? await db.Payments.IgnoreQueryFilters().FirstOrDefaultAsync(p => p.Provider == PaymentProviderType.Razorpay && p.ProviderOrderId == orderId, ct)
            : refundPaymentId is not null
                ? await db.Payments.IgnoreQueryFilters().FirstOrDefaultAsync(p => p.Provider == PaymentProviderType.Razorpay && p.ProviderPaymentId == refundPaymentId, ct)
                : null;
        if (payment is null)
        {
            logger.LogInformation("Razorpay webhook {Event} for unknown order {OrderId}; ignored", eventName, orderId ?? refundPaymentId);
            return WebhookOutcome.Ignored;
        }

        scope.UseBusiness(payment.BusinessId);
        var secret = policy.WebhookSecret(await policy.SettingsAsync(payment.BusinessId, ct));
        if (secret is null || !RazorpaySignature.WebhookValid(body, headers.GetValueOrDefault("x-razorpay-signature") ?? "", secret))
        {
            logger.LogWarning("Razorpay webhook {Event} for payment {PaymentId} failed signature verification", eventName, payment.Id);
            return WebhookOutcome.Rejected;
        }

        // Idempotency: one row per Razorpay event id; a processed event is never applied twice.
        var eventId = headers.GetValueOrDefault("x-razorpay-event-id").NullIfEmpty()
                      ?? "sha256:" + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(body)));
        var now = clock.GetUtcNow();
        var record = await db.WebhookEvents.FirstOrDefaultAsync(e => e.ExternalEventId == eventId, ct);
        if (record?.ProcessedAt is not null) return WebhookOutcome.Duplicate;
        if (record is null)
        {
            record = new WebhookEvent { Provider = Id, ExternalEventId = eventId, ReceivedAt = now };
            db.WebhookEvents.Add(record);
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException) { return WebhookOutcome.Duplicate; } // the same event is being processed right now
        }

        var ledger = services.GetRequiredService<PaymentLedger>();
        var outcome = WebhookOutcome.Processed;
        switch (eventName)
        {
            case "payment.captured" or "order.paid" when paymentEntity is { } entity:
                var amount = entity.TryGetProperty("amount", out var a) ? a.GetInt64() : 0;
                if (!AmountMatches(payment, amount))
                    logger.LogError("Razorpay captured {Amount} for payment {PaymentId}, expected {Expected}", amount, payment.Id, Money.ToSubunits(payment.Amount));
                await ledger.SucceedAsync(payment, Str(entity, "id"), Str(entity, "method"), "webhook:" + eventName, entity.GetRawText(), ct);
                break;
            case "payment.failed" when paymentEntity is { } entity:
                await ledger.FailAsync(payment, "webhook:payment.failed", entity.GetRawText(), ct);
                break;
            case "refund.processed" or "refund.created" when refundEntity is { } entity:
                var refunded = entity.TryGetProperty("amount", out var ra) ? Money.FromSubunits(ra.GetInt64()) : 0;
                await ledger.RecordRefundAsync(payment, refunded, Str(entity, "id"), null, "webhook:" + eventName, entity.GetRawText(), ct);
                break;
            default:
                outcome = WebhookOutcome.Ignored;
                break;
        }

        record.ProcessedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        return outcome;
    }

    public async Task<RefundResult> RefundAsync(Payment payment, decimal amount, string? reason, CancellationToken ct)
    {
        var credentials = policy.Razorpay(await policy.SettingsAsync(payment.BusinessId, ct))
                          ?? throw new PaymentGatewayException("Razorpay isn't connected, so this payment can't be refunded automatically.");
        if (payment.ProviderPaymentId is null) throw new PaymentGatewayException("This payment has no Razorpay payment id to refund.");
        var notes = new Dictionary<string, string> { ["payment_id"] = payment.Id.ToString() };
        if (reason is not null) notes["reason"] = reason.Length > 200 ? reason[..200] : reason;
        var refund = await gateway.RefundAsync(credentials, payment.ProviderPaymentId, Money.ToSubunits(amount), notes, ct);
        return new RefundResult(refund.Id, refund.Raw);
    }

    private static bool AmountMatches(Payment p, long subunits) => subunits == Money.ToSubunits(p.Amount);

    private static JsonElement? Entity(JsonElement root, string name) =>
        root.TryGetProperty("payload", out var payload) && payload.TryGetProperty(name, out var wrapper)
        && wrapper.TryGetProperty("entity", out var entity) ? entity : null;

    private static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}

internal static class StringExtensions
{
    public static string? NullIfEmpty(this string? s) => string.IsNullOrWhiteSpace(s) ? null : s;
}

/// <summary>Hangfire recurring job (every minute): releases unpaid online bookings whose 10-minute hold ran out.</summary>
public sealed class HoldReleaseJob(MediatR.ISender sender)
{
    public Task RunAsync() => sender.Send(new ReleaseExpiredHoldsCommand());
}
