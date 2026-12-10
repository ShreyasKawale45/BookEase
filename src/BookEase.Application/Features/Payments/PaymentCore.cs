using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Availability;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace BookEase.Application.Features.Payments;

// ---------- Ports (implemented in Infrastructure) ----------

/// <summary>Payment adapter (STACK §6). Adapters only talk to the outside world; <see cref="PaymentLedger"/> owns state changes.</summary>
public interface IPaymentProvider
{
    PaymentProviderType Type { get; }
    /// <summary>"cash" | "upi_manual" | "razorpay" | "stripe"</summary>
    string Id { get; }
    /// <summary>Creates the (unsaved) Payment row, e.g. a Razorpay order for gateway payments.</summary>
    Task<Payment> CreateAsync(CreatePaymentRequest request, CancellationToken ct);
    Task<VerifyPaymentResult> VerifyAsync(VerifyPaymentRequest request, CancellationToken ct);
    Task<WebhookOutcome> HandleWebhookAsync(string body, IReadOnlyDictionary<string, string> headers, CancellationToken ct);
    /// <summary>Returns money to the customer (gateway refund) or, for offline providers, just acknowledges it.</summary>
    Task<RefundResult> RefundAsync(Payment payment, decimal amount, string? reason, CancellationToken ct);
}

public sealed record CreatePaymentRequest(
    Business Business, PaymentSettings Settings, Booking Booking, Client Client, string ServiceName, decimal Amount, PaymentMethod Method);

public sealed record VerifyPaymentRequest(Payment Payment, string ProviderPaymentId, string Signature);

/// <summary>Ok = authentic. Captured = money taken (else still authorised/pending).</summary>
public sealed record VerifyPaymentResult(bool Ok, bool Captured, long? AmountSubunits, string? Method, string? Raw);

public sealed record RefundResult(string? ProviderRefundId, string? Raw);

public interface IPaymentProviderRegistry
{
    IPaymentProvider Get(PaymentProviderType type);
}

/// <summary>Encrypts payment secrets at rest (ASP.NET Data Protection).</summary>
public interface ISecretProtector
{
    string Protect(string plain);
    /// <summary>Null when empty or unreadable (e.g. keys rotated away).</summary>
    string? Unprotect(string? protectedValue);
}

public sealed record RazorpayCredentials(string KeyId, string KeySecret);
public sealed record RazorpayOrder(string Id, long Amount, string Currency, string Status, string Raw);
public sealed record RazorpayPaymentInfo(string Id, string? OrderId, long Amount, string Currency, string Status, string? Method, string Raw);
public sealed record RazorpayRefundInfo(string Id, long Amount, string Status, string Raw);

/// <summary>Thin Razorpay REST client (Orders, Payments, Refunds). Throws <see cref="PaymentGatewayException"/>.</summary>
public interface IRazorpayGateway
{
    Task<RazorpayOrder> CreateOrderAsync(RazorpayCredentials c, long amount, string currency, string receipt,
        IReadOnlyDictionary<string, string> notes, CancellationToken ct);
    Task<RazorpayPaymentInfo> FetchPaymentAsync(RazorpayCredentials c, string paymentId, CancellationToken ct);
    /// <summary>Captures an authorised payment (only needed when auto-capture is off in the Razorpay dashboard).</summary>
    Task<RazorpayPaymentInfo> CaptureAsync(RazorpayCredentials c, string paymentId, long amount, string currency, CancellationToken ct);
    Task<RazorpayRefundInfo> RefundAsync(RazorpayCredentials c, string paymentId, long amount, IReadOnlyDictionary<string, string> notes, CancellationToken ct);
    Task<bool> CheckCredentialsAsync(RazorpayCredentials c, CancellationToken ct);
}

/// <summary>The payment provider failed or is unreachable (502 with code <c>gateway_error</c>).</summary>
public sealed class PaymentGatewayException(string message) : Exception(message);

// ---------- Helpers ----------

public static class RazorpaySignature
{
    /// <summary>Checkout callback: HMAC-SHA256(order_id + "|" + payment_id, key_secret), hex.</summary>
    public static bool CheckoutValid(string orderId, string paymentId, string signature, string keySecret) =>
        Matches($"{orderId}|{paymentId}", signature, keySecret);

    /// <summary>Webhook: HMAC-SHA256(raw body, webhook_secret), hex, in the X-Razorpay-Signature header.</summary>
    public static bool WebhookValid(string rawBody, string signature, string webhookSecret) => Matches(rawBody, signature, webhookSecret);

    public static string Compute(string payload, string secret) =>
        Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(payload))).ToLowerInvariant();

    private static bool Matches(string payload, string signature, string secret)
    {
        if (string.IsNullOrEmpty(signature) || string.IsNullOrEmpty(secret)) return false;
        var expected = Encoding.ASCII.GetBytes(Compute(payload, secret));
        var actual = Encoding.ASCII.GetBytes(signature.Trim().ToLowerInvariant());
        return CryptographicOperations.FixedTimeEquals(expected, actual);
    }
}

public static class Money
{
    /// <summary>Amount in the currency's smallest unit (paise for INR). All supported currencies use 2 decimals.</summary>
    public static long ToSubunits(decimal amount) => (long)Math.Round(amount * 100m, MidpointRounding.AwayFromZero);
    public static decimal FromSubunits(long subunits) => subunits / 100m;

    public static decimal Deposit(Service s) => Deposit(s.Price, s.DepositType, s.DepositValue);

    /// <summary>Deposit in currency: fixed (capped at the price) or a percentage of the price, rounded to 2 decimals.</summary>
    public static decimal Deposit(decimal price, DepositType type, decimal value) => type switch
    {
        DepositType.Fixed => Math.Max(0, Math.Min(value, price)),
        DepositType.Percent => Math.Round(price * Math.Clamp(value, 0, 100) / 100m, 2, MidpointRounding.AwayFromZero),
        _ => 0m
    };
}

/// <summary>Methods JSON (["cash","upi",...]) ⇄ enum.</summary>
public static class PaymentMethods
{
    public static readonly PaymentMethod[] Online = [PaymentMethod.Upi, PaymentMethod.Card, PaymentMethod.Netbanking, PaymentMethod.Wallet];

    public static string Key(PaymentMethod m) => JsonNamingPolicy.CamelCase.ConvertName(m.ToString());

    public static IReadOnlyList<PaymentMethod> Parse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try
        {
            return (JsonSerializer.Deserialize<List<string>>(json) ?? [])
                .Select(k => Enum.TryParse<PaymentMethod>(k, true, out var m) ? m : (PaymentMethod?)null)
                .Where(m => m is not null).Select(m => m!.Value).Distinct().ToList();
        }
        catch (JsonException) { return []; }
    }

    public static string ToJson(IEnumerable<PaymentMethod> methods) => JsonSerializer.Serialize(methods.Distinct().Select(Key));
}

/// <summary>Payments.PaymentRaw is a JSON array of {at, source, data} entries — an append-only audit of provider payloads.</summary>
public static class PaymentRaw
{
    public static string Append(string? raw, string source, object? data, DateTimeOffset at)
    {
        JsonArray arr;
        try { arr = (string.IsNullOrWhiteSpace(raw) ? null : JsonNode.Parse(raw) as JsonArray) ?? []; }
        catch (JsonException) { arr = []; }
        JsonNode? node = data switch
        {
            null => null,
            string s => TryParse(s) ?? JsonValue.Create(s),
            _ => JsonSerializer.SerializeToNode(data, BookingSettingsModel.Json)
        };
        arr.Add(new JsonObject { ["at"] = at.ToString("O", CultureInfo.InvariantCulture), ["source"] = source, ["data"] = node });
        return arr.ToJsonString();
    }

    /// <summary>Latest customer/owner reference (UPI UTR, receipt no.) recorded under data.reference.</summary>
    public static string? Reference(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        try
        {
            if (JsonNode.Parse(raw) is not JsonArray arr) return null;
            for (var i = arr.Count - 1; i >= 0; i--)
                if (arr[i]?["data"] is JsonObject d && d["reference"] is JsonValue v && v.TryGetValue<string>(out var r) && r.Length > 0)
                    return r;
        }
        catch (JsonException) { }
        return null;
    }

    public static bool Contains(string? raw, string token) => raw is not null && raw.Contains(token, StringComparison.Ordinal);

    private static JsonNode? TryParse(string s)
    {
        try { return JsonNode.Parse(s); } catch (JsonException) { return null; }
    }
}

// ---------- Ledger: all payment state changes go through here ----------

public sealed class PaymentLedger(
    IAppDbContext db, AvailabilityService availability, IPaymentProviderRegistry providers, IBookingTransaction transaction, ICurrentUser user,
    TimeProvider clock, ILogger<PaymentLedger> logger)
{
    /// <summary>Marks the payment succeeded (idempotent) and settles the booking: a pending-payment booking is confirmed.
    /// A gateway payment that lands after its hold lapsed re-checks the slot under the booking lock: kept if still free,
    /// otherwise the booking is cancelled and the money refunded. Money for a booking cancelled meanwhile is refunded.</summary>
    public async Task SucceedAsync(Payment p, string? providerPaymentId, string? method, string source, object? raw, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        if (p.Status is PaymentStatus.Succeeded or PaymentStatus.Refunded)
        {
            p.PaymentRaw = PaymentRaw.Append(p.PaymentRaw, source + ":duplicate", raw, now);
            await db.SaveChangesAsync(ct);
            return;
        }

        var state = await db.Bookings.AsNoTracking().Where(b => b.Id == p.BookingId)
            .Select(b => new { b.Status, b.HoldExpiresAt, b.StaffId, b.StartAt, b.BusinessId }).FirstAsync(ct);
        var business = await db.Businesses.AsNoTracking().FirstAsync(b => b.Id == state.BusinessId, ct);
        var confirmed = BookingSettingsModel.Parse(business.BookingSettings).AutoConfirm ? BookingStatus.Confirmed : BookingStatus.Pending;
        var gateway = p.Provider is PaymentProviderType.Razorpay or PaymentProviderType.Stripe;
        var holdLapsed = state.Status == BookingStatus.PendingPayment && state.HoldExpiresAt <= now;
        var released = state.Status == BookingStatus.Cancelled && WasReleasedHold(p);
        var paymentId = p.Id;
        bool refund;

        if (gateway && (holdLapsed || released))
        {
            // The slot may have been given away meanwhile: re-check under the same lock new bookings take.
            var day = AvailabilityService.LocalDate(state.StartAt, AvailabilityService.TimeZoneOf(business));
            refund = await transaction.ExecuteAsync([new StaffDayLock(state.StaffId, day)], async token =>
            {
                var payment = db.Payments.Local.FirstOrDefault(x => x.Id == paymentId) ?? await db.Payments.FirstAsync(x => x.Id == paymentId, token);
                var booking = await db.Bookings.Include(b => b.Service).FirstAsync(b => b.Id == payment.BookingId, token);
                var free = true;
                try
                {
                    await availability.EnsureFreeAsync(business, booking.StaffId, booking.StartAt, booking.EndAt, booking.Service.BufferMin,
                        booking.Id, true, token);
                }
                catch (ConflictException)
                {
                    free = false;
                }

                MarkSucceeded(payment, providerPaymentId, method, source, raw, now);
                Audit(booking, "payment_succeeded", new { paymentId, payment.Amount, provider = payment.Provider, source }, now);
                booking.Status = free ? confirmed : BookingStatus.Cancelled;
                booking.HoldExpiresAt = null;
                Audit(booking, free ? "confirmed_after_late_payment" : "slot_lost_before_payment", new { paymentId }, now);
                await RecalculateAsync(booking, token);
                await db.SaveChangesAsync(token);
                return !free;
            }, ct);
        }
        else
        {
            var booking = await db.Bookings.FirstAsync(b => b.Id == p.BookingId, ct);
            MarkSucceeded(p, providerPaymentId, method, source, raw, now);
            Audit(booking, "payment_succeeded", new { paymentId, p.Amount, provider = p.Provider, source }, now);
            if (booking.Status == BookingStatus.PendingPayment)
            {
                booking.Status = confirmed;
                booking.HoldExpiresAt = null;
            }
            // Cancelled by the customer or the business before the money arrived.
            refund = gateway && booking.Status == BookingStatus.Cancelled;
            await RecalculateAsync(booking, ct);
            await db.SaveChangesAsync(ct);
        }

        if (refund)
        {
            var payment = db.Payments.Local.FirstOrDefault(x => x.Id == paymentId) ?? p;
            logger.LogWarning("Payment {PaymentId} arrived for a booking that is cancelled or lost its slot; refunding", paymentId);
            await RefundAsync(payment, payment.Amount - payment.RefundedAmount, "Booking was cancelled before the payment completed", "late_payment", ct);
        }
    }

    private static void MarkSucceeded(Payment p, string? providerPaymentId, string? method, string source, object? raw, DateTimeOffset now)
    {
        p.Status = PaymentStatus.Succeeded;
        p.PaidAt = now;
        p.ProviderPaymentId = providerPaymentId ?? p.ProviderPaymentId;
        if (method is not null && Enum.TryParse<PaymentMethod>(method, true, out var m)) p.Method = m;
        p.PaymentRaw = PaymentRaw.Append(p.PaymentRaw, source, raw, now);
    }

    private static bool WasReleasedHold(Payment p) => PaymentRaw.Contains(p.PaymentRaw, "\"hold_expired\"");

    /// <summary>Customer cancelled inside the free window: refund Razorpay payments per policy (optionally keeping the deposit).
    /// Gateway failures are logged and audited, never undo the cancellation; the owner can refund from the dashboard.</summary>
    public async Task RefundOnClientCancelAsync(Business business, Booking booking, CancellationToken ct)
    {
        var settings = BookingSettingsModel.Parse(business.BookingSettings);
        if (!settings.AutoRefundOnCancel) return;
        var online = await db.Payments
            .Where(x => x.BookingId == booking.Id && x.Provider == PaymentProviderType.Razorpay && x.Status == PaymentStatus.Succeeded)
            .OrderByDescending(x => x.PaidAt).ToListAsync(ct);
        var keep = settings.KeepDepositOnCancel ? Math.Min(booking.DepositAmount, booking.PaidAmount) : 0m;
        var toRefund = online.Sum(x => x.Amount - x.RefundedAmount) - keep;
        foreach (var payment in online)
        {
            if (toRefund <= 0) break;
            var amount = Math.Min(payment.Amount - payment.RefundedAmount, toRefund);
            try
            {
                await RefundAsync(payment, amount, "Cancelled by customer", "auto_cancel", ct);
                toRefund -= amount;
            }
            catch (PaymentGatewayException ex)
            {
                logger.LogError(ex, "Automatic refund of payment {PaymentId} for {Ref} failed", payment.Id, booking.Ref);
                Audit(booking, "auto_refund_failed", new { paymentId = payment.Id, amount, error = ex.Message }, clock.GetUtcNow());
                await db.SaveChangesAsync(ct);
            }
        }
    }

    public async Task FailAsync(Payment p, string source, object? raw, CancellationToken ct)
    {
        if (p.Status is not (PaymentStatus.Created or PaymentStatus.Pending)) return;
        p.Status = PaymentStatus.Failed;
        p.PaymentRaw = PaymentRaw.Append(p.PaymentRaw, source, raw, clock.GetUtcNow());
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Refunds through the payment's provider and records it. Amount must not exceed what is left.</summary>
    public async Task RefundAsync(Payment p, decimal amount, string? reason, string source, CancellationToken ct)
    {
        if (p.Status is not (PaymentStatus.Succeeded or PaymentStatus.Refunded))
            throw new ConflictException("Only successful payments can be refunded.", "not_refundable");
        var left = p.Amount - p.RefundedAmount;
        if (amount <= 0 || amount > left)
            throw new RequestValidationException(new Dictionary<string, string[]> { ["Amount"] = [$"Enter an amount between 0.01 and {left:0.##}."] });

        var result = await providers.Get(p.Provider).RefundAsync(p, amount, reason, ct);
        await RecordRefundAsync(p, amount, result.ProviderRefundId, reason, source, result.Raw, ct);
    }

    /// <summary>Records a refund that already happened (our API call, or a refund webhook). Idempotent per provider refund id.</summary>
    public async Task RecordRefundAsync(Payment p, decimal amount, string? providerRefundId, string? reason, string source, object? raw, CancellationToken ct)
    {
        if (providerRefundId is not null && PaymentRaw.Contains(p.PaymentRaw, $"\"refundId\":\"{providerRefundId}\"")) return;
        var now = clock.GetUtcNow();
        amount = Math.Min(amount, p.Amount - p.RefundedAmount);
        if (amount <= 0) return;
        p.RefundedAmount += amount;
        if (p.RefundedAmount >= p.Amount) p.Status = PaymentStatus.Refunded;
        p.PaymentRaw = PaymentRaw.Append(p.PaymentRaw, source, new { refundId = providerRefundId, amount, reason, provider = raw }, now);

        var booking = await db.Bookings.FirstAsync(b => b.Id == p.BookingId, ct);
        Audit(booking, "payment_refunded", new { paymentId = p.Id, amount, reason, source }, now);
        await RecalculateAsync(booking, ct);
        await db.SaveChangesAsync(ct);
    }

    /// <summary>PaidAmount = Σ(succeeded − refunded); PaymentStatus summarises it against the total.</summary>
    public async Task RecalculateAsync(Booking booking, CancellationToken ct)
    {
        if (booking.ClientPackageId is not null)
        {
            // Paid with a package session: the package sale was the payment.
            booking.PaidAmount = booking.TotalAmount;
            booking.PaymentStatus = PaymentStatusSummary.Paid;
            return;
        }
        var tracked = db.Payments.Local.Where(x => x.BookingId == booking.Id).ToList();
        var stored = await db.Payments.AsNoTracking().Where(x => x.BookingId == booking.Id).ToListAsync(ct);
        var all = stored.Where(s => tracked.All(t => t.Id != s.Id)).Concat(tracked).ToList();
        var settled = all.Where(x => x.Status is PaymentStatus.Succeeded or PaymentStatus.Refunded).ToList();
        var paid = settled.Sum(x => x.Amount - x.RefundedAmount);
        var refunded = settled.Sum(x => x.RefundedAmount);
        booking.PaidAmount = Math.Max(0, paid);
        booking.PaymentStatus = paid <= 0
            ? (refunded > 0 ? PaymentStatusSummary.Refunded : PaymentStatusSummary.Unpaid)
            : paid >= booking.TotalAmount ? PaymentStatusSummary.Paid : PaymentStatusSummary.Partial;
    }

    public void Audit(Booking booking, string action, object data, DateTimeOffset now) =>
        db.AuditLogs.Add(new AuditLog
        {
            BusinessId = booking.BusinessId, UserId = user.UserId, EntityType = nameof(Booking), EntityId = booking.Id.ToString(),
            Action = action, Data = JsonSerializer.Serialize(data, BookingSettingsModel.Json), CreatedAt = now
        });
}
