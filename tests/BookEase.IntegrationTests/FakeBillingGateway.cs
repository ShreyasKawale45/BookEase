using System.Collections.Concurrent;
using BookEase.Application.Features.Billing;
using BookEase.Application.Features.Payments;

namespace BookEase.IntegrationTests;

/// <summary>In-memory Razorpay Subscriptions for the platform billing tests.</summary>
public sealed class FakeBillingGateway : IBillingGateway
{
    public const string KeyId = "rzp_test_platform";
    public const string KeySecret = "platform_key_secret_for_tests";
    public const string WebhookSecret = "platform_webhook_secret_for_tests";

    public sealed record FakeSubscription(string Id, string PlanId, string Status, DateTimeOffset? CurrentEnd, bool CancelAtCycleEnd);
    public ConcurrentDictionary<string, FakeSubscription> Subscriptions { get; } = new();

    /// <summary>The customer completes checkout: the subscription is active for a month.</summary>
    public (string PaymentId, string Signature) Pay(string subscriptionId)
    {
        var s = Subscriptions[subscriptionId];
        Subscriptions[subscriptionId] = s with { Status = "active", CurrentEnd = DateTimeOffset.UtcNow.AddDays(30) };
        var paymentId = "pay_" + Guid.NewGuid().ToString("N")[..14];
        return (paymentId, RazorpaySignature.Compute($"{paymentId}|{subscriptionId}", KeySecret));
    }

    private static BillingSubscriptionInfo Info(FakeSubscription s) => new(s.Id, s.Status, s.PlanId, s.CurrentEnd, $"https://rzp.io/i/{s.Id}", "{}");

    public Task<BillingSubscriptionInfo> CreateSubscriptionAsync(string planId, int totalCount, IReadOnlyDictionary<string, string> notes, CancellationToken ct)
    {
        var s = new FakeSubscription("sub_" + Guid.NewGuid().ToString("N")[..14], planId, "created", null, false);
        Subscriptions[s.Id] = s;
        return Task.FromResult(Info(s));
    }

    public Task<BillingSubscriptionInfo> FetchSubscriptionAsync(string subscriptionId, CancellationToken ct) =>
        Subscriptions.TryGetValue(subscriptionId, out var s) ? Task.FromResult(Info(s)) : throw new PaymentGatewayException("Not found");

    public Task<BillingSubscriptionInfo> CancelSubscriptionAsync(string subscriptionId, bool atCycleEnd, CancellationToken ct)
    {
        var s = Subscriptions[subscriptionId] with { CancelAtCycleEnd = atCycleEnd };
        if (!atCycleEnd) s = s with { Status = "cancelled" };
        Subscriptions[subscriptionId] = s;
        return Task.FromResult(Info(s));
    }
}
