using System.Net;
using System.Text.Json;
using FluentAssertions;

namespace BookEase.IntegrationTests;

public sealed record ThemeSettings(string Trade, string? Primary, string? Accent, string Appearance);
public sealed record DemoBusiness(string Trade, string Slug, string Name, string? City);
public sealed record ThemedBusiness(string Slug, string Trade, string? ThemeOverrides);

/// <summary>Phase 6: owner brand colour / appearance on top of the trade theme, and the public demo list.</summary>
public class ThemeApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private async Task<HttpClient> Owner(string slug)
    {
        var c = factory.CreateClient();
        var auth = await (await c.PostJson("/api/auth/login", new { email = $"owner@{slug}.demo", password = ApiFactory.DemoPassword })).ReadAs<Auth>();
        c.UseToken(auth.AccessToken);
        return c;
    }

    [Fact]
    public async Task Owner_sets_brand_colour_and_appearance_and_public_pages_and_session_see_it()
    {
        var c = await Owner("pawfect");

        var initial = await (await c.GetAsync("/api/settings/theme")).ReadAs<ThemeSettings>();
        initial.Should().Be(new ThemeSettings("pet", null, null, "auto"));

        var saved = await (await c.PutJson("/api/settings/theme", new { primary = "#0f766e ", accent = "", appearance = "Dark" })).ReadAs<ThemeSettings>();
        saved.Should().Be(new ThemeSettings("pet", "#0F766E", null, "dark"));

        var page = await (await factory.CreateClient().GetAsync("/api/public/b/pawfect")).ReadAs<ThemedBusiness>();
        using (var doc = JsonDocument.Parse(page.ThemeOverrides!))
        {
            doc.RootElement.GetProperty("primary").GetString().Should().Be("#0F766E");
            doc.RootElement.GetProperty("appearance").GetString().Should().Be("dark");
            doc.RootElement.TryGetProperty("accent", out _).Should().BeFalse();
        }

        var me = await (await c.GetAsync("/api/auth/me")).ReadAs<Me>();
        me.Business!.ThemeOverrides.Should().Contain("#0F766E");

        // Back to the trade theme: nothing stored.
        var reset = await (await c.PutJson("/api/settings/theme", new { primary = (string?)null, accent = (string?)null, appearance = "auto" })).ReadAs<ThemeSettings>();
        reset.Should().Be(new ThemeSettings("pet", null, null, "auto"));
        (await (await factory.CreateClient().GetAsync("/api/public/b/pawfect")).ReadAs<ThemedBusiness>()).ThemeOverrides.Should().BeNull();
    }

    [Fact]
    public async Task Invalid_theme_values_are_rejected()
    {
        var c = await Owner("roadready");
        var res = await c.PutJson("/api/settings/theme", new { primary = "orange", accent = "#12345", appearance = "sepia" });
        res.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var body = await res.Content.ReadAsStringAsync();
        body.Should().Contain("primary").And.Contain("accent").And.Contain("appearance");

        (await factory.CreateClient().PutJson("/api/settings/theme", new { primary = "#000000" })).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Demo_list_has_one_live_business_per_trade()
    {
        var demos = await (await factory.CreateClient().GetAsync("/api/public/demos")).ReadAs<List<DemoBusiness>>();
        demos.Select(d => d.Trade).Should().BeEquivalentTo(["salon", "physio", "tutor", "driving", "detailing", "pet"]);
        demos.Should().Contain(d => d.Slug == "glow-studio" && d.Name == "Glow Studio");
    }
}
