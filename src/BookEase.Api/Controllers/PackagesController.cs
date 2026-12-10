using BookEase.Api.Infrastructure;
using BookEase.Application.Features.Packages;
using BookEase.Application.Features.Payments;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BookEase.Api.Controllers;

/// <summary>Session packages: the catalogue (owner), selling them to clients and using a session to pay for a booking.</summary>
[ApiController]
[Authorize(Policy = Policies.BusinessMember)]
[Route("api")]
[Produces("application/json")]
public sealed class PackagesController(ISender sender) : ControllerBase
{
    [HttpGet("packages")]
    public Task<IReadOnlyList<PackageDto>> List(CancellationToken ct) => sender.Send(new ListPackagesQuery(), ct);

    [HttpPost("packages")]
    [Authorize(Policy = Policies.Owner)]
    [ProducesResponseType<PackageDto>(StatusCodes.Status201Created)]
    public async Task<ActionResult<PackageDto>> Create(PackageUpsertRequest body, CancellationToken ct)
    {
        var dto = await sender.Send(new CreatePackageCommand(body), ct);
        return StatusCode(StatusCodes.Status201Created, dto);
    }

    [HttpPut("packages/{id:guid}")]
    [Authorize(Policy = Policies.Owner)]
    public Task<PackageDto> Update(Guid id, PackageUpsertRequest body, CancellationToken ct) => sender.Send(new UpdatePackageCommand(id, body), ct);

    [HttpDelete("packages/{id:guid}")]
    [Authorize(Policy = Policies.Owner)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await sender.Send(new DeletePackageCommand(id), ct);
        return NoContent();
    }

    [HttpGet("clients/{clientId:guid}/packages")]
    public Task<IReadOnlyList<ClientPackageDto>> ClientPackages(Guid clientId, CancellationToken ct) =>
        sender.Send(new ListClientPackagesQuery(clientId), ct);

    /// <summary>Sell a package; the money taken (cash, UPI, card) is recorded as a payment.</summary>
    [HttpPost("clients/{clientId:guid}/packages")]
    [ProducesResponseType<ClientPackageDto>(StatusCodes.Status201Created)]
    public async Task<ActionResult<ClientPackageDto>> Sell(Guid clientId, SellPackageRequest body, CancellationToken ct)
    {
        var dto = await sender.Send(new SellPackageCommand(clientId, body), ct);
        return StatusCode(StatusCodes.Status201Created, dto);
    }

    /// <summary>The client's packages that can pay for this booking.</summary>
    [HttpGet("bookings/{bookingId:guid}/package-options")]
    public Task<IReadOnlyList<ClientPackageDto>> Options(Guid bookingId, CancellationToken ct) =>
        sender.Send(new ListBookingPackageOptionsQuery(bookingId), ct);

    [HttpPost("bookings/{bookingId:guid}/redeem-package")]
    public Task<BookingPaymentsDto> Redeem(Guid bookingId, RedeemPackageRequest body, CancellationToken ct) =>
        sender.Send(new RedeemPackageCommand(bookingId, body), ct);

    [HttpDelete("bookings/{bookingId:guid}/redeem-package")]
    public Task<BookingPaymentsDto> Undo(Guid bookingId, CancellationToken ct) => sender.Send(new UndoPackageRedemptionCommand(bookingId), ct);
}
