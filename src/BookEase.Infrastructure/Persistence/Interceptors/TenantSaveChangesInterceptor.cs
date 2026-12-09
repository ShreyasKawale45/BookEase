using BookEase.Application.Common.Interfaces;
using BookEase.Domain.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace BookEase.Infrastructure.Persistence.Interceptors;

/// <summary>
/// Stamps BusinessId on new tenant rows, blocks cross-tenant writes, and maintains CreatedAt/UpdatedAt.
/// Rows created outside a tenant context (onboarding, seeding) must set BusinessId explicitly.
/// </summary>
public sealed class TenantSaveChangesInterceptor(ITenantProvider tenant, TimeProvider clock) : SaveChangesInterceptor
{
    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        Apply(eventData.Context);
        return base.SavingChanges(eventData, result);
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken ct = default)
    {
        Apply(eventData.Context);
        return base.SavingChangesAsync(eventData, result, ct);
    }

    private void Apply(DbContext? context)
    {
        if (context is null) return;
        var now = clock.GetUtcNow();
        var current = tenant.BusinessId;

        foreach (var entry in context.ChangeTracker.Entries())
        {
            if (entry.Entity is ITenantEntity t)
            {
                switch (entry.State)
                {
                    case EntityState.Added when t.BusinessId == Guid.Empty:
                        t.BusinessId = current ?? throw new InvalidOperationException(
                            $"Cannot create {entry.Metadata.ClrType.Name} without a tenant (BusinessId).");
                        break;
                    case EntityState.Added or EntityState.Modified or EntityState.Deleted
                        when current is not null && t.BusinessId != current:
                        throw new InvalidOperationException($"Cross-tenant write blocked for {entry.Metadata.ClrType.Name}.");
                }

                if (entry.State == EntityState.Modified && entry.Property(nameof(ITenantEntity.BusinessId)).IsModified)
                    throw new InvalidOperationException("BusinessId cannot be changed.");
            }

            if (entry.Entity is IAuditableEntity a)
            {
                if (entry.State == EntityState.Added && a.CreatedAt == default) a.CreatedAt = now;
                if (entry.State == EntityState.Modified)
                {
                    a.UpdatedAt = now;
                    entry.Property(nameof(IAuditableEntity.CreatedAt)).IsModified = false;
                }
            }
        }
    }
}
