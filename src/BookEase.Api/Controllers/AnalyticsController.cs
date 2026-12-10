using BookEase.Api.Infrastructure;
using BookEase.Application.Features.Analytics;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BookEase.Api.Controllers;

[ApiController]
[Authorize(Policy = Policies.Owner)]
[Route("api/analytics")]
[Produces("application/json")]
public sealed class AnalyticsController(ISender sender) : ControllerBase
{
    /// <summary>Dates are yyyy-MM-dd in the business's time zone (default: the last 30 days). Compared with the period before.</summary>
    [HttpGet]
    public Task<AnalyticsDto> Get([FromQuery] string? from, [FromQuery] string? to, CancellationToken ct) =>
        sender.Send(new GetAnalyticsQuery(from, to), ct);
}
