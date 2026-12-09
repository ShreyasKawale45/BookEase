using System.Text.Json;
using BookEase.Application.Common.Models;
using BookEase.Domain.Enums;
using MediatR;

namespace BookEase.Application.Features.Bookings;

public sealed record BookingListItemDto(
    Guid Id, string Ref, DateTimeOffset StartAt, DateTimeOffset EndAt, BookingStatus Status, BookingSource Source,
    Guid ServiceId, string ServiceName, int DurationMin,
    Guid StaffId, string StaffName, string StaffColor,
    Guid ClientId, string ClientName, string ClientPhone,
    decimal TotalAmount, decimal PaidAmount, PaymentStatusSummary PaymentStatus,
    string? Notes, DateTimeOffset CreatedAt, decimal DepositAmount, DateTimeOffset? HoldExpiresAt);

public sealed record BookingEventDto(string Action, DateTimeOffset At, string? Data);

public sealed record BookingDetailDto(
    BookingListItemDto Booking, string? ClientEmail, Dictionary<string, JsonElement>? Intake, IReadOnlyList<BookingEventDto> History);

public enum BookingSort : byte { StartAsc = 1, StartDesc = 2, CreatedDesc = 3 }

/// <summary>Filterable booking list (table and calendar). <c>From</c>/<c>To</c> filter on StartAt (To exclusive).</summary>
public sealed record ListBookingsQuery(
    DateTimeOffset? From, DateTimeOffset? To, IReadOnlyList<BookingStatus>? Status, Guid? StaffId, Guid? ServiceId, Guid? ClientId,
    string? Search, BookingSort Sort = BookingSort.StartAsc, int Page = 1, int PageSize = 50) : IRequest<PagedResult<BookingListItemDto>>;

public sealed record GetBookingQuery(Guid Id) : IRequest<BookingDetailDto>;

public sealed record NewClientInput(string Name, string Phone, string? Email);

/// <summary>Booking created by the business (phone/walk-in/calendar click). Give either ClientId or NewClient.
/// Overlaps with other bookings or time off are always refused (409 <c>slot_taken</c>/<c>time_off</c>);
/// times outside working hours return 409 <c>outside_hours</c> unless <c>AllowOutsideHours</c>.</summary>
public sealed record CreateManualBookingRequest(
    Guid ServiceId, Guid StaffId, DateTimeOffset StartAt, Guid? ClientId, NewClientInput? NewClient,
    string? Notes, Dictionary<string, JsonElement>? Intake, BookingStatus Status, bool AllowOutsideHours);

public sealed record CreateManualBookingCommand(CreateManualBookingRequest Body) : IRequest<BookingDetailDto>;

public sealed record UpdateBookingStatusRequest(BookingStatus Status, string? Reason);
public sealed record UpdateBookingStatusCommand(Guid Id, UpdateBookingStatusRequest Body) : IRequest<BookingListItemDto>;

/// <summary>Move a booking (calendar drag/drop). Keeps its length. Same conflict rules as manual create.</summary>
public sealed record MoveBookingRequest(DateTimeOffset StartAt, Guid StaffId, bool AllowOutsideHours);
public sealed record MoveBookingCommand(Guid Id, MoveBookingRequest Body) : IRequest<BookingListItemDto>;

public sealed record UpdateBookingNotesRequest(string? Notes);
public sealed record UpdateBookingNotesCommand(Guid Id, UpdateBookingNotesRequest Body) : IRequest<BookingListItemDto>;
