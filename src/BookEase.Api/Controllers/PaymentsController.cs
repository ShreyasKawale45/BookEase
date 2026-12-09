using BookEase.Api.Infrastructure;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Payments;
using BookEase.Domain.Enums;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BookEase.Api.Controllers;

[ApiController]
[Authorize(Policy = Policies.BusinessMember)]
[Route("api/payments")]
[Produces("application/json")]
public sealed class PaymentsController(ISender sender) : ControllerBase
{
    /// <summary>Transactions, newest first. from/to filter on CreatedAt (to exclusive); search matches booking ref, client, gateway ids, UTR.</summary>
    [HttpGet]
    public Task<PagedResult<PaymentListItemDto>> List(
        [FromQuery] DateTimeOffset? from, [FromQuery] DateTimeOffset? to, [FromQuery] PaymentStatus[]? status,
        [FromQuery] PaymentProviderType? provider, [FromQuery] PaymentMethod? method, [FromQuery] string? search,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default) =>
        sender.Send(new ListPaymentsQuery(from, to, status, provider, method, search, page, pageSize), ct);

    /// <summary>Totals, method breakdown, daily cash summary, balances to collect and UPI payments awaiting confirmation.
    /// from/to are business-local dates (yyyy-MM-dd, inclusive); default = the last 7 days.</summary>
    [HttpGet("summary")]
    public Task<PaymentsSummaryDto> Summary([FromQuery] string? from, [FromQuery] string? to, CancellationToken ct) =>
        sender.Send(new GetPaymentsSummaryQuery(from, to), ct);

    /// <summary>Record cash/UPI/card-machine money for a booking, or confirm a pending manual-UPI payment.</summary>
    [HttpPost("{bookingId:guid}/mark-paid")]
    public Task<BookingPaymentsDto> MarkPaid(Guid bookingId, MarkPaidRequest body, CancellationToken ct) =>
        sender.Send(new MarkPaidCommand(bookingId, body), ct);

    [HttpPost("{id:guid}/refund")]
    [Authorize(Policy = Policies.Owner)]
    public Task<BookingPaymentsDto> Refund(Guid id, RefundRequest body, CancellationToken ct) =>
        sender.Send(new RefundPaymentCommand(id, body), ct);
}
