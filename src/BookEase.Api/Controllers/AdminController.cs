using BookEase.Api.Infrastructure;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Admin;
using BookEase.Domain.Enums;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BookEase.Api.Controllers;

/// <summary>Platform operator area (SuperAdmin role).</summary>
[ApiController]
[Authorize(Policy = Policies.SuperAdmin)]
[Route("api/admin")]
[Produces("application/json")]
public sealed class AdminController(ISender sender) : ControllerBase
{
    [HttpGet("stats")]
    public Task<AdminStatsDto> Stats(CancellationToken ct) => sender.Send(new GetAdminStatsQuery(), ct);

    [HttpGet("businesses")]
    public Task<PagedResult<AdminBusinessItemDto>> Businesses([FromQuery] string? search, [FromQuery] Trade? trade, [FromQuery] SubscriptionPlan? plan,
        [FromQuery] bool? active, [FromQuery] int page = 1, [FromQuery] int pageSize = 25, CancellationToken ct = default) =>
        sender.Send(new ListAdminBusinessesQuery(search, trade, plan, active, page, pageSize), ct);

    [HttpGet("businesses/{id:guid}")]
    public Task<AdminBusinessDetailDto> Business(Guid id, CancellationToken ct) => sender.Send(new GetAdminBusinessQuery(id), ct);

    /// <summary>Suspend / reactivate a business or change its plan (audited).</summary>
    [HttpPatch("businesses/{id:guid}")]
    public Task<AdminBusinessDetailDto> Update(Guid id, AdminUpdateBusinessRequest body, CancellationToken ct) =>
        sender.Send(new UpdateAdminBusinessCommand(id, body), ct);

    [HttpGet("subscriptions")]
    public Task<PagedResult<AdminSubscriptionItemDto>> Subscriptions([FromQuery] SubscriptionStatus? status, [FromQuery] int page = 1,
        [FromQuery] int pageSize = 25, CancellationToken ct = default) => sender.Send(new ListAdminSubscriptionsQuery(status, page, pageSize), ct);
}
