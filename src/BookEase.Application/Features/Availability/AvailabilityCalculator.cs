namespace BookEase.Application.Features.Availability;

/// <summary>A blocked time window (existing booking incl. its buffer, time off, closure). End is exclusive.</summary>
public readonly record struct BusyInterval(DateTimeOffset Start, DateTimeOffset End);

/// <summary>One working range on the requested weekday, in the business's local wall-clock time.</summary>
public readonly record struct WorkRange(TimeOnly Start, TimeOnly End);

public sealed record StaffSchedule(Guid StaffId, IReadOnlyList<WorkRange> Ranges, IReadOnlyList<BusyInterval> Busy);

public sealed record AvailabilityInput(
    TimeZoneInfo TimeZone,
    DateOnly Date,
    int DurationMin,
    int BufferMin,
    /// <summary>Candidate staff in preference order (sort order).</summary>
    IReadOnlyList<StaffSchedule> Staff,
    /// <summary>Business-wide closures (time off without a staff member).</summary>
    IReadOnlyList<BusyInterval> Closures,
    DateTimeOffset Now,
    int LeadTimeMinutes,
    int MaxAdvanceDays,
    int StepMinutes);

/// <summary>A bookable start: local wall-clock time, exact instant, and the staff free at that time (preference order).</summary>
public sealed record Slot(TimeOnly Time, DateTimeOffset StartAt, IReadOnlyList<Guid> StaffIds);

/// <summary>
/// Pure slot engine (no I/O). A start time is offered for a staff member when the service
/// [start, start + duration) fits inside one of their working ranges, the occupied window
/// [start, start + duration + buffer) overlaps none of their busy intervals or business closures,
/// it is at least <c>LeadTimeMinutes</c> from now, and the date is within <c>MaxAdvanceDays</c>.
/// Starts are aligned to <c>StepMinutes</c> from local midnight. Local times that don't exist
/// (DST spring-forward gap) are skipped; ambiguous ones (fall-back) use the standard offset.
/// </summary>
public static class AvailabilityCalculator
{
    public static IReadOnlyList<Slot> Compute(AvailabilityInput input)
    {
        if (input.DurationMin <= 0) throw new ArgumentOutOfRangeException(nameof(input), "Duration must be positive.");
        var step = Math.Clamp(input.StepMinutes, 5, 120);

        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(input.Now, input.TimeZone).DateTime);
        if (input.Date < today || input.Date > today.AddDays(input.MaxAdvanceDays)) return [];

        var earliest = input.Now.AddMinutes(Math.Max(0, input.LeadTimeMinutes));
        var duration = TimeSpan.FromMinutes(input.DurationMin);
        var blocked = duration + TimeSpan.FromMinutes(Math.Max(0, input.BufferMin));

        var slots = new SortedDictionary<DateTimeOffset, (TimeOnly Time, List<Guid> Staff)>();

        foreach (var staff in input.Staff)
        {
            foreach (var range in staff.Ranges)
            {
                var rangeStart = Minutes(range.Start);
                var rangeEnd = Minutes(range.End);
                var first = (rangeStart + step - 1) / step * step; // first step boundary at/after range start

                for (var m = first; m + input.DurationMin <= rangeEnd; m += step)
                {
                    var local = input.Date.ToDateTime(new TimeOnly(m / 60, m % 60));
                    if (input.TimeZone.IsInvalidTime(local)) continue;

                    var start = new DateTimeOffset(local, input.TimeZone.GetUtcOffset(local));
                    if (start < earliest) continue;

                    var end = start + blocked;
                    if (Overlaps(staff.Busy, start, end) || Overlaps(input.Closures, start, end)) continue;

                    if (!slots.TryGetValue(start, out var entry))
                        slots[start] = entry = (TimeOnly.FromDateTime(local), []);
                    if (!entry.Staff.Contains(staff.StaffId)) entry.Staff.Add(staff.StaffId);
                }
            }
        }

        var order = input.Staff.Select((s, i) => (s.StaffId, i)).ToDictionary(x => x.StaffId, x => x.i);
        return slots.Select(kv => new Slot(kv.Value.Time, kv.Key,
            kv.Value.Staff.OrderBy(id => order[id]).ToList())).ToList();
    }

    /// <summary>"Any available" assignment: the free staff member with the fewest bookings that day;
    /// ties go to the earlier one in preference order.</summary>
    public static Guid PickStaff(IReadOnlyList<Guid> freeStaff, IReadOnlyDictionary<Guid, int> bookingsToday)
    {
        if (freeStaff.Count == 0) throw new ArgumentException("No free staff.", nameof(freeStaff));
        return freeStaff
            .Select((id, i) => (id, i, load: bookingsToday.TryGetValue(id, out var n) ? n : 0))
            .OrderBy(x => x.load).ThenBy(x => x.i)
            .First().id;
    }

    private static int Minutes(TimeOnly t) => t.Hour * 60 + t.Minute;

    private static bool Overlaps(IReadOnlyList<BusyInterval> busy, DateTimeOffset start, DateTimeOffset end)
    {
        foreach (var b in busy)
            if (b.Start < end && start < b.End) return true;
        return false;
    }
}
