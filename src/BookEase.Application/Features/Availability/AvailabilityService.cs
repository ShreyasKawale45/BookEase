using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Models;
using BookEase.Application.Common.Interfaces;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Features.Availability;

/// <summary>Loads hours, bookings and time off for one service/date and runs <see cref="AvailabilityCalculator"/>.
/// Requires the tenant to be set (dashboard claim or <see cref="ITenantScope"/>).</summary>
public sealed class AvailabilityService(IAppDbContext db, TimeProvider clock)
{
    public static TimeZoneInfo TimeZoneOf(Business b) =>
        TimeZoneInfo.TryFindSystemTimeZoneById(b.TimeZoneId, out var tz) ? tz : TimeZoneInfo.Utc;

    public static DateOnly LocalDate(DateTimeOffset instant, TimeZoneInfo tz) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(instant, tz).DateTime);

    /// <summary>Active staff who perform the service, in sort order. Narrowed to <paramref name="staffId"/> when given.</summary>
    public async Task<List<Guid>> CandidateStaffAsync(Guid serviceId, Guid? staffId, CancellationToken ct)
    {
        var ids = await db.ServiceStaff
            .Where(x => x.ServiceId == serviceId && x.Staff.Active)
            .OrderBy(x => x.Staff.SortOrder).ThenBy(x => x.Staff.Name)
            .Select(x => x.StaffId).ToListAsync(ct);
        if (staffId is null) return ids;
        if (!ids.Contains(staffId.Value))
            throw new RequestValidationException(new Dictionary<string, string[]> { ["StaffId"] = ["This team member doesn't offer that service."] });
        return [staffId.Value];
    }

    public async Task<IReadOnlyList<Slot>> GetSlotsAsync(
        Business business, Service service, IReadOnlyList<Guid> staffIds, DateOnly date, Guid? excludeBookingId, CancellationToken ct)
    {
        if (staffIds.Count == 0) return [];
        var tz = TimeZoneOf(business);
        var settings = BookingSettingsModel.Parse(business.BookingSettings);
        var now = clock.GetUtcNow();

        var dayStart = new DateTimeOffset(date.ToDateTime(TimeOnly.MinValue), tz.GetUtcOffset(date.ToDateTime(TimeOnly.MinValue)));
        // Generous window: bookings/time off that could touch this local day (incl. buffers, DST shifts).
        var windowStart = dayStart.AddDays(-1);
        var windowEnd = dayStart.AddDays(2);
        var weekday = (byte)date.DayOfWeek;

        var hours = await db.StaffHours.AsNoTracking()
            .Where(h => staffIds.Contains(h.StaffId) && h.Weekday == weekday)
            .Select(h => new { h.StaffId, h.StartTime, h.EndTime }).ToListAsync(ct);

        var bookings = await db.Bookings.AsNoTracking()
            .Where(b => staffIds.Contains(b.StaffId) && b.StartAt < windowEnd && b.EndAt > windowStart)
            .Where(b => b.Status != BookingStatus.Cancelled)
            .Where(b => b.Status != BookingStatus.PendingPayment || b.HoldExpiresAt == null || b.HoldExpiresAt > now)
            .Where(b => excludeBookingId == null || b.Id != excludeBookingId)
            .Select(b => new { b.StaffId, b.StartAt, b.EndAt, b.Service.BufferMin }).ToListAsync(ct);

        var timeOff = await db.TimeOff.AsNoTracking()
            .Where(t => (t.StaffId == null || staffIds.Contains(t.StaffId.Value)) && t.StartAt < windowEnd && t.EndAt > windowStart)
            .Select(t => new { t.StaffId, t.StartAt, t.EndAt }).ToListAsync(ct);

        var schedules = staffIds.Select(id => new StaffSchedule(
            id,
            hours.Where(h => h.StaffId == id).OrderBy(h => h.StartTime).Select(h => new WorkRange(h.StartTime, h.EndTime)).ToList(),
            bookings.Where(b => b.StaffId == id).Select(b => new BusyInterval(b.StartAt, b.EndAt.AddMinutes(b.BufferMin)))
                .Concat(timeOff.Where(t => t.StaffId == id).Select(t => new BusyInterval(t.StartAt, t.EndAt)))
                .ToList())).ToList();

        var closures = timeOff.Where(t => t.StaffId == null).Select(t => new BusyInterval(t.StartAt, t.EndAt)).ToList();

        return AvailabilityCalculator.Compute(new AvailabilityInput(
            tz, date, service.DurationMin, service.BufferMin, schedules, closures, now,
            settings.LeadTimeMinutes, settings.MaxAdvanceDays, settings.SlotStepMinutes));
    }

    /// <summary>Bookings per staff member on the local date (for least-busy "any staff" assignment).</summary>
    public async Task<Dictionary<Guid, int>> BookingCountsAsync(Business business, IReadOnlyList<Guid> staffIds, DateOnly date, CancellationToken ct)
    {
        var tz = TimeZoneOf(business);
        var start = new DateTimeOffset(date.ToDateTime(TimeOnly.MinValue), tz.GetUtcOffset(date.ToDateTime(TimeOnly.MinValue)));
        var end = start.AddDays(1);
        return await db.Bookings.AsNoTracking()
            .Where(b => staffIds.Contains(b.StaffId) && b.StartAt >= start && b.StartAt < end && b.Status != BookingStatus.Cancelled)
            .GroupBy(b => b.StaffId).Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
    }
}
