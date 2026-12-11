using System.Linq.Expressions;
using System.Text.Json;
using BookEase.Application.Common;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Availability;
using BookEase.Application.Features.Public;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Features.Bookings;

public static class BookingProjections
{
    public static readonly Expression<Func<Booking, BookingListItemDto>> ToListItem = b => new BookingListItemDto(
        b.Id, b.Ref, b.StartAt, b.EndAt, b.Status, b.Source,
        b.ServiceId, b.Service.Name, b.Service.DurationMin,
        b.StaffId, b.Staff.Name, b.Staff.Color,
        b.ClientId, b.Client.Name, b.Client.Phone,
        b.TotalAmount, b.PaidAmount, b.PaymentStatus, b.Notes, b.CreatedAt, b.DepositAmount, b.HoldExpiresAt);
}

/// <summary>Business context shared by dashboard handlers (the caller's own business).</summary>
public sealed class CurrentBusiness(IAppDbContext db, ICurrentUser user)
{
    public async Task<Business> GetAsync(CancellationToken ct) =>
        await db.Businesses.FirstOrDefaultAsync(b => b.Id == user.BusinessId, ct) ?? throw new ForbiddenException();

    public Guid? UserId => user.UserId;
}

internal static class BookingAudit
{
    public static void Add(IAppDbContext db, Booking b, Guid? userId, string action, object data, DateTimeOffset now) =>
        db.AuditLogs.Add(new AuditLog
        {
            BusinessId = b.BusinessId, UserId = userId, EntityType = nameof(Booking), EntityId = b.Id.ToString(), Action = action,
            Data = JsonSerializer.Serialize(data, BookingSettingsModel.Json), CreatedAt = now
        });

    public static async Task<BookingListItemDto> ItemAsync(IAppDbContext db, Guid id, CancellationToken ct) =>
        await db.Bookings.AsNoTracking().Where(b => b.Id == id).Select(BookingProjections.ToListItem).FirstAsync(ct);
}

// ---------- List ----------
public sealed class ListBookingsValidator : AbstractValidator<ListBookingsQuery>
{
    public ListBookingsValidator()
    {
        RuleFor(x => x.Page).GreaterThanOrEqualTo(1);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 500);
        RuleFor(x => x.Search).MaximumLength(100);
        RuleFor(x => x.To).GreaterThan(x => x.From).When(x => x.From is not null && x.To is not null);
    }
}

public sealed class ListBookingsHandler(IAppDbContext db) : IRequestHandler<ListBookingsQuery, PagedResult<BookingListItemDto>>
{
    public async Task<PagedResult<BookingListItemDto>> Handle(ListBookingsQuery q, CancellationToken ct)
    {
        var query = db.Bookings.AsNoTracking();
        if (q.From is not null) query = query.Where(b => b.StartAt >= q.From);
        if (q.To is not null) query = query.Where(b => b.StartAt < q.To);
        if (q.Status is { Count: > 0 }) query = query.Where(b => q.Status.Contains(b.Status));
        if (q.StaffId is not null) query = query.Where(b => b.StaffId == q.StaffId);
        if (q.ServiceId is not null) query = query.Where(b => b.ServiceId == q.ServiceId);
        if (q.ClientId is not null) query = query.Where(b => b.ClientId == q.ClientId);
        if (!string.IsNullOrWhiteSpace(q.Search))
        {
            var term = q.Search.Trim();
            // Phone match only for phone-like input ("98200 12345", "+91-98200"): a ref such as BE-E25SPE5E
            // must not match every phone that happens to contain "255".
            var digits = term.Any(char.IsLetter) ? "" : new string(term.Where(char.IsAsciiDigit).ToArray());
            var upper = term.ToUpperInvariant();
            query = query.Where(b => b.Ref.Contains(upper) || b.Client.Name.Contains(term) || (digits.Length >= 3 && b.Client.Phone.Contains(digits)));
        }

        var total = await query.CountAsync(ct);
        query = q.Sort switch
        {
            BookingSort.StartDesc => query.OrderByDescending(b => b.StartAt).ThenBy(b => b.Id),
            BookingSort.CreatedDesc => query.OrderByDescending(b => b.CreatedAt).ThenBy(b => b.Id),
            _ => query.OrderBy(b => b.StartAt).ThenBy(b => b.Staff.SortOrder).ThenBy(b => b.Id)
        };
        var items = await query.Skip((q.Page - 1) * q.PageSize).Take(q.PageSize).Select(BookingProjections.ToListItem).ToListAsync(ct);
        return new PagedResult<BookingListItemDto>(items, total, q.Page, q.PageSize);
    }
}

// ---------- Detail ----------
public sealed class GetBookingHandler(IAppDbContext db) : IRequestHandler<GetBookingQuery, BookingDetailDto>
{
    public async Task<BookingDetailDto> Handle(GetBookingQuery q, CancellationToken ct)
    {
        var item = await db.Bookings.AsNoTracking().Where(b => b.Id == q.Id).Select(BookingProjections.ToListItem).FirstOrDefaultAsync(ct)
                   ?? throw new NotFoundException("Booking", q.Id);
        var extra = await db.Bookings.AsNoTracking().Where(b => b.Id == q.Id).Select(b => new { b.Client.Email, b.Intake }).FirstAsync(ct);

        var key = q.Id.ToString();
        var history = await db.AuditLogs.AsNoTracking()
            .Where(a => a.EntityType == nameof(Booking) && a.EntityId == key)
            .OrderBy(a => a.CreatedAt).ThenBy(a => a.Id)
            .Select(a => new BookingEventDto(a.Action, a.CreatedAt, a.Data)).ToListAsync(ct);

        return new BookingDetailDto(item, extra.Email, ParseJson(extra.Intake), history);
    }

    internal static Dictionary<string, JsonElement>? ParseJson(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(json, BookingSettingsModel.Json); }
        catch (JsonException) { return null; }
    }
}

// ---------- Manual create ----------
public sealed class CreateManualBookingValidator : AbstractValidator<CreateManualBookingCommand>
{
    public CreateManualBookingValidator()
    {
        RuleFor(x => x.Body.ServiceId).NotEmpty().OverridePropertyName("ServiceId");
        RuleFor(x => x.Body.StaffId).NotEmpty().OverridePropertyName("StaffId");
        RuleFor(x => x.Body.Status).Must(s => s is BookingStatus.Confirmed or BookingStatus.Pending)
            .OverridePropertyName("Status").WithMessage("New bookings start as confirmed or pending.");
        RuleFor(x => x.Body).Must(b => (b.ClientId is not null) ^ (b.NewClient is not null))
            .OverridePropertyName("Client").WithMessage("Choose someone existing or enter new contact details.");
        When(x => x.Body.NewClient is not null, () =>
        {
            RuleFor(x => x.Body.NewClient!.Name).NotEmpty().MaximumLength(100).OverridePropertyName("NewClient.Name");
            RuleFor(x => x.Body.NewClient!.Phone).NotEmpty().Phone().OverridePropertyName("NewClient.Phone");
            RuleFor(x => x.Body.NewClient!.Email).EmailAddress().MaximumLength(256).OverridePropertyName("NewClient.Email")
                .When(x => !string.IsNullOrWhiteSpace(x.Body.NewClient!.Email));
        });
        RuleFor(x => x.Body.Notes).MaximumLength(2000).OverridePropertyName("Notes");
        RuleFor(x => x.Body.Intake).Must(i => CreatePublicBookingValidator.BeValidIntake(i!)).When(x => x.Body.Intake is not null)
            .OverridePropertyName("Intake").WithMessage("Answers must be short text, numbers or yes/no values (at most 40 fields).");
    }
}

public sealed class CreateManualBookingHandler(
    IAppDbContext db, CurrentBusiness current, AvailabilityService availability, IBookingTransaction transaction, TimeProvider clock,
    Billing.PlanGate plan)
    : IRequestHandler<CreateManualBookingCommand, BookingDetailDto>
{
    public async Task<BookingDetailDto> Handle(CreateManualBookingCommand c, CancellationToken ct)
    {
        var r = c.Body;
        var business = await current.GetAsync(ct);
        await plan.EnsureCanBookAsync(business, ct);
        var service = await db.Services.AsNoTracking().FirstOrDefaultAsync(s => s.Id == r.ServiceId, ct)
                      ?? throw new NotFoundException("Service", r.ServiceId);
        await BookingRules.EnsureStaffOffersAsync(db, service.Id, r.StaffId, ct);

        Client? existing = null;
        if (r.ClientId is not null)
            existing = await db.Clients.FirstOrDefaultAsync(x => x.Id == r.ClientId, ct) ?? throw new NotFoundException("Client", r.ClientId);

        var end = r.StartAt.AddMinutes(service.DurationMin);
        var date = AvailabilityService.LocalDate(r.StartAt, AvailabilityService.TimeZoneOf(business));

        var id = await transaction.ExecuteAsync([new StaffDayLock(r.StaffId, date)], async token =>
        {
            await availability.EnsureFreeAsync(business, r.StaffId, r.StartAt, end, service.BufferMin, null, r.AllowOutsideHours, token);

            var client = existing;
            if (client is null)
            {
                var phone = PhoneNumber.Normalize(r.NewClient!.Phone);
                client = await db.Clients.FirstOrDefaultAsync(x => x.Phone == phone, token);
                if (client is null)
                {
                    client = new Client { BusinessId = business.Id, Name = r.NewClient.Name.Trim(), Phone = phone, Email = r.NewClient.Email.NullIfBlank() };
                    db.Clients.Add(client);
                }
            }

            var now = clock.GetUtcNow();
            var booking = new Booking
            {
                BusinessId = business.Id, Ref = BookingRef.New(), Client = client, ServiceId = service.Id, StaffId = r.StaffId,
                StartAt = r.StartAt, EndAt = end, Status = r.Status, Source = BookingSource.Manual,
                Intake = r.Intake is { Count: > 0 } ? JsonSerializer.Serialize(r.Intake, BookingSettingsModel.Json) : null,
                Notes = r.Notes.NullIfBlank(), TotalAmount = service.Price, DepositAmount = Payments.Money.Deposit(service),
                PaymentStatus = PaymentStatusSummary.Unpaid
            };
            db.Bookings.Add(booking);
            BookingAudit.Add(db, booking, current.UserId, "created_manual",
                new { booking.Status, staffId = r.StaffId, start = r.StartAt, outsideHours = r.AllowOutsideHours }, now);
            await db.SaveChangesAsync(token);
            return booking.Id;
        }, ct);

        return await new GetBookingHandler(db).Handle(new GetBookingQuery(id), ct);
    }
}

internal static class BookingRules
{
    public static async Task EnsureStaffOffersAsync(IAppDbContext db, Guid serviceId, Guid staffId, CancellationToken ct)
    {
        if (!await db.ServiceStaff.AnyAsync(x => x.ServiceId == serviceId && x.StaffId == staffId && x.Staff.Active, ct))
            throw new RequestValidationException(new Dictionary<string, string[]> { ["StaffId"] = ["The selected person doesn't offer this."] });
    }

    public static bool IsActive(BookingStatus s) => s is BookingStatus.Pending or BookingStatus.Confirmed or BookingStatus.PendingPayment;
}

// ---------- Status ----------
public sealed class UpdateBookingStatusValidator : AbstractValidator<UpdateBookingStatusCommand>
{
    public UpdateBookingStatusValidator()
    {
        RuleFor(x => x.Body.Status).IsInEnum().NotEqual(BookingStatus.PendingPayment).OverridePropertyName("Status");
        RuleFor(x => x.Body.Reason).MaximumLength(500).OverridePropertyName("Reason");
    }
}

public sealed class UpdateBookingStatusHandler(
    IAppDbContext db, CurrentBusiness current, AvailabilityService availability, IBookingTransaction transaction, TimeProvider clock,
    Packages.PackageLedger packages)
    : IRequestHandler<UpdateBookingStatusCommand, BookingListItemDto>
{
    public async Task<BookingListItemDto> Handle(UpdateBookingStatusCommand c, CancellationToken ct)
    {
        var target = c.Body.Status;
        var booking = await db.Bookings.AsNoTracking().FirstOrDefaultAsync(b => b.Id == c.Id, ct) ?? throw new NotFoundException("Booking", c.Id);
        if (booking.Status == target) return await BookingAudit.ItemAsync(db, booking.Id, ct);

        var now = clock.GetUtcNow();
        if (target is BookingStatus.Completed or BookingStatus.NoShow && booking.StartAt > now)
            throw new ConflictException("You can mark a booking completed or no-show once its start time has passed.", "not_changeable");

        var business = await current.GetAsync(ct);
        var reactivating = booking.Status == BookingStatus.Cancelled;
        var date = AvailabilityService.LocalDate(booking.StartAt, AvailabilityService.TimeZoneOf(business));

        await transaction.ExecuteAsync([new StaffDayLock(booking.StaffId, date)], async token =>
        {
            var b = await db.Bookings.Include(x => x.Service).FirstAsync(x => x.Id == c.Id, token);
            if (reactivating)
                await availability.EnsureFreeAsync(business, b.StaffId, b.StartAt, b.EndAt, b.Service.BufferMin, b.Id, true, token);
            var from = b.Status;
            b.Status = target;
            b.HoldExpiresAt = null;
            // A cancelled booking gives its package session back.
            if (target == BookingStatus.Cancelled) await packages.ReleaseAsync(b, token);
            BookingAudit.Add(db, b, current.UserId, "status_changed", new { from, to = target, reason = c.Body.Reason.NullIfBlank() }, now);
            await db.SaveChangesAsync(token);
            return true;
        }, ct);

        return await BookingAudit.ItemAsync(db, c.Id, ct);
    }
}

// ---------- Move (drag & drop) ----------
public sealed class MoveBookingValidator : AbstractValidator<MoveBookingCommand>
{
    public MoveBookingValidator() => RuleFor(x => x.Body.StaffId).NotEmpty().OverridePropertyName("StaffId");
}

public sealed class MoveBookingHandler(
    IAppDbContext db, CurrentBusiness current, AvailabilityService availability, IBookingTransaction transaction, TimeProvider clock)
    : IRequestHandler<MoveBookingCommand, BookingListItemDto>
{
    public async Task<BookingListItemDto> Handle(MoveBookingCommand c, CancellationToken ct)
    {
        var r = c.Body;
        var booking = await db.Bookings.AsNoTracking().FirstOrDefaultAsync(b => b.Id == c.Id, ct) ?? throw new NotFoundException("Booking", c.Id);
        if (!BookingRules.IsActive(booking.Status))
            throw new ConflictException("Only pending or confirmed bookings can be moved.", "not_changeable");
        await BookingRules.EnsureStaffOffersAsync(db, booking.ServiceId, r.StaffId, ct);

        var business = await current.GetAsync(ct);
        var date = AvailabilityService.LocalDate(r.StartAt, AvailabilityService.TimeZoneOf(business));
        var length = booking.EndAt - booking.StartAt;

        await transaction.ExecuteAsync([new StaffDayLock(r.StaffId, date)], async token =>
        {
            var b = await db.Bookings.Include(x => x.Service).FirstAsync(x => x.Id == c.Id, token);
            await availability.EnsureFreeAsync(business, r.StaffId, r.StartAt, r.StartAt + length, b.Service.BufferMin, b.Id, r.AllowOutsideHours, token);
            BookingAudit.Add(db, b, current.UserId, "moved",
                new { fromStart = b.StartAt, fromStaff = b.StaffId, toStart = r.StartAt, toStaff = r.StaffId, outsideHours = r.AllowOutsideHours },
                clock.GetUtcNow());
            b.StartAt = r.StartAt;
            b.EndAt = r.StartAt + length;
            b.StaffId = r.StaffId;
            await db.SaveChangesAsync(token);
            return true;
        }, ct);

        return await BookingAudit.ItemAsync(db, c.Id, ct);
    }
}

// ---------- Notes ----------
public sealed class UpdateBookingNotesValidator : AbstractValidator<UpdateBookingNotesCommand>
{
    public UpdateBookingNotesValidator() => RuleFor(x => x.Body.Notes).MaximumLength(2000).OverridePropertyName("Notes");
}

public sealed class UpdateBookingNotesHandler(IAppDbContext db) : IRequestHandler<UpdateBookingNotesCommand, BookingListItemDto>
{
    public async Task<BookingListItemDto> Handle(UpdateBookingNotesCommand c, CancellationToken ct)
    {
        var b = await db.Bookings.FirstOrDefaultAsync(x => x.Id == c.Id, ct) ?? throw new NotFoundException("Booking", c.Id);
        b.Notes = c.Body.Notes.NullIfBlank();
        await db.SaveChangesAsync(ct);
        return await BookingAudit.ItemAsync(db, b.Id, ct);
    }
}
