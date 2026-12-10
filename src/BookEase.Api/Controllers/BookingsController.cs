using BookEase.Api.Infrastructure;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Bookings;
using BookEase.Application.Features.Payments;
using BookEase.Domain.Enums;
using BookEase.Application.Features.Notifications;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BookEase.Api.Controllers;

[ApiController]
[Authorize(Policy = Policies.BusinessMember)]
[Route("api/bookings")]
[Produces("application/json")]
public sealed class BookingsController(ISender sender) : ControllerBase
{
    /// <summary>Bookings filtered by StartAt range (to exclusive), status (repeatable), staff, service, client, and a search over
    /// ref / client name / phone. pageSize max 500 (calendar ranges).</summary>
    [HttpGet]
    public Task<PagedResult<BookingListItemDto>> List(
        [FromQuery] DateTimeOffset? from, [FromQuery] DateTimeOffset? to, [FromQuery] BookingStatus[]? status,
        [FromQuery] Guid? staffId, [FromQuery] Guid? serviceId, [FromQuery] Guid? clientId, [FromQuery] string? search,
        [FromQuery] BookingSort sort = BookingSort.StartAsc, [FromQuery] int page = 1, [FromQuery] int pageSize = 50,
        CancellationToken ct = default) =>
        sender.Send(new ListBookingsQuery(from, to, status, staffId, serviceId, clientId, search, sort, page, pageSize), ct);

    [HttpGet("{id:guid}")]
    public Task<BookingDetailDto> Get(Guid id, CancellationToken ct) => sender.Send(new GetBookingQuery(id), ct);

    [HttpPost]
    [ProducesResponseType<BookingDetailDto>(StatusCodes.Status201Created)]
    public async Task<ActionResult<BookingDetailDto>> Create(CreateManualBookingRequest body, CancellationToken ct)
    {
        var dto = await sender.Send(new CreateManualBookingCommand(body), ct);
        return CreatedAtAction(nameof(Get), new { id = dto.Booking.Id }, dto);
    }

    [HttpPatch("{id:guid}/status")]
    public Task<BookingListItemDto> UpdateStatus(Guid id, UpdateBookingStatusRequest body, CancellationToken ct) =>
        sender.Send(new UpdateBookingStatusCommand(id, body), ct);

    [HttpPatch("{id:guid}/schedule")]
    public Task<BookingListItemDto> Move(Guid id, MoveBookingRequest body, CancellationToken ct) =>
        sender.Send(new MoveBookingCommand(id, body), ct);

    [HttpPatch("{id:guid}/notes")]
    public Task<BookingListItemDto> UpdateNotes(Guid id, UpdateBookingNotesRequest body, CancellationToken ct) =>
        sender.Send(new UpdateBookingNotesCommand(id, body), ct);

    /// <summary>Money for one booking: total, deposit, paid, due and every payment (for the booking drawer).</summary>
    [HttpGet("{id:guid}/payments")]
    public Task<BookingPaymentsDto> Payments(Guid id, CancellationToken ct) => sender.Send(new GetBookingPaymentsQuery(id), ct);

    /// <summary>Emails and WhatsApp messages for one booking, newest first.</summary>
    [HttpGet("{id:guid}/reminders")]
    public async Task<IReadOnlyList<ReminderLogItemDto>> Reminders(Guid id, CancellationToken ct) =>
        (await sender.Send(new ListRemindersQuery(null, null, null, id, null, 1, 100), ct)).Items;

    /// <summary>Emails the client a reminder now (409 no_email / not_remindable).</summary>
    [HttpPost("{id:guid}/reminders/email")]
    public Task<ReminderLogItemDto> EmailReminder(Guid id, CancellationToken ct) => sender.Send(new SendEmailReminderCommand(id), ct);

    /// <summary>Records a WhatsApp reminder the owner opened via wa.me, for the delivery log.</summary>
    [HttpPost("{id:guid}/reminders/whatsapp")]
    public Task<ReminderLogItemDto> WhatsAppReminder(Guid id, WhatsAppReminderRequest body, CancellationToken ct) =>
        sender.Send(new LogWhatsAppReminderCommand(id, body.Text), ct);
}
