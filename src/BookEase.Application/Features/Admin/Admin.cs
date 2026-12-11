using System.Text.Json;
using BookEase.Application.Common;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Billing;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Features.Admin;

// Platform (super admin) views. These run without a tenant, so every query reads across businesses with IgnoreQueryFilters.

// ---------- DTOs ----------
public sealed record AdminTradeCountDto(Trade Trade, int Businesses);
public sealed record AdminDayDto(string Date, int Signups, int Bookings);

/// <summary>Mrr = active monthly subscriptions + yearly ones / 12 (excludes plans granted by an admin).</summary>
public sealed record AdminStatsDto(
    int Businesses, int ActiveBusinesses, int ProBusinesses, int NewBusinesses30d, int Bookings30d, int Clients, decimal Mrr, string Currency,
    int ActiveSubscriptions, IReadOnlyList<AdminTradeCountDto> ByTrade, IReadOnlyList<AdminDayDto> Last30Days);

public sealed record AdminBusinessItemDto(
    Guid Id, string Slug, string Name, Trade Trade, string? City, SubscriptionPlan Plan, bool IsActive, DateTimeOffset CreatedAt,
    string? OwnerEmail, int Staff, int Bookings30d, DateTimeOffset? LastBookingAt);

public sealed record AdminAuditDto(string Action, string? Data, DateTimeOffset CreatedAt);

public sealed record AdminBusinessDetailDto(
    AdminBusinessItemDto Business, string? Phone, string? Email, string? Address, int Services, int Clients, int BookingsTotal,
    decimal Collected30d, string Currency, decimal ReviewAverage, int ReviewCount,
    IReadOnlyList<SubscriptionDto> Subscriptions, IReadOnlyList<AdminAuditDto> PlatformActions);

public sealed record AdminSubscriptionItemDto(
    Guid Id, Guid BusinessId, string BusinessName, string BusinessSlug, BillingInterval Interval, SubscriptionStatus Status, decimal Amount,
    string Currency, DateTimeOffset? CurrentPeriodEnd, bool CancelAtPeriodEnd, string ProviderSubscriptionId, DateTimeOffset CreatedAt);

/// <summary>Null fields are left unchanged. Reason is kept in the audit log.</summary>
public sealed record AdminUpdateBusinessRequest(bool? IsActive, SubscriptionPlan? Plan, string? Reason);

public sealed record GetAdminStatsQuery : IRequest<AdminStatsDto>;
public sealed record ListAdminBusinessesQuery(string? Search, Trade? Trade, SubscriptionPlan? Plan, bool? Active, int Page = 1, int PageSize = 25)
    : IRequest<PagedResult<AdminBusinessItemDto>>;
public sealed record GetAdminBusinessQuery(Guid Id) : IRequest<AdminBusinessDetailDto>;
public sealed record UpdateAdminBusinessCommand(Guid Id, AdminUpdateBusinessRequest Body) : IRequest<AdminBusinessDetailDto>;
public sealed record ListAdminSubscriptionsQuery(SubscriptionStatus? Status, int Page = 1, int PageSize = 25) : IRequest<PagedResult<AdminSubscriptionItemDto>>;

// ---------- Handlers ----------
internal static class AdminQueries
{
    public static async Task<List<AdminBusinessItemDto>> ItemsAsync(IAppDbContext db, IIdentityService identity, IQueryable<Business> q,
        DateTimeOffset now, CancellationToken ct)
    {
        var since = now.AddDays(-30);
        var rows = await q.Select(b => new
        {
            b.Id, b.Slug, b.Name, b.Trade, b.City, b.Plan, b.IsActive, b.CreatedAt,
            OwnerId = db.BusinessMembers.IgnoreQueryFilters().Where(m => m.BusinessId == b.Id && m.Role == MemberRole.Owner)
                .OrderBy(m => m.CreatedAt).Select(m => (Guid?)m.UserId).FirstOrDefault(),
            Staff = db.Staff.IgnoreQueryFilters().Count(s => s.BusinessId == b.Id && s.Active),
            Bookings30d = db.Bookings.IgnoreQueryFilters().Count(x => x.BusinessId == b.Id && x.CreatedAt >= since),
            LastBookingAt = db.Bookings.IgnoreQueryFilters().Where(x => x.BusinessId == b.Id).Max(x => (DateTimeOffset?)x.CreatedAt)
        }).ToListAsync(ct);

        var list = new List<AdminBusinessItemDto>(rows.Count);
        foreach (var r in rows)
        {
            var owner = r.OwnerId is { } id ? await identity.FindByIdAsync(id, ct) : null;
            list.Add(new AdminBusinessItemDto(r.Id, r.Slug, r.Name, r.Trade, r.City, r.Plan, r.IsActive, r.CreatedAt, owner?.Email, r.Staff,
                r.Bookings30d, r.LastBookingAt));
        }
        return list;
    }
}

public sealed class GetAdminStatsHandler(IAppDbContext db, Microsoft.Extensions.Options.IOptions<BillingOptions> billing, TimeProvider clock) : IRequestHandler<GetAdminStatsQuery, AdminStatsDto>
{
    public async Task<AdminStatsDto> Handle(GetAdminStatsQuery q, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var since = now.AddDays(-30).Date;
        var sinceUtc = new DateTimeOffset(since, TimeSpan.Zero);
        var businesses = db.Businesses.AsNoTracking();
        var total = await businesses.CountAsync(ct);
        var active = await businesses.CountAsync(b => b.IsActive, ct);
        var pro = await businesses.CountAsync(b => b.Plan == SubscriptionPlan.Pro, ct);
        var byTrade = await businesses.GroupBy(b => b.Trade).Select(g => new AdminTradeCountDto(g.Key, g.Count())).ToListAsync(ct);
        var signups = await businesses.Where(b => b.CreatedAt >= sinceUtc).Select(b => b.CreatedAt).ToListAsync(ct);
        var bookings = await db.Bookings.IgnoreQueryFilters().AsNoTracking().Where(b => b.CreatedAt >= sinceUtc).Select(b => b.CreatedAt).ToListAsync(ct);
        var clients = await db.Clients.IgnoreQueryFilters().CountAsync(ct);
        var subs = await db.Subscriptions.IgnoreQueryFilters().AsNoTracking().Where(s => s.Status == SubscriptionStatus.Active)
            .Select(s => new { s.Interval, s.Amount }).ToListAsync(ct);
        var mrr = subs.Sum(s => s.Interval == BillingInterval.Yearly ? Math.Round(s.Amount / 12m, 2) : s.Amount);

        var days = Enumerable.Range(0, 30).Select(i => DateOnly.FromDateTime(since.AddDays(i + 1)))
            .Select(d => new AdminDayDto(d.ToString("yyyy-MM-dd"),
                signups.Count(x => DateOnly.FromDateTime(x.UtcDateTime) == d), bookings.Count(x => DateOnly.FromDateTime(x.UtcDateTime) == d)))
            .ToList();

        return new AdminStatsDto(total, active, pro, signups.Count(x => x >= now.AddDays(-30)), bookings.Count(x => x >= now.AddDays(-30)), clients,
            mrr, billing.Value.Currency, subs.Count, byTrade.OrderByDescending(t => t.Businesses).ToList(), days);
    }
}

public sealed class ListAdminBusinessesValidator : AbstractValidator<ListAdminBusinessesQuery>
{
    public ListAdminBusinessesValidator()
    {
        RuleFor(x => x.Search).MaximumLength(100);
        RuleFor(x => x.Page).GreaterThanOrEqualTo(1);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 100);
    }
}

public sealed class ListAdminBusinessesHandler(IAppDbContext db, IIdentityService identity, TimeProvider clock)
    : IRequestHandler<ListAdminBusinessesQuery, PagedResult<AdminBusinessItemDto>>
{
    public async Task<PagedResult<AdminBusinessItemDto>> Handle(ListAdminBusinessesQuery q, CancellationToken ct)
    {
        var businesses = db.Businesses.AsNoTracking().AsQueryable();
        if (q.Search.NullIfBlank() is { } s)
            businesses = businesses.Where(b => b.Name.Contains(s) || b.Slug.Contains(s) || (b.City != null && b.City.Contains(s))
                                               || (b.Email != null && b.Email.Contains(s)) || (b.Phone != null && b.Phone.Contains(s)));
        if (q.Trade is { } trade) businesses = businesses.Where(b => b.Trade == trade);
        if (q.Plan is { } plan) businesses = businesses.Where(b => b.Plan == plan);
        if (q.Active is { } active) businesses = businesses.Where(b => b.IsActive == active);
        var total = await businesses.CountAsync(ct);
        var page = businesses.OrderByDescending(b => b.CreatedAt).Skip((q.Page - 1) * q.PageSize).Take(q.PageSize);
        var items = await AdminQueries.ItemsAsync(db, identity, page, clock.GetUtcNow(), ct);
        return new PagedResult<AdminBusinessItemDto>(items, total, q.Page, q.PageSize);
    }
}

public sealed class GetAdminBusinessHandler(IAppDbContext db, IIdentityService identity, TimeProvider clock)
    : IRequestHandler<GetAdminBusinessQuery, AdminBusinessDetailDto>
{
    public async Task<AdminBusinessDetailDto> Handle(GetAdminBusinessQuery q, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var b = await db.Businesses.AsNoTracking().FirstOrDefaultAsync(x => x.Id == q.Id, ct) ?? throw new NotFoundException("Business", q.Id);
        var item = (await AdminQueries.ItemsAsync(db, identity, db.Businesses.AsNoTracking().Where(x => x.Id == q.Id), now, ct))[0];
        var since = now.AddDays(-30);
        var collected = await db.Payments.IgnoreQueryFilters()
            .Where(p => p.BusinessId == b.Id && p.PaidAt >= since && (p.Status == PaymentStatus.Succeeded || p.Status == PaymentStatus.Refunded))
            .SumAsync(p => (decimal?)(p.Amount - p.RefundedAmount), ct) ?? 0;
        var ratings = await db.Reviews.IgnoreQueryFilters().Where(r => r.BusinessId == b.Id && r.IsPublished).Select(r => (int)r.Rating).ToListAsync(ct);
        var subs = await db.Subscriptions.IgnoreQueryFilters().AsNoTracking().Where(s => s.BusinessId == b.Id)
            .OrderByDescending(s => s.CreatedAt).Take(20).ToListAsync(ct);
        var actions = await db.AuditLogs.IgnoreQueryFilters().AsNoTracking()
            .Where(a => a.BusinessId == b.Id && (a.EntityType == nameof(Business) || a.EntityType == nameof(Subscription)))
            .OrderByDescending(a => a.CreatedAt).Take(20).Select(a => new AdminAuditDto(a.Action, a.Data, a.CreatedAt)).ToListAsync(ct);

        return new AdminBusinessDetailDto(item, b.Phone, b.Email, b.Address,
            await db.Services.IgnoreQueryFilters().CountAsync(s => s.BusinessId == b.Id, ct),
            await db.Clients.IgnoreQueryFilters().CountAsync(c => c.BusinessId == b.Id, ct),
            await db.Bookings.IgnoreQueryFilters().CountAsync(x => x.BusinessId == b.Id, ct),
            collected, b.Currency, ratings.Count == 0 ? 0 : Math.Round((decimal)ratings.Average(), 1), ratings.Count,
            subs.Select(BillingService.ToDto).ToList(), actions);
    }
}

public sealed class UpdateAdminBusinessValidator : AbstractValidator<UpdateAdminBusinessCommand>
{
    public UpdateAdminBusinessValidator()
    {
        RuleFor(x => x.Body.Plan).IsInEnum().When(x => x.Body.Plan is not null).OverridePropertyName("Plan");
        RuleFor(x => x.Body.Reason).MaximumLength(300).OverridePropertyName("Reason");
        RuleFor(x => x.Body).Must(b => b.IsActive is not null || b.Plan is not null).WithMessage("Nothing to change.").OverridePropertyName("Body");
    }
}

public sealed class UpdateAdminBusinessHandler(IAppDbContext db, ICurrentUser user, ISender sender, TimeProvider clock, IBusinessStatus status)
    : IRequestHandler<UpdateAdminBusinessCommand, AdminBusinessDetailDto>
{
    public async Task<AdminBusinessDetailDto> Handle(UpdateAdminBusinessCommand c, CancellationToken ct)
    {
        var b = await db.Businesses.FirstOrDefaultAsync(x => x.Id == c.Id, ct) ?? throw new NotFoundException("Business", c.Id);
        var now = clock.GetUtcNow();
        var reason = c.Body.Reason.NullIfBlank();
        if (c.Body.IsActive is { } active && active != b.IsActive)
        {
            b.IsActive = active;
            Audit(b, active ? "business_reactivated" : "business_suspended", new { reason }, now);
        }
        if (c.Body.Plan is { } plan && plan != b.Plan)
        {
            Audit(b, "plan_changed_by_admin", new { from = b.Plan.ToString(), to = plan.ToString(), reason }, now);
            b.Plan = plan;
        }
        await db.SaveChangesAsync(ct);
        status.Forget(c.Id);
        return await sender.Send(new GetAdminBusinessQuery(b.Id), ct);
    }

    private void Audit(Business b, string action, object data, DateTimeOffset now) => db.AuditLogs.Add(new AuditLog
    {
        BusinessId = b.Id, UserId = user.UserId, EntityType = nameof(Business), EntityId = b.Id.ToString(), Action = action,
        Data = JsonSerializer.Serialize(data), CreatedAt = now
    });
}

public sealed class ListAdminSubscriptionsHandler(IAppDbContext db) : IRequestHandler<ListAdminSubscriptionsQuery, PagedResult<AdminSubscriptionItemDto>>
{
    public async Task<PagedResult<AdminSubscriptionItemDto>> Handle(ListAdminSubscriptionsQuery q, CancellationToken ct)
    {
        var subs = db.Subscriptions.IgnoreQueryFilters().AsNoTracking().AsQueryable();
        if (q.Status is { } status) subs = subs.Where(s => s.Status == status);
        var total = await subs.CountAsync(ct);
        var items = await subs.OrderByDescending(s => s.CreatedAt).Skip((q.Page - 1) * q.PageSize).Take(Math.Clamp(q.PageSize, 1, 100))
            .Join(db.Businesses, s => s.BusinessId, b => b.Id, (s, b) => new AdminSubscriptionItemDto(
                s.Id, s.BusinessId, b.Name, b.Slug, s.Interval, s.Status, s.Amount, s.Currency, s.CurrentPeriodEnd, s.CancelAtPeriodEnd,
                s.ProviderSubscriptionId, s.CreatedAt))
            .ToListAsync(ct);
        return new PagedResult<AdminSubscriptionItemDto>(items, total, q.Page, q.PageSize);
    }
}
