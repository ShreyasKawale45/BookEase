using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Mapping;
using BookEase.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Features.Auth;

/// <summary>Builds the user profile + access token. Membership is looked up across tenants because the
/// caller's token may not carry a business yet (login, refresh, right after onboarding).</summary>
public sealed class AuthResponseFactory(IAppDbContext db, ITokenService tokens)
{
    public async Task<AuthResponse> BuildAsync(UserInfo user, CancellationToken ct)
    {
        var membership = await db.BusinessMembers.IgnoreQueryFilters().AsNoTracking()
            .Where(m => m.UserId == user.Id && m.Business.IsActive)
            .OrderBy(m => m.CreatedAt)
            .Select(m => new { m.Role, m.Business })
            .FirstOrDefaultAsync(ct);

        var roles = user.Roles.ToList();
        if (membership is not null)
        {
            var memberRole = membership.Role == MemberRole.Owner ? Roles.Owner : Roles.Staff;
            if (!roles.Contains(memberRole)) roles.Add(memberRole);
        }

        var token = tokens.CreateAccessToken(user with { Roles = roles }, membership?.Business.Id, membership?.Role);
        var me = new MeDto(user.Id, user.FullName, user.Email, roles, membership?.Business.ToSummary());
        return new AuthResponse(token.Token, token.ExpiresAt, me);
    }
}
