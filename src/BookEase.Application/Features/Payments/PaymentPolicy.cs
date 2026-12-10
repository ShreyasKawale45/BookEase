using System.Globalization;
using BookEase.Application.Common.Models;
using BookEase.Application.Common.Interfaces;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace BookEase.Application.Features.Payments;

public sealed class PaymentOptions
{
    public const string Section = "Payments";
    /// <summary>Public base URL of this API (what Razorpay calls), e.g. https://xxxx.ngrok-free.app. Shown on the settings page.</summary>
    public string PublicApiBaseUrl { get; set; } = "http://localhost:5080";
    public string RazorpayApiBaseUrl { get; set; } = "https://api.razorpay.com/v1/";
}

/// <summary>Reads a business's payment settings and works out what customers may use.</summary>
public sealed class PaymentPolicy(IAppDbContext db, ISecretProtector protector)
{
    /// <summary>The tenant's settings row (tracked), or unsaved defaults when none exists.</summary>
    public async Task<PaymentSettings> SettingsAsync(Guid businessId, CancellationToken ct) =>
        await db.PaymentSettings.FirstOrDefaultAsync(s => s.BusinessId == businessId, ct)
        ?? new PaymentSettings { BusinessId = businessId, AcceptCod = true, EnabledMethods = "[\"cash\"]" };

    /// <summary>Usable Razorpay keys, or null when not configured (or the secret can no longer be decrypted).</summary>
    public RazorpayCredentials? Razorpay(PaymentSettings s)
    {
        if (string.IsNullOrWhiteSpace(s.RazorpayKeyId)) return null;
        var secret = protector.Unprotect(s.RazorpayKeySecretEncrypted);
        return string.IsNullOrEmpty(secret) ? null : new RazorpayCredentials(s.RazorpayKeyId, secret);
    }

    public string? WebhookSecret(PaymentSettings s) => protector.Unprotect(s.RazorpayWebhookSecretEncrypted);

    public PublicPaymentOptionsDto Options(PaymentSettings s, BookingSettingsModel booking)
    {
        var enabled = PaymentMethods.Parse(s.EnabledMethods);
        var razorpay = Razorpay(s) is not null;
        var manualUpi = !string.IsNullOrWhiteSpace(s.UpiId) && enabled.Contains(PaymentMethod.Upi);
        var online = PaymentMethods.Online
            .Where(m => enabled.Contains(m) && (razorpay || (m == PaymentMethod.Upi && manualUpi)))
            .ToList();
        return new PublicPaymentOptionsDto(s.AcceptCod, s.RequireDeposit, online, razorpay, manualUpi && !razorpay, booking.PaymentHoldMinutes);
    }

    /// <summary>Which provider takes an online payment by this method: Razorpay when connected, else the manual UPI ID.</summary>
    public PaymentProviderType ProviderFor(PaymentSettings s, PaymentMethod method) =>
        Razorpay(s) is not null ? PaymentProviderType.Razorpay
        : method == PaymentMethod.Upi ? PaymentProviderType.UpiManual
        : throw new InvalidOperationException("No provider for " + method);

    /// <summary>upi://pay deep link (NPCI linking spec). Amount always has two decimals.</summary>
    public static string UpiUri(string upiId, string payeeName, decimal amount, string currency, string note) =>
        "upi://pay?pa=" + Uri.EscapeDataString(upiId) +
        "&pn=" + Uri.EscapeDataString(payeeName) +
        "&am=" + amount.ToString("0.00", CultureInfo.InvariantCulture) +
        "&cu=" + Uri.EscapeDataString(currency) +
        "&tn=" + Uri.EscapeDataString(note);

    public static string? RazorpayMode(string? keyId) =>
        keyId is null ? null
        : keyId.StartsWith("rzp_test_", StringComparison.Ordinal) ? "test"
        : keyId.StartsWith("rzp_live_", StringComparison.Ordinal) ? "live"
        : null;
}

/// <summary>Builds the customer's view of a booking, including payments and what to pay next.</summary>
public sealed class PublicBookingView(IAppDbContext db, PaymentPolicy policy, TimeProvider clock)
{
    public async Task<Public.PublicBookingDto> BuildAsync(Business business, Guid bookingId, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var b = await db.Bookings.AsNoTracking().Where(x => x.Id == bookingId)
            .Select(x => new
            {
                x.Id, x.Ref, x.Status, x.StartAt, x.EndAt, x.ServiceId, ServiceName = x.Service.Name, x.Service.DurationMin,
                x.StaffId, StaffName = x.Staff.Name, ClientName = x.Client.Name, ClientPhone = x.Client.Phone, ClientEmail = x.Client.Email,
                x.TotalAmount, x.PaidAmount, x.PaymentStatus, x.DepositAmount, x.HoldExpiresAt
            }).FirstAsync(ct);
        var payments = await db.Payments.AsNoTracking().Where(p => p.BookingId == bookingId).OrderBy(p => p.CreatedAt).ToListAsync(ct);
        var review = await db.Reviews.AsNoTracking().Where(r => r.BookingId == bookingId)
            .Select(r => new Public.PublicBookingReviewDto(r.Rating, r.Comment, r.CreatedAt)).FirstOrDefaultAsync(ct);

        var settings = BookingSettingsModel.Parse(business.BookingSettings);
        var deadline = b.StartAt.AddHours(-settings.FreeCancellationHours);
        var active = Public.PublicMapping.IsChangeable(b.Status);
        var changeable = active && now < deadline;
        var due = Math.Max(0, b.TotalAmount - b.PaidAmount);

        var paySettings = await policy.SettingsAsync(business.Id, ct);
        var options = policy.Options(paySettings, settings);

        PaymentInstructionsDto? pending = null;
        var open = payments.LastOrDefault(p => p.Status is PaymentStatus.Created or PaymentStatus.Pending
                                              && p.Provider is PaymentProviderType.Razorpay or PaymentProviderType.UpiManual);
        if (open is not null && active)
        {
            RazorpayCheckoutDto? rzp = null;
            UpiInstructionsDto? upi = null;
            if (open.Provider == PaymentProviderType.Razorpay && open.ProviderOrderId is not null && paySettings.RazorpayKeyId is not null
                && (b.Status != BookingStatus.PendingPayment || b.HoldExpiresAt is null || b.HoldExpiresAt > now))
            {
                rzp = new RazorpayCheckoutDto(paySettings.RazorpayKeyId, open.ProviderOrderId, Money.ToSubunits(open.Amount), open.Currency,
                    business.Name, $"{b.ServiceName} · {b.Ref}", PaymentMethods.Key(open.Method), b.ClientName, b.ClientPhone, b.ClientEmail);
            }
            else if (open.Provider == PaymentProviderType.UpiManual && !string.IsNullOrWhiteSpace(paySettings.UpiId))
            {
                upi = new UpiInstructionsDto(paySettings.UpiId, business.Name,
                    PaymentPolicy.UpiUri(paySettings.UpiId, business.Name, open.Amount, open.Currency, b.Ref),
                    b.Ref, PaymentRaw.Reference(open.PaymentRaw));
            }
            if (rzp is not null || upi is not null)
                pending = new PaymentInstructionsDto(open.Id, open.Provider, open.Method, open.Amount, open.Currency,
                    b.Status == BookingStatus.PendingPayment ? b.HoldExpiresAt : null, rzp, upi);
        }

        return new Public.PublicBookingDto(
            b.Ref, b.Status, b.StartAt, b.EndAt,
            new Public.PublicBookingBusinessDto(business.Slug, business.Name, business.Trade, business.Phone, business.WhatsApp,
                business.Address, business.City, business.TimeZoneId, business.Currency, business.ThemeOverrides),
            b.ServiceId, b.ServiceName, b.DurationMin, b.StaffId, b.StaffName, b.ClientName,
            b.TotalAmount, b.PaidAmount, b.PaymentStatus,
            CanCancel: changeable, CanReschedule: changeable && b.Status != BookingStatus.PendingPayment,
            ChangeDeadline: active ? deadline : null,
            DepositAmount: b.DepositAmount, BalanceDue: due,
            HoldExpiresAt: b.Status == BookingStatus.PendingPayment ? b.HoldExpiresAt : null,
            // Hide gateway orders the customer never paid (opened or abandoned checkouts).
            Payments: payments.Where(p => p.Provider != PaymentProviderType.Razorpay
                                          || !(p.Status == PaymentStatus.Created || (p.Status == PaymentStatus.Failed && p.ProviderPaymentId == null)))
                .Select(p => new PublicPaymentDto(p.Id, p.Provider, p.Method, p.Amount, p.RefundedAmount, p.Status, p.CreatedAt, p.PaidAt))
                .ToList(),
            PendingPayment: pending,
            CanPayOnline: active && due > 0 && options.OnlineMethods.Count > 0,
            CanReview: b.Status == BookingStatus.Completed && review is null,
            Review: review);
    }
}
