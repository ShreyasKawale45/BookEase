using BookEase.Application.Common.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace BookEase.Infrastructure.Persistence;

/// <summary>Used by `dotnet ef`. Reads BOOKEASE_DESIGN_CONNECTION or falls back to LocalDB.</summary>
public sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var cs = Environment.GetEnvironmentVariable("BOOKEASE_DESIGN_CONNECTION")
                 ?? @"Server=(localdb)\MSSQLLocalDB;Database=BookEase;Trusted_Connection=True;TrustServerCertificate=True";
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlServer(cs).Options;
        return new AppDbContext(options, new NoTenantProvider());
    }
}

/// <summary>For system contexts (design time, seeding, background jobs): no tenant, so filtered sets are empty.</summary>
public sealed class NoTenantProvider : ITenantProvider
{
    public Guid? BusinessId => null;
}
