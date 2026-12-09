using BookEase.Domain.Enums;

namespace BookEase.Application.Common.Interfaces;

public sealed record UserInfo(Guid Id, string FullName, string Email, IReadOnlyList<string> Roles);

public sealed record IdentityResultInfo(bool Succeeded, UserInfo? User, IReadOnlyDictionary<string, string[]> Errors);

/// <summary>Wraps ASP.NET Core Identity so the Application layer stays framework-agnostic.</summary>
public interface IIdentityService
{
    Task<IdentityResultInfo> CreateUserAsync(string fullName, string email, string password, CancellationToken ct);
    /// <summary>Returns the user when the password is valid; handles lockout. Null otherwise.</summary>
    Task<UserInfo?> CheckPasswordAsync(string email, string password, CancellationToken ct);
    Task<UserInfo?> FindByIdAsync(Guid userId, CancellationToken ct);
    Task AddToRoleAsync(Guid userId, string role, CancellationToken ct);
}

public sealed record AccessToken(string Token, DateTimeOffset ExpiresAt);

public interface ITokenService
{
    AccessToken CreateAccessToken(UserInfo user, Guid? businessId, MemberRole? memberRole);
}

public sealed record RotatedRefreshToken(Guid UserId, string Token, DateTimeOffset ExpiresAt);

/// <summary>Opaque refresh tokens (stored hashed), rotated on every use.</summary>
public interface IRefreshTokenService
{
    Task<(string Token, DateTimeOffset ExpiresAt)> IssueAsync(Guid userId, CancellationToken ct);
    Task<RotatedRefreshToken?> RotateAsync(string token, CancellationToken ct);
    Task RevokeAsync(string token, CancellationToken ct);
}
