using BookEase.Api.Infrastructure;
using BookEase.Application.Features.Services;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BookEase.Api.Controllers;

[ApiController]
[Authorize(Policy = Policies.BusinessMember)]
[Route("api/services")]
[Produces("application/json")]
public sealed class ServicesController(ISender sender) : ControllerBase
{
    public sealed record ReorderRequest(IReadOnlyList<Guid> Ids);

    [HttpGet]
    public Task<IReadOnlyList<ServiceDto>> List(CancellationToken ct) => sender.Send(new ListServicesQuery(), ct);

    [HttpGet("{id:guid}")]
    public Task<ServiceDto> Get(Guid id, CancellationToken ct) => sender.Send(new GetServiceQuery(id), ct);

    [HttpPost]
    [Authorize(Policy = Policies.Owner)]
    [ProducesResponseType<ServiceDto>(StatusCodes.Status201Created)]
    public async Task<ActionResult<ServiceDto>> Create(ServiceUpsertRequest body, CancellationToken ct)
    {
        var dto = await sender.Send(new CreateServiceCommand(body), ct);
        return CreatedAtAction(nameof(Get), new { id = dto.Id }, dto);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = Policies.Owner)]
    public Task<ServiceDto> Update(Guid id, ServiceUpsertRequest body, CancellationToken ct) => sender.Send(new UpdateServiceCommand(id, body), ct);

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = Policies.Owner)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await sender.Send(new DeleteServiceCommand(id), ct);
        return NoContent();
    }

    [HttpPut("reorder")]
    [Authorize(Policy = Policies.Owner)]
    public async Task<IActionResult> Reorder(ReorderRequest body, CancellationToken ct)
    {
        await sender.Send(new ReorderServicesCommand(body.Ids), ct);
        return NoContent();
    }
}
