using Microsoft.AspNetCore.Identity;

namespace BookEase.Infrastructure.Identity;

public class AppUser : IdentityUser<Guid>
{
    public string FullName { get; set; } = default!;
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>Opaque refresh token, stored as a SHA-256 hash. Rotated on every refresh; reuse of a
/// revoked token revokes the whole family.</summary>
public class RefreshToken
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string TokenHash { get; set; } = default!;
    public Guid FamilyId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public string? ReplacedByHash { get; set; }
}
