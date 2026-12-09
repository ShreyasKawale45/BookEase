using BookEase.Api.Infrastructure;
using BookEase.Application.Features.Public;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace BookEase.Api.Controllers;

/// <summary>Anonymous booking endpoints. The business is resolved from the URL slug (or booking ref) and
/// becomes the tenant for the request; only customer-safe DTOs are returned.</summary>
[ApiController]
[AllowAnonymous]
[EnableRateLimiting(RateLimits.Public)]
[Route("api/public")]
[Produces("application/json")]
public sealed class PublicController(ISender sender) : ControllerBase
{
    [HttpGet("b/{slug}")]
    public Task<PublicBusinessDto> Business(string slug, CancellationToken ct) => sender.Send(new GetPublicBusinessQuery(slug), ct);

    /// <summary>Free start times for one service on one local date (yyyy-MM-dd). Omit staffId for "any available".</summary>
    [HttpGet("b/{slug}/availability")]
    public Task<AvailabilityDto> Availability(string slug, [FromQuery] Guid[] serviceIds, [FromQuery] Guid? staffId, [FromQuery] string date,
        [FromQuery] string? rescheduleRef, CancellationToken ct) =>
        sender.Send(new GetAvailabilityQuery(slug, serviceIds, staffId, date, rescheduleRef), ct);

    [HttpPost("b/{slug}/bookings")]
    [EnableRateLimiting(RateLimits.Booking)]
    [ProducesResponseType<PublicBookingDto>(StatusCodes.Status201Created)]
    public async Task<ActionResult<PublicBookingDto>> CreateBooking(string slug, CreatePublicBookingRequest body, CancellationToken ct)
    {
        var dto = await sender.Send(new CreatePublicBookingCommand(slug, body), ct);
        return CreatedAtAction(nameof(GetBooking), new { reference = dto.Ref }, dto);
    }

    [HttpGet("bookings/{reference}")]
    public Task<PublicBookingDto> GetBooking(string reference, CancellationToken ct) => sender.Send(new GetPublicBookingQuery(reference), ct);

    [HttpPost("bookings/{reference}/cancel")]
    [EnableRateLimiting(RateLimits.Booking)]
    public Task<PublicBookingDto> Cancel(string reference, CancelBookingRequest body, CancellationToken ct) =>
        sender.Send(new CancelPublicBookingCommand(reference, body), ct);

    [HttpPost("bookings/{reference}/reschedule")]
    [EnableRateLimiting(RateLimits.Booking)]
    public Task<PublicBookingDto> Reschedule(string reference, RescheduleBookingRequest body, CancellationToken ct) =>
        sender.Send(new ReschedulePublicBookingCommand(reference, body), ct);
}
