using System.Net;
using FluentAssertions;

namespace BookEase.IntegrationTests;

/// <summary>Public booking flow against SQL Server. Each test books on its own future date so they don't interfere.
/// Seed: Revive Physio is open Mon–Sat 09:00–19:00; "Sports rehab" is done only by Dr. Iyer;
/// "Initial assessment" by Dr. Shah and Dr. Iyer.</summary>
public class PublicBookingTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string Slug = "revive-physio";
    private static readonly TimeZoneInfo India = TimeZoneInfo.FindSystemTimeZoneById("Asia/Kolkata");

    /// <summary>The n-th weekday (Mon–Sat) at least 3 days from now, in India.</summary>
    private static string WorkingDay(int n)
    {
        var d = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, India).DateTime).AddDays(3);
        var found = 0;
        while (true)
        {
            if (d.DayOfWeek != DayOfWeek.Sunday && found++ == n) return d.ToString("yyyy-MM-dd");
            d = d.AddDays(1);
        }
    }

    private async Task<PublicBusiness> Business(HttpClient c) => await (await c.GetAsync($"/api/public/b/{Slug}")).ReadAs<PublicBusiness>();

    private static async Task<Availability> Slots(HttpClient c, Guid serviceId, string date, Guid? staffId = null) =>
        await (await c.GetAsync($"/api/public/b/{Slug}/availability?serviceIds={serviceId}&date={date}" + (staffId is null ? "" : $"&staffId={staffId}")))
            .ReadAs<Availability>();

    private static object Booking(Guid serviceId, DateTimeOffset startAt, string phone, Guid? staffId = null, string? website = "") => new
    {
        serviceId, staffId, startAt, website, notes = (string?)null,
        client = new { name = "Test Patient", phone, email = (string?)null },
        intake = new Dictionary<string, object> { ["chiefComplaint"] = "Knee pain", ["painLevel"] = 6 }
    };

    [Fact]
    public async Task Business_page_exposes_only_bookable_services_and_active_staff()
    {
        var b = await Business(factory.CreateClient());
        b.Trade.Should().Be("physio");
        b.TimeZoneId.Should().Be("Asia/Kolkata");
        b.OpeningHours.Should().HaveCount(6);
        b.Services.Should().OnlyContain(s => s.StaffIds.Count > 0);
        b.Staff.Select(s => s.Name).Should().Contain(new[] { "Dr. Shah", "Dr. Iyer" });
        (await factory.CreateClient().GetAsync("/api/public/b/no-such-business")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Closed_days_have_no_slots_and_working_days_do()
    {
        var c = factory.CreateClient();
        var service = (await Business(c)).Services.First(s => s.Name == "Initial assessment");
        var sunday = DateOnly.Parse(WorkingDay(0));
        while (sunday.DayOfWeek != DayOfWeek.Sunday) sunday = sunday.AddDays(1);

        (await Slots(c, service.Id, sunday.ToString("yyyy-MM-dd"))).Slots.Should().BeEmpty();
        var open = await Slots(c, service.Id, WorkingDay(0));
        open.Slots.Should().NotBeEmpty();
        open.Slots[0].Time.Should().Be("09:00");
        open.Slots.Last().Time.Should().Be("18:15"); // 45-min session must end by 19:00
    }

    [Fact]
    public async Task Book_view_reschedule_and_cancel()
    {
        var c = factory.CreateClient();
        var service = (await Business(c)).Services.First(s => s.Name == "Follow-up session");
        var date = WorkingDay(1);
        var slot = (await Slots(c, service.Id, date)).Slots.First(s => s.Time == "10:00");

        var created = await c.PostJson($"/api/public/b/{Slug}/bookings", Booking(service.Id, slot.StartAt, "+91 90000 00001"));
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var booking = await created.ReadAs<PublicBooking>();
        booking.Status.Should().Be("confirmed");
        booking.Ref.Should().MatchRegex("^BE-[A-Z0-9]{8}$");
        booking.EndAt.Should().Be(slot.StartAt.AddMinutes(30));
        booking.TotalAmount.Should().Be(800);
        booking.CanCancel.Should().BeTrue();

        // The booked staff member is no longer offered at 10:00 (any-staff list shrinks accordingly).
        (await Slots(c, service.Id, date, booking.StaffId)).Slots.Should().NotContain(s => s.Time == "10:00");

        (await (await c.GetAsync($"/api/public/bookings/{booking.Ref.ToLowerInvariant()}")).ReadAs<PublicBooking>()).Ref.Should().Be(booking.Ref);

        // availability for rescheduling ignores the booking being moved
        (await (await c.GetAsync($"/api/public/b/{Slug}/availability?serviceIds={service.Id}&date={date}&staffId={booking.StaffId}&rescheduleRef={booking.Ref}"))
            .ReadAs<Availability>()).Slots.Should().Contain(s => s.Time == "10:00");

        // reschedule: wrong phone rejected, right phone (different formatting) accepted
        var newSlot = (await Slots(c, service.Id, date, booking.StaffId)).Slots.First(s => s.Time == "15:00");
        var wrong = await c.PostJson($"/api/public/bookings/{booking.Ref}/reschedule", new { phone = "+91 90000 99999", startAt = newSlot.StartAt, staffId = (Guid?)null });
        wrong.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await wrong.Content.ReadAsStringAsync()).Should().Contain("\"phone\"");
        var moved = await (await c.PostJson($"/api/public/bookings/{booking.Ref}/reschedule",
            new { phone = "9000000001", startAt = newSlot.StartAt, staffId = (Guid?)null })).ReadAs<PublicBooking>();
        moved.StartAt.Should().Be(newSlot.StartAt);
        moved.StaffId.Should().Be(booking.StaffId, "any-staff reschedule keeps the current staff member when free");
        (await Slots(c, service.Id, date, booking.StaffId)).Slots.Should().Contain(s => s.Time == "10:00", "the old slot is released");

        // cancel frees the slot
        var cancelled = await (await c.PostJson($"/api/public/bookings/{booking.Ref}/cancel", new { phone = "+919000000001", reason = "Feeling better" }))
            .ReadAs<PublicBooking>();
        cancelled.Status.Should().Be("cancelled");
        cancelled.CanCancel.Should().BeFalse();
        (await Slots(c, service.Id, date, booking.StaffId)).Slots.Should().Contain(s => s.Time == "15:00");
        (await c.PostJson($"/api/public/bookings/{booking.Ref}/cancel", new { phone = "+919000000001", reason = (string?)null }))
            .StatusCode.Should().Be(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Misaligned_or_unavailable_times_and_honeypot_are_rejected()
    {
        var c = factory.CreateClient();
        var service = (await Business(c)).Services.First(s => s.Name == "Follow-up session");
        var slot = (await Slots(c, service.Id, WorkingDay(2))).Slots.First(s => s.Time == "11:00");

        (await c.PostJson($"/api/public/b/{Slug}/bookings", Booking(service.Id, slot.StartAt.AddMinutes(7), "+919000000002")))
            .StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await c.PostJson($"/api/public/b/{Slug}/bookings", Booking(service.Id, slot.StartAt.AddHours(10), "+919000000002")))
            .StatusCode.Should().Be(HttpStatusCode.Conflict); // 21:00, after closing
        (await c.PostJson($"/api/public/b/{Slug}/bookings", Booking(service.Id, slot.StartAt, "+919000000002", website: "http://spam")))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Parallel_requests_for_the_same_single_staff_slot_book_it_exactly_once()
    {
        var c = factory.CreateClient();
        var service = (await Business(c)).Services.First(s => s.Name == "Sports rehab"); // Dr. Iyer only
        var slot = (await Slots(c, service.Id, WorkingDay(3))).Slots.First(s => s.Time == "12:00");

        var responses = await Task.WhenAll(Enumerable.Range(0, 12).Select(i =>
            factory.CreateClient().PostJson($"/api/public/b/{Slug}/bookings", Booking(service.Id, slot.StartAt, $"+9191000000{i:00}"))));

        responses.Count(r => r.StatusCode == HttpStatusCode.Created).Should().Be(1);
        responses.Count(r => r.StatusCode == HttpStatusCode.Conflict).Should().Be(11);
    }

    [Fact]
    public async Task Parallel_any_staff_requests_fill_each_staff_member_once()
    {
        var c = factory.CreateClient();
        var service = (await Business(c)).Services.First(s => s.Name == "Initial assessment"); // Dr. Shah + Dr. Iyer
        var slot = (await Slots(c, service.Id, WorkingDay(4))).Slots.First(s => s.Time == "16:00");
        slot.StaffIds.Should().HaveCount(2);

        var responses = await Task.WhenAll(Enumerable.Range(0, 10).Select(i =>
            factory.CreateClient().PostJson($"/api/public/b/{Slug}/bookings", Booking(service.Id, slot.StartAt, $"+9192000000{i:00}"))));

        var booked = await Task.WhenAll(responses.Where(r => r.StatusCode == HttpStatusCode.Created).Select(r => r.ReadAs<PublicBooking>()));
        booked.Should().HaveCount(2);
        booked.Select(b => b.StaffId).Should().OnlyHaveUniqueItems().And.BeEquivalentTo(slot.StaffIds);
        responses.Count(r => r.StatusCode == HttpStatusCode.Conflict).Should().Be(8);
        (await Slots(c, service.Id, WorkingDay(4))).Slots.Should().NotContain(s => s.Time == "16:00");
    }

    [Fact]
    public async Task Logged_in_owner_of_another_business_still_sees_the_public_page_they_visit()
    {
        var c = factory.CreateClient();
        var auth = await (await c.PostJson("/api/auth/login", new { email = "owner@glow-studio.demo", password = ApiFactory.DemoPassword })).ReadAs<Auth>();
        c.UseToken(auth.AccessToken);

        var b = await Business(c);
        b.Slug.Should().Be(Slug);
        b.Services.Should().Contain(s => s.Name == "Initial assessment").And.NotContain(s => s.Name == "Haircut & styling");

        // ...and their dashboard is still scoped to their own business on the next request.
        (await (await c.GetAsync("/api/services")).ReadAs<List<ServiceRow>>()).Should().Contain(s => s.Name == "Haircut & styling");
    }
}
