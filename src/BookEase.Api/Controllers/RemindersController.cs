using BookEase.Api.Infrastructure;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Notifications;
using BookEase.Domain.Enums;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BookEase.Api.Controllers;

/// <summary>Delivery log of emails and WhatsApp reminders.</summary>
[ApiController]
[Authorize(Policy = Policies.BusinessMember)]
[Route("api/reminders")]
[Produces("application/json")]
public sealed class RemindersController(ISender sender) : ControllerBase
{
    /// <summary>Scheduled-only is ordered soonest first; anything else newest first.</summary>
    [HttpGet]
    public Task<PagedResult<ReminderLogItemDto>> List(
        [FromQuery] ReminderStatus[]? status, [FromQuery] ReminderChannel? channel, [FromQuery] ReminderKind? kind,
        [FromQuery] Guid? bookingId, [FromQuery] string? search,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default) =>
        sender.Send(new ListRemindersQuery(status, channel, kind, bookingId, search, page, pageSize), ct);

    [HttpGet("summary")]
    public Task<ReminderSummaryDto> Summary(CancellationToken ct) => sender.Send(new GetReminderSummaryQuery(), ct);

    /// <summary>Queue a failed message again (409 not_failed).</summary>
    [HttpPost("{id:guid}/retry")]
    public Task<ReminderLogItemDto> Retry(Guid id, CancellationToken ct) => sender.Send(new RetryReminderCommand(id), ct);
}
