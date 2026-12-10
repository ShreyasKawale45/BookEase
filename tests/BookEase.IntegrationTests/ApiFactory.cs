using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using BookEase.Infrastructure.Persistence;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Features.Billing;
using BookEase.Application.Features.Payments;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace BookEase.IntegrationTests;

/// <summary>Runs the real API in-process against a throwaway SQL Server database (LocalDB by default;
/// override the server with BOOKEASE_TEST_SQL, e.g. for Docker SQL Server in CI).</summary>
public class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string DemoPassword = "Demo@12345";
    private readonly string _connectionString;

    public ApiFactory()
    {
        var server = Environment.GetEnvironmentVariable("BOOKEASE_TEST_SQL")
                     ?? @"Server=(localdb)\MSSQLLocalDB;Trusted_Connection=True;TrustServerCertificate=True";
        _connectionString = $"{server};Database=BookEase_IT_{Guid.NewGuid():N}";
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        // UseSetting feeds host configuration, which Program.cs reads before Build().
        builder.UseSetting("ConnectionStrings:Default", _connectionString);
        builder.UseSetting("Jwt:SigningKey", "integration-tests-only-signing-key-0123456789abcdef");
        builder.UseSetting("Database:MigrateOnStartup", "true");
        builder.UseSetting("Seed:Enabled", "true");
        builder.UseSetting("Seed:DemoPassword", DemoPassword);
        builder.UseSetting("Auth:RefreshCookieSecure", "false"); // TestServer is plain http
        builder.UseSetting("RateLimiting:AuthPermitPerMinute", "1000");
        builder.UseSetting("RateLimiting:PublicPermitPerMinute", "10000");
        builder.UseSetting("RateLimiting:BookingPermitPerMinute", "10000");
        builder.UseSetting("Hangfire:Enabled", "false");
        builder.UseSetting("Notifications:PublicWebBaseUrl", "https://book.example.test");
        builder.UseSetting("Billing:RazorpayKeyId", FakeBillingGateway.KeyId);
        builder.UseSetting("Billing:RazorpayKeySecret", FakeBillingGateway.KeySecret);
        builder.UseSetting("Billing:RazorpayWebhookSecret", FakeBillingGateway.WebhookSecret);
        builder.UseSetting("Billing:RazorpayPlanMonthly", "plan_monthly_test");
        builder.UseSetting("Billing:RazorpayPlanYearly", "plan_yearly_test");
        Configure(builder);
        builder.ConfigureTestServices(s =>
        {
            // Never call the real Razorpay from tests.
            s.RemoveAll<IRazorpayGateway>();
            s.AddSingleton<FakeRazorpayGateway>();
            s.AddSingleton<IRazorpayGateway>(sp => sp.GetRequiredService<FakeRazorpayGateway>());
            // Capture email instead of sending it.
            s.RemoveAll<IEmailSender>();
            s.AddSingleton<FakeEmailSender>();
            s.AddSingleton<IEmailSender>(sp => sp.GetRequiredService<FakeEmailSender>());
            s.RemoveAll<IBillingGateway>();
            s.AddSingleton<FakeBillingGateway>();
            s.AddSingleton<IBillingGateway>(sp => sp.GetRequiredService<FakeBillingGateway>());
        });
    }

    /// <summary>Extra settings for a variant of the API (e.g. Free limits on).</summary>
    protected virtual void Configure(IWebHostBuilder builder) { }

    public FakeRazorpayGateway Razorpay => Services.GetRequiredService<FakeRazorpayGateway>();
    public FakeEmailSender Email => Services.GetRequiredService<FakeEmailSender>();
    public FakeBillingGateway Billing => Services.GetRequiredService<FakeBillingGateway>();

    public Task InitializeAsync() => Task.CompletedTask;

    public new async Task DisposeAsync()
    {
        using (var scope = Services.CreateScope())
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureDeletedAsync();
        await base.DisposeAsync();
    }

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) }
    };
}

/// <summary>The API with Free-plan limits enforced (Billing:EnforceFreeLimits=true).</summary>
public sealed class LimitsApiFactory : ApiFactory
{
    protected override void Configure(IWebHostBuilder builder) => builder.UseSetting("Billing:EnforceFreeLimits", "true");
}

public static class HttpExtensions
{
    public static async Task<T> ReadAs<T>(this HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode) throw new HttpRequestException($"{(int)response.StatusCode}: {body}");
        return JsonSerializer.Deserialize<T>(body, ApiFactory.Json)!;
    }

    public static Task<HttpResponseMessage> PostJson(this HttpClient c, string url, object body) =>
        c.PostAsJsonAsync(url, body, ApiFactory.Json);

    public static Task<HttpResponseMessage> PutJson(this HttpClient c, string url, object body) =>
        c.PutAsJsonAsync(url, body, ApiFactory.Json);

    public static Task<HttpResponseMessage> PatchJson(this HttpClient c, string url, object body) =>
        c.PatchAsJsonAsync(url, body, ApiFactory.Json);

    /// <summary>The machine-readable <c>code</c> extension of a ProblemDetails response (409s).</summary>
    public static async Task<string?> ProblemCode(this HttpResponseMessage response)
    {
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return doc.RootElement.TryGetProperty("code", out var code) ? code.GetString() : null;
    }

    public static void UseToken(this HttpClient c, string token) =>
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
}
