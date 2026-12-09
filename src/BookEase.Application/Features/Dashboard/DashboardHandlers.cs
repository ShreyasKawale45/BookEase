using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Features.Availability;
using BookEase.Application.Features.Bookings;
using BookEase.Application.Features.Public;
using BookEase.Domain.Enums;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Features.Dashboard;

/// <summary>Instant ranges for a business-local day and the stat periods ending on it.</summary>
public readonly record struct DashboardPeriods(
    DateTimeOffset DayStart, DateTimeOffset DayEnd, DateTimeOffset CurrentStart, DateTimeOffset PreviousStart)
{
    /// <summary>Current period = the <paramref name="days"/> local days ending with <paramref name="date"/> (inclusive);
    /// previous = the same number of days before it. All boundaries are local midnights.</summary>
    public static DashboardPeriods For(DateOnly date, int days, TimeZoneInfo tz) => new(
        AvailabilityService.LocalMidnight(date, tz),
        AvailabilityService.LocalMidnight(date.AddDays(1), tz),
        AvailabilityService.LocalMidnight(date.AddDays(1 - days), tz),
        AvailabilityService.LocalMidnight(date.AddDays(1 - 2 * days), tz));
}

public sealed class GetDashboardSummaryValidator : AbstractValidator<GetDashboardSummaryQuery>
{
    public GetDashboardSummaryValidator() => RuleFor(x => x.PeriodDays).InclusiveBetween(1, 90);
}

public sealed class GetDashboardSummaryHandler(IAppDbContext db, CurrentBusiness current, TimeProvider clock)
    : IRequestHandler<GetDashboardSummaryQuery, DashboardSummaryDto>
{
    public async Task<DashboardSummaryDto> Handle(GetDashboardSummaryQuery q, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        var tz = AvailabilityService.TimeZoneOf(business);
        var now = clock.GetUtcNow();
        var date = string.IsNullOrWhiteSpace(q.Date) ? AvailabilityService.LocalDate(now, tz) : PublicMapping.ParseDate(q.Date);
        var p = DashboardPeriods.For(date, q.PeriodDays, tz);

        var timeline = await db.Bookings.AsNoTracking()
            .Where(b => b.StartAt >= p.DayStart && b.StartAt < p.DayEnd)
            .Where(b => b.Status != BookingStatus.PendingPayment || b.HoldExpiresAt == null || b.HoldExpiresAt > now)
            .OrderBy(b => b.StartAt).ThenBy(b => b.Staff.SortOrder)
            .Select(BookingProjections.ToListItem).ToListAsync(ct);

        var active = timeline.Where(b => b.Status != BookingStatus.Cancelled).ToList();
        var today = new TodayDto(
            active.Count,
            active.Count(b => b.Status == BookingStatus.Completed),
            active.Count(b => b.Status is BookingStatus.Pending or BookingStatus.Confirmed && b.EndAt > now),
            active.Count(b => b.Status == BookingStatus.NoShow),
            timeline.Count(b => b.Status == BookingStatus.Cancelled),
            active.Where(b => b.Status != BookingStatus.NoShow).Sum(b => b.TotalAmount));

        var nextUp = await db.Bookings.AsNoTracking()
            .Where(b => b.EndAt > now && (b.Status == BookingStatus.Confirmed || b.Status == BookingStatus.Pending))
            .OrderBy(b => b.StartAt).Take(5).Select(BookingProjections.ToListItem).ToListAsync(ct);

        // One grouped query over both periods: [PreviousStart, DayEnd).
        var periodRows = await db.Bookings.AsNoTracking()
            .Where(b => b.StartAt >= p.PreviousStart && b.StartAt < p.DayEnd && b.Status != BookingStatus.Cancelled)
            .Where(b => b.Status != BookingStatus.PendingPayment)
            .GroupBy(b => new { Current = b.StartAt >= p.CurrentStart, b.Status })
            .Select(g => new { g.Key.Current, g.Key.Status, Count = g.Count(), Amount = g.Sum(b => b.TotalAmount) })
            .ToListAsync(ct);

        var clientRows = await db.Clients.AsNoTracking()
            .Where(c => c.CreatedAt >= p.PreviousStart && c.CreatedAt < p.DayEnd)
            .GroupBy(c => c.CreatedAt >= p.CurrentStart).Select(g => new { Current = g.Key, Count = g.Count() }).ToListAsync(ct);

        // Revenue = money actually collected (payments net of refunds) by the time it was paid.
        var revenueRows = await db.Payments.AsNoTracking()
            .Where(x => x.PaidAt >= p.PreviousStart && x.PaidAt < p.DayEnd
                        && (x.Status == PaymentStatus.Succeeded || x.Status == PaymentStatus.Refunded))
            .GroupBy(x => x.PaidAt >= p.CurrentStart)
            .Select(g => new { Current = g.Key, Amount = g.Sum(x => x.Amount - x.RefundedAmount) })
            .ToListAsync(ct);

        StatDto Stat(Func<bool, decimal> value) => new(value(true), value(false));
        var stats = new DashboardStatsDto(
            q.PeriodDays,
            Stat(cur => periodRows.Where(r => r.Current == cur).Sum(r => r.Count)),
            Stat(cur => revenueRows.Where(r => r.Current == cur).Sum(r => r.Amount)),
            Stat(cur => periodRows.Where(r => r.Current == cur && r.Status == BookingStatus.NoShow).Sum(r => r.Count)),
            Stat(cur => clientRows.Where(r => r.Current == cur).Sum(r => r.Count)));

        return new DashboardSummaryDto(date.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), business.TimeZoneId, business.Currency, today, timeline, nextUp, stats);
    }
}
