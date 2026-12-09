using BookEase.Application.Features.Availability;
using BookEase.Application.Features.Clients;
using BookEase.Application.Features.Dashboard;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using BookEase.Application.Common.Exceptions;
using BookEase.UnitTests.Support;
using FluentAssertions;

namespace BookEase.UnitTests;

public class DashboardRulesTests
{
    private static readonly TimeZoneInfo India = TimeZoneInfo.FindSystemTimeZoneById("Asia/Kolkata");
    private static readonly TimeZoneInfo NewYork = TimeZoneInfo.FindSystemTimeZoneById("America/New_York");

    [Theory]
    [InlineData("plain", "plain")]
    [InlineData("a,b", "\"a,b\"")]
    [InlineData("say \"hi\"", "\"say \"\"hi\"\"\"")]
    [InlineData("two\nlines", "\"two\nlines\"")]
    [InlineData("=HYPERLINK(\"x\")", "\"'=HYPERLINK(\"\"x\"\")\"")]
    [InlineData("+919820011001", "+919820011001")]
    [InlineData("-5", "-5")]
    [InlineData("@user", "'@user")]
    [InlineData(null, "")]
    public void Csv_fields_are_escaped_and_formula_safe(string? input, string expected) => Csv.Field(input).Should().Be(expected);

    [Fact]
    public void Periods_are_whole_local_days()
    {
        var p = DashboardPeriods.For(new DateOnly(2026, 12, 9), 7, India);
        p.DayStart.Should().Be(new DateTimeOffset(2026, 12, 9, 0, 0, 0, TimeSpan.FromHours(5.5)));
        p.DayEnd.Should().Be(p.DayStart.AddDays(1));
        p.CurrentStart.Should().Be(new DateTimeOffset(2026, 12, 3, 0, 0, 0, TimeSpan.FromHours(5.5)));
        p.PreviousStart.Should().Be(new DateTimeOffset(2026, 11, 26, 0, 0, 0, TimeSpan.FromHours(5.5)));
    }

    [Fact]
    public void Periods_follow_dst_offsets()
    {
        // Period spanning the 8 Mar 2026 spring-forward in New York: start is EST, end is EDT.
        var p = DashboardPeriods.For(new DateOnly(2026, 3, 10), 7, NewYork);
        p.CurrentStart.Offset.Should().Be(TimeSpan.FromHours(-5));
        p.DayEnd.Offset.Should().Be(TimeSpan.FromHours(-4));
        (p.DayEnd - p.CurrentStart).Should().Be(TimeSpan.FromDays(7) - TimeSpan.FromHours(1));
    }

    // ---- EnsureFreeAsync (owner bookings) ----
    private sealed class Fixture
    {
        public readonly TestTenant Tenant = new();
        public readonly Infrastructure.Persistence.AppDbContext Db;
        public readonly Business Business;
        public readonly Staff Staff;
        public readonly Service Service;
        public readonly AvailabilityService Sut;
        public static readonly DateOnly Day = new(2026, 12, 10); // Thursday

        public Fixture()
        {
            Db = TestDb.Create(Tenant);
            Business = TestDb.AddBusiness(Db, "physio", Trade.Physio);
            Tenant.BusinessId = Business.Id;
            Staff = new Staff { Name = "Dr. Shah" };
            Service = new Service { Name = "Follow-up", DurationMin = 30, BufferMin = 10, Price = 800 };
            var client = new Client { Name = "Rohan", Phone = "+919820233001" };
            Db.AddRange(Staff, Service, client);
            Db.StaffHours.Add(new StaffHours { StaffId = Staff.Id, Weekday = (byte)Day.DayOfWeek, StartTime = new(9, 0), EndTime = new(13, 0) });
            Db.StaffHours.Add(new StaffHours { StaffId = Staff.Id, Weekday = (byte)Day.DayOfWeek, StartTime = new(14, 0), EndTime = new(19, 0) });
            Db.Bookings.Add(new Booking
            {
                Ref = "BE-TEST0001", ClientId = client.Id, ServiceId = Service.Id, StaffId = Staff.Id, Service = Service,
                StartAt = At("10:00"), EndAt = At("10:30"), Status = BookingStatus.Confirmed, RowVersion = [1]
            });
            Db.SaveChanges();
            Sut = new AvailabilityService(Db, new FixedClock(new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero)));
        }

        public static DateTimeOffset At(string hhmm) => new(Day.ToDateTime(TimeOnly.Parse(hhmm)), TimeSpan.FromHours(5.5));

        public Task Check(string start, int minutes = 30, bool allowOutside = false) =>
            Sut.EnsureFreeAsync(Business, Staff.Id, At(start), At(start).AddMinutes(minutes), Service.BufferMin, null, allowOutside, default);
    }

    [Theory]
    [InlineData("10:15", "slot_taken")]   // overlaps
    [InlineData("10:30", "slot_taken")]   // inside the existing booking's buffer
    [InlineData("09:30", "slot_taken")]   // new booking's own buffer runs into 10:00
    [InlineData("12:45", "outside_hours")] // crosses the lunch break
    [InlineData("08:30", "outside_hours")]
    public async Task Conflicts_are_reported_with_a_code(string start, string code)
    {
        var f = new Fixture();
        var act = () => f.Check(start);
        (await act.Should().ThrowAsync<ConflictException>()).Which.Code.Should().Be(code);
    }

    [Theory]
    [InlineData("09:20")] // ends 09:50, buffer to 10:00
    [InlineData("10:40")]
    [InlineData("14:00")]
    public async Task Free_times_pass(string start) => await new Fixture().Check(start);

    [Fact]
    public async Task Outside_hours_can_be_overridden_but_time_off_cannot()
    {
        var f = new Fixture();
        await f.Check("19:30", allowOutside: true);

        f.Db.TimeOff.Add(new TimeOff { StaffId = null, StartAt = Fixture.At("15:00"), EndAt = Fixture.At("16:00"), Reason = "Staff meeting" });
        await f.Db.SaveChangesAsync();
        var act = () => f.Check("15:30", allowOutside: true);
        (await act.Should().ThrowAsync<ConflictException>()).Which.Code.Should().Be("time_off");
    }

    [Fact]
    public async Task Cancelled_and_excluded_bookings_do_not_block()
    {
        var f = new Fixture();
        var existing = f.Db.Bookings.Single();
        await f.Sut.EnsureFreeAsync(f.Business, f.Staff.Id, Fixture.At("10:00"), Fixture.At("10:30"), 10, existing.Id, false, default);

        existing.Status = BookingStatus.Cancelled;
        await f.Db.SaveChangesAsync();
        await f.Check("10:00");
    }

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}
