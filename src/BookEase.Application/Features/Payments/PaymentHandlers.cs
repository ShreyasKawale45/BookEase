using System.Globalization;
using BookEase.Application.Common;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Availability;
using BookEase.Application.Features.Bookings;
using BookEase.Application.Features.Public;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace BookEase.Application.Features.Payments;

// ---------- Shared projections ----------

internal sealed record PaymentRow(
    Guid Id, Guid? BookingId, Guid? ClientPackageId, string? Ref, string ClientName, string ServiceName, DateTimeOffset? StartAt,
    PaymentProviderType Provider, PaymentMethod Method, decimal Amount, decimal RefundedAmount, PaymentStatus Status, string? OrderId,
    string? ProviderPaymentId, string? Raw, DateTimeOffset CreatedAt, DateTimeOffset? PaidAt, Guid ClientId)
{
    public PaymentListItemDto ToDto() => new(Id, BookingId, Ref, ClientName, ServiceName, StartAt, Provider, Method, Amount, RefundedAmount,
        Status, OrderId, ProviderPaymentId, PaymentRaw.Reference(Raw), CreatedAt, PaidAt, ClientPackageId, ClientId);
}

internal static class PaymentQueries
{
    /// <summary>Booking payments show the booking; package sales show the package as the "service".</summary>
    public static IQueryable<PaymentRow> Rows(IQueryable<Payment> q) => q.Select(p => new PaymentRow(
        p.Id, p.BookingId, p.ClientPackageId,
        p.Booking != null ? p.Booking.Ref : null,
        p.Booking != null ? p.Booking.Client.Name : p.ClientPackage!.Client.Name,
        p.Booking != null ? p.Booking.Service.Name : p.ClientPackage!.Package.Name,
        p.Booking != null ? p.Booking.StartAt : (DateTimeOffset?)null,
        p.Provider, p.Method, p.Amount, p.RefundedAmount, p.Status, p.ProviderOrderId, p.ProviderPaymentId, p.PaymentRaw, p.CreatedAt, p.PaidAt,
        p.Booking != null ? p.Booking.ClientId : p.ClientPackage!.ClientId));

    public static async Task<BookingPaymentsDto> ForBookingAsync(IAppDbContext db, Guid bookingId, CancellationToken ct)
    {
        var b = await db.Bookings.AsNoTracking().Where(x => x.Id == bookingId)
                    .Select(x => new { x.Id, x.Ref, x.TotalAmount, x.DepositAmount, x.PaidAmount, x.PaymentStatus, x.Status, x.BusinessId, x.ClientPackageId,
                        PackageName = db.ClientPackages.Where(cp => cp.Id == x.ClientPackageId).Select(cp => cp.Package.Name).FirstOrDefault() })
                    .FirstOrDefaultAsync(ct)
                ?? throw new NotFoundException("Booking", bookingId);
        var currency = await db.Businesses.Where(x => x.Id == b.BusinessId).Select(x => x.Currency).FirstAsync(ct);
        var rows = await Rows(db.Payments.AsNoTracking().Where(p => p.BookingId == bookingId).OrderByDescending(p => p.CreatedAt)).ToListAsync(ct);
        return new BookingPaymentsDto(b.Id, b.Ref, currency, b.TotalAmount, b.DepositAmount, b.PaidAmount,
            Math.Max(0, b.TotalAmount - b.PaidAmount), b.PaymentStatus, b.Status, rows.Select(r => r.ToDto()).ToList(),
            b.ClientPackageId, b.PackageName);
    }
}

// ---------- Dashboard: list / summary / booking ----------

public sealed class ListPaymentsValidator : AbstractValidator<ListPaymentsQuery>
{
    public ListPaymentsValidator()
    {
        RuleFor(x => x.Page).GreaterThanOrEqualTo(1);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 200);
        RuleFor(x => x.Search).MaximumLength(100);
    }
}

public sealed class ListPaymentsHandler(IAppDbContext db) : IRequestHandler<ListPaymentsQuery, PagedResult<PaymentListItemDto>>
{
    public async Task<PagedResult<PaymentListItemDto>> Handle(ListPaymentsQuery q, CancellationToken ct)
    {
        var payments = db.Payments.AsNoTracking().AsQueryable();
        if (q.From is { } from) payments = payments.Where(p => p.CreatedAt >= from);
        if (q.To is { } to) payments = payments.Where(p => p.CreatedAt < to);
        if (q.Status is { Count: > 0 } statuses) payments = payments.Where(p => statuses.Contains(p.Status));
        if (q.Provider is { } provider) payments = payments.Where(p => p.Provider == provider);
        if (q.Method is { } method) payments = payments.Where(p => p.Method == method);
        if (q.Search.NullIfBlank() is { } s)
        {
            var deep = s.Length >= 6; // UTRs / gateway ids live in the raw log
            payments = payments.Where(p => (p.Booking != null && (p.Booking.Ref.Contains(s) || p.Booking.Client.Name.Contains(s) || p.Booking.Client.Phone.Contains(s)))
                                           || (p.ClientPackage != null && (p.ClientPackage.Client.Name.Contains(s) || p.ClientPackage.Client.Phone.Contains(s) || p.ClientPackage.Package.Name.Contains(s)))
                                           || (p.ProviderOrderId != null && p.ProviderOrderId.Contains(s))
                                           || (p.ProviderPaymentId != null && p.ProviderPaymentId.Contains(s))
                                           || (deep && p.PaymentRaw != null && p.PaymentRaw.Contains(s)));
        }

        var total = await payments.CountAsync(ct);
        var rows = await PaymentQueries.Rows(payments.OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id))
            .Skip((q.Page - 1) * q.PageSize).Take(q.PageSize).ToListAsync(ct);
        return new PagedResult<PaymentListItemDto>(rows.Select(r => r.ToDto()).ToList(), total, q.Page, q.PageSize);
    }
}

public sealed class GetPaymentsSummaryHandler(IAppDbContext db, CurrentBusiness current, TimeProvider clock)
    : IRequestHandler<GetPaymentsSummaryQuery, PaymentsSummaryDto>
{
    public async Task<PaymentsSummaryDto> Handle(GetPaymentsSummaryQuery q, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        var tz = AvailabilityService.TimeZoneOf(business);
        var now = clock.GetUtcNow();
        var today = AvailabilityService.LocalDate(now, tz);
        var to = q.To is null ? today : PublicMapping.ParseDate(q.To);
        var from = q.From is null ? to.AddDays(-6) : PublicMapping.ParseDate(q.From);
        if (from > to || to.DayNumber - from.DayNumber > 92)
            throw new RequestValidationException(new Dictionary<string, string[]> { ["From"] = ["Choose a range of up to 93 days."] });

        var start = AvailabilityService.LocalMidnight(from, tz);
        var end = AvailabilityService.LocalMidnight(to.AddDays(1), tz);

        var settled = await db.Payments.AsNoTracking()
            .Where(p => p.PaidAt >= start && p.PaidAt < end && (p.Status == PaymentStatus.Succeeded || p.Status == PaymentStatus.Refunded))
            .Select(p => new { p.Provider, p.Method, p.Amount, p.RefundedAmount, PaidAt = p.PaidAt!.Value })
            .ToListAsync(ct);

        var byMethod = settled.GroupBy(p => p.Method)
            .Select(g => new MethodTotalDto(g.Key, g.Sum(p => p.Amount - p.RefundedAmount), g.Count()))
            .OrderByDescending(m => m.Amount).ToList();

        var daily = new List<DailyTotalDto>();
        for (var d = from; d <= to; d = d.AddDays(1))
        {
            var day = settled.Where(p => AvailabilityService.LocalDate(p.PaidAt, tz) == d).ToList();
            decimal Net(Func<PaymentProviderType, bool> pick) => day.Where(p => pick(p.Provider)).Sum(p => p.Amount - p.RefundedAmount);
            daily.Add(new DailyTotalDto(d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                Net(p => p == PaymentProviderType.Cash), Net(p => p == PaymentProviderType.UpiManual),
                Net(p => p is PaymentProviderType.Razorpay or PaymentProviderType.Stripe), day.Sum(p => p.RefundedAmount)));
        }

        // Balances to collect at the venue: appointments up to the end of today that still owe money.
        var endOfToday = AvailabilityService.LocalMidnight(today.AddDays(1), tz);
        var owing = db.Bookings.AsNoTracking()
            .Where(b => b.StartAt < endOfToday && b.PaidAmount < b.TotalAmount
                        && (b.Status == BookingStatus.Pending || b.Status == BookingStatus.Confirmed || b.Status == BookingStatus.Completed));
        var toCollectAmount = await owing.SumAsync(b => (decimal?)(b.TotalAmount - b.PaidAmount), ct) ?? 0;
        var toCollect = await owing.OrderByDescending(b => b.StartAt).Take(50)
            .Select(b => new BookingDueDto(b.Id, b.Ref, b.Client.Name, b.Client.Phone, b.Service.Name, b.StartAt, b.Status,
                b.TotalAmount, b.PaidAmount, b.TotalAmount - b.PaidAmount))
            .ToListAsync(ct);

        var awaiting = await PaymentQueries.Rows(db.Payments.AsNoTracking()
                .Where(p => p.Provider == PaymentProviderType.UpiManual && p.Status == PaymentStatus.Pending)
                .OrderByDescending(p => p.CreatedAt).Take(50))
            .ToListAsync(ct);

        var collected = settled.Sum(p => p.Amount);
        var refunded = settled.Sum(p => p.RefundedAmount);
        return new PaymentsSummaryDto(from.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), to.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            business.Currency, collected, refunded, collected - refunded, settled.Count, byMethod, daily,
            toCollectAmount, toCollect, awaiting.Select(r => r.ToDto()).ToList());
    }
}

public sealed class GetBookingPaymentsHandler(IAppDbContext db) : IRequestHandler<GetBookingPaymentsQuery, BookingPaymentsDto>
{
    public Task<BookingPaymentsDto> Handle(GetBookingPaymentsQuery q, CancellationToken ct) => PaymentQueries.ForBookingAsync(db, q.BookingId, ct);
}

// ---------- Dashboard: mark paid / refund ----------

public sealed class MarkPaidValidator : AbstractValidator<MarkPaidCommand>
{
    public MarkPaidValidator()
    {
        RuleFor(x => x.Body).NotNull();
        RuleFor(x => x.Body.Amount).GreaterThan(0).LessThan(10_000_000).When(x => x.Body.Amount is not null).OverridePropertyName("Amount");
        RuleFor(x => x.Body.Method).IsInEnum().OverridePropertyName("Method");
        RuleFor(x => x.Body.Reference).MaximumLength(100).OverridePropertyName("Reference");
    }
}

public sealed class MarkPaidHandler(IAppDbContext db, CurrentBusiness current, IPaymentProviderRegistry providers, PaymentLedger ledger)
    : IRequestHandler<MarkPaidCommand, BookingPaymentsDto>
{
    public async Task<BookingPaymentsDto> Handle(MarkPaidCommand c, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        var booking = await db.Bookings.Include(b => b.Client).Include(b => b.Service).FirstOrDefaultAsync(b => b.Id == c.BookingId, ct)
                      ?? throw new NotFoundException("Booking", c.BookingId);
        var reference = c.Body.Reference.NullIfBlank();
        var raw = new { reference, recordedBy = current.UserId };

        if (c.Body.PaymentId is { } paymentId)
        {
            // Owner confirms a manual UPI payment the customer made.
            var pending = await db.Payments.FirstOrDefaultAsync(p => p.Id == paymentId && p.BookingId == booking.Id, ct)
                          ?? throw new NotFoundException("Payment", paymentId);
            if (pending.Provider != PaymentProviderType.UpiManual || pending.Status is not (PaymentStatus.Created or PaymentStatus.Pending))
                throw new ConflictException("Only a pending UPI payment can be confirmed.", "not_pending");
            await ledger.SucceedAsync(pending, null, null, "owner_confirmed", raw, ct);
            return await PaymentQueries.ForBookingAsync(db, booking.Id, ct);
        }

        if (booking.Status == BookingStatus.Cancelled)
            throw new ConflictException("This booking is cancelled.", "not_changeable");
        var due = booking.TotalAmount - booking.PaidAmount;
        if (due <= 0) throw new ConflictException("Nothing is left to pay on this booking.", "nothing_due");
        var amount = c.Body.Amount ?? due;
        if (amount > due)
            throw new RequestValidationException(new Dictionary<string, string[]> { ["Amount"] = [$"That's more than the balance due ({due:0.##})."] });

        var provider = c.Body.Method == PaymentMethod.Upi ? PaymentProviderType.UpiManual : PaymentProviderType.Cash;
        var settings = new PaymentSettings { BusinessId = business.Id };
        var payment = await providers.Get(provider).CreateAsync(
            new CreatePaymentRequest(business, settings, booking, booking.Client, booking.Service.Name, amount, c.Body.Method), ct);
        db.Payments.Add(payment);
        await ledger.SucceedAsync(payment, null, null, "marked_paid", raw, ct);
        return await PaymentQueries.ForBookingAsync(db, booking.Id, ct);
    }
}

public sealed class RefundPaymentValidator : AbstractValidator<RefundPaymentCommand>
{
    public RefundPaymentValidator()
    {
        RuleFor(x => x.Body).NotNull();
        RuleFor(x => x.Body.Amount).GreaterThan(0).OverridePropertyName("Amount");
        RuleFor(x => x.Body.Reason).MaximumLength(300).OverridePropertyName("Reason");
    }
}

public sealed class RefundPaymentHandler(IAppDbContext db, PaymentLedger ledger) : IRequestHandler<RefundPaymentCommand, BookingPaymentsDto>
{
    public async Task<BookingPaymentsDto> Handle(RefundPaymentCommand c, CancellationToken ct)
    {
        var payment = await db.Payments.FirstOrDefaultAsync(p => p.Id == c.PaymentId, ct) ?? throw new NotFoundException("Payment", c.PaymentId);
        if (payment.BookingId is not { } bookingId)
            throw new ConflictException("Package sales can't be refunded here. Adjust the client's package instead.", "package_payment");
        await ledger.RefundAsync(payment, c.Body.Amount, c.Body.Reason.NullIfBlank(), "owner", ct);
        return await PaymentQueries.ForBookingAsync(db, bookingId, ct);
    }
}

// ---------- Customer: pay / verify / UPI reference ----------

public sealed class PayBookingValidator : AbstractValidator<PayBookingCommand>
{
    public PayBookingValidator()
    {
        RuleFor(x => x.Body).NotNull();
        RuleFor(x => x.Body.Method).IsInEnum().NotEqual(PaymentMethod.Cash).NotEqual(PaymentMethod.Other)
            .OverridePropertyName("Method").WithMessage("Choose an online payment method.");
        RuleFor(x => x.Body.Option).IsInEnum().OverridePropertyName("Option");
    }
}

public sealed class PayBookingHandler(
    PublicTenant tenant, PaymentPolicy payments, PaymentStarter starter, PublicBookingView view, TimeProvider clock)
    : IRequestHandler<PayBookingCommand, PublicBookingDto>
{
    public async Task<PublicBookingDto> Handle(PayBookingCommand c, CancellationToken ct)
    {
        var (business, booking) = await tenant.ByRefAsync(c.Ref, ct);
        if (!PublicMapping.IsChangeable(booking.Status))
            throw new ConflictException("This booking can no longer be paid online.", "not_changeable");
        if (booking.Status == BookingStatus.PendingPayment && booking.HoldExpiresAt <= clock.GetUtcNow())
            throw new ConflictException("The time held for this booking has run out. Please book again.", "hold_expired");

        var settings = await payments.SettingsAsync(business.Id, ct);
        var options = payments.Options(settings, BookingSettingsModel.Parse(business.BookingSettings));
        var plan = PaymentPlan.For(new PaymentChoice(c.Body.Method, c.Body.Option), options, booking.TotalAmount, booking.DepositAmount, booking.PaidAmount);
        if (plan.PayNow <= 0) throw new ConflictException("Nothing is left to pay on this booking.", "nothing_due");

        await starter.StartAsync(business, settings, booking.Id, payments.ProviderFor(settings, plan.Method), plan.Method, plan.PayNow,
            releaseOnFailure: false, ct);
        return await view.BuildAsync(business, booking.Id, ct);
    }
}

public sealed class VerifyRazorpayValidator : AbstractValidator<VerifyRazorpayPaymentCommand>
{
    public VerifyRazorpayValidator()
    {
        RuleFor(x => x.Body).NotNull();
        RuleFor(x => x.Body.RazorpayOrderId).NotEmpty().MaximumLength(64).OverridePropertyName("RazorpayOrderId");
        RuleFor(x => x.Body.RazorpayPaymentId).NotEmpty().MaximumLength(64).OverridePropertyName("RazorpayPaymentId");
        RuleFor(x => x.Body.RazorpaySignature).NotEmpty().MaximumLength(128).OverridePropertyName("RazorpaySignature");
    }
}

public sealed class VerifyRazorpayPaymentHandler(
    IAppDbContext db, ITenantScope scope, IPaymentProviderRegistry providers, PaymentLedger ledger, PublicBookingView view, TimeProvider clock)
    : IRequestHandler<VerifyRazorpayPaymentCommand, PublicBookingDto>
{
    public async Task<PublicBookingDto> Handle(VerifyRazorpayPaymentCommand c, CancellationToken ct)
    {
        var orderId = c.Body.RazorpayOrderId.Trim();
        var businessId = await db.Payments.IgnoreQueryFilters()
                             .Where(p => p.ProviderOrderId == orderId && p.Provider == PaymentProviderType.Razorpay)
                             .Select(p => (Guid?)p.BusinessId).FirstOrDefaultAsync(ct)
                         ?? throw new NotFoundException("Payment", orderId);
        scope.UseBusiness(businessId);
        var payment = await db.Payments.FirstAsync(p => p.ProviderOrderId == orderId, ct);
        var business = await db.Businesses.FirstAsync(b => b.Id == businessId, ct);

        var result = await providers.Get(PaymentProviderType.Razorpay)
            .VerifyAsync(new VerifyPaymentRequest(payment, c.Body.RazorpayPaymentId.Trim(), c.Body.RazorpaySignature.Trim()), ct);
        if (!result.Ok)
            throw new RequestValidationException(new Dictionary<string, string[]> { ["RazorpaySignature"] = ["The payment could not be verified."] });

        if (result.Captured)
        {
            await ledger.SucceedAsync(payment, c.Body.RazorpayPaymentId.Trim(), result.Method, "checkout_verify", result.Raw, ct);
        }
        else if (payment.Status is PaymentStatus.Created or PaymentStatus.Pending)
        {
            // Authentic but not captured yet: the webhook (payment.captured) will finish it.
            payment.Status = PaymentStatus.Pending;
            payment.ProviderPaymentId = c.Body.RazorpayPaymentId.Trim();
            payment.PaymentRaw = PaymentRaw.Append(payment.PaymentRaw, "checkout_verify", result.Raw, clock.GetUtcNow());
            await db.SaveChangesAsync(ct);
        }
        return await view.BuildAsync(business, payment.BookingId!.Value, ct);
    }
}

public sealed class SubmitUpiReferenceValidator : AbstractValidator<SubmitUpiReferenceCommand>
{
    public SubmitUpiReferenceValidator()
    {
        RuleFor(x => x.Body).NotNull();
        RuleFor(x => x.Body.PaymentId).NotEmpty().OverridePropertyName("PaymentId");
        RuleFor(x => x.Body.Reference).NotEmpty().Matches("^[A-Za-z0-9-]{6,40}$").OverridePropertyName("Reference")
            .WithMessage("Enter the UPI transaction ID (UTR) — 6 to 40 letters or digits.");
    }
}

public sealed class SubmitUpiReferenceHandler(IAppDbContext db, PublicTenant tenant, PaymentLedger ledger, PublicBookingView view, TimeProvider clock)
    : IRequestHandler<SubmitUpiReferenceCommand, PublicBookingDto>
{
    public async Task<PublicBookingDto> Handle(SubmitUpiReferenceCommand c, CancellationToken ct)
    {
        var (business, booking) = await tenant.ByRefAsync(c.Ref, ct);
        var payment = await db.Payments.FirstOrDefaultAsync(p => p.Id == c.Body.PaymentId && p.BookingId == booking.Id, ct)
                      ?? throw new NotFoundException("Payment", c.Body.PaymentId);
        if (payment.Provider != PaymentProviderType.UpiManual || payment.Status is not (PaymentStatus.Created or PaymentStatus.Pending))
            throw new ConflictException("This payment isn't waiting for a UPI reference.", "not_pending");

        var now = clock.GetUtcNow();
        var reference = c.Body.Reference.Trim().ToUpperInvariant();
        payment.PaymentRaw = PaymentRaw.Append(payment.PaymentRaw, "customer_reference", new { reference }, now);
        ledger.Audit(booking, "upi_reference_submitted", new { paymentId = payment.Id, reference }, now);
        await db.SaveChangesAsync(ct);
        return await view.BuildAsync(business, booking.Id, ct);
    }
}

// ---------- Webhooks ----------

public sealed class ProcessWebhookHandler(IPaymentProviderRegistry providers) : IRequestHandler<ProcessWebhookCommand, WebhookOutcome>
{
    public Task<WebhookOutcome> Handle(ProcessWebhookCommand c, CancellationToken ct) => c.Provider switch
    {
        "razorpay" => providers.Get(PaymentProviderType.Razorpay).HandleWebhookAsync(c.Body, c.Headers, ct),
        "stripe" => providers.Get(PaymentProviderType.Stripe).HandleWebhookAsync(c.Body, c.Headers, ct),
        _ => Task.FromResult(WebhookOutcome.Ignored)
    };
}

// ---------- Slot-hold release (Hangfire, every minute) ----------

public sealed class ReleaseExpiredHoldsHandler(IAppDbContext db, TimeProvider clock, ILogger<ReleaseExpiredHoldsHandler> logger)
    : IRequestHandler<ReleaseExpiredHoldsCommand, int>
{
    public async Task<int> Handle(ReleaseExpiredHoldsCommand c, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        // Runs outside any tenant: reads across businesses, stamps each audit row with its own BusinessId.
        var expired = await db.Bookings.IgnoreQueryFilters()
            .Where(b => b.Status == BookingStatus.PendingPayment && b.HoldExpiresAt != null && b.HoldExpiresAt <= now)
            .OrderBy(b => b.HoldExpiresAt).Take(500).ToListAsync(ct);
        if (expired.Count == 0) return 0;

        var ids = expired.Select(b => b.Id).ToList();
        var open = await db.Payments.IgnoreQueryFilters()
            .Where(p => p.BookingId != null && ids.Contains(p.BookingId.Value) && (p.Status == PaymentStatus.Created || p.Status == PaymentStatus.Pending))
            .ToListAsync(ct);

        foreach (var b in expired)
        {
            db.AuditLogs.Add(new AuditLog
            {
                BusinessId = b.BusinessId, EntityType = nameof(Booking), EntityId = b.Id.ToString(), Action = "hold_expired",
                Data = $$"""{"holdExpiresAt":"{{b.HoldExpiresAt:O}}"}""", CreatedAt = now
            });
            b.Status = BookingStatus.Cancelled;
            b.HoldExpiresAt = null;
        }
        foreach (var p in open)
        {
            p.Status = PaymentStatus.Failed;
            p.PaymentRaw = PaymentRaw.Append(p.PaymentRaw, "hold_expired", null, now);
        }

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            // A payment landed at the same moment; the next run picks up whatever is still expired.
            logger.LogInformation("Hold release raced with a payment update; will retry next run");
            return 0;
        }
        logger.LogInformation("Released {Count} expired payment holds", expired.Count);
        return expired.Count;
    }
}
