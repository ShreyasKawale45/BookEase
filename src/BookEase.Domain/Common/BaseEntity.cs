namespace BookEase.Domain.Common;

/// <summary>Base for entities keyed by a sequential GUID (NEWSEQUENTIALID()).</summary>
public abstract class BaseEntity
{
    public Guid Id { get; set; }
}

/// <summary>Marks an entity owned by a single business (tenant). EF global query filters and the
/// SaveChanges interceptor rely on this.</summary>
public interface ITenantEntity
{
    Guid BusinessId { get; set; }
}

public interface IAuditableEntity
{
    DateTimeOffset CreatedAt { get; set; }
    DateTimeOffset? UpdatedAt { get; set; }
}

public abstract class TenantEntity : BaseEntity, ITenantEntity, IAuditableEntity
{
    public Guid BusinessId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
}
