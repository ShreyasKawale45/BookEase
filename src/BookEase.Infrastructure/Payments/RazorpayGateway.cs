using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using BookEase.Application.Features.Payments;
using Microsoft.Extensions.Logging;

namespace BookEase.Infrastructure.Payments;

/// <summary>
/// Razorpay REST API (https://razorpay.com/docs/api/) over HttpClient. Credentials are passed per call because every
/// business has its own account; the official .NET SDK keeps keys in static fields, which is unsafe across tenants.
/// </summary>
public sealed class RazorpayGateway(HttpClient http, ILogger<RazorpayGateway> logger) : IRazorpayGateway
{
    public async Task<RazorpayOrder> CreateOrderAsync(RazorpayCredentials c, long amount, string currency, string receipt,
        IReadOnlyDictionary<string, string> notes, CancellationToken ct)
    {
        var raw = await SendAsync(c, HttpMethod.Post, "orders", new { amount, currency, receipt, notes }, ct);
        using var doc = JsonDocument.Parse(raw);
        var r = doc.RootElement;
        return new RazorpayOrder(Str(r, "id")!, r.GetProperty("amount").GetInt64(), Str(r, "currency")!, Str(r, "status") ?? "created", raw);
    }

    public async Task<RazorpayPaymentInfo> FetchPaymentAsync(RazorpayCredentials c, string paymentId, CancellationToken ct) =>
        ParsePayment(await SendAsync(c, HttpMethod.Get, "payments/" + Uri.EscapeDataString(paymentId), null, ct));

    public async Task<RazorpayPaymentInfo> CaptureAsync(RazorpayCredentials c, string paymentId, long amount, string currency, CancellationToken ct) =>
        ParsePayment(await SendAsync(c, HttpMethod.Post, $"payments/{Uri.EscapeDataString(paymentId)}/capture", new { amount, currency }, ct));

    public async Task<RazorpayRefundInfo> RefundAsync(RazorpayCredentials c, string paymentId, long amount,
        IReadOnlyDictionary<string, string> notes, CancellationToken ct)
    {
        var raw = await SendAsync(c, HttpMethod.Post, $"payments/{Uri.EscapeDataString(paymentId)}/refund", new { amount, notes }, ct);
        using var doc = JsonDocument.Parse(raw);
        var r = doc.RootElement;
        return new RazorpayRefundInfo(Str(r, "id")!, r.GetProperty("amount").GetInt64(), Str(r, "status") ?? "pending", raw);
    }

    public async Task<bool> CheckCredentialsAsync(RazorpayCredentials c, CancellationToken ct)
    {
        var (status, _) = await RawAsync(c, HttpMethod.Get, "orders?count=1", null, ct);
        if (status is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden) return false;
        if ((int)status >= 400) throw new PaymentGatewayException($"Razorpay answered {(int)status}. Try again in a minute.");
        return true;
    }

    private static RazorpayPaymentInfo ParsePayment(string raw)
    {
        using var doc = JsonDocument.Parse(raw);
        var r = doc.RootElement;
        return new RazorpayPaymentInfo(Str(r, "id")!, Str(r, "order_id"), r.GetProperty("amount").GetInt64(), Str(r, "currency") ?? "INR",
            Str(r, "status") ?? "", Str(r, "method"), raw);
    }

    private async Task<string> SendAsync(RazorpayCredentials c, HttpMethod method, string path, object? body, CancellationToken ct)
    {
        var (status, raw) = await RawAsync(c, method, path, body, ct);
        if ((int)status < 400) return raw;
        if (status == HttpStatusCode.Unauthorized) throw new PaymentGatewayException("Razorpay rejected this business's API keys.");
        var description = ErrorDescription(raw);
        logger.LogWarning("Razorpay {Method} {Path} failed with {Status}: {Description}", method, path, (int)status, description);
        throw new PaymentGatewayException("Razorpay: " + (description ?? $"request failed ({(int)status})."));
    }

    private async Task<(HttpStatusCode Status, string Raw)> RawAsync(RazorpayCredentials c, HttpMethod method, string path, object? body, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(method, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Basic",
            Convert.ToBase64String(Encoding.UTF8.GetBytes($"{c.KeyId}:{c.KeySecret}")));
        if (body is not null) request.Content = JsonContent.Create(body);
        try
        {
            using var response = await http.SendAsync(request, ct);
            return (response.StatusCode, await response.Content.ReadAsStringAsync(ct));
        }
        catch (HttpRequestException ex)
        {
            logger.LogWarning(ex, "Razorpay unreachable");
            throw new PaymentGatewayException("Couldn't reach Razorpay. Please try again.");
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new PaymentGatewayException("Razorpay took too long to answer. Please try again.");
        }
    }

    private static string? ErrorDescription(string raw)
    {
        try
        {
            using var doc = JsonDocument.Parse(raw);
            return doc.RootElement.TryGetProperty("error", out var e) ? Str(e, "description") : null;
        }
        catch (JsonException) { return null; }
    }

    private static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}
