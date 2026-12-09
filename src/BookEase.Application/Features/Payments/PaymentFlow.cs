using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Features.Payments;

/// <summary>What the customer pays now. PayNow = 0 means pay at the venue (or nothing is due).</summary>
public readonly record struct PaymentPlan(PaymentMethod Method, decimal PayNow)
{
    public static PaymentPlan For(PaymentChoice? choice, PublicPaymentOptionsDto options, decimal total, decimal deposit, decimal paid)
    {
        var due = Math.Max(0, total - paid);
        var method = choice?.Method ?? PaymentMethod.Cash;
        if (due <= 0) return new(PaymentMethod.Cash, 0);

        if (method == PaymentMethod.Cash)
        {
            if (!options.AcceptCod)
                throw new ConflictException("This business takes payment online when you book. Please choose a payment method.", "payment_required");
            if (options.RequireDeposit && deposit > paid)
                throw new ConflictException("A deposit is needed to book this. Please choose an online payment method.", "deposit_required");
            return new(PaymentMethod.Cash, 0);
        }

        if (!options.OnlineMethods.Contains(method))
            throw new RequestValidationException(new Dictionary<string, string[]> { ["Payment.Method"] = ["This payment method isn't available."] });

        var amount = choice!.Option == PaymentOption.Deposit && deposit > paid ? Math.Min(deposit - paid, due) : due;
        return new(method, amount);
    }
}

/// <summary>Creates the payment for a booking through its provider (a Razorpay order, or a manual UPI request).
/// Older unfinished online payments for the booking are superseded.</summary>
public sealed class PaymentStarter(IAppDbContext db, IPaymentProviderRegistry providers, PaymentLedger ledger, TimeProvider clock)
{
    public async Task<Payment> StartAsync(Business business, PaymentSettings settings, Guid bookingId, PaymentProviderType provider,
        PaymentMethod method, decimal amount, bool releaseOnFailure, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var booking = await db.Bookings.Include(b => b.Client).Include(b => b.Service).FirstAsync(b => b.Id == bookingId, ct);

        try
        {
            var payment = await providers.Get(provider).CreateAsync(
                new CreatePaymentRequest(business, settings, booking, booking.Client, booking.Service.Name, amount, method), ct);
            // Supersede older unfinished online payments only once the new one exists.
            var open = await db.Payments.Where(p => p.BookingId == bookingId
                                                    && (p.Status == PaymentStatus.Created || p.Status == PaymentStatus.Pending)
                                                    && (p.Provider == PaymentProviderType.Razorpay || p.Provider == PaymentProviderType.UpiManual))
                .ToListAsync(ct);
            foreach (var o in open)
            {
                o.Status = PaymentStatus.Failed;
                o.PaymentRaw = PaymentRaw.Append(o.PaymentRaw, "superseded", null, now);
            }
            db.Payments.Add(payment);
            ledger.Audit(booking, "payment_started", new { paymentId = payment.Id, provider, method, amount }, now);
            await db.SaveChangesAsync(ct);
            return payment;
        }
        catch (PaymentGatewayException ex) when (releaseOnFailure)
        {
            booking.Status = BookingStatus.Cancelled;
            booking.HoldExpiresAt = null;
            ledger.Audit(booking, "payment_setup_failed", new { provider, error = ex.Message }, now);
            await db.SaveChangesAsync(CancellationToken.None);
            throw;
        }
    }
}
