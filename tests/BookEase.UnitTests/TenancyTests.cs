using BookEase.Domain.Entities;
using BookEase.UnitTests.Support;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;

namespace BookEase.UnitTests;

public class TenancyTests
{
    private static (string dbName, Guid a, Guid b) SeedTwoBusinesses()
    {
        var name = Guid.NewGuid().ToString();
        var system = new TestTenant();
        using var db = TestDb.Create(system, name);
        var a = TestDb.AddBusiness(db, "alpha");
        var b = TestDb.AddBusiness(db, "beta");
        db.Services.Add(new Service { BusinessId = a.Id, Name = "A1", DurationMin = 30 });
        db.Services.Add(new Service { BusinessId = a.Id, Name = "A2", DurationMin = 30 });
        db.Services.Add(new Service { BusinessId = b.Id, Name = "B1", DurationMin = 30 });
        db.SaveChanges();
        return (name, a.Id, b.Id);
    }

    [Fact]
    public async Task Global_query_filter_only_returns_current_tenant_rows()
    {
        var (name, a, b) = SeedTwoBusinesses();

        await using var dbA = TestDb.Create(new TestTenant { BusinessId = a }, name);
        (await dbA.Services.Select(s => s.Name).ToListAsync()).Should().BeEquivalentTo("A1", "A2");

        await using var dbB = TestDb.Create(new TestTenant { BusinessId = b }, name);
        (await dbB.Services.Select(s => s.Name).ToListAsync()).Should().BeEquivalentTo("B1");
    }

    [Fact]
    public async Task No_tenant_means_no_rows()
    {
        var (name, _, _) = SeedTwoBusinesses();
        await using var db = TestDb.Create(new TestTenant(), name);
        (await db.Services.CountAsync()).Should().Be(0);
        (await db.Services.IgnoreQueryFilters().CountAsync()).Should().Be(3);
    }

    [Fact]
    public async Task Interceptor_stamps_business_id_and_created_at()
    {
        var (name, a, _) = SeedTwoBusinesses();
        await using var db = TestDb.Create(new TestTenant { BusinessId = a }, name);
        var staff = new Staff { Name = "New" };
        db.Staff.Add(staff);
        await db.SaveChangesAsync();

        staff.BusinessId.Should().Be(a);
        staff.CreatedAt.Should().BeCloseTo(DateTimeOffset.UtcNow, TimeSpan.FromSeconds(10));
    }

    [Fact]
    public async Task Interceptor_blocks_cross_tenant_insert()
    {
        var (name, a, b) = SeedTwoBusinesses();
        await using var db = TestDb.Create(new TestTenant { BusinessId = a }, name);
        db.Staff.Add(new Staff { Name = "Sneaky", BusinessId = b });

        var act = () => db.SaveChangesAsync();
        await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("*Cross-tenant*");
    }

    [Fact]
    public async Task Interceptor_requires_tenant_for_unstamped_rows()
    {
        await using var db = TestDb.Create(new TestTenant());
        db.Staff.Add(new Staff { Name = "Orphan" });

        var act = () => db.SaveChangesAsync();
        await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("*without a tenant*");
    }

    [Fact]
    public async Task Interceptor_blocks_changing_business_id()
    {
        var (name, _, b) = SeedTwoBusinesses();
        await using var db = TestDb.Create(new TestTenant(), name);
        var service = await db.Services.IgnoreQueryFilters().FirstAsync(s => s.Name == "A1");
        service.BusinessId = b;

        var act = () => db.SaveChangesAsync();
        await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("*cannot be changed*");
    }
}
