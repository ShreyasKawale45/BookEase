using System.Net;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;

namespace BookEase.IntegrationTests;

/// <summary>The API serving the built Angular app itself (SpaHost:RootPath), as the Windows home-server kit runs it.</summary>
public sealed class SpaHostApiFactory : ApiFactory
{
    public string Root { get; } = Directory.CreateTempSubdirectory("bookease-spa-").FullName;

    public SpaHostApiFactory()
    {
        File.WriteAllText(Path.Combine(Root, "index.html"), "<!doctype html><title>BookEase test shell</title>");
        File.WriteAllText(Path.Combine(Root, "main-ABC123.js"), "console.log('app');");
    }

    protected override void Configure(IWebHostBuilder builder) => builder.UseSetting("SpaHost:RootPath", Root);
}

public class SpaHostTests(SpaHostApiFactory factory) : IClassFixture<SpaHostApiFactory>
{
    [Theory]
    [InlineData("/")]
    [InlineData("/b/glow-studio")]
    [InlineData("/app/bookings")]
    [InlineData("/booking/BE-ABCD1234")]
    public async Task Angular_routes_get_the_app_shell_uncached(string path)
    {
        var res = await factory.CreateClient().GetAsync(path);
        res.StatusCode.Should().Be(HttpStatusCode.OK);
        (await res.Content.ReadAsStringAsync()).Should().Contain("BookEase test shell");
        res.Headers.CacheControl!.NoCache.Should().BeTrue();
        res.Headers.GetValues("X-Content-Type-Options").Should().Contain("nosniff");
    }

    [Fact]
    public async Task Build_files_are_cached_and_api_paths_are_not_swallowed()
    {
        var c = factory.CreateClient();
        var js = await c.GetAsync("/main-ABC123.js");
        js.StatusCode.Should().Be(HttpStatusCode.OK);
        js.Headers.CacheControl!.MaxAge.Should().Be(TimeSpan.FromDays(365));

        (await c.GetAsync("/api/no-such-endpoint")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await c.PostAsync("/some/page", null)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await c.GetAsync("/api/public/demos")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await c.GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);
    }
}
