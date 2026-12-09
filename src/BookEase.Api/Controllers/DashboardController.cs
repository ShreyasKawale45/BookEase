using BookEase.Api.Infrastructure;
using BookEase.Application.Features.Dashboard;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BookEase.Api.Controllers;

[ApiController]
[Authorize(Policy = Policies.BusinessMember)]
[Route("api/dashboard")]
[Produces("application/json")]
public sealed class DashboardController(ISender sender) : ControllerBase
{
    /// <summary>Today's timeline and stat cards. <c>date</c> (yyyy-MM-dd, business-local) defaults to today; periodDays 1–90.</summary>
    [HttpGet("summary")]
    public Task<DashboardSummaryDto> Summary([FromQuery] string? date, [FromQuery] int periodDays = 7, CancellationToken ct = default) =>
        sender.Send(new GetDashboardSummaryQuery(date, periodDays), ct);
}
