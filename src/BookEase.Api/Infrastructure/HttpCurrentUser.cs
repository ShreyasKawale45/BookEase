using BookEase.Application.Common.Interfaces;
using BookEase.Infrastructure.Identity;
using Microsoft.IdentityModel.JsonWebTokens;

namespace BookEase.Api.Infrastructure;

/// <summary>Reads the user and tenant from the validated JWT. Also the ITenantProvider used by the EF global
/// query filters, so dashboard queries only ever see the caller's business. Anonymous public endpoints set the
/// tenant explicitly (from the URL slug or booking ref) via <see cref="ITenantScope"/>; that scoped value wins
/// over the claim for the rest of the request.</summary>
public sealed class HttpCurrentUser(IHttpContextAccessor accessor) : ICurrentUser, ITenantProvider, ITenantScope
{
    private Guid? _scopedBusinessId;
    private System.Security.Claims.ClaimsPrincipal? User => accessor.HttpContext?.User;

    public bool IsAuthenticated => User?.Identity?.IsAuthenticated == true;
    public Guid? UserId => ParseClaim(JwtRegisteredClaimNames.Sub);

    /// <summary>The caller's own business (from the token). Used by dashboard handlers.</summary>
    Guid? ICurrentUser.BusinessId => ParseClaim(AppClaims.BusinessId);

    /// <summary>The tenant EF filters by: the explicitly scoped business, else the caller's own.</summary>
    Guid? ITenantProvider.BusinessId => _scopedBusinessId ?? ParseClaim(AppClaims.BusinessId);

    public void UseBusiness(Guid businessId) => _scopedBusinessId = businessId;

    private Guid? ParseClaim(string type) =>
        IsAuthenticated && Guid.TryParse(User!.FindFirst(type)?.Value, out var id) ? id : null;
}
