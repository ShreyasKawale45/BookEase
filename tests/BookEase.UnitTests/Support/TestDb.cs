using BookEase.Application.Common.Interfaces;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using BookEase.Infrastructure.Persistence;
using BookEase.Infrastructure.Persistence.Interceptors;
using Microsoft.EntityFrameworkCore;

namespace BookEase.UnitTests.Support;

public sealed class TestTenant : ITenantProvider, ICurrentUser
{
    public Guid? BusinessId { get; set; }
    public Guid? UserId { get; set; }
    public bool IsAuthenticated => UserId is not null;
}

public static class TestDb
{
    /// <summary>Fresh in-memory AppDbContext wired with the real tenant interceptor.</summary>
    public static AppDbContext Create(TestTenant tenant, string? name = null)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(name ?? Guid.NewGuid().ToString())
            .AddInterceptors(new TenantSaveChangesInterceptor(tenant, TimeProvider.System))
            .Options;
        return new AppDbContext(options, tenant);
    }

    public static Business AddBusiness(AppDbContext db, string slug, Trade trade = Trade.Salon)
    {
        var b = new Business { Slug = slug, Name = slug, Trade = trade, TimeZoneId = "Asia/Kolkata", Currency = "INR" };
        db.Businesses.Add(b);
        return b;
    }
}
