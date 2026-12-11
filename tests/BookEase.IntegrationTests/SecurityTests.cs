using System.Net;
using System.Text;
using System.Text.Json;
using FluentAssertions;

namespace BookEase.IntegrationTests;

/// <summary>
/// Phase 8 hardening: the Phase 7 records (packages, client packages, reviews) stay inside their
/// business, and a suspended business is really offline.
/// </summary>
public class SecurityTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string A = "glow-studio";
    private const string B = "pawfect";

    private static StringContent Json(object body) => new(JsonSerializer.Serialize(body, ApiFactory.Json), Encoding.UTF8, "application/json");

    private static async Task<JsonElement> Get(HttpClient c, string url)
    {
        var res = await c.GetAsync(url);
        res.EnsureSuccessStatusCode();
        return JsonDocument.Parse(await res.Content.ReadAsStringAsync()).RootElement;
    }

    private static Guid Id(JsonElement e) => e.GetProperty("id").GetGuid();

    [Fact]
    public async Task Packages_and_reviews_stay_inside_their_business()
    {
        var a = await Phase7.Owner(factory, A);
        var b = await Phase7.Owner(factory, B);

        var package = await (await a.PostJson("/api/packages", new { name = "Isolation × 2", serviceId = (Guid?)null, sessions = 2, price = 900, validityDays = 0, active = true }))
            .ReadAs<PackageRow>();
        var clientId = Id((await Get(a, "/api/clients?pageSize=1")).GetProperty("items")[0]);
        var sold = await (await a.PostJson($"/api/clients/{clientId}/packages", new { packageId = package.Id, method = "cash", reference = (string?)null }))
            .ReadAs<ClientPackageRow>();
        var bookingId = Id((await Get(a, "/api/bookings?pageSize=1")).GetProperty("items")[0]);
        var reviewId = Id((await Get(a, "/api/reviews?pageSize=1")).GetProperty("page").GetProperty("items")[0]);

        // Business B can neither see nor touch any of it.
        (await b.GetAsync("/api/packages")).Should().Match<HttpResponseMessage>(r => r.IsSuccessStatusCode);
        (await Get(b, "/api/packages")).EnumerateArray().Select(Id).Should().NotContain(package.Id);
        (await b.PutAsync($"/api/packages/{package.Id}", Json(new { name = "Hijack", serviceId = (Guid?)null, sessions = 9, price = 1, validityDays = 0, active = true })))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await b.DeleteAsync($"/api/packages/{package.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await b.GetAsync($"/api/clients/{clientId}/packages")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await b.PostJson($"/api/clients/{clientId}/packages", new { packageId = package.Id, method = "cash" })).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await b.GetAsync($"/api/bookings/{bookingId}/package-options")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await b.PostJson($"/api/bookings/{bookingId}/redeem-package", new { clientPackageId = sold.Id })).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await b.DeleteAsync($"/api/bookings/{bookingId}/redeem-package")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await b.PutAsync($"/api/reviews/{reviewId}/published", Json(new { isPublished = false }))).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await Get(b, "/api/reviews?pageSize=100")).GetProperty("page").GetProperty("items").EnumerateArray().Select(Id).Should().NotContain(reviewId);

        // A's own records are unchanged.
        (await Get(a, "/api/packages")).EnumerateArray().Should().Contain(p => Id(p) == package.Id && p.GetProperty("name").GetString() == "Isolation × 2");
        (await a.GetAsync($"/api/reviews?published=true&pageSize=100")).IsSuccessStatusCode.Should().BeTrue();
    }

    [Fact]
    public async Task Staff_and_anonymous_users_cannot_reach_owner_only_or_admin_endpoints()
    {
        var anonymous = factory.CreateClient();
        foreach (var url in new[] { "/api/packages", "/api/reviews", "/api/analytics", "/api/billing", "/api/admin/stats" })
            (await anonymous.GetAsync(url)).StatusCode.Should().Be(HttpStatusCode.Unauthorized, url);

        var owner = await Phase7.Owner(factory, B);
        foreach (var url in new[] { "/api/admin/stats", "/api/admin/businesses", "/api/admin/subscriptions" })
            (await owner.GetAsync(url)).StatusCode.Should().Be(HttpStatusCode.Forbidden, url);
        (await owner.PatchAsync($"/api/admin/businesses/{Guid.NewGuid()}", Json(new { isActive = false }))).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Suspended_business_is_offline_and_its_owner_loses_the_dashboard()
    {
        var admin = await Phase7.Login(factory, "admin@bookease.demo");
        var id = (await (await admin.GetAsync($"/api/admin/businesses?search={A}")).ReadAs<Paged<AdminBusiness>>()).Items.Single(x => x.Slug == A).Id;
        var signedIn = await Phase7.Owner(factory, A); // token issued before the suspension
        var serviceId = Id((await Get(signedIn, "/api/services"))[0]);

        (await admin.PatchAsync($"/api/admin/businesses/{id}", Json(new { isActive = false, reason = "Test" }))).EnsureSuccessStatusCode();
        try
        {
            var anonymous = factory.CreateClient();
            (await anonymous.GetAsync($"/api/public/b/{A}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await anonymous.GetAsync($"/api/public/b/{A}/availability?serviceIds={serviceId}&date={DateTime.UtcNow.AddDays(2):yyyy-MM-dd}"))
                .StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await anonymous.GetAsync($"/api/public/b/{A}/reviews")).StatusCode.Should().Be(HttpStatusCode.NotFound);

            // A fresh login has no business; the token from before the suspension stops working too.
            var fresh = await Phase7.Owner(factory, A);
            (await (await fresh.GetAsync("/api/auth/me")).ReadAs<Me>()).Business.Should().BeNull();
            (await fresh.GetAsync("/api/bookings")).IsSuccessStatusCode.Should().BeFalse();
            (await signedIn.GetAsync("/api/bookings")).IsSuccessStatusCode.Should().BeFalse();
        }
        finally
        {
            (await admin.PatchAsync($"/api/admin/businesses/{id}", Json(new { isActive = true }))).EnsureSuccessStatusCode();
        }
        (await (await (await Phase7.Owner(factory, A)).GetAsync("/api/auth/me")).ReadAs<Me>()).Business.Should().NotBeNull();
    }
}
