using System.Linq.Expressions;
using BookEase.Application.Common.Interfaces;
using BookEase.Domain.Common;
using BookEase.Domain.Entities;
using BookEase.Infrastructure.Identity;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ValueGeneration;

namespace BookEase.Infrastructure.Persistence;

public class AppDbContext(DbContextOptions<AppDbContext> options, ITenantProvider tenant)
    : IdentityDbContext<AppUser, IdentityRole<Guid>, Guid>(options), IAppDbContext
{
    /// <summary>Evaluated per query by the global filters (EF parameterises it). Null = no tenant = no rows.</summary>
    public Guid? CurrentBusinessId => tenant.BusinessId;

    public DbSet<Business> Businesses => Set<Business>();
    public DbSet<BusinessMember> BusinessMembers => Set<BusinessMember>();
    public DbSet<Staff> Staff => Set<Staff>();
    public DbSet<StaffHours> StaffHours => Set<StaffHours>();
    public DbSet<TimeOff> TimeOff => Set<TimeOff>();
    public DbSet<Service> Services => Set<Service>();
    public DbSet<ServiceStaff> ServiceStaff => Set<ServiceStaff>();
    public DbSet<Client> Clients => Set<Client>();
    public DbSet<Booking> Bookings => Set<Booking>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<PaymentSettings> PaymentSettings => Set<PaymentSettings>();
    public DbSet<Reminder> Reminders => Set<Reminder>();
    public DbSet<Package> Packages => Set<Package>();
    public DbSet<ClientPackage> ClientPackages => Set<ClientPackage>();
    public DbSet<Review> Reviews => Set<Review>();
    public DbSet<Subscription> Subscriptions => Set<Subscription>();
    public DbSet<WebhookEvent> WebhookEvents => Set<WebhookEvent>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

    protected override void ConfigureConventions(ModelConfigurationBuilder builder)
    {
        builder.Properties<decimal>().HavePrecision(18, 2);
        // Enums derive from byte, so EF stores them as tinyint by default.
    }

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);

        foreach (var entity in builder.Model.GetEntityTypes())
        {
            var clr = entity.ClrType;

            // Sequential GUID keys: generated client-side on Add (so related rows can reference them
            // before SaveChanges) with NEWSEQUENTIALID() as the database default for raw inserts.
            if (typeof(BaseEntity).IsAssignableFrom(clr))
                builder.Entity(clr).Property(nameof(BaseEntity.Id))
                    .HasDefaultValueSql("NEWSEQUENTIALID()")
                    .HasValueGenerator<SequentialGuidValueGenerator>()
                    .ValueGeneratedOnAdd();

            // Tenant isolation: every ITenantEntity gets a global query filter.
            if (typeof(ITenantEntity).IsAssignableFrom(clr) && entity.BaseType is null)
                builder.Entity(clr).HasQueryFilter(TenantFilter(clr));

            // Default to no cascading deletes (SQL Server rejects multiple cascade paths); opt in per relation.
            foreach (var fk in entity.GetForeignKeys().Where(fk => !fk.IsOwnership && fk.DeleteBehavior == DeleteBehavior.Cascade))
                if (!IsIdentityTable(clr) && clr != typeof(StaffHours) && clr != typeof(ServiceStaff) && clr != typeof(RefreshToken))
                    fk.DeleteBehavior = DeleteBehavior.Restrict;
        }
    }

    private LambdaExpression TenantFilter(Type type)
    {
        // e => e.BusinessId == this.CurrentBusinessId
        var e = Expression.Parameter(type, "e");
        var businessId = Expression.Convert(Expression.Property(e, nameof(ITenantEntity.BusinessId)), typeof(Guid?));
        var current = Expression.Property(Expression.Constant(this), nameof(CurrentBusinessId));
        return Expression.Lambda(Expression.Equal(businessId, current), e);
    }

    private static bool IsIdentityTable(Type t) => t.Namespace?.StartsWith("Microsoft.AspNetCore.Identity") == true || t == typeof(AppUser);
}
