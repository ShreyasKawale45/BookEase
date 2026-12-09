using System.Net;
using FluentAssertions;

namespace BookEase.IntegrationTests;

public class ApiFlowTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static object Onboarding(string slug, string trade = "salon") => new
    {
        trade, name = $"Test {slug}", slug, phone = "+91 98765 43210", city = "Mumbai",
        timeZoneId = "Asia/Kolkata", currency = "INR",
        hours = new[] { new Hours(1, "10:00", "19:00"), new Hours(2, "10:00", "19:00") },
        services = new[] { new { name = "Haircut", category = "Hair", durationMin = 45, price = 600 } }
    };

    private async Task<(HttpClient client, Auth auth)> NewOwnerAsync(string slug, string trade = "salon")
    {
        var client = factory.CreateClient();
        var reg = await (await client.PostJson("/api/auth/register",
            new { fullName = "Owner " + slug, email = $"{slug}@example.com", password = "Passw0rdX" })).ReadAs<Auth>();
        reg.User.Business.Should().BeNull();
        client.UseToken(reg.AccessToken);

        var auth = await (await client.PostJson("/api/onboarding/business", Onboarding(slug, trade))).ReadAs<Auth>();
        client.UseToken(auth.AccessToken);
        return (client, auth);
    }

    [Fact]
    public async Task Demo_businesses_for_all_six_trades_are_seeded_and_can_log_in()
    {
        var client = factory.CreateClient();
        foreach (var (slug, trade) in new[] { ("glow-studio", "salon"), ("revive-physio", "physio"), ("brightminds", "tutor"),
                     ("roadready", "driving"), ("aqua-armour", "detailing"), ("pawfect", "pet") })
        {
            var auth = await (await client.PostJson("/api/auth/login", new { email = $"owner@{slug}.demo", password = ApiFactory.DemoPassword })).ReadAs<Auth>();
            auth.User.Business!.Trade.Should().Be(trade);
            client.UseToken(auth.AccessToken);
            (await (await client.GetAsync("/api/services")).ReadAs<List<ServiceRow>>()).Should().HaveCountGreaterThanOrEqualTo(3);
            (await (await client.GetAsync("/api/staff")).ReadAs<List<StaffRow>>()).Should().OnlyContain(s => s.Hours.Count > 0);
        }
    }

    [Fact]
    public async Task Onboarding_then_services_and_staff_crud()
    {
        var (client, auth) = await NewOwnerAsync("crud-salon");
        auth.User.Roles.Should().Contain("Owner");

        var staff = await (await client.GetAsync("/api/staff")).ReadAs<List<StaffRow>>();
        staff.Should().ContainSingle().Which.Hours.Should().HaveCount(2);
        var ownerStaff = staff[0];

        // create service
        var created = await client.PostJson("/api/services", new
        {
            name = "Hair colour", category = "Colour", durationMin = 90, bufferMin = 15, price = 2400,
            depositType = "percent", depositValue = 20, active = true, staffIds = new[] { ownerStaff.Id }
        });
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var colour = await created.ReadAs<ServiceRow>();
        colour.SortOrder.Should().Be(1);
        colour.StaffIds.Should().Equal(ownerStaff.Id);

        // update
        var updated = await (await client.PutJson($"/api/services/{colour.Id}", new
        {
            name = "Hair colour & gloss", category = "Colour", durationMin = 90, bufferMin = 15, price = 2600,
            depositType = "fixed", depositValue = 500, active = true, staffIds = Array.Empty<Guid>()
        })).ReadAs<ServiceRow>();
        updated.Price.Should().Be(2600);
        updated.StaffIds.Should().BeEmpty();

        // reorder: colour first
        var all = await (await client.GetAsync("/api/services")).ReadAs<List<ServiceRow>>();
        (await client.PutJson("/api/services/reorder", new { ids = all.Select(s => s.Id).Reverse() })).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await (await client.GetAsync("/api/services")).ReadAs<List<ServiceRow>>())[0].Id.Should().Be(colour.Id);

        // add staff: inherits business opening hours
        var newStaff = await (await client.PostJson("/api/staff", new
        {
            name = "Meera", color = "#f59e0b", active = true, serviceIds = new[] { colour.Id }
        })).ReadAs<StaffRow>();
        newStaff.Color.Should().Be("#F59E0B");
        newStaff.Hours.Should().HaveCount(2);

        // replace hours with a split shift
        var hours = await (await client.PutJson($"/api/staff/{newStaff.Id}/hours", new
        {
            ranges = new[] { new Hours(3, "14:00", "18:00"), new Hours(3, "09:00", "13:00") }
        })).ReadAs<List<Hours>>();
        hours.Select(h => h.Start).Should().Equal("09:00", "14:00");

        // delete
        (await client.DeleteAsync($"/api/staff/{newStaff.Id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await client.DeleteAsync($"/api/services/{colour.Id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await client.GetAsync($"/api/services/{colour.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Tenants_cannot_see_or_change_each_others_data()
    {
        var (a, _) = await NewOwnerAsync("tenant-a");
        var (b, _) = await NewOwnerAsync("tenant-b", "pet");
        var aService = (await (await a.GetAsync("/api/services")).ReadAs<List<ServiceRow>>()).Single();

        (await (await b.GetAsync("/api/services")).ReadAs<List<ServiceRow>>()).Should().NotContain(s => s.Id == aService.Id);
        (await b.GetAsync($"/api/services/{aService.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await b.DeleteAsync($"/api/services/{aService.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);

        // B cannot attach A's service to its own staff either
        var bStaff = (await (await b.GetAsync("/api/staff")).ReadAs<List<StaffRow>>()).Single();
        var attach = await b.PutJson($"/api/staff/{bStaff.Id}", new { name = "B", color = "#16A34A", active = true, serviceIds = new[] { aService.Id } });
        attach.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Dashboard_requires_a_business_and_owner_role()
    {
        var client = factory.CreateClient();
        (await client.GetAsync("/api/services")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        var reg = await (await client.PostJson("/api/auth/register",
            new { fullName = "No Biz", email = "nobiz@example.com", password = "Passw0rdX" })).ReadAs<Auth>();
        client.UseToken(reg.AccessToken);
        (await client.GetAsync("/api/services")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Duplicate_slug_and_validation_errors_return_problem_details()
    {
        var client = factory.CreateClient();
        var reg = await (await client.PostJson("/api/auth/register",
            new { fullName = "Dupe", email = "dupe@example.com", password = "Passw0rdX" })).ReadAs<Auth>();
        client.UseToken(reg.AccessToken);

        var check = await (await client.GetAsync("/api/onboarding/slug-check?slug=glow-studio")).ReadAs<Dictionary<string, object>>();
        check["available"].ToString().Should().Be("False");

        var dupe = await client.PostJson("/api/onboarding/business", Onboarding("glow-studio"));
        dupe.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await dupe.Content.ReadAsStringAsync()).Should().Contain("\"slug\"");
    }

    [Fact]
    public async Task Refresh_cookie_rotates_and_reuse_revokes_the_session()
    {
        var client = factory.CreateClient(); // handles cookies
        await client.PostJson("/api/auth/login", new { email = "owner@pawfect.demo", password = ApiFactory.DemoPassword });

        var first = await client.PostAsync("/api/auth/refresh", null);
        var oldCookie = first.RequestMessage!.Headers.GetValues("Cookie").Single();
        (await first.ReadAs<Auth>()).User.Business!.Slug.Should().Be("pawfect");

        // Replaying the rotated-out token is treated as theft: it fails and kills the family.
        var replay = factory.CreateClient(new() { HandleCookies = false });
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh");
        request.Headers.Add("Cookie", oldCookie);
        (await replay.SendAsync(request)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        (await client.PostAsync("/api/auth/refresh", null)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Logout_revokes_refresh_token()
    {
        var client = factory.CreateClient();
        await client.PostJson("/api/auth/login", new { email = "owner@roadready.demo", password = ApiFactory.DemoPassword });
        (await client.PostAsync("/api/auth/logout", null)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await client.PostAsync("/api/auth/refresh", null)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }
}
