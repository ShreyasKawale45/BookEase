using System.ComponentModel.DataAnnotations;

namespace BookEase.Infrastructure.Identity;

public sealed class JwtOptions
{
    public const string Section = "Jwt";

    [Required] public string Issuer { get; set; } = "bookease-api";
    [Required] public string Audience { get; set; } = "bookease-web";
    /// <summary>HMAC-SHA256 key, at least 32 bytes. Supply via user-secrets or the Jwt__SigningKey env var.</summary>
    [Required, MinLength(32)] public string SigningKey { get; set; } = default!;
    [Range(1, 1440)] public int AccessTokenMinutes { get; set; } = 15;
    [Range(1, 365)] public int RefreshTokenDays { get; set; } = 14;
}

public static class AppClaims
{
    public const string BusinessId = "business_id";
    public const string Role = "role";
    public const string Name = "name";
}
