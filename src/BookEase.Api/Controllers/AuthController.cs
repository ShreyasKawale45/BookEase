using BookEase.Api.Infrastructure;
using BookEase.Application.Features.Auth;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace BookEase.Api.Controllers;

[ApiController]
[Route("api/auth")]
[Produces("application/json")]
public sealed class AuthController(ISender sender, IConfiguration config) : ControllerBase
{
    public sealed record RegisterRequest(string FullName, string Email, string Password);
    public sealed record LoginRequest(string Email, string Password);

    [HttpPost("register")]
    [EnableRateLimiting(RateLimits.Auth)]
    public async Task<ActionResult<AuthResponse>> Register(RegisterRequest body, CancellationToken ct) =>
        WithCookie(await sender.Send(new RegisterCommand(body.FullName, body.Email, body.Password), ct));

    [HttpPost("login")]
    [EnableRateLimiting(RateLimits.Auth)]
    public async Task<ActionResult<AuthResponse>> Login(LoginRequest body, CancellationToken ct) =>
        WithCookie(await sender.Send(new LoginCommand(body.Email, body.Password), ct));

    /// <summary>Rotates the HttpOnly refresh cookie and returns a fresh access token.</summary>
    [HttpPost("refresh")]
    public async Task<ActionResult<AuthResponse>> Refresh(CancellationToken ct)
    {
        try
        {
            return WithCookie(await sender.Send(new RefreshCommand(RefreshCookie.Read(Request)), ct));
        }
        catch (Application.Common.Exceptions.UnauthorizedException)
        {
            RefreshCookie.Clear(Response, config);
            throw;
        }
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        await sender.Send(new LogoutCommand(RefreshCookie.Read(Request)), ct);
        RefreshCookie.Clear(Response, config);
        return NoContent();
    }

    [Authorize]
    [HttpGet("me")]
    public Task<MeDto> Me(CancellationToken ct) => sender.Send(new GetMeQuery(), ct);

    private AuthResponse WithCookie(AuthResult result)
    {
        if (result.RefreshToken is not null && result.RefreshExpiresAt is not null)
            RefreshCookie.Write(Response, config, result.RefreshToken, result.RefreshExpiresAt.Value);
        return result.Response;
    }
}
