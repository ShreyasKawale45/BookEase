using BookEase.Api.Infrastructure;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Staff;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BookEase.Api.Controllers;

[ApiController]
[Authorize(Policy = Policies.BusinessMember)]
[Route("api/staff")]
[Produces("application/json")]
public sealed class StaffController(ISender sender) : ControllerBase
{
    public sealed record SetHoursRequest(IReadOnlyList<HoursRangeDto> Ranges);

    [HttpGet]
    public Task<IReadOnlyList<StaffDto>> List(CancellationToken ct) => sender.Send(new ListStaffQuery(), ct);

    [HttpGet("{id:guid}")]
    public Task<StaffDto> Get(Guid id, CancellationToken ct) => sender.Send(new GetStaffQuery(id), ct);

    [HttpPost]
    [Authorize(Policy = Policies.Owner)]
    [ProducesResponseType<StaffDto>(StatusCodes.Status201Created)]
    public async Task<ActionResult<StaffDto>> Create(StaffUpsertRequest body, CancellationToken ct)
    {
        var dto = await sender.Send(new CreateStaffCommand(body), ct);
        return CreatedAtAction(nameof(Get), new { id = dto.Id }, dto);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = Policies.Owner)]
    public Task<StaffDto> Update(Guid id, StaffUpsertRequest body, CancellationToken ct) => sender.Send(new UpdateStaffCommand(id, body), ct);

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = Policies.Owner)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await sender.Send(new DeleteStaffCommand(id), ct);
        return NoContent();
    }

    [HttpGet("{id:guid}/hours")]
    public Task<IReadOnlyList<HoursRangeDto>> GetHours(Guid id, CancellationToken ct) => sender.Send(new GetStaffHoursQuery(id), ct);

    [HttpPut("{id:guid}/hours")]
    [Authorize(Policy = Policies.Owner)]
    public Task<IReadOnlyList<HoursRangeDto>> SetHours(Guid id, SetHoursRequest body, CancellationToken ct) =>
        sender.Send(new SetStaffHoursCommand(id, body.Ranges), ct);
}
