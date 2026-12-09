using System.Security.Cryptography;
using System.Text;
using BookEase.Application.Common.Interfaces;
using BookEase.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace BookEase.Infrastructure.Identity;

public sealed class RefreshTokenService(AppDbContext db, IOptions<JwtOptions> options, TimeProvider clock) : IRefreshTokenService
{
    public async Task<(string Token, DateTimeOffset ExpiresAt)> IssueAsync(Guid userId, CancellationToken ct)
    {
        var (token, entity) = NewToken(userId, Guid.NewGuid());
        db.RefreshTokens.Add(entity);
        await db.SaveChangesAsync(ct);
        return (token, entity.ExpiresAt);
    }

    public async Task<RotatedRefreshToken?> RotateAsync(string token, CancellationToken ct)
    {
        var hash = Hash(token);
        var existing = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
        if (existing is null) return null;

        var now = clock.GetUtcNow();
        if (existing.RevokedAt is not null)
        {
            // Reuse of a rotated token: assume theft and revoke the whole family.
            await db.RefreshTokens.Where(t => t.FamilyId == existing.FamilyId && t.RevokedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, now), ct);
            return null;
        }
        if (existing.ExpiresAt <= now) return null;

        var (newToken, entity) = NewToken(existing.UserId, existing.FamilyId);
        existing.RevokedAt = now;
        existing.ReplacedByHash = entity.TokenHash;
        db.RefreshTokens.Add(entity);
        await db.SaveChangesAsync(ct);
        return new RotatedRefreshToken(existing.UserId, newToken, entity.ExpiresAt);
    }

    public async Task RevokeAsync(string token, CancellationToken ct)
    {
        var hash = Hash(token);
        var now = clock.GetUtcNow();
        var existing = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
        if (existing is null) return;
        await db.RefreshTokens.Where(t => t.FamilyId == existing.FamilyId && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, now), ct);
    }

    private (string Token, RefreshToken Entity) NewToken(Guid userId, Guid familyId)
    {
        var token = Base64Url(RandomNumberGenerator.GetBytes(48));
        var now = clock.GetUtcNow();
        return (token, new RefreshToken
        {
            Id = Guid.NewGuid(), UserId = userId, FamilyId = familyId, TokenHash = Hash(token),
            CreatedAt = now, ExpiresAt = now.AddDays(options.Value.RefreshTokenDays)
        });
    }

    internal static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private static string Base64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
