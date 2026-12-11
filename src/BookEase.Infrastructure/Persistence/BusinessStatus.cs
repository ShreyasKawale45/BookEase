using BookEase.Application.Common.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;

namespace BookEase.Infrastructure.Persistence;

/// <summary>Cached business-active lookup (30 s), read in its own scope so it works before the tenant is known.</summary>
public sealed class BusinessStatus(IMemoryCache cache, IServiceScopeFactory scopes) : IBusinessStatus
{
    private static readonly TimeSpan Ttl = TimeSpan.FromSeconds(30);
    private static string Key(Guid id) => $"business-active:{id:N}";

    public async Task<bool> IsActiveAsync(Guid businessId, CancellationToken ct = default)
    {
        if (cache.TryGetValue(Key(businessId), out bool active)) return active;
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        active = await db.Businesses.IgnoreQueryFilters().AsNoTracking().AnyAsync(b => b.Id == businessId && b.IsActive, ct);
        cache.Set(Key(businessId), active, Ttl);
        return active;
    }

    public void Forget(Guid businessId) => cache.Remove(Key(businessId));
}
