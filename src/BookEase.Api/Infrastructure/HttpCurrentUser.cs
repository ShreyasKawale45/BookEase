using BookEase.Application.Common.Interfaces;
using BookEase.Infrastructure.Identity;
using Microsoft.IdentityModel.JsonWebTokens;

namespace BookEase.Api.Infrastructure;

/// <summary>Reads the user and tenant from the validated JWT. Also serves as the ITenantProvider used by
/// EF global query filters, so dashboard queries only ever see the caller's business.</summary>
public sealed class HttpCurrentUser(IHttpContextAccessor accessor) : ICurrentUser, ITenantProvider
{
    private System.Security.Claims.ClaimsPrincipal? User => accessor.HttpContext?.User;

    public bool IsAuthenticated => User?.Identity?.IsAuthenticated == true;
    public Guid? UserId => ParseClaim(JwtRegisteredClaimNames.Sub);
    public Guid? BusinessId => ParseClaim(AppClaims.BusinessId);

    private Guid? ParseClaim(string type) =>
        IsAuthenticated && Guid.TryParse(User!.FindFirst(type)?.Value, out var id) ? id : null;
}
