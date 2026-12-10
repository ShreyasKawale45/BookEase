using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace BookEase.Application.Features.Billing;

/// <summary>SaaS plans and BookEase's own Razorpay Subscriptions account (platform keys, not a business's keys).</summary>
public sealed class BillingOptions
{
    public const string Section = "Billing";

    /// <summary>Block Free businesses at the limits below. Off: limits are only shown as usage and upgrade prompts.</summary>
    public bool EnforceFreeLimits { get; set; }
    public int FreeMaxStaff { get; set; } = 1;
    public int FreeMaxBookingsPerMonth { get; set; } = 50;

    public decimal ProMonthlyPrice { get; set; } = 499;
    public decimal ProYearlyPrice { get; set; } = 4990;
    public string Currency { get; set; } = "INR";

    public string? RazorpayKeyId { get; set; }
    /// <summary>Secret: user-secrets or environment only.</summary>
    public string? RazorpayKeySecret { get; set; }
    /// <summary>Secret: user-secrets or environment only.</summary>
    public string? RazorpayWebhookSecret { get; set; }
    /// <summary>Razorpay plan ids (create them once in the Razorpay dashboard: ₹499 monthly, ₹4,990 yearly).</summary>
    public string? RazorpayPlanMonthly { get; set; }
    public string? RazorpayPlanYearly { get; set; }

    public bool OnlineUpgradeAvailable =>
        !string.IsNullOrWhiteSpace(RazorpayKeyId) && !string.IsNullOrWhiteSpace(RazorpayKeySecret)
        && !string.IsNullOrWhiteSpace(RazorpayPlanMonthly) && !string.IsNullOrWhiteSpace(RazorpayPlanYearly);
}

public enum PlanFeature { Packages, AutomaticReminders }

public sealed record PlanUsageDto(int StaffCount, int StaffLimit, int BookingsThisMonth, int BookingsLimit, bool LimitsEnforced);

/// <summary>Free vs Pro checks. Every check is a no-op for Pro, and for Free while <see cref="BillingOptions.EnforceFreeLimits"/> is off.</summary>
public sealed class PlanGate(IAppDbContext db, IOptions<BillingOptions> options, TimeProvider clock)
{
    private BillingOptions O => options.Value;

    public bool Enforced => O.EnforceFreeLimits;

    public static bool IsPro(Business b) => b.Plan == SubscriptionPlan.Pro;

    public void EnsureFeature(Business b, PlanFeature feature)
    {
        if (!Enforced || IsPro(b)) return;
        var what = feature switch
        {
            PlanFeature.Packages => "Packages are",
            PlanFeature.AutomaticReminders => "Automatic reminders are",
            _ => "This is"
        };
        throw new ConflictException($"{what} part of BookEase Pro. Upgrade in Billing to use them.", "plan_limit");
    }

    public async Task EnsureCanAddStaffAsync(Business b, CancellationToken ct)
    {
        if (!Enforced || IsPro(b)) return;
        var count = await db.Staff.IgnoreQueryFilters().CountAsync(s => s.BusinessId == b.Id && s.Active, ct);
        if (count >= O.FreeMaxStaff)
            throw new ConflictException($"The Free plan includes {O.FreeMaxStaff} team member. Upgrade to Pro to add more.", "plan_limit");
    }

    /// <summary>Free: at most N bookings created per calendar month (business time zone), cancelled ones included.</summary>
    public async Task EnsureCanBookAsync(Business b, CancellationToken ct)
    {
        if (!Enforced || IsPro(b)) return;
        if (await BookingsThisMonthAsync(b, ct) >= O.FreeMaxBookingsPerMonth)
            throw new ConflictException("This business has reached its bookings for this month. Please call or message them to book.", "plan_limit");
    }

    public async Task<PlanUsageDto> UsageAsync(Business b, CancellationToken ct)
    {
        var staff = await db.Staff.IgnoreQueryFilters().CountAsync(s => s.BusinessId == b.Id && s.Active, ct);
        var bookings = await BookingsThisMonthAsync(b, ct);
        return new PlanUsageDto(staff, O.FreeMaxStaff, bookings, O.FreeMaxBookingsPerMonth, O.EnforceFreeLimits);
    }

    private async Task<int> BookingsThisMonthAsync(Business b, CancellationToken ct)
    {
        var tz = TimeZoneInfo.FindSystemTimeZoneById(b.TimeZoneId);
        var local = TimeZoneInfo.ConvertTime(clock.GetUtcNow(), tz);
        var monthStart = new DateTime(local.Year, local.Month, 1, 0, 0, 0, DateTimeKind.Unspecified);
        var from = new DateTimeOffset(monthStart, tz.GetUtcOffset(monthStart));
        return await db.Bookings.IgnoreQueryFilters().CountAsync(x => x.BusinessId == b.Id && x.CreatedAt >= from, ct);
    }
}
