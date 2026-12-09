using System.Text.Json;
using BookEase.Application.Common;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Bookings;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using FluentValidation;
using MediatR;
using Microsoft.Extensions.Options;

namespace BookEase.Application.Features.Payments;

internal static class PaymentSettingsMapping
{
    public static PaymentSettingsDto ToDto(PaymentSettings s, Business business, PaymentOptions options) => new(
        s.AcceptCod, s.RequireDeposit,
        PaymentMethods.Parse(s.EnabledMethods).Where(PaymentMethods.Online.Contains).ToList(),
        s.UpiId, s.RazorpayKeyId,
        RazorpayKeySecretSet: !string.IsNullOrEmpty(s.RazorpayKeySecretEncrypted),
        RazorpayWebhookSecretSet: !string.IsNullOrEmpty(s.RazorpayWebhookSecretEncrypted),
        RazorpayMode: PaymentPolicy.RazorpayMode(s.RazorpayKeyId),
        WebhookUrl: options.PublicApiBaseUrl.TrimEnd('/') + "/api/webhooks/razorpay",
        Currency: business.Currency);
}

public sealed class GetPaymentSettingsHandler(CurrentBusiness current, PaymentPolicy policy, IOptions<PaymentOptions> options)
    : IRequestHandler<GetPaymentSettingsQuery, PaymentSettingsDto>
{
    public async Task<PaymentSettingsDto> Handle(GetPaymentSettingsQuery q, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        return PaymentSettingsMapping.ToDto(await policy.SettingsAsync(business.Id, ct), business, options.Value);
    }
}

public sealed class UpdatePaymentSettingsValidator : AbstractValidator<UpdatePaymentSettingsCommand>
{
    public UpdatePaymentSettingsValidator()
    {
        RuleFor(x => x.OnlineMethods).NotNull();
        RuleForEach(x => x.OnlineMethods).Must(m => PaymentMethods.Online.Contains(m)).WithMessage("Unknown online payment method.");
        RuleFor(x => x.UpiId).Matches(@"^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$")
            .When(x => !string.IsNullOrWhiteSpace(x.UpiId)).WithMessage("Enter a UPI ID like name@bank.");
        RuleFor(x => x.RazorpayKeyId).Matches("^rzp_(test|live)_[A-Za-z0-9]{8,32}$")
            .When(x => !string.IsNullOrWhiteSpace(x.RazorpayKeyId)).WithMessage("A Razorpay Key ID looks like rzp_test_XXXXXXXXXXXXXX.");
        RuleFor(x => x.RazorpayKeySecret).MaximumLength(200);
        RuleFor(x => x.RazorpayWebhookSecret).MaximumLength(200);
    }
}

public sealed class UpdatePaymentSettingsHandler(
    IAppDbContext db, CurrentBusiness current, PaymentPolicy policy, ISecretProtector protector, IOptions<PaymentOptions> options, TimeProvider clock)
    : IRequestHandler<UpdatePaymentSettingsCommand, PaymentSettingsDto>
{
    public async Task<PaymentSettingsDto> Handle(UpdatePaymentSettingsCommand c, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        var s = await policy.SettingsAsync(business.Id, ct);
        var isNew = s.CreatedAt == default;

        var keyIdBefore = s.RazorpayKeyId;
        s.AcceptCod = c.AcceptCod;
        s.RequireDeposit = c.RequireDeposit;
        s.UpiId = c.UpiId.NullIfBlank();
        s.RazorpayKeyId = c.RazorpayKeyId.NullIfBlank();
        if (c.RazorpayKeySecret is not null)
            s.RazorpayKeySecretEncrypted = c.RazorpayKeySecret.Trim().Length == 0 ? null : protector.Protect(c.RazorpayKeySecret.Trim());
        if (c.RazorpayWebhookSecret is not null)
            s.RazorpayWebhookSecretEncrypted = c.RazorpayWebhookSecret.Trim().Length == 0 ? null : protector.Protect(c.RazorpayWebhookSecret.Trim());
        if (s.RazorpayKeyId is null) s.RazorpayKeySecretEncrypted = null; // disconnecting Razorpay drops its secret too

        var online = c.OnlineMethods.Distinct().ToList();
        var razorpay = policy.Razorpay(s) is not null;
        var errors = new Dictionary<string, string[]>();
        if (s.RazorpayKeyId is not null && s.RazorpayKeySecretEncrypted is null)
            errors["RazorpayKeySecret"] = ["Enter the Key Secret that goes with this Key ID."];
        if (!razorpay && online.Any(m => m != PaymentMethod.Upi))
            errors["OnlineMethods"] = ["Cards, netbanking and wallets need your Razorpay keys."];
        else if (!razorpay && online.Contains(PaymentMethod.Upi) && s.UpiId is null)
            errors["OnlineMethods"] = ["Add your UPI ID (or connect Razorpay) to take UPI payments."];
        if (!c.AcceptCod && online.Count == 0)
            errors["AcceptCod"] = ["Turn on at least one way to get paid."];
        if (c.RequireDeposit && online.Count == 0)
            errors["RequireDeposit"] = ["Deposits need at least one online payment method."];
        if (errors.Count > 0) throw new RequestValidationException(errors);

        s.EnabledMethods = PaymentMethods.ToJson((c.AcceptCod ? [PaymentMethod.Cash] : Array.Empty<PaymentMethod>()).Concat(online));
        if (isNew) db.PaymentSettings.Add(s);

        // Audit without secrets: only whether they changed.
        db.AuditLogs.Add(new AuditLog
        {
            BusinessId = business.Id, UserId = current.UserId, EntityType = nameof(PaymentSettings), EntityId = business.Id.ToString(),
            Action = "payment_settings_updated", CreatedAt = clock.GetUtcNow(),
            Data = JsonSerializer.Serialize(new
            {
                c.AcceptCod, c.RequireDeposit, online, upiId = s.UpiId, razorpayKeyId = s.RazorpayKeyId,
                keyIdChanged = keyIdBefore != s.RazorpayKeyId,
                keySecretChanged = c.RazorpayKeySecret is not null, webhookSecretChanged = c.RazorpayWebhookSecret is not null
            }, BookingSettingsModel.Json)
        });
        await db.SaveChangesAsync(ct);
        return PaymentSettingsMapping.ToDto(s, business, options.Value);
    }
}

public sealed class CheckRazorpayHandler(CurrentBusiness current, PaymentPolicy policy, IRazorpayGateway gateway)
    : IRequestHandler<CheckRazorpayCommand, RazorpayCheckDto>
{
    public async Task<RazorpayCheckDto> Handle(CheckRazorpayCommand c, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        var s = await policy.SettingsAsync(business.Id, ct);
        var credentials = policy.Razorpay(s);
        if (credentials is null) return new RazorpayCheckDto(false, "Add your Razorpay Key ID and Key Secret first.");
        try
        {
            if (!await gateway.CheckCredentialsAsync(credentials, ct))
                return new RazorpayCheckDto(false, "Razorpay didn't accept these keys. Check the Key ID and Key Secret.");
            var mode = PaymentPolicy.RazorpayMode(credentials.KeyId) == "live" ? "live" : "test";
            var webhook = string.IsNullOrEmpty(s.RazorpayWebhookSecretEncrypted) ? " Add the webhook secret so payments confirm reliably." : "";
            return new RazorpayCheckDto(true, $"Connected to Razorpay ({mode} mode).{webhook}");
        }
        catch (PaymentGatewayException ex)
        {
            return new RazorpayCheckDto(false, ex.Message);
        }
    }
}

// ---------- Booking policies (cancellation / refunds / hold) ----------

public sealed class GetPoliciesHandler(CurrentBusiness current) : IRequestHandler<GetPoliciesQuery, BookingPoliciesDto>
{
    public async Task<BookingPoliciesDto> Handle(GetPoliciesQuery q, CancellationToken ct) =>
        PoliciesMapping.ToDto(BookingSettingsModel.Parse((await current.GetAsync(ct)).BookingSettings));
}

internal static class PoliciesMapping
{
    public static BookingPoliciesDto ToDto(BookingSettingsModel s) => new(
        s.LeadTimeMinutes, s.MaxAdvanceDays, s.SlotStepMinutes, s.AutoConfirm, s.FreeCancellationHours,
        s.AutoRefundOnCancel, s.KeepDepositOnCancel, s.PaymentHoldMinutes);
}

public sealed class UpdatePoliciesValidator : AbstractValidator<UpdatePoliciesCommand>
{
    private static readonly int[] Steps = [5, 10, 15, 20, 30, 60];

    public UpdatePoliciesValidator()
    {
        RuleFor(x => x.LeadTimeMinutes).InclusiveBetween(0, 7 * 24 * 60);
        RuleFor(x => x.MaxAdvanceDays).InclusiveBetween(1, 365);
        RuleFor(x => x.SlotStepMinutes).Must(Steps.Contains).WithMessage("Use 5, 10, 15, 20, 30 or 60 minutes.");
        RuleFor(x => x.FreeCancellationHours).InclusiveBetween(0, 30 * 24);
        RuleFor(x => x.PaymentHoldMinutes).InclusiveBetween(5, 60);
    }
}

public sealed class UpdatePoliciesHandler(IAppDbContext db, CurrentBusiness current) : IRequestHandler<UpdatePoliciesCommand, BookingPoliciesDto>
{
    public async Task<BookingPoliciesDto> Handle(UpdatePoliciesCommand c, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        var s = BookingSettingsModel.Parse(business.BookingSettings);
        s.LeadTimeMinutes = c.LeadTimeMinutes;
        s.MaxAdvanceDays = c.MaxAdvanceDays;
        s.SlotStepMinutes = c.SlotStepMinutes;
        s.AutoConfirm = c.AutoConfirm;
        s.FreeCancellationHours = c.FreeCancellationHours;
        s.AutoRefundOnCancel = c.AutoRefundOnCancel;
        s.KeepDepositOnCancel = c.KeepDepositOnCancel;
        s.PaymentHoldMinutes = c.PaymentHoldMinutes;
        business.BookingSettings = s.ToJson();
        await db.SaveChangesAsync(ct);
        return PoliciesMapping.ToDto(s);
    }
}
