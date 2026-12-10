using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using BookEase.Application.Features.Billing;
using BookEase.Application.Features.Payments;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace BookEase.Infrastructure.Payments;

/// <summary>Razorpay Subscriptions API (https://razorpay.com/docs/api/payments/subscriptions/) with BookEase's own platform keys.</summary>
public sealed class RazorpayBillingGateway(HttpClient http, IOptions<BillingOptions> options, ILogger<RazorpayBillingGateway> logger) : IBillingGateway
{
    public async Task<BillingSubscriptionInfo> CreateSubscriptionAsync(string planId, int totalCount, IReadOnlyDictionary<string, string> notes, CancellationToken ct) =>
        Parse(await SendAsync(HttpMethod.Post, "subscriptions", new { plan_id = planId, total_count = totalCount, customer_notify = 1, notes }, ct));

    public async Task<BillingSubscriptionInfo> FetchSubscriptionAsync(string subscriptionId, CancellationToken ct) =>
        Parse(await SendAsync(HttpMethod.Get, "subscriptions/" + Uri.EscapeDataString(subscriptionId), null, ct));

    public async Task<BillingSubscriptionInfo> CancelSubscriptionAsync(string subscriptionId, bool atCycleEnd, CancellationToken ct) =>
        Parse(await SendAsync(HttpMethod.Post, $"subscriptions/{Uri.EscapeDataString(subscriptionId)}/cancel",
            new { cancel_at_cycle_end = atCycleEnd ? 1 : 0 }, ct));

    private static BillingSubscriptionInfo Parse(string raw)
    {
        using var doc = JsonDocument.Parse(raw);
        var r = doc.RootElement;
        DateTimeOffset? end = r.TryGetProperty("current_end", out var e) && e.ValueKind == JsonValueKind.Number
            ? DateTimeOffset.FromUnixTimeSeconds(e.GetInt64()) : null;
        return new BillingSubscriptionInfo(Str(r, "id")!, Str(r, "status") ?? "", Str(r, "plan_id"), end, Str(r, "short_url"), raw);
    }

    private async Task<string> SendAsync(HttpMethod method, string path, object? body, CancellationToken ct)
    {
        var o = options.Value;
        if (string.IsNullOrWhiteSpace(o.RazorpayKeyId) || string.IsNullOrWhiteSpace(o.RazorpayKeySecret))
            throw new PaymentGatewayException("Billing isn't configured.");
        using var request = new HttpRequestMessage(method, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Basic",
            Convert.ToBase64String(Encoding.UTF8.GetBytes($"{o.RazorpayKeyId}:{o.RazorpayKeySecret}")));
        if (body is not null) request.Content = JsonContent.Create(body);
        HttpStatusCode status;
        string raw;
        try
        {
            using var response = await http.SendAsync(request, ct);
            status = response.StatusCode;
            raw = await response.Content.ReadAsStringAsync(ct);
        }
        catch (HttpRequestException ex)
        {
            logger.LogWarning(ex, "Razorpay (billing) unreachable");
            throw new PaymentGatewayException("Couldn't reach Razorpay. Please try again.");
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new PaymentGatewayException("Razorpay took too long to answer. Please try again.");
        }
        if ((int)status < 400) return raw;
        logger.LogWarning("Razorpay billing {Method} {Path} failed with {Status}: {Body}", method, path, (int)status, raw.Length > 500 ? raw[..500] : raw);
        throw new PaymentGatewayException(status == HttpStatusCode.Unauthorized
            ? "BookEase's billing keys were rejected by Razorpay."
            : "Razorpay couldn't start the subscription. Please try again.");
    }

    private static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}

public sealed class SubscriptionExpiryJob(MediatR.ISender sender)
{
    public Task RunAsync() => sender.Send(new ExpireSubscriptionsCommand());
}
