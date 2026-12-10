using BookEase.Api.Infrastructure;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Payments;
using BookEase.Application.Features.Public;
using BookEase.Application.Features.Reviews;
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
    /// <summary>Live demo businesses for /demo/:trade (empty when none are configured).</summary>
    [HttpGet("demos")]
    public Task<IReadOnlyList<DemoBusinessDto>> Demos(CancellationToken ct) => sender.Send(new GetDemoBusinessesQuery(), ct);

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

    [HttpGet("b/{slug}/reviews")]
    public Task<PagedResult<PublicReviewDto>> Reviews(string slug, [FromQuery] int page = 1, [FromQuery] int pageSize = 10, CancellationToken ct = default) =>
        sender.Send(new GetPublicReviewsQuery(slug, page, pageSize), ct);

    /// <summary>Rate a completed booking (once). The phone number on the booking proves it's the client.</summary>
    [HttpPost("bookings/{reference}/review")]
    [EnableRateLimiting(RateLimits.Booking)]
    public Task<PublicBookingDto> Review(string reference, SubmitReviewRequest body, CancellationToken ct) =>
        sender.Send(new SubmitReviewCommand(reference, body), ct);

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

    /// <summary>Start (or retry) an online payment: the deposit or the balance.</summary>
    [HttpPost("bookings/{reference}/pay")]
    [EnableRateLimiting(RateLimits.Booking)]
    public Task<PublicBookingDto> Pay(string reference, PayBookingRequest body, CancellationToken ct) =>
        sender.Send(new PayBookingCommand(reference, body), ct);

    /// <summary>Customer's UTR / transaction reference for a manual UPI payment (the owner still confirms receipt).</summary>
    [HttpPost("bookings/{reference}/upi-reference")]
    [EnableRateLimiting(RateLimits.Booking)]
    public Task<PublicBookingDto> UpiReference(string reference, UpiReferenceRequest body, CancellationToken ct) =>
        sender.Send(new SubmitUpiReferenceCommand(reference, body), ct);

    /// <summary>Razorpay Checkout success callback (secondary check; the webhook is the source of truth).</summary>
    [HttpPost("payments/razorpay/verify")]
    public Task<PublicBookingDto> VerifyRazorpay(RazorpayVerifyRequest body, CancellationToken ct) =>
        sender.Send(new VerifyRazorpayPaymentCommand(body), ct);
}
