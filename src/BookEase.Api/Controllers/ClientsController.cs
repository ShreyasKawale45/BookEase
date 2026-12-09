using BookEase.Api.Infrastructure;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Clients;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BookEase.Api.Controllers;

[ApiController]
[Authorize(Policy = Policies.BusinessMember)]
[Route("api/clients")]
[Produces("application/json")]
public sealed class ClientsController(ISender sender) : ControllerBase
{
    [HttpGet]
    public Task<PagedResult<ClientListItemDto>> List(
        [FromQuery] string? search, [FromQuery] string? tag, [FromQuery] DateTimeOffset? lastVisitFrom, [FromQuery] DateTimeOffset? lastVisitTo,
        [FromQuery] bool neverVisited = false, [FromQuery] ClientSort sort = ClientSort.Name, [FromQuery] int page = 1, [FromQuery] int pageSize = 25, CancellationToken ct = default) =>
        sender.Send(new ListClientsQuery(search, tag, lastVisitFrom, lastVisitTo, neverVisited, sort, page, pageSize), ct);

    [HttpGet("tags")]
    public Task<IReadOnlyList<string>> Tags(CancellationToken ct) => sender.Send(new ListClientTagsQuery(), ct);

    /// <summary>CSV of the clients matching the same filters as the list (all pages).</summary>
    [HttpGet("export")]
    [Produces("text/csv")]
    [ProducesResponseType<FileContentResult>(StatusCodes.Status200OK, "text/csv")]
    public async Task<IActionResult> Export(
        [FromQuery] string? search, [FromQuery] string? tag, [FromQuery] DateTimeOffset? lastVisitFrom, [FromQuery] DateTimeOffset? lastVisitTo,
        [FromQuery] bool neverVisited = false, CancellationToken ct = default)
    {
        var file = await sender.Send(new ExportClientsQuery(search, tag, lastVisitFrom, lastVisitTo, neverVisited), ct);
        return File(file.Content, "text/csv; charset=utf-8", file.FileName);
    }

    [HttpGet("{id:guid}")]
    public Task<ClientProfileDto> Get(Guid id, CancellationToken ct) => sender.Send(new GetClientQuery(id), ct);

    [HttpPost]
    [ProducesResponseType<ClientProfileDto>(StatusCodes.Status201Created)]
    public async Task<ActionResult<ClientProfileDto>> Create(ClientUpsertRequest body, CancellationToken ct)
    {
        var dto = await sender.Send(new CreateClientCommand(body), ct);
        return CreatedAtAction(nameof(Get), new { id = dto.Id }, dto);
    }

    [HttpPut("{id:guid}")]
    public Task<ClientProfileDto> Update(Guid id, ClientUpsertRequest body, CancellationToken ct) => sender.Send(new UpdateClientCommand(id, body), ct);

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = Policies.Owner)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await sender.Send(new DeleteClientCommand(id), ct);
        return NoContent();
    }
}
