using BookEase.Domain.Enums;

namespace BookEase.Application.Features.Auth;

public sealed record BusinessSummaryDto(
    Guid Id, string Name, string Slug, Trade Trade, string? City, string TimeZoneId, string Currency,
    /// <summary>JSON object of the owner's theme overrides (brand colour, appearance), or null.</summary>
    string? ThemeOverrides = null);

public sealed record MeDto(Guid Id, string FullName, string Email, IReadOnlyList<string> Roles, BusinessSummaryDto? Business);

public sealed record AuthResponse(string AccessToken, DateTimeOffset ExpiresAt, MeDto User);

/// <summary>Handler result: the API returns <see cref="Response"/> and writes the refresh token to an HttpOnly cookie.</summary>
public sealed record AuthResult(AuthResponse Response, string? RefreshToken = null, DateTimeOffset? RefreshExpiresAt = null);
