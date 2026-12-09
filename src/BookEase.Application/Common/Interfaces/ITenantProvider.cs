namespace BookEase.Application.Common.Interfaces;

/// <summary>Resolves the current tenant. Dashboard calls read the <c>business_id</c> JWT claim.</summary>
public interface ITenantProvider
{
    Guid? BusinessId { get; }
}

public interface ICurrentUser
{
    Guid? UserId { get; }
    Guid? BusinessId { get; }
    bool IsAuthenticated { get; }
}
