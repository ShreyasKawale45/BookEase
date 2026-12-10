using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using BookEase.Application.Common;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Availability;
using BookEase.Application.Features.Payments;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Features.Public;

/// <summary>Resolves the business for anonymous requests and makes it the request's tenant.</summary>
public sealed class PublicTenant(IAppDbContext db, ITenantScope scope)
{
    public async Task<Business> BySlugAsync(string slug, CancellationToken ct)
    {
        var normalized = (slug ?? string.Empty).Trim().ToLowerInvariant();
        var business = await db.Businesses.FirstOrDefaultAsync(b => b.Slug == normalized && b.IsActive, ct)
                       ?? throw new NotFoundException("Business", normalized);
        scope.UseBusiness(business.Id);
        return business;
    }

    /// <summary>Finds a booking by its public reference (across tenants), then scopes the request to its business.</summary>
    public async Task<(Business Business, Booking Booking)> ByRefAsync(string reference, CancellationToken ct)
    {
        var normalized = (reference ?? string.Empty).Trim().ToUpperInvariant();
        var businessId = await db.Bookings.IgnoreQueryFilters().Where(b => b.Ref == normalized).Select(b => (Guid?)b.BusinessId).FirstOrDefaultAsync(ct)
                         ?? throw new NotFoundException("Booking", normalized);
        scope.UseBusiness(businessId);
        var business = await db.Businesses.FirstAsync(b => b.Id == businessId, ct);
        var booking = await db.Bookings.FirstAsync(b => b.Ref == normalized, ct);
        return (business, booking);
    }
}

internal static class PublicMapping
{
    public static bool IsChangeable(BookingStatus s) => s is BookingStatus.Pending or BookingStatus.Confirmed or BookingStatus.PendingPayment;

    public static DateOnly ParseDate(string? value) =>
        DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            ? d
            : throw new RequestValidationException(new Dictionary<string, string[]> { ["Date"] = ["Use yyyy-MM-dd."] });

    public static string NewRef() => BookingRef.New();

    public static void Audit(IAppDbContext db, Booking booking, string action, object? data, DateTimeOffset now) =>
        db.AuditLogs.Add(new AuditLog
        {
            BusinessId = booking.BusinessId, EntityType = nameof(Booking), EntityId = booking.Id.ToString(), Action = action,
            Data = data is null ? null : JsonSerializer.Serialize(data, BookingSettingsModel.Json), CreatedAt = now
        });
}

// ---------- Business page ----------
public sealed class GetPublicBusinessHandler(IAppDbContext db, PublicTenant tenant, PaymentPolicy payments) : IRequestHandler<GetPublicBusinessQuery, PublicBusinessDto>
{
    public async Task<PublicBusinessDto> Handle(GetPublicBusinessQuery q, CancellationToken ct)
    {
        var b = await tenant.BySlugAsync(q.Slug, ct);
        var settings = BookingSettingsModel.Parse(b.BookingSettings);

        var staff = await db.Staff.AsNoTracking().Where(s => s.Active).OrderBy(s => s.SortOrder).ThenBy(s => s.Name)
            .Select(s => new PublicStaffDto(s.Id, s.Name, s.Bio, s.PhotoUrl, s.Color)).ToListAsync(ct);
        var activeStaff = staff.Select(s => s.Id).ToHashSet();

        var services = await db.Services.AsNoTracking().Where(s => s.Active).OrderBy(s => s.SortOrder).ThenBy(s => s.Name)
            .Select(s => new
            {
                s.Id, s.Name, s.Description, s.Category, s.DurationMin, s.Price, s.DepositType, s.DepositValue, s.ImageUrl,
                StaffIds = s.Staff.OrderBy(x => x.Staff.SortOrder).Select(x => x.StaffId).ToList()
            }).ToListAsync(ct);

        var bookable = services
            .Select(s => new PublicServiceDto(s.Id, s.Name, s.Description, s.Category, s.DurationMin, s.Price, s.DepositType,
                s.DepositValue, Money.Deposit(s.Price, s.DepositType, s.DepositValue), s.ImageUrl, s.StaffIds.Where(activeStaff.Contains).ToList()))
            .Where(s => s.StaffIds.Count > 0)
            .ToList();

        return new PublicBusinessDto(b.Slug, b.Name, b.Trade, b.City, b.Address, b.Phone, b.WhatsApp, b.LogoUrl, b.CoverUrl,
            b.TimeZoneId, b.Currency, b.ThemeOverrides, HoursRules.Sorted(settings.OpeningHours),
            new BookingRulesDto(settings.LeadTimeMinutes, settings.MaxAdvanceDays, settings.SlotStepMinutes, settings.FreeCancellationHours),
            bookable, staff, payments.Options(await payments.SettingsAsync(b.Id, ct), settings),
            await Reviews.ReviewQueries.SummaryAsync(db, 6, ct), b.Plan == SubscriptionPlan.Free);
    }
}

// ---------- Availability ----------
public sealed class GetAvailabilityValidator : AbstractValidator<GetAvailabilityQuery>
{
    public GetAvailabilityValidator()
    {
        RuleFor(x => x.ServiceIds).NotNull().Must(ids => ids.Count == 1)
            .WithMessage("Choose exactly one service (one service per booking).");
        RuleFor(x => x.Date).NotEmpty();
    }
}

public sealed class GetAvailabilityHandler(IAppDbContext db, PublicTenant tenant, AvailabilityService availability)
    : IRequestHandler<GetAvailabilityQuery, AvailabilityDto>
{
    public async Task<AvailabilityDto> Handle(GetAvailabilityQuery q, CancellationToken ct)
    {
        var date = PublicMapping.ParseDate(q.Date);
        var business = await tenant.BySlugAsync(q.Slug, ct);
        var serviceId = q.ServiceIds[0];
        var service = await db.Services.AsNoTracking().FirstOrDefaultAsync(s => s.Id == serviceId && s.Active, ct)
                      ?? throw new NotFoundException("Service", serviceId);

        var staff = await availability.CandidateStaffAsync(service.Id, q.StaffId, ct);
        // When rescheduling, the customer's own booking must not block the times around it.
        Guid? exclude = null;
        if (!string.IsNullOrWhiteSpace(q.RescheduleRef))
        {
            var reference = q.RescheduleRef.Trim().ToUpperInvariant();
            exclude = await db.Bookings.Where(b => b.Ref == reference).Select(b => (Guid?)b.Id).FirstOrDefaultAsync(ct);
        }
        var slots = await availability.GetSlotsAsync(business, service, staff, date, exclude, ct);
        return new AvailabilityDto(date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), business.TimeZoneId, service.Id, q.StaffId,
            slots.Select(s => new SlotDto(s.Time.ToString("HH:mm", CultureInfo.InvariantCulture), s.StartAt, s.StaffIds)).ToList());
    }
}

// ---------- Create ----------
public sealed partial class CreatePublicBookingValidator : AbstractValidator<CreatePublicBookingCommand>
{
    [GeneratedRegex("^[a-zA-Z][a-zA-Z0-9_]{0,39}$")]
    private static partial Regex IntakeKey();

    public CreatePublicBookingValidator()
    {
        RuleFor(x => x.Body).NotNull();
        RuleFor(x => x.Body.ServiceId).NotEmpty().OverridePropertyName("ServiceId");
        RuleFor(x => x.Body.Client).NotNull().OverridePropertyName("Client");
        RuleFor(x => x.Body.Client.Name).NotEmpty().MaximumLength(100).OverridePropertyName("Client.Name").When(x => x.Body.Client is not null);
        RuleFor(x => x.Body.Client.Phone).NotEmpty().Phone().OverridePropertyName("Client.Phone").When(x => x.Body.Client is not null);
        RuleFor(x => x.Body.Client.Email).EmailAddress().MaximumLength(256).OverridePropertyName("Client.Email")
            .When(x => x.Body.Client is not null && !string.IsNullOrWhiteSpace(x.Body.Client.Email));
        RuleFor(x => x.Body.Notes).MaximumLength(1000).OverridePropertyName("Notes");
        RuleFor(x => x.Body.Website).Empty().OverridePropertyName("Website").WithMessage("Invalid request.");
        RuleFor(x => x.Body.Intake).Must(BeValidIntake!).OverridePropertyName("Intake")
            .When(x => x.Body.Intake is not null)
            .WithMessage("Answers must be short text, numbers or yes/no values (at most 40 fields).");
    }

    internal static bool BeValidIntake(Dictionary<string, JsonElement> intake) =>
        intake.Count <= 40 && intake.All(kv => IntakeKey().IsMatch(kv.Key) && kv.Value.ValueKind switch
        {
            JsonValueKind.String => kv.Value.GetString()!.Length <= 1000,
            JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False or JsonValueKind.Null => true,
            _ => false
        });
}

public sealed class CreatePublicBookingHandler(
    IAppDbContext db, PublicTenant tenant, AvailabilityService availability, IBookingTransaction transaction, TimeProvider clock,
    PaymentPolicy payments, PaymentStarter starter, PublicBookingView view, Billing.PlanGate planGate)
    : IRequestHandler<CreatePublicBookingCommand, PublicBookingDto>
{
    public async Task<PublicBookingDto> Handle(CreatePublicBookingCommand c, CancellationToken ct)
    {
        var r = c.Body;
        var business = await tenant.BySlugAsync(c.Slug, ct);
        await planGate.EnsureCanBookAsync(business, ct);
        var service = await db.Services.AsNoTracking().FirstOrDefaultAsync(s => s.Id == r.ServiceId && s.Active, ct)
                      ?? throw new NotFoundException("Service", r.ServiceId);

        var tz = AvailabilityService.TimeZoneOf(business);
        var date = AvailabilityService.LocalDate(r.StartAt, tz);
        var candidates = await availability.CandidateStaffAsync(service.Id, r.StaffId, ct);
        if (candidates.Count == 0) throw new ConflictException("Nobody is available for this service right now.");

        var phone = PhoneNumber.Normalize(r.Client.Phone);
        var settings = BookingSettingsModel.Parse(business.BookingSettings);
        var intakeJson = r.Intake is { Count: > 0 } ? JsonSerializer.Serialize(r.Intake, BookingSettingsModel.Json) : null;

        // Payment decision before touching the diary: what is paid now, by which provider, and whether the slot is held.
        var paySettings = await payments.SettingsAsync(business.Id, ct);
        var options = payments.Options(paySettings, settings);
        var deposit = Money.Deposit(service);
        var plan = PaymentPlan.For(r.Payment, options, service.Price, deposit, 0m);
        var provider = plan.PayNow > 0 ? payments.ProviderFor(paySettings, plan.Method) : (PaymentProviderType?)null;
        var hold = provider == PaymentProviderType.Razorpay;

        var bookingId = await transaction.ExecuteAsync(candidates.Select(s => new StaffDayLock(s, date)).ToList(), async token =>
        {
            // Re-validate inside the locked, serializable transaction: the slot must still be free.
            var slots = await availability.GetSlotsAsync(business, service, candidates, date, null, token);
            var slot = slots.FirstOrDefault(s => s.StartAt == r.StartAt)
                       ?? throw new ConflictException("Sorry, that time was just taken. Please pick another slot.", "slot_taken");

            var staffId = r.StaffId ?? AvailabilityCalculator.PickStaff(slot.StaffIds,
                await availability.BookingCountsAsync(business, slot.StaffIds, date, token));

            var client = await UpsertClientAsync(business.Id, r.Client, phone, r.Intake, token);
            var now = clock.GetUtcNow();
            var booking = new Booking
            {
                BusinessId = business.Id, Ref = PublicMapping.NewRef(), Client = client, ServiceId = service.Id, StaffId = staffId,
                StartAt = slot.StartAt, EndAt = slot.StartAt.AddMinutes(service.DurationMin),
                Status = hold ? BookingStatus.PendingPayment : settings.AutoConfirm ? BookingStatus.Confirmed : BookingStatus.Pending,
                HoldExpiresAt = hold ? now.AddMinutes(settings.PaymentHoldMinutes) : null,
                Source = BookingSource.Online, Intake = intakeJson, Notes = r.Notes.NullIfBlank(),
                TotalAmount = service.Price, DepositAmount = deposit, PaymentStatus = PaymentStatusSummary.Unpaid
            };
            db.Bookings.Add(booking);
            PublicMapping.Audit(db, booking, "created_online",
                new { booking.Status, staffId, start = slot.StartAt, payNow = plan.PayNow, method = plan.PayNow > 0 ? plan.Method : PaymentMethod.Cash, provider },
                now);
            await db.SaveChangesAsync(token);
            return booking.Id;
        }, ct);

        if (provider is { } p)
            await starter.StartAsync(business, paySettings, bookingId, p, plan.Method, plan.PayNow, releaseOnFailure: true, ct);

        return await view.BuildAsync(business, bookingId, ct);
    }

    private async Task<Client> UpsertClientAsync(Guid businessId, BookingClientInput input, string phone,
        Dictionary<string, JsonElement>? intake, CancellationToken ct)
    {
        var client = await db.Clients.FirstOrDefaultAsync(x => x.Phone == phone, ct);
        if (client is null)
        {
            client = new Client { BusinessId = businessId, Phone = phone, Name = input.Name.Trim() };
            db.Clients.Add(client);
        }
        else
        {
            client.Name = input.Name.Trim();
        }
        if (!string.IsNullOrWhiteSpace(input.Email)) client.Email = input.Email.Trim();

        if (intake is { Count: > 0 })
        {
            // Latest answers win; keys not asked this time are kept (trade-specific profile on the client).
            var fields = string.IsNullOrWhiteSpace(client.CustomFields)
                ? new Dictionary<string, JsonElement>()
                : JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(client.CustomFields, BookingSettingsModel.Json) ?? [];
            foreach (var (k, v) in intake)
                if (v.ValueKind is not JsonValueKind.Null && !(v.ValueKind == JsonValueKind.String && string.IsNullOrWhiteSpace(v.GetString())))
                    fields[k] = v;
            client.CustomFields = JsonSerializer.Serialize(fields, BookingSettingsModel.Json);
        }
        return client;
    }
}

// ---------- View ----------
public sealed class GetPublicBookingHandler(PublicTenant tenant, PublicBookingView view)
    : IRequestHandler<GetPublicBookingQuery, PublicBookingDto>
{
    public async Task<PublicBookingDto> Handle(GetPublicBookingQuery q, CancellationToken ct)
    {
        var (business, booking) = await tenant.ByRefAsync(q.Ref, ct);
        return await view.BuildAsync(business, booking.Id, ct);
    }
}

// ---------- Cancel ----------
public sealed class CancelPublicBookingValidator : AbstractValidator<CancelPublicBookingCommand>
{
    public CancelPublicBookingValidator()
    {
        RuleFor(x => x.Body.Phone).NotEmpty().OverridePropertyName("Phone");
        RuleFor(x => x.Body.Reason).MaximumLength(500).OverridePropertyName("Reason");
    }
}

internal static class OwnershipCheck
{
    public static async Task EnsureAsync(IAppDbContext db, Booking booking, string phone, CancellationToken ct)
    {
        var clientPhone = await db.Clients.Where(c => c.Id == booking.ClientId).Select(c => c.Phone).FirstAsync(ct);
        if (!PhoneNumber.SameNumber(clientPhone, phone))
            throw new RequestValidationException(new Dictionary<string, string[]> { ["Phone"] = ["This phone number doesn't match the booking."] });
    }

    public static void EnsureChangeable(Business business, Booking booking, DateTimeOffset now)
    {
        if (!PublicMapping.IsChangeable(booking.Status))
            throw new ConflictException("This booking can no longer be changed.", "not_changeable");
        var hours = BookingSettingsModel.Parse(business.BookingSettings).FreeCancellationHours;
        if (now >= booking.StartAt.AddHours(-hours))
            throw new ConflictException($"Changes are only possible up to {hours} hours before the appointment. Please contact {business.Name}.", "change_window_closed");
    }
}

public sealed class CancelPublicBookingHandler(
    IAppDbContext db, PublicTenant tenant, TimeProvider clock, PaymentLedger ledger, PublicBookingView view, Packages.PackageLedger packages)
    : IRequestHandler<CancelPublicBookingCommand, PublicBookingDto>
{
    public async Task<PublicBookingDto> Handle(CancelPublicBookingCommand c, CancellationToken ct)
    {
        var (business, booking) = await tenant.ByRefAsync(c.Ref, ct);
        await OwnershipCheck.EnsureAsync(db, booking, c.Body.Phone, ct);
        var now = clock.GetUtcNow();
        OwnershipCheck.EnsureChangeable(business, booking, now);

        var previous = booking.Status;
        booking.Status = BookingStatus.Cancelled;
        booking.HoldExpiresAt = null;
        await packages.ReleaseAsync(booking, ct);
        PublicMapping.Audit(db, booking, "cancelled_by_client", new { from = previous, reason = c.Body.Reason.NullIfBlank() }, now);
        await db.SaveChangesAsync(ct);
        // Cancelled inside the free window (checked above): refund online payments per the business's policy.
        await ledger.RefundOnClientCancelAsync(business, booking, ct);
        return await view.BuildAsync(business, booking.Id, ct);
    }
}

// ---------- Reschedule ----------
public sealed class ReschedulePublicBookingValidator : AbstractValidator<ReschedulePublicBookingCommand>
{
    public ReschedulePublicBookingValidator() => RuleFor(x => x.Body.Phone).NotEmpty().OverridePropertyName("Phone");
}

public sealed class ReschedulePublicBookingHandler(
    IAppDbContext db, PublicTenant tenant, AvailabilityService availability, IBookingTransaction transaction, TimeProvider clock,
    PublicBookingView view)
    : IRequestHandler<ReschedulePublicBookingCommand, PublicBookingDto>
{
    public async Task<PublicBookingDto> Handle(ReschedulePublicBookingCommand c, CancellationToken ct)
    {
        var (business, booking) = await tenant.ByRefAsync(c.Ref, ct);
        await OwnershipCheck.EnsureAsync(db, booking, c.Body.Phone, ct);
        OwnershipCheck.EnsureChangeable(business, booking, clock.GetUtcNow());
        if (booking.Status == BookingStatus.PendingPayment)
            throw new ConflictException("Finish paying for this booking before changing its time.", "payment_pending");

        var service = await db.Services.AsNoTracking().FirstAsync(s => s.Id == booking.ServiceId, ct);
        var tz = AvailabilityService.TimeZoneOf(business);
        var date = AvailabilityService.LocalDate(c.Body.StartAt, tz);
        var candidates = await availability.CandidateStaffAsync(service.Id, c.Body.StaffId, ct);
        // "Any staff" keeps the current staff member when they are free.
        if (c.Body.StaffId is null && candidates.Remove(booking.StaffId)) candidates.Insert(0, booking.StaffId);
        if (candidates.Count == 0) throw new ConflictException("Nobody is available for this service right now.");

        var bookingId = booking.Id;
        await transaction.ExecuteAsync(candidates.Select(s => new StaffDayLock(s, date)).ToList(), async token =>
        {
            var current = await db.Bookings.FirstAsync(b => b.Id == bookingId, token);
            var slots = await availability.GetSlotsAsync(business, service, candidates, date, current.Id, token);
            var slot = slots.FirstOrDefault(s => s.StartAt == c.Body.StartAt)
                       ?? throw new ConflictException("Sorry, that time isn't available. Please pick another slot.", "slot_taken");

            var staffId = c.Body.StaffId
                          ?? (slot.StaffIds.Contains(current.StaffId) ? current.StaffId
                              : AvailabilityCalculator.PickStaff(slot.StaffIds, await availability.BookingCountsAsync(business, slot.StaffIds, date, token)));

            var now = clock.GetUtcNow();
            PublicMapping.Audit(db, current, "rescheduled_by_client",
                new { fromStart = current.StartAt, fromStaff = current.StaffId, toStart = slot.StartAt, toStaff = staffId }, now);
            current.StartAt = slot.StartAt;
            current.EndAt = slot.StartAt.AddMinutes(service.DurationMin);
            current.StaffId = staffId;
            await db.SaveChangesAsync(token);
            return true;
        }, ct);

        return await view.BuildAsync(business, bookingId, ct);
    }
}
