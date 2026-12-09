using BookEase.Application.Features.Bookings;
using MediatR;

namespace BookEase.Application.Features.Dashboard;

/// <summary>A stat over the last <c>PeriodDays</c> (ending today, business time zone) and the same-length period before it.</summary>
public sealed record StatDto(decimal Value, decimal Previous);

public sealed record DashboardStatsDto(int PeriodDays, StatDto Bookings, StatDto Revenue, StatDto NoShows, StatDto NewClients);

public sealed record TodayDto(int Total, int Completed, int Upcoming, int NoShows, int Cancelled, decimal ExpectedRevenue);

/// <summary><c>Date</c> is the business-local day shown (yyyy-MM-dd). <c>Timeline</c> = that day's bookings incl. cancelled.
/// Revenue = value of completed bookings until Phase 4 records payments.</summary>
public sealed record DashboardSummaryDto(
    string Date, string TimeZoneId, string Currency, TodayDto Today, IReadOnlyList<BookingListItemDto> Timeline,
    IReadOnlyList<BookingListItemDto> NextUp, DashboardStatsDto Stats);

public sealed record GetDashboardSummaryQuery(string? Date, int PeriodDays = 7) : IRequest<DashboardSummaryDto>;
