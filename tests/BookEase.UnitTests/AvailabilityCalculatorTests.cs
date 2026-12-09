using BookEase.Application.Features.Availability;
using FluentAssertions;

namespace BookEase.UnitTests;

public class AvailabilityCalculatorTests
{
    private static readonly TimeZoneInfo India = TimeZoneInfo.FindSystemTimeZoneById("Asia/Kolkata");
    private static readonly TimeZoneInfo NewYork = TimeZoneInfo.FindSystemTimeZoneById("America/New_York");
    private static readonly DateOnly Day = new(2026, 12, 10); // a Thursday
    private static readonly Guid Aarti = Guid.Parse("00000000-0000-0000-0000-00000000000a");
    private static readonly Guid Meera = Guid.Parse("00000000-0000-0000-0000-00000000000b");

    /// <summary>Local wall-clock time on <paramref name="date"/> in India as an instant.</summary>
    private static DateTimeOffset At(string hhmm, DateOnly? date = null) =>
        new((date ?? Day).ToDateTime(TimeOnly.Parse(hhmm)), TimeSpan.FromHours(5.5));

    private static WorkRange Range(string start, string end) => new(TimeOnly.Parse(start), TimeOnly.Parse(end));

    private static StaffSchedule Staff(Guid id, WorkRange[] ranges, params BusyInterval[] busy) => new(id, ranges, busy);

    private static AvailabilityInput Input(
        StaffSchedule[] staff, int duration = 30, int buffer = 0, int step = 15, DateTimeOffset? now = null,
        int lead = 0, int maxAdvance = 60, BusyInterval[]? closures = null, DateOnly? date = null, TimeZoneInfo? tz = null) =>
        new(tz ?? India, date ?? Day, duration, buffer, staff, closures ?? [], now ?? At("06:00", Day.AddDays(-1)), lead, maxAdvance, step);

    private static List<string> Times(IReadOnlyList<Slot> slots) => slots.Select(s => s.Time.ToString("HH:mm")).ToList();

    [Fact]
    public void Offers_aligned_starts_that_fit_inside_working_hours()
    {
        var slots = AvailabilityCalculator.Compute(Input([Staff(Aarti, [Range("10:00", "12:00")])], duration: 30, step: 15));

        Times(slots).Should().Equal("10:00", "10:15", "10:30", "10:45", "11:00", "11:15", "11:30");
        slots[0].StartAt.Should().Be(new DateTimeOffset(2026, 12, 10, 4, 30, 0, TimeSpan.Zero)); // 10:00 IST
        slots.Should().OnlyContain(s => s.StaffIds.SequenceEqual(new[] { Aarti }));
    }

    [Fact]
    public void Starts_align_to_step_boundaries_from_midnight_not_range_start()
    {
        var slots = AvailabilityCalculator.Compute(Input([Staff(Aarti, [Range("09:10", "10:30")])], duration: 30, step: 30));
        Times(slots).Should().Equal("09:30", "10:00");
    }

    [Fact]
    public void Split_shift_respects_the_break()
    {
        var slots = AvailabilityCalculator.Compute(Input([Staff(Aarti, [Range("09:00", "10:00"), Range("14:00", "15:00")])], duration: 60, step: 30));
        Times(slots).Should().Equal("09:00", "14:00");
    }

    [Fact]
    public void Overlapping_bookings_block_slots_and_back_to_back_is_allowed()
    {
        var busy = new BusyInterval(At("10:30"), At("11:00"));
        var slots = AvailabilityCalculator.Compute(Input([Staff(Aarti, [Range("10:00", "12:00")], busy)], duration: 30));

        Times(slots).Should().Equal("10:00", "11:00", "11:15", "11:30");
    }

    [Fact]
    public void Existing_booking_buffer_extends_its_busy_window()
    {
        // booking 10:30–11:00 whose service has a 15-min buffer → busy until 11:15
        var busy = new BusyInterval(At("10:30"), At("11:15"));
        var slots = AvailabilityCalculator.Compute(Input([Staff(Aarti, [Range("10:00", "12:00")], busy)], duration: 30));

        Times(slots).Should().Equal("10:00", "11:15", "11:30");
    }

    [Fact]
    public void New_service_buffer_must_not_run_into_the_next_booking()
    {
        var busy = new BusyInterval(At("11:00"), At("11:30"));
        var slots = AvailabilityCalculator.Compute(Input([Staff(Aarti, [Range("10:00", "11:00")], busy)], duration: 30, buffer: 15));

        // 10:30 would occupy 10:30–11:15 and collide with 11:00; 10:15 occupies until exactly 11:00.
        Times(slots).Should().Equal("10:00", "10:15");
    }

    [Fact]
    public void Buffer_may_run_past_closing_time()
    {
        var slots = AvailabilityCalculator.Compute(Input([Staff(Aarti, [Range("10:00", "11:00")])], duration: 60, buffer: 15));
        Times(slots).Should().Equal("10:00");
    }

    [Fact]
    public void Lead_time_hides_slots_too_close_to_now()
    {
        var now = At("10:20");
        var slots = AvailabilityCalculator.Compute(Input([Staff(Aarti, [Range("10:00", "12:00")])], now: now, lead: 60));
        Times(slots).Should().Equal("11:30");
    }

    [Fact]
    public void Past_dates_and_dates_beyond_max_advance_are_empty()
    {
        var staff = new[] { Staff(Aarti, [Range("10:00", "12:00")]) };
        AvailabilityCalculator.Compute(Input(staff, now: At("09:00", Day.AddDays(1)))).Should().BeEmpty();
        AvailabilityCalculator.Compute(Input(staff, now: At("09:00", Day.AddDays(-31)), maxAdvance: 30)).Should().BeEmpty();
        AvailabilityCalculator.Compute(Input(staff, now: At("09:00", Day.AddDays(-30)), maxAdvance: 30)).Should().NotBeEmpty();
    }

    [Fact]
    public void Today_is_judged_in_the_business_time_zone()
    {
        // 20:00 UTC on the 9th is already 01:30 on the 10th in India, so the 10th is "today" and bookable.
        var now = new DateTimeOffset(2026, 12, 9, 20, 0, 0, TimeSpan.Zero);
        var slots = AvailabilityCalculator.Compute(Input([Staff(Aarti, [Range("10:00", "11:00")])], now: now, maxAdvance: 0));
        Times(slots).Should().Equal("10:00", "10:15", "10:30");
    }

    [Fact]
    public void Business_closure_blocks_every_staff_member()
    {
        var closure = new BusyInterval(At("10:00"), At("11:00"));
        var slots = AvailabilityCalculator.Compute(Input(
            [Staff(Aarti, [Range("10:00", "12:00")]), Staff(Meera, [Range("10:00", "12:00")])], duration: 60, step: 60, closures: [closure]));
        Times(slots).Should().Equal("11:00");
    }

    [Fact]
    public void Any_staff_lists_every_free_member_in_preference_order()
    {
        var aartiBusy = new BusyInterval(At("10:00"), At("10:30"));
        var meeraBusy = new BusyInterval(At("11:00"), At("12:00"));
        var slots = AvailabilityCalculator.Compute(Input(
            [Staff(Aarti, [Range("10:00", "12:00")], aartiBusy), Staff(Meera, [Range("10:00", "12:00")], meeraBusy)], duration: 30, step: 30));

        slots.Select(s => (s.Time.ToString("HH:mm"), string.Join(",", s.StaffIds.Select(id => id == Aarti ? "A" : "M"))))
            .Should().Equal(("10:00", "M"), ("10:30", "A,M"), ("11:00", "A"), ("11:30", "A"));
    }

    [Fact]
    public void Slot_disappears_when_every_staff_member_is_busy()
    {
        var busy = new BusyInterval(At("10:00"), At("11:00"));
        var slots = AvailabilityCalculator.Compute(Input(
            [Staff(Aarti, [Range("10:00", "11:00")], busy), Staff(Meera, [Range("10:00", "11:00")], busy)], duration: 60, step: 60));
        slots.Should().BeEmpty();
    }

    [Fact]
    public void Pick_staff_prefers_least_busy_then_preference_order()
    {
        AvailabilityCalculator.PickStaff([Aarti, Meera], new Dictionary<Guid, int> { [Aarti] = 3, [Meera] = 1 }).Should().Be(Meera);
        AvailabilityCalculator.PickStaff([Aarti, Meera], new Dictionary<Guid, int> { [Aarti] = 2, [Meera] = 2 }).Should().Be(Aarti);
        AvailabilityCalculator.PickStaff([Meera, Aarti], new Dictionary<Guid, int>()).Should().Be(Meera);
    }

    [Fact]
    public void Dst_spring_forward_skips_nonexistent_local_times()
    {
        // 8 Mar 2026: clocks jump 02:00 → 03:00 in New York.
        var date = new DateOnly(2026, 3, 8);
        var now = new DateTimeOffset(2026, 3, 1, 12, 0, 0, TimeSpan.Zero);
        var slots = AvailabilityCalculator.Compute(Input([Staff(Aarti, [Range("01:00", "04:00")])],
            duration: 30, step: 30, now: now, date: date, tz: NewYork));

        Times(slots).Should().Equal("01:00", "01:30", "03:00", "03:30");
        slots[1].StartAt.Offset.Should().Be(TimeSpan.FromHours(-5));
        slots[2].StartAt.Offset.Should().Be(TimeSpan.FromHours(-4));
        slots[2].StartAt.UtcDateTime.Should().Be(new DateTime(2026, 3, 8, 7, 0, 0, DateTimeKind.Utc));
    }

    [Fact]
    public void Dst_fall_back_offers_each_local_time_once()
    {
        // 1 Nov 2026: 01:00–02:00 happens twice in New York.
        var date = new DateOnly(2026, 11, 1);
        var now = new DateTimeOffset(2026, 10, 25, 12, 0, 0, TimeSpan.Zero);
        var slots = AvailabilityCalculator.Compute(Input([Staff(Aarti, [Range("00:30", "02:30")])],
            duration: 30, step: 30, now: now, date: date, tz: NewYork));

        Times(slots).Should().Equal("00:30", "01:00", "01:30", "02:00");
        slots.Select(s => s.StartAt).Should().OnlyHaveUniqueItems();
    }
}
