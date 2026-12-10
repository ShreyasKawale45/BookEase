using System.Text.Json;
using BookEase.Application.Common;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Features.Bookings;
using BookEase.Application.Features.Payments;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace BookEase.Application.Features.Billing;

// ---------- Gateway (BookEase's own Razorpay account) ----------

/// <summary>Razorpay subscription as the API reports it. Status: created, authenticated, active, pending, halted, cancelled,
/// completed, expired, paused.</summary>
public sealed record BillingSubscriptionInfo(string Id, string Status, string? PlanId, DateTimeOffset? CurrentEnd, string? ShortUrl, string Raw);

/// <summary>Razorpay Subscriptions API with the platform keys from <see cref="BillingOptions"/>. Throws <see cref="PaymentGatewayException"/>.</summary>
public interface IBillingGateway
{
    Task<BillingSubscriptionInfo> CreateSubscriptionAsync(string planId, int totalCount, IReadOnlyDictionary<string, string> notes, CancellationToken ct);
    Task<BillingSubscriptionInfo> FetchSubscriptionAsync(string subscriptionId, CancellationToken ct);
    Task<BillingSubscriptionInfo> CancelSubscriptionAsync(string subscriptionId, bool atCycleEnd, CancellationToken ct);
}

// ---------- DTOs ----------
public sealed record SubscriptionDto(
    Guid Id, BillingInterval Interval, SubscriptionStatus Status, decimal Amount, string Currency, DateTimeOffset? CurrentPeriodEnd,
    bool CancelAtPeriodEnd, DateTimeOffset CreatedAt);

public sealed record BillingPricesDto(decimal Monthly, decimal Yearly, string Currency);

/// <summary>OnlineUpgradeAvailable: platform Razorpay keys and plans are configured, so "Upgrade" can take payment.</summary>
public sealed record BillingDto(
    SubscriptionPlan Plan, PlanUsageDto Usage, SubscriptionDto? Subscription, bool OnlineUpgradeAvailable, BillingPricesDto Prices);

public sealed record SubscribeRequest(BillingInterval Interval);

/// <summary>Options for Razorpay Checkout in subscription mode.</summary>
public sealed record BillingCheckoutDto(string KeyId, string SubscriptionId, string Name, string Description, decimal Amount, string Currency,
    string? PrefillName, string? PrefillEmail, string? PrefillContact);

public sealed record VerifySubscriptionRequest(string RazorpayPaymentId, string RazorpaySubscriptionId, string RazorpaySignature);

public sealed record GetBillingQuery : IRequest<BillingDto>;
public sealed record SubscribeCommand(SubscribeRequest Body) : IRequest<BillingCheckoutDto>;
public sealed record VerifySubscriptionCommand(VerifySubscriptionRequest Body) : IRequest<BillingDto>;
public sealed record CancelSubscriptionCommand : IRequest<BillingDto>;
public sealed record ProcessBillingWebhookCommand(string Body, IReadOnlyDictionary<string, string> Headers) : IRequest<WebhookOutcome>;
/// <summary>Daily: businesses whose paid period has ended without renewal go back to Free.</summary>
public sealed record ExpireSubscriptionsCommand : IRequest<int>;

// ---------- Shared ----------
public sealed class BillingService(IAppDbContext db, PlanGate plan, IOptions<BillingOptions> options, TimeProvider clock)
{
    public BillingOptions O => options.Value;

    public static SubscriptionDto ToDto(Subscription s) =>
        new(s.Id, s.Interval, s.Status, s.Amount, s.Currency, s.CurrentPeriodEnd, s.CancelAtPeriodEnd, s.CreatedAt);

    /// <summary>The subscription to show: the newest one that got past checkout.</summary>
    public Task<Subscription?> CurrentAsync(Guid businessId, CancellationToken ct) =>
        db.Subscriptions.IgnoreQueryFilters().Where(s => s.BusinessId == businessId && s.Status != SubscriptionStatus.Created)
            .OrderByDescending(s => s.CreatedAt).FirstOrDefaultAsync(ct);

    public async Task<BillingDto> BuildAsync(Business b, CancellationToken ct)
    {
        var sub = await CurrentAsync(b.Id, ct);
        return new BillingDto(b.Plan, await plan.UsageAsync(b, ct), sub is null ? null : ToDto(sub), O.OnlineUpgradeAvailable,
            new BillingPricesDto(O.ProMonthlyPrice, O.ProYearlyPrice, O.Currency));
    }

    public static SubscriptionStatus MapStatus(string status) => status switch
    {
        "active" or "authenticated" or "pending" => SubscriptionStatus.Active,
        "halted" => SubscriptionStatus.Halted,
        "cancelled" => SubscriptionStatus.Cancelled,
        "completed" => SubscriptionStatus.Completed,
        "expired" => SubscriptionStatus.Expired,
        _ => SubscriptionStatus.Created
    };

    /// <summary>Applies what Razorpay reports to our row and the business's plan.</summary>
    public async Task ApplyAsync(Subscription s, BillingSubscriptionInfo info, string source, CancellationToken ct)
    {
        var business = await db.Businesses.FirstAsync(b => b.Id == s.BusinessId, ct);
        var now = clock.GetUtcNow();
        var before = s.Status;
        s.Status = MapStatus(info.Status);
        if (info.CurrentEnd is { } end) s.CurrentPeriodEnd = end;
        if (s.Status == SubscriptionStatus.Cancelled) s.CancelledAt ??= now;

        var planBefore = business.Plan;
        // Pro while the subscription is live, or until the end of what's been paid for.
        if (s.Status == SubscriptionStatus.Active) business.Plan = SubscriptionPlan.Pro;
        else if (s.CurrentPeriodEnd is null || s.CurrentPeriodEnd <= now) business.Plan = SubscriptionPlan.Free;

        db.AuditLogs.Add(new AuditLog
        {
            BusinessId = s.BusinessId, EntityType = nameof(Subscription), EntityId = s.Id.ToString(), Action = "subscription_updated",
            Data = JsonSerializer.Serialize(new { source, from = before.ToString(), to = s.Status.ToString(), plan = business.Plan.ToString(), planBefore = planBefore.ToString() }),
            CreatedAt = now
        });
    }
}

// ---------- Handlers ----------
public sealed class GetBillingHandler(CurrentBusiness current, BillingService billing) : IRequestHandler<GetBillingQuery, BillingDto>
{
    public async Task<BillingDto> Handle(GetBillingQuery q, CancellationToken ct) => await billing.BuildAsync(await current.GetAsync(ct), ct);
}

public sealed class SubscribeValidator : AbstractValidator<SubscribeCommand>
{
    public SubscribeValidator() => RuleFor(x => x.Body.Interval).IsInEnum().OverridePropertyName("Interval");
}

public sealed class SubscribeHandler(
    IAppDbContext db, CurrentBusiness current, BillingService billing, IBillingGateway gateway, IIdentityService identity, TimeProvider clock)
    : IRequestHandler<SubscribeCommand, BillingCheckoutDto>
{
    public async Task<BillingCheckoutDto> Handle(SubscribeCommand c, CancellationToken ct)
    {
        var o = billing.O;
        if (!o.OnlineUpgradeAvailable)
            throw new ConflictException("Online upgrades aren't set up yet. Contact BookEase support to upgrade.", "billing_unavailable");
        var business = await current.GetAsync(ct);
        var existing = await billing.CurrentAsync(business.Id, ct);
        if (existing is { Status: SubscriptionStatus.Active, CancelAtPeriodEnd: false })
            throw new ConflictException("You're already on BookEase Pro.", "already_subscribed");
        // Cancelled but still paid up: a new subscription would charge again for time already paid for.
        if (existing is { Status: SubscriptionStatus.Active or SubscriptionStatus.Cancelled } && existing.CurrentPeriodEnd > clock.GetUtcNow())
            throw new ConflictException(
                $"Your Pro plan is paid until {existing.CurrentPeriodEnd:d MMM yyyy}. You can subscribe again after that.", "already_subscribed");

        var yearly = c.Body.Interval == BillingInterval.Yearly;
        var planId = yearly ? o.RazorpayPlanYearly! : o.RazorpayPlanMonthly!;
        var info = await gateway.CreateSubscriptionAsync(planId, yearly ? 10 : 120,
            new Dictionary<string, string> { ["business_id"] = business.Id.ToString(), ["slug"] = business.Slug }, ct);

        var amount = yearly ? o.ProYearlyPrice : o.ProMonthlyPrice;
        db.Subscriptions.Add(new Subscription
        {
            Id = Guid.NewGuid(), BusinessId = business.Id, ProviderSubscriptionId = info.Id, Interval = c.Body.Interval,
            Status = SubscriptionStatus.Created, Amount = amount, Currency = o.Currency
        });
        db.AuditLogs.Add(new AuditLog
        {
            BusinessId = business.Id, UserId = current.UserId, EntityType = nameof(Subscription), EntityId = info.Id, Action = "subscription_started",
            Data = JsonSerializer.Serialize(new { interval = c.Body.Interval.ToString(), amount }), CreatedAt = clock.GetUtcNow()
        });
        await db.SaveChangesAsync(ct);

        var user = current.UserId is { } uid ? await identity.FindByIdAsync(uid, ct) : null;
        return new BillingCheckoutDto(o.RazorpayKeyId!, info.Id, "BookEase Pro", yearly ? "Pro, billed yearly" : "Pro, billed monthly",
            amount, o.Currency, user?.FullName, user?.Email ?? business.Email, business.Phone);
    }
}

public sealed class VerifySubscriptionValidator : AbstractValidator<VerifySubscriptionCommand>
{
    public VerifySubscriptionValidator()
    {
        RuleFor(x => x.Body.RazorpayPaymentId).NotEmpty().MaximumLength(100).OverridePropertyName("RazorpayPaymentId");
        RuleFor(x => x.Body.RazorpaySubscriptionId).NotEmpty().MaximumLength(100).OverridePropertyName("RazorpaySubscriptionId");
        RuleFor(x => x.Body.RazorpaySignature).NotEmpty().MaximumLength(200).OverridePropertyName("RazorpaySignature");
    }
}

public sealed class VerifySubscriptionHandler(IAppDbContext db, CurrentBusiness current, BillingService billing, IBillingGateway gateway)
    : IRequestHandler<VerifySubscriptionCommand, BillingDto>
{
    public async Task<BillingDto> Handle(VerifySubscriptionCommand c, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        var subId = c.Body.RazorpaySubscriptionId.Trim();
        var sub = await db.Subscriptions.FirstOrDefaultAsync(s => s.ProviderSubscriptionId == subId, ct)
                  ?? throw new NotFoundException("Subscription", subId);
        // Subscription checkout: HMAC-SHA256(payment_id + "|" + subscription_id, key_secret).
        if (!RazorpaySignature.CheckoutValid(c.Body.RazorpayPaymentId.Trim(), subId, c.Body.RazorpaySignature, billing.O.RazorpayKeySecret ?? ""))
            throw new RequestValidationException(new Dictionary<string, string[]> { ["RazorpaySignature"] = ["The payment could not be verified."] });

        var info = await gateway.FetchSubscriptionAsync(subId, ct);
        await billing.ApplyAsync(sub, info, "checkout_verify", ct);
        await db.SaveChangesAsync(ct);
        return await billing.BuildAsync(await db.Businesses.FirstAsync(b => b.Id == business.Id, ct), ct);
    }
}

public sealed class CancelSubscriptionHandler(IAppDbContext db, CurrentBusiness current, BillingService billing, IBillingGateway gateway, TimeProvider clock)
    : IRequestHandler<CancelSubscriptionCommand, BillingDto>
{
    public async Task<BillingDto> Handle(CancelSubscriptionCommand c, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        var sub = await billing.CurrentAsync(business.Id, ct);
        if (sub is not { Status: SubscriptionStatus.Active } || sub.CancelAtPeriodEnd)
            throw new ConflictException("There's no active subscription to cancel.", "not_subscribed");
        var tracked = await db.Subscriptions.FirstAsync(s => s.Id == sub.Id, ct);
        var info = await gateway.CancelSubscriptionAsync(tracked.ProviderSubscriptionId, atCycleEnd: true, ct);
        tracked.CancelAtPeriodEnd = true;
        if (info.CurrentEnd is { } end) tracked.CurrentPeriodEnd = end;
        db.AuditLogs.Add(new AuditLog
        {
            BusinessId = business.Id, UserId = current.UserId, EntityType = nameof(Subscription), EntityId = tracked.Id.ToString(),
            Action = "subscription_cancel_requested", Data = "{}", CreatedAt = clock.GetUtcNow()
        });
        await db.SaveChangesAsync(ct);
        return await billing.BuildAsync(business, ct);
    }
}

public sealed class ProcessBillingWebhookHandler(
    IAppDbContext db, BillingService billing, ITenantScope scope, TimeProvider clock, ILogger<ProcessBillingWebhookHandler> logger)
    : IRequestHandler<ProcessBillingWebhookCommand, WebhookOutcome>
{
    public async Task<WebhookOutcome> Handle(ProcessBillingWebhookCommand c, CancellationToken ct)
    {
        var secret = billing.O.RazorpayWebhookSecret;
        if (string.IsNullOrWhiteSpace(secret) || !RazorpaySignature.WebhookValid(c.Body, c.Headers.GetValueOrDefault("x-razorpay-signature") ?? "", secret))
        {
            logger.LogWarning("Billing webhook failed signature verification");
            return WebhookOutcome.Rejected;
        }

        string? eventName;
        JsonElement entity;
        try
        {
            using var doc = JsonDocument.Parse(c.Body);
            eventName = doc.RootElement.TryGetProperty("event", out var e) ? e.GetString() : null;
            if (!doc.RootElement.TryGetProperty("payload", out var payload) || !payload.TryGetProperty("subscription", out var sub)
                || !sub.TryGetProperty("entity", out var ent))
                return WebhookOutcome.Ignored;
            entity = ent.Clone();
        }
        catch (JsonException) { return WebhookOutcome.Rejected; }
        if (eventName is null || !eventName.StartsWith("subscription.", StringComparison.Ordinal)) return WebhookOutcome.Ignored;

        var subId = entity.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
        var row = subId is null ? null : await db.Subscriptions.IgnoreQueryFilters().FirstOrDefaultAsync(s => s.ProviderSubscriptionId == subId, ct);
        if (row is null) return WebhookOutcome.Ignored;
        scope.UseBusiness(row.BusinessId);

        var eventId = "billing:" + (c.Headers.GetValueOrDefault("x-razorpay-event-id").NullIfBlank()
                                    ?? Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(c.Body))));
        if (await db.WebhookEvents.AnyAsync(w => w.ExternalEventId == eventId, ct)) return WebhookOutcome.Duplicate;
        var record = new WebhookEvent { Provider = "razorpay-billing", ExternalEventId = eventId, ReceivedAt = clock.GetUtcNow() };
        db.WebhookEvents.Add(record);

        var status = entity.TryGetProperty("status", out var st) ? st.GetString() ?? "" : "";
        DateTimeOffset? currentEnd = entity.TryGetProperty("current_end", out var ce) && ce.ValueKind == JsonValueKind.Number
            ? DateTimeOffset.FromUnixTimeSeconds(ce.GetInt64()) : null;
        await billing.ApplyAsync(row, new BillingSubscriptionInfo(subId!, status, null, currentEnd, null, entity.GetRawText()), "webhook:" + eventName, ct);
        record.ProcessedAt = clock.GetUtcNow();
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { return WebhookOutcome.Duplicate; }
        return WebhookOutcome.Processed;
    }
}

public sealed class ExpireSubscriptionsHandler(IAppDbContext db, TimeProvider clock) : IRequestHandler<ExpireSubscriptionsCommand, int>
{
    public async Task<int> Handle(ExpireSubscriptionsCommand c, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        // Ended: cancelled / halted / completed, or set to cancel, with the paid period over. Each is handled once (then Expired),
        // so a plan the platform admin grants later is left alone.
        var ended = await db.Subscriptions.IgnoreQueryFilters()
            .Where(s => s.CurrentPeriodEnd != null && s.CurrentPeriodEnd <= now
                        && (s.Status == SubscriptionStatus.Cancelled || s.Status == SubscriptionStatus.Halted || s.Status == SubscriptionStatus.Completed
                            || (s.Status == SubscriptionStatus.Active && s.CancelAtPeriodEnd)))
            .Take(500).ToListAsync(ct);
        if (ended.Count == 0) return 0;

        var ids = ended.Select(s => s.BusinessId).Distinct().ToList();
        var businesses = await db.Businesses.Where(b => ids.Contains(b.Id)).ToDictionaryAsync(b => b.Id, ct);
        // A newer live subscription keeps the business on Pro.
        var live = (await db.Subscriptions.IgnoreQueryFilters()
            .Where(s => ids.Contains(s.BusinessId) && s.Status == SubscriptionStatus.Active && !s.CancelAtPeriodEnd)
            .Select(s => s.BusinessId).ToListAsync(ct)).ToHashSet();

        foreach (var s in ended)
        {
            s.Status = SubscriptionStatus.Expired;
            if (businesses.TryGetValue(s.BusinessId, out var b) && !live.Contains(b.Id) && b.Plan == SubscriptionPlan.Pro)
            {
                b.Plan = SubscriptionPlan.Free;
                db.AuditLogs.Add(new AuditLog
                {
                    BusinessId = b.Id, EntityType = nameof(Business), EntityId = b.Id.ToString(), Action = "plan_downgraded",
                    Data = JsonSerializer.Serialize(new { subscriptionId = s.Id, periodEnd = s.CurrentPeriodEnd }), CreatedAt = now
                });
            }
        }
        await db.SaveChangesAsync(ct);
        return ended.Count;
    }
}
