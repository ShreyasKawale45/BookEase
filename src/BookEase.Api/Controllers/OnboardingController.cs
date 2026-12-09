using BookEase.Application.Features.Auth;
using BookEase.Application.Features.Onboarding;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BookEase.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/onboarding")]
[Produces("application/json")]
public sealed class OnboardingController(ISender sender) : ControllerBase
{
    [HttpGet("slug-check")]
    public Task<SlugCheckDto> SlugCheck([FromQuery] string slug, CancellationToken ct) => sender.Send(new CheckSlugQuery(slug), ct);

    /// <summary>Creates the caller's business (trade, details, hours, imported services) and returns a
    /// new access token that carries the business.</summary>
    [HttpPost("business")]
    public Task<AuthResponse> CreateBusiness(CreateBusinessCommand body, CancellationToken ct) => sender.Send(body, ct);
}
