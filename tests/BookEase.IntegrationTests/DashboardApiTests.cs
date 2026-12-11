using System.Net;
using FluentAssertions;

namespace BookEase.IntegrationTests;

/// <summary>Owner dashboard API (Phase 3) against SQL Server with the seeded demo history.
/// Writes go on days ≥ +10 (seeded history stops at +2). Revive Physio: Mon–Sat 09:00–19:00,
/// "Follow-up session" 30 min + 10 min buffer, "Sports rehab" only by Dr. Iyer.</summary>
public class DashboardApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static readonly TimeZoneInfo India = TimeZoneInfo.FindSystemTimeZoneById("Asia/Kolkata");
    private static DateOnly LocalToday => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, India).DateTime);
    private static DateTimeOffset At(DateOnly d, string hhmm) => new(d.ToDateTime(TimeOnly.Parse(hhmm)), TimeSpan.FromHours(5.5));

    /// <summary>n-th Mon–Sat day from today + 10.</summary>
    private static DateOnly WorkingDay(int n)
    {
        var d = LocalToday.AddDays(10);
        for (var found = 0; ; d = d.AddDays(1))
            if (d.DayOfWeek != DayOfWeek.Sunday && found++ == n) return d;
    }

    private async Task<HttpClient> Owner(string slug = "revive-physio")
    {
        var c = factory.CreateClient();
        var auth = await (await c.PostJson("/api/auth/login", new { email = $"owner@{slug}.demo", password = ApiFactory.DemoPassword })).ReadAs<Auth>();
        c.UseToken(auth.AccessToken);
        return c;
    }

    private static async Task<(Dictionary<string, Guid> Staff, Dictionary<string, Guid> Services)> Catalog(HttpClient c)
    {
        var staff = await (await c.GetAsync("/api/staff")).ReadAs<List<StaffRow>>();
        var services = await (await c.GetAsync("/api/services")).ReadAs<List<ServiceRow>>();
        return (staff.ToDictionary(s => s.Name, s => s.Id), services.ToDictionary(s => s.Name, s => s.Id));
    }

    private static object Manual(Guid serviceId, Guid staffId, DateTimeOffset startAt, string phone, bool allowOutsideHours = false, Guid? clientId = null) => new
    {
        serviceId, staffId, startAt, clientId, allowOutsideHours, status = "confirmed", notes = (string?)null, intake = (object?)null,
        newClient = clientId is null ? new { name = "Walk-in " + phone[^4..], phone, email = (string?)null } : null
    };

    [Fact]
    public async Task Summary_matches_the_bookings_it_summarises()
    {
        var c = await Owner();
        var s = await (await c.GetAsync("/api/dashboard/summary")).ReadAs<Summary>();

        s.Date.Should().Be(LocalToday.ToString("yyyy-MM-dd"));
        s.Currency.Should().Be("INR");
        s.Timeline.Should().BeInAscendingOrder(b => b.StartAt);
        s.Today.Total.Should().Be(s.Timeline.Count(b => b.Status != "cancelled"));
        s.Today.Cancelled.Should().Be(s.Timeline.Count(b => b.Status == "cancelled"));
        s.NextUp.Should().HaveCountLessThanOrEqualTo(5).And.OnlyContain(b => b.EndAt > DateTimeOffset.UtcNow);
        s.Stats.PeriodDays.Should().Be(7);
        s.Stats.Bookings.Value.Should().BeGreaterThan(0);
        s.Stats.Revenue.Value.Should().BeGreaterThan(0);

        // The 7-day bookings stat equals the non-cancelled bookings listed for the same local-day range.
        var from = At(LocalToday.AddDays(-6), "00:00");
        var to = At(LocalToday.AddDays(1), "00:00");
        var listed = await (await c.GetAsync($"/api/bookings?from={Uri.EscapeDataString(from.ToString("O"))}&to={Uri.EscapeDataString(to.ToString("O"))}" +
                                             "&status=pending&status=confirmed&status=completed&status=noShow&pageSize=1")).ReadAs<Paged<BookingItem>>();
        s.Stats.Bookings.Value.Should().Be(listed.Total);

        var past = LocalToday.AddDays(-3);
        if (past.DayOfWeek == DayOfWeek.Sunday) past = past.AddDays(-1); // clinic closed on Sundays
        var other = await (await c.GetAsync($"/api/dashboard/summary?date={past:yyyy-MM-dd}&periodDays=30")).ReadAs<Summary>();
        other.Stats.PeriodDays.Should().Be(30);
        other.Timeline.Should().NotBeEmpty()
            .And.OnlyContain(b => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(b.StartAt, India).DateTime) == past);
        (await c.GetAsync("/api/dashboard/summary?periodDays=500")).StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Bookings_list_filters_sorts_and_pages()
    {
        var c = await Owner();
        var (staff, _) = await Catalog(c);

        var noShows = await (await c.GetAsync("/api/bookings?status=noShow&pageSize=500")).ReadAs<Paged<BookingItem>>();
        noShows.Items.Should().NotBeEmpty().And.OnlyContain(b => b.Status == "noShow");

        var iyer = await (await c.GetAsync($"/api/bookings?staffId={staff["Dr. Iyer"]}&sort=startDesc&pageSize=20")).ReadAs<Paged<BookingItem>>();
        iyer.Items.Should().OnlyContain(b => b.StaffName == "Dr. Iyer").And.BeInDescendingOrder(b => b.StartAt);

        var page1 = await (await c.GetAsync("/api/bookings?pageSize=10&page=1")).ReadAs<Paged<BookingItem>>();
        var page2 = await (await c.GetAsync("/api/bookings?pageSize=10&page=2")).ReadAs<Paged<BookingItem>>();
        page1.Total.Should().Be(page2.Total).And.BeGreaterThan(20);
        page1.Items.Select(b => b.Id).Should().NotIntersectWith(page2.Items.Select(b => b.Id));

        var one = page1.Items[0];
        var byRef = await (await c.GetAsync($"/api/bookings?search={one.Ref.ToLowerInvariant()}")).ReadAs<Paged<BookingItem>>();
        byRef.Items.Should().ContainSingle(b => b.Id == one.Id);

        // A ref's digits must not be read as a phone number (BE-E25SPE5E is not a search for "255"):
        // give another client a phone that contains a ref's digits, then search for that ref.
        var (_, services) = await Catalog(c);
        static string Digits(string s) => new(s.Where(char.IsAsciiDigit).ToArray());
        var all = (await (await c.GetAsync("/api/bookings?pageSize=500")).ReadAs<Paged<BookingItem>>()).Items;
        var target = all.First(b => Digits(b.Ref).Length >= 3);
        var phone = "+91 9" + Digits(target.Ref).PadRight(9, '0');
        (await c.PostJson("/api/bookings", Manual(services["Follow-up session"], staff["Dr. Shah"], At(WorkingDay(9), "21:00"), phone, allowOutsideHours: true)))
            .StatusCode.Should().Be(HttpStatusCode.Created);
        var exact = await (await c.GetAsync($"/api/bookings?search={target.Ref}&pageSize=500")).ReadAs<Paged<BookingItem>>();
        exact.Items.Should().ContainSingle().Which.Ref.Should().Be(target.Ref);
        var clientHits = await (await c.GetAsync($"/api/clients?search={target.Ref}&pageSize=100")).Content.ReadAsStringAsync();
        clientHits.Should().NotContain(Digits(phone)[2..]);
        var tail = one.ClientPhone[^6..];
        var byPhone = await (await c.GetAsync($"/api/bookings?search={tail}&pageSize=500")).ReadAs<Paged<BookingItem>>();
        byPhone.Items.Should().OnlyContain(b => b.ClientPhone.Contains(tail));

        (await c.GetAsync("/api/bookings?pageSize=501")).StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Manual_bookings_respect_conflicts_buffers_and_hours()
    {
        var c = await Owner();
        var (staff, services) = await Catalog(c);
        var day = WorkingDay(0);
        var shah = staff["Dr. Shah"];
        var followUp = services["Follow-up session"];

        var created = await c.PostJson("/api/bookings", Manual(followUp, shah, At(day, "10:00"), "+91 93000 00001"));
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var detail = await created.ReadAs<BookingDetail>();
        detail.Booking.Source.Should().Be("manual");
        detail.Booking.EndAt.Should().Be(At(day, "10:30"));
        detail.History.Should().ContainSingle(e => e.Action == "created_manual");

        var overlap = await c.PostJson("/api/bookings", Manual(followUp, shah, At(day, "10:15"), "+91 93000 00002"));
        overlap.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await overlap.ProblemCode()).Should().Be("slot_taken");
        // 10:30 collides with the first booking's 10-minute buffer; 10:40 is free.
        (await (await c.PostJson("/api/bookings", Manual(followUp, shah, At(day, "10:30"), "+91 93000 00002"))).ProblemCode()).Should().Be("slot_taken");
        (await c.PostJson("/api/bookings", Manual(followUp, shah, At(day, "10:40"), "+91 93000 00002"))).StatusCode.Should().Be(HttpStatusCode.Created);

        var late = await c.PostJson("/api/bookings", Manual(followUp, shah, At(day, "19:00"), "+91 93000 00003"));
        (await late.ProblemCode()).Should().Be("outside_hours");
        (await c.PostJson("/api/bookings", Manual(followUp, shah, At(day, "19:00"), "+91 93000 00003", allowOutsideHours: true)))
            .StatusCode.Should().Be(HttpStatusCode.Created);

        // Staff must offer the service.
        var rehab = await c.PostJson("/api/bookings", Manual(services["Sports rehab"], shah, At(day, "15:00"), "+91 93000 00004"));
        rehab.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await rehab.Content.ReadAsStringAsync()).Should().Contain("staffId");

        // Same phone, different formatting → the existing client is reused.
        var again = await (await c.PostJson("/api/bookings", Manual(followUp, shah, At(day, "12:00"), "9300000001"))).ReadAs<BookingDetail>();
        again.Booking.ClientId.Should().Be(detail.Booking.ClientId);
    }

    [Fact]
    public async Task Moving_and_status_changes_are_checked_and_audited()
    {
        var c = await Owner();
        var (staff, services) = await Catalog(c);
        var day = WorkingDay(1);
        var followUp = services["Follow-up session"];

        var a = (await (await c.PostJson("/api/bookings", Manual(followUp, staff["Dr. Shah"], At(day, "11:00"), "+91 93100 00001"))).ReadAs<BookingDetail>()).Booking;
        var b = (await (await c.PostJson("/api/bookings", Manual(followUp, staff["Dr. Iyer"], At(day, "11:00"), "+91 93100 00002"))).ReadAs<BookingDetail>()).Booking;

        // Drag A onto B's column at the same time → taken; a bit later → fine, length kept.
        var clash = await c.PatchJson($"/api/bookings/{a.Id}/schedule", new { startAt = At(day, "11:15"), staffId = staff["Dr. Iyer"], allowOutsideHours = false });
        (await clash.ProblemCode()).Should().Be("slot_taken");
        var moved = await (await c.PatchJson($"/api/bookings/{a.Id}/schedule",
            new { startAt = At(day, "11:45"), staffId = staff["Dr. Iyer"], allowOutsideHours = false })).ReadAs<BookingItem>();
        moved.StaffId.Should().Be(staff["Dr. Iyer"]);
        moved.EndAt.Should().Be(At(day, "12:15"));
        (await (await c.PatchJson($"/api/bookings/{a.Id}/schedule", new { startAt = At(day, "08:00"), staffId = staff["Dr. Iyer"], allowOutsideHours = false }))
            .ProblemCode()).Should().Be("outside_hours");

        // Future bookings can't be completed / no-show yet.
        (await (await c.PatchJson($"/api/bookings/{a.Id}/status", new { status = "completed", reason = (string?)null })).ProblemCode())
            .Should().Be("not_changeable");

        // Cancel B, fill its slot, then re-activating B conflicts.
        (await (await c.PatchJson($"/api/bookings/{b.Id}/status", new { status = "cancelled", reason = "Called to cancel" })).ReadAs<BookingItem>())
            .Status.Should().Be("cancelled");
        (await c.PostJson("/api/bookings", Manual(followUp, staff["Dr. Iyer"], At(day, "11:00"), "+91 93100 00003"))).StatusCode.Should().Be(HttpStatusCode.Created);
        (await (await c.PatchJson($"/api/bookings/{b.Id}/status", new { status = "confirmed", reason = (string?)null })).ProblemCode())
            .Should().Be("slot_taken");

        // A cancelled booking can't be dragged.
        (await (await c.PatchJson($"/api/bookings/{b.Id}/schedule", new { startAt = At(day, "15:00"), staffId = staff["Dr. Iyer"], allowOutsideHours = false }))
            .ProblemCode()).Should().Be("not_changeable");

        (await (await c.PatchJson($"/api/bookings/{a.Id}/notes", new { notes = "Bring MRI report" })).ReadAs<BookingItem>()).Should().NotBeNull();
        var history = (await (await c.GetAsync($"/api/bookings/{a.Id}")).ReadAs<BookingDetail>()).History.Select(e => e.Action);
        history.Should().ContainInOrder("created_manual", "moved");
        (await (await c.GetAsync($"/api/bookings/{b.Id}")).ReadAs<BookingDetail>()).History.Select(e => e.Action).Should().Contain("status_changed");
    }

    [Fact]
    public async Task Past_bookings_can_be_completed_or_marked_no_show()
    {
        var c = await Owner();
        var past = await (await c.GetAsync($"/api/bookings?status=completed&to={Uri.EscapeDataString(DateTimeOffset.UtcNow.AddDays(-1).ToString("O"))}&pageSize=1"))
            .ReadAs<Paged<BookingItem>>();
        var b = past.Items.Single();
        (await (await c.PatchJson($"/api/bookings/{b.Id}/status", new { status = "noShow", reason = (string?)null })).ReadAs<BookingItem>())
            .Status.Should().Be("noShow");
        (await c.PatchJson($"/api/bookings/{b.Id}/status", new { status = "pendingPayment", reason = (string?)null }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Clients_list_profile_crud_and_export()
    {
        var c = await Owner();

        var list = await (await c.GetAsync("/api/clients?sort=totalSpentDesc&pageSize=5")).ReadAs<Paged<ClientItem>>();
        list.Total.Should().BeGreaterThan(20);
        list.Items.Should().BeInDescendingOrder(x => x.TotalSpent);
        (await (await c.GetAsync("/api/clients/tags")).ReadAs<List<string>>()).Should().Contain(new[] { "knee", "back" });
        (await (await c.GetAsync("/api/clients?tag=knee")).ReadAs<Paged<ClientItem>>()).Items.Should().OnlyContain(x => x.Tags.Contains("knee"));

        var priya = (await (await c.GetAsync("/api/clients?search=Priya%20Nair")).ReadAs<Paged<ClientItem>>()).Items.Single();
        var profile = await (await c.GetAsync($"/api/clients/{priya.Id}")).ReadAs<ClientProfile>();
        profile.CustomFields["bodyArea"].GetString().Should().Be("Knee");
        profile.History.Should().NotBeEmpty().And.BeInDescendingOrder(h => h.StartAt).And.OnlyContain(h => h.ClientId == priya.Id);
        profile.Stats.Visits.Should().Be(profile.History.Count(h => h.Status == "completed"));
        profile.Stats.TotalSpent.Should().Be(profile.History.Sum(h => h.PaidAmount));

        var body = new
        {
            name = "Meera Sen", phone = "+91 94000 00001", email = "meera@example.com", notes = "Prefers mornings",
            tags = new[] { "post-op", "Post-op", " vip " }, customFields = new Dictionary<string, object?> { ["bodyArea"] = "Hip", ["painLevel"] = 3, ["referral"] = "" }
        };
        var created = await c.PostJson("/api/clients", body);
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var meera = await created.ReadAs<ClientProfile>();
        meera.Phone.Should().Be("+919400000001");
        meera.Tags.Should().Equal("post-op", "vip");
        meera.CustomFields.Keys.Should().BeEquivalentTo("bodyArea", "painLevel");
        meera.Stats.Visits.Should().Be(0);

        var dup = await c.PostJson("/api/clients",
            new { name = "Other", phone = "094000 00001", email = (string?)null, notes = (string?)null, tags = (string[]?)null, customFields = (object?)null });
        dup.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await dup.ProblemCode()).Should().Be("duplicate_phone");

        var updated = await (await c.PutJson($"/api/clients/{meera.Id}", new
        {
            name = "Meera Sen", phone = "+91 94000 00001", email = (string?)null, notes = (string?)null,
            tags = new[] { "post-op" }, customFields = new Dictionary<string, object?> { ["bodyArea"] = "Hip", ["painLevel"] = 2 }
        })).ReadAs<ClientProfile>();
        updated.Email.Should().BeNull();
        updated.CustomFields["painLevel"].GetInt32().Should().Be(2);

        (await (await c.GetAsync("/api/clients?neverVisited=true&pageSize=200")).ReadAs<Paged<ClientItem>>()).Items.Should().Contain(x => x.Id == meera.Id);

        var csv = await c.GetAsync("/api/clients/export?search=Meera%20Sen");
        csv.Content.Headers.ContentType!.MediaType.Should().Be("text/csv");
        csv.Content.Headers.ContentDisposition!.FileName.Should().StartWith("clients-revive-physio-");
        var text = (await csv.Content.ReadAsStringAsync()).TrimStart('﻿');
        var lines = text.Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
        lines.Should().HaveCount(2);
        lines[0].Should().StartWith("Name,Phone,Email,Tags,Visits").And.Contain("bodyArea").And.Contain("painLevel");
        lines[1].Should().StartWith("Meera Sen,+919400000001,,post-op,0");

        (await c.DeleteAsync($"/api/clients/{meera.Id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        var withBookings = await c.DeleteAsync($"/api/clients/{priya.Id}");
        withBookings.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await withBookings.ProblemCode()).Should().Be("has_bookings");
    }

    [Fact]
    public async Task Another_business_cannot_see_or_change_these_records()
    {
        var physio = await Owner();
        var booking = (await (await physio.GetAsync("/api/bookings?pageSize=1")).ReadAs<Paged<BookingItem>>()).Items.Single();

        var salon = await Owner("glow-studio");
        (await salon.GetAsync($"/api/bookings/{booking.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await salon.GetAsync($"/api/clients/{booking.ClientId}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await salon.PatchJson($"/api/bookings/{booking.Id}/status", new { status = "cancelled", reason = (string?)null }))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await (await salon.GetAsync($"/api/bookings?clientId={booking.ClientId}")).ReadAs<Paged<BookingItem>>()).Total.Should().Be(0);
        (await (await salon.GetAsync("/api/clients?search=Priya%20Nair")).ReadAs<Paged<ClientItem>>()).Total.Should().Be(0);

        (await factory.CreateClient().GetAsync("/api/dashboard/summary")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }
}
