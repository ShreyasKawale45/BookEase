using System.Collections.Concurrent;
using System.Text.Json;
using BookEase.Application.Features.Payments;

namespace BookEase.IntegrationTests;

/// <summary>In-memory stand-in for Razorpay's REST API. Tests "pay" an order with <see cref="Pay"/> and then deliver the
/// checkout callback or a signed webhook themselves.</summary>
public sealed class FakeRazorpayGateway : IRazorpayGateway
{
    public sealed record FakeOrder(string Id, long Amount, string Currency, string Receipt, string KeyId);
    public sealed record FakePayment(string Id, string OrderId, long Amount, string Currency, string Method, string Status);

    public ConcurrentDictionary<string, FakeOrder> Orders { get; } = new();
    public ConcurrentDictionary<string, FakePayment> Payments { get; } = new();
    public ConcurrentBag<(string PaymentId, long Amount, string RefundId)> Refunds { get; } = [];
    public volatile bool FailOrders;

    private static string NewId(string prefix) => prefix + Guid.NewGuid().ToString("N")[..14];

    /// <summary>The customer completes checkout: a captured payment for the whole order.</summary>
    public FakePayment Pay(string orderId, string method = "upi", string status = "captured")
    {
        var order = Orders[orderId];
        var p = new FakePayment(NewId("pay_"), orderId, order.Amount, order.Currency, method, status);
        Payments[p.Id] = p;
        return p;
    }

    public Task<RazorpayOrder> CreateOrderAsync(RazorpayCredentials c, long amount, string currency, string receipt,
        IReadOnlyDictionary<string, string> notes, CancellationToken ct)
    {
        if (FailOrders) throw new PaymentGatewayException("Couldn't reach Razorpay. Please try again.");
        var o = new FakeOrder(NewId("order_"), amount, currency, receipt, c.KeyId);
        Orders[o.Id] = o;
        return Task.FromResult(new RazorpayOrder(o.Id, amount, currency, "created", JsonSerializer.Serialize(new { id = o.Id, amount, currency, receipt })));
    }

    public Task<RazorpayPaymentInfo> FetchPaymentAsync(RazorpayCredentials c, string paymentId, CancellationToken ct) =>
        Payments.TryGetValue(paymentId, out var p)
            ? Task.FromResult(Info(p))
            : throw new PaymentGatewayException("Razorpay: The id provided does not exist");

    public Task<RazorpayPaymentInfo> CaptureAsync(RazorpayCredentials c, string paymentId, long amount, string currency, CancellationToken ct)
    {
        var p = Payments[paymentId] with { Status = "captured" };
        Payments[paymentId] = p;
        return Task.FromResult(Info(p));
    }

    public Task<RazorpayRefundInfo> RefundAsync(RazorpayCredentials c, string paymentId, long amount, IReadOnlyDictionary<string, string> notes, CancellationToken ct)
    {
        var id = NewId("rfnd_");
        Refunds.Add((paymentId, amount, id));
        return Task.FromResult(new RazorpayRefundInfo(id, amount, "processed", JsonSerializer.Serialize(new { id, payment_id = paymentId, amount })));
    }

    public Task<bool> CheckCredentialsAsync(RazorpayCredentials c, CancellationToken ct) => Task.FromResult(c.KeySecret != "bad-secret");

    private static RazorpayPaymentInfo Info(FakePayment p) => new(p.Id, p.OrderId, p.Amount, p.Currency, p.Status, p.Method,
        JsonSerializer.Serialize(new { id = p.Id, order_id = p.OrderId, amount = p.Amount, currency = p.Currency, status = p.Status, method = p.Method }));
}
