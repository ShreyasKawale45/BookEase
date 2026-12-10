using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Features.Availability;
using BookEase.Application.Features.Bookings;
using BookEase.Application.Features.Public;
using BookEase.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Features.Analytics;

/// <summary>Headline numbers for a period. Booked value = price of bookings that start in the period (cancelled excluded);
/// Collected = money received in the period, net of refunds (package sales included).</summary>
public sealed record AnalyticsTotalsDto(
    int Bookings, int Completed, int Cancelled, int NoShows, decimal BookedValue, decimal Collected, decimal AverageValue,
    int NewClients, int ReturningClients, decimal CancellationRate, decimal NoShowRate, decimal OnlineShare);

public sealed record AnalyticsDayDto(string Date, int Bookings, decimal BookedValue, decimal Collected);
public sealed record AnalyticsSliceDto(Guid? Id, string Name, int Bookings, decimal BookedValue, string? Color = null);
public sealed record AnalyticsRatingDto(decimal Average, int Count);

/// <summary>Heatmap[weekday][hour] = bookings starting then (business time; weekday 0 = Monday).</summary>
public sealed record AnalyticsDto(
    string From, string To, string Currency,
    AnalyticsTotalsDto Totals, AnalyticsTotalsDto Previous, string PreviousFrom, string PreviousTo,
    IReadOnlyList<AnalyticsDayDto> Days,
    IReadOnlyList<AnalyticsSliceDto> ByService, IReadOnlyList<AnalyticsSliceDto> ByStaff,
    int OnlineBookings, int ManualBookings,
    IReadOnlyList<IReadOnlyList<int>> Heatmap,
    AnalyticsRatingDto Rating);

/// <summary>Dates are yyyy-MM-dd in the business time zone; default: the last 30 days.</summary>
public sealed record GetAnalyticsQuery(string? From, string? To) : IRequest<AnalyticsDto>;

public sealed class GetAnalyticsHandler(IAppDbContext db, CurrentBusiness current, TimeProvider clock) : IRequestHandler<GetAnalyticsQuery, AnalyticsDto>
{
    private sealed record Row(Guid Id, Guid ClientId, Guid ServiceId, Guid StaffId, DateTimeOffset StartAt, BookingStatus Status,
        BookingSource Source, decimal Total);

    public async Task<AnalyticsDto> Handle(GetAnalyticsQuery q, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        var tz = AvailabilityService.TimeZoneOf(business);
        var today = AvailabilityService.LocalDate(clock.GetUtcNow(), tz);
        var to = q.To is null ? today : PublicMapping.ParseDate(q.To);
        var from = q.From is null ? to.AddDays(-29) : PublicMapping.ParseDate(q.From);
        if (from > to || to.DayNumber - from.DayNumber > 365)
            throw new RequestValidationException(new Dictionary<string, string[]> { ["From"] = ["Choose a range of up to a year."] });

        var length = to.DayNumber - from.DayNumber + 1;
        var prevTo = from.AddDays(-1);
        var prevFrom = prevTo.AddDays(1 - length);

        var start = AvailabilityService.LocalMidnight(from, tz);
        var end = AvailabilityService.LocalMidnight(to.AddDays(1), tz);
        var prevStart = AvailabilityService.LocalMidnight(prevFrom, tz);

        // Bookings that hold (or held) a slot: abandoned payment holds are not bookings.
        var rows = await db.Bookings.AsNoTracking()
            .Where(b => b.StartAt >= prevStart && b.StartAt < end && b.Status != BookingStatus.PendingPayment)
            .Select(b => new Row(b.Id, b.ClientId, b.ServiceId, b.StaffId, b.StartAt, b.Status, b.Source, b.TotalAmount))
            .ToListAsync(ct);
        var current_ = rows.Where(r => r.StartAt >= start).ToList();
        var previous = rows.Where(r => r.StartAt < start).ToList();

        var paid = await db.Payments.AsNoTracking()
            .Where(p => p.PaidAt >= prevStart && p.PaidAt < end && (p.Status == PaymentStatus.Succeeded || p.Status == PaymentStatus.Refunded))
            .Select(p => new { PaidAt = p.PaidAt!.Value, Net = p.Amount - p.RefundedAmount })
            .ToListAsync(ct);

        var newClients = await db.Clients.AsNoTracking().Where(c => c.CreatedAt >= prevStart && c.CreatedAt < end)
            .Select(c => c.CreatedAt).ToListAsync(ct);

        // Returning = booked in the period and had an earlier (non-cancelled) booking before the period started.
        var clientIds = rows.Select(r => r.ClientId).Distinct().ToList();
        var firstSeen = await db.Bookings.AsNoTracking()
            .Where(b => clientIds.Contains(b.ClientId) && b.Status != BookingStatus.PendingPayment && b.Status != BookingStatus.Cancelled)
            .GroupBy(b => b.ClientId).Select(g => new { ClientId = g.Key, First = g.Min(b => b.StartAt) })
            .ToDictionaryAsync(x => x.ClientId, x => x.First, ct);

        AnalyticsTotalsDto Totals(List<Row> list, DateTimeOffset s, DateTimeOffset e)
        {
            var kept = list.Where(r => r.Status != BookingStatus.Cancelled).ToList();
            var all = list.Count;
            var cancelled = list.Count(r => r.Status == BookingStatus.Cancelled);
            var noShows = list.Count(r => r.Status == BookingStatus.NoShow);
            var booked = kept.Sum(r => r.Total);
            var collected = paid.Where(p => p.PaidAt >= s && p.PaidAt < e).Sum(p => p.Net);
            var returning = kept.Select(r => r.ClientId).Distinct().Count(id => firstSeen.TryGetValue(id, out var f) && f < s);
            return new AnalyticsTotalsDto(
                kept.Count, list.Count(r => r.Status == BookingStatus.Completed), cancelled, noShows, booked, collected,
                kept.Count == 0 ? 0 : Math.Round(booked / kept.Count, 2),
                newClients.Count(c => c >= s && c < e), returning,
                Rate(cancelled, all), Rate(noShows, kept.Count), Rate(kept.Count(r => r.Source == BookingSource.Online), kept.Count));
        }

        var kept = current_.Where(r => r.Status != BookingStatus.Cancelled).ToList();
        var days = new List<AnalyticsDayDto>(length);
        var byDay = kept.GroupBy(r => AvailabilityService.LocalDate(r.StartAt, tz)).ToDictionary(g => g.Key, g => g.ToList());
        var paidByDay = paid.Where(p => p.PaidAt >= start).GroupBy(p => AvailabilityService.LocalDate(p.PaidAt, tz))
            .ToDictionary(g => g.Key, g => g.Sum(p => p.Net));
        for (var d = from; d <= to; d = d.AddDays(1))
        {
            var list = byDay.GetValueOrDefault(d) ?? [];
            days.Add(new AnalyticsDayDto(d.ToString("yyyy-MM-dd"), list.Count, list.Sum(r => r.Total), paidByDay.GetValueOrDefault(d)));
        }

        var services = await db.Services.AsNoTracking().Select(s => new { s.Id, s.Name }).ToDictionaryAsync(s => s.Id, s => s.Name, ct);
        var staff = await db.Staff.AsNoTracking().Select(s => new { s.Id, s.Name, s.Color }).ToDictionaryAsync(s => s.Id, ct);
        var byService = kept.GroupBy(r => r.ServiceId)
            .Select(g => new AnalyticsSliceDto(g.Key, services.GetValueOrDefault(g.Key) ?? "Removed service", g.Count(), g.Sum(r => r.Total)))
            .OrderByDescending(s => s.Bookings).ThenByDescending(s => s.BookedValue).ToList();
        var byStaff = kept.GroupBy(r => r.StaffId)
            .Select(g => staff.TryGetValue(g.Key, out var s)
                ? new AnalyticsSliceDto(g.Key, s.Name, g.Count(), g.Sum(r => r.Total), s.Color)
                : new AnalyticsSliceDto(g.Key, "Removed", g.Count(), g.Sum(r => r.Total)))
            .OrderByDescending(s => s.Bookings).ToList();

        var heat = Enumerable.Range(0, 7).Select(_ => new int[24]).ToArray();
        foreach (var r in kept)
        {
            var local = TimeZoneInfo.ConvertTime(r.StartAt, tz);
            var weekday = ((int)local.DayOfWeek + 6) % 7;
            heat[weekday][local.Hour]++;
        }

        var reviews = await db.Reviews.AsNoTracking().Where(r => r.CreatedAt >= start && r.CreatedAt < end)
            .Select(r => (int)r.Rating).ToListAsync(ct);

        return new AnalyticsDto(
            from.ToString("yyyy-MM-dd"), to.ToString("yyyy-MM-dd"), business.Currency,
            Totals(current_, start, end), Totals(previous, prevStart, start), prevFrom.ToString("yyyy-MM-dd"), prevTo.ToString("yyyy-MM-dd"),
            days, byService, byStaff,
            kept.Count(r => r.Source == BookingSource.Online), kept.Count(r => r.Source == BookingSource.Manual),
            heat.Select(h => (IReadOnlyList<int>)h).ToList(),
            new AnalyticsRatingDto(reviews.Count == 0 ? 0 : Math.Round((decimal)reviews.Average(), 1), reviews.Count));
    }

    private static decimal Rate(int part, int whole) => whole == 0 ? 0 : Math.Round(part * 100m / whole, 1);
}
