using BookEase.Application.Common.Interfaces;
using BookEase.Domain.Enums;
using BookEase.Infrastructure.Identity;
using FluentAssertions;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace BookEase.UnitTests;

public class TokenServiceTests
{
    private static readonly JwtOptions Options = new() { SigningKey = new string('k', 48), AccessTokenMinutes = 15 };

    [Fact]
    public async Task Access_token_carries_user_business_and_roles()
    {
        var user = new UserInfo(Guid.NewGuid(), "Dr. Shah", "shah@example.com", ["Owner"]);
        var businessId = Guid.NewGuid();
        var token = new TokenService(Microsoft.Extensions.Options.Options.Create(Options), TimeProvider.System)
            .CreateAccessToken(user, businessId, MemberRole.Owner);

        token.ExpiresAt.Should().BeCloseTo(DateTimeOffset.UtcNow.AddMinutes(15), TimeSpan.FromSeconds(10));

        var result = await new JsonWebTokenHandler().ValidateTokenAsync(token.Token, new TokenValidationParameters
        {
            ValidIssuer = Options.Issuer, ValidAudience = Options.Audience, IssuerSigningKey = TokenService.SigningKey(Options)
        });
        result.IsValid.Should().BeTrue();
        result.Claims[JwtRegisteredClaimNames.Sub].Should().Be(user.Id.ToString());
        result.Claims[AppClaims.BusinessId].Should().Be(businessId.ToString());
        result.Claims[AppClaims.Role].Should().Be("Owner");
    }

    [Fact]
    public void Token_without_business_has_no_business_claim()
    {
        var token = new TokenService(Microsoft.Extensions.Options.Options.Create(Options), TimeProvider.System)
            .CreateAccessToken(new UserInfo(Guid.NewGuid(), "New User", "new@example.com", []), null, null);
        new JsonWebToken(token.Token).Claims.Should().NotContain(c => c.Type == AppClaims.BusinessId);
    }
}
