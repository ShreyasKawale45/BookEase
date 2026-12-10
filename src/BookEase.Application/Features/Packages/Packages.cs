using BookEase.Application.Common;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Features.Billing;
using BookEase.Application.Features.Bookings;
using BookEase.Application.Features.Payments;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Features.Packages;

// ---------- DTOs ----------
public sealed record PackageDto(
    Guid Id, string Name, Guid? ServiceId, string? ServiceName, int Sessions, decimal Price, int ValidityDays, bool Active, int SoldCount);

public sealed record PackageUpsertRequest(string Name, Guid? ServiceId, int Sessions, decimal Price, int ValidityDays, bool Active);

public sealed record PackageRedemptionDto(Guid BookingId, string Ref, DateTimeOffset StartAt, BookingStatus Status, string ServiceName);

/// <summary>Status: "active", "used_up" or "expired".</summary>
public sealed record ClientPackageDto(
    Guid Id, Guid ClientId, Guid PackageId, string Name, Guid? ServiceId, string? ServiceName, int SessionsTotal, int SessionsLeft,
    decimal PricePaid, DateTimeOffset PurchasedAt, DateTimeOffset? ExpiresAt, string Status, IReadOnlyList<PackageRedemptionDto> Redemptions);

/// <summary>Method: cash, upi, card or other (money taken by the owner, outside the gateway).</summary>
public sealed record SellPackageRequest(Guid PackageId, PaymentMethod Method, string? Reference);

public sealed record RedeemPackageRequest(Guid ClientPackageId);

public sealed record ListPackagesQuery : IRequest<IReadOnlyList<PackageDto>>;
public sealed record CreatePackageCommand(PackageUpsertRequest Body) : IRequest<PackageDto>;
public sealed record UpdatePackageCommand(Guid Id, PackageUpsertRequest Body) : IRequest<PackageDto>;
public sealed record DeletePackageCommand(Guid Id) : IRequest;
public sealed record ListClientPackagesQuery(Guid ClientId) : IRequest<IReadOnlyList<ClientPackageDto>>;
public sealed record SellPackageCommand(Guid ClientId, SellPackageRequest Body) : IRequest<ClientPackageDto>;
/// <summary>The client's packages that can pay for this booking (active, sessions left, matching service).</summary>
public sealed record ListBookingPackageOptionsQuery(Guid BookingId) : IRequest<IReadOnlyList<ClientPackageDto>>;
public sealed record RedeemPackageCommand(Guid BookingId, RedeemPackageRequest Body) : IRequest<BookingPaymentsDto>;
public sealed record UndoPackageRedemptionCommand(Guid BookingId) : IRequest<BookingPaymentsDto>;

// ---------- Shared ----------
internal static class PackageQueries
{
    public static string StatusOf(ClientPackage cp, DateTimeOffset now) =>
        cp.SessionsLeft <= 0 ? "used_up" : cp.ExpiresAt is { } e && e <= now ? "expired" : "active";

    public static bool Usable(ClientPackage cp, DateTimeOffset now) => StatusOf(cp, now) == "active";

    public static async Task<IReadOnlyList<ClientPackageDto>> ForClientAsync(IAppDbContext db, Guid clientId, DateTimeOffset now, CancellationToken ct,
        Guid? onlyId = null)
    {
        var q = db.ClientPackages.AsNoTracking().Include(x => x.Package).ThenInclude(p => p.Service).Where(x => x.ClientId == clientId);
        if (onlyId is { } id) q = q.Where(x => x.Id == id);
        var list = await q.OrderByDescending(x => x.CreatedAt).ToListAsync(ct);
        var ids = list.Select(x => x.Id).ToList();
        var used = await db.Bookings.AsNoTracking().Where(b => b.ClientPackageId != null && ids.Contains(b.ClientPackageId.Value))
            .OrderBy(b => b.StartAt)
            .Select(b => new { PackageId = b.ClientPackageId!.Value, Dto = new PackageRedemptionDto(b.Id, b.Ref, b.StartAt, b.Status, b.Service.Name) })
            .ToListAsync(ct);
        return list.Select(cp => new ClientPackageDto(
            cp.Id, cp.ClientId, cp.PackageId, cp.Package.Name, cp.Package.ServiceId, cp.Package.Service?.Name, cp.SessionsTotal, cp.SessionsLeft,
            cp.PricePaid, cp.CreatedAt, cp.ExpiresAt, StatusOf(cp, now),
            used.Where(u => u.PackageId == cp.Id).Select(u => u.Dto).ToList())).ToList();
    }

    public static async Task<PackageDto> GetAsync(IAppDbContext db, Guid id, CancellationToken ct) =>
        await db.Packages.AsNoTracking().Where(p => p.Id == id)
            .Select(p => new PackageDto(p.Id, p.Name, p.ServiceId, p.Service != null ? p.Service.Name : null, p.Sessions, p.Price, p.ValidityDays,
                p.Active, db.ClientPackages.Count(cp => cp.PackageId == p.Id)))
            .FirstOrDefaultAsync(ct) ?? throw new NotFoundException("Package", id);
}

/// <summary>Gives a booking's package session back (booking cancelled, or the owner undid the redemption).</summary>
public sealed class PackageLedger(IAppDbContext db)
{
    public async Task ReleaseAsync(Booking booking, CancellationToken ct)
    {
        if (booking.ClientPackageId is not { } id) return;
        var cp = await db.ClientPackages.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (cp is not null && cp.SessionsLeft < cp.SessionsTotal) cp.SessionsLeft++;
        booking.ClientPackageId = null;
        booking.PaidAmount = 0;
        booking.PaymentStatus = PaymentStatusSummary.Unpaid;
    }
}

// ---------- Package catalogue ----------
public sealed class PackageUpsertValidator : AbstractValidator<PackageUpsertRequest>
{
    public PackageUpsertValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Sessions).InclusiveBetween(1, 500);
        RuleFor(x => x.Price).InclusiveBetween(0, 10_000_000);
        RuleFor(x => x.ValidityDays).InclusiveBetween(0, 3650).WithMessage("Validity must be 0 (never expires) to 3650 days.");
    }
}

public sealed class CreatePackageValidator : AbstractValidator<CreatePackageCommand>
{
    public CreatePackageValidator() => RuleFor(x => x.Body).SetValidator(new PackageUpsertValidator());
}

public sealed class UpdatePackageValidator : AbstractValidator<UpdatePackageCommand>
{
    public UpdatePackageValidator() => RuleFor(x => x.Body).SetValidator(new PackageUpsertValidator());
}

public sealed class ListPackagesHandler(IAppDbContext db) : IRequestHandler<ListPackagesQuery, IReadOnlyList<PackageDto>>
{
    public async Task<IReadOnlyList<PackageDto>> Handle(ListPackagesQuery q, CancellationToken ct) =>
        await db.Packages.AsNoTracking().OrderByDescending(p => p.Active).ThenBy(p => p.Name)
            .Select(p => new PackageDto(p.Id, p.Name, p.ServiceId, p.Service != null ? p.Service.Name : null, p.Sessions, p.Price, p.ValidityDays,
                p.Active, db.ClientPackages.Count(cp => cp.PackageId == p.Id)))
            .ToListAsync(ct);
}

internal static class PackageWrite
{
    public static async Task ApplyAsync(IAppDbContext db, Package p, PackageUpsertRequest r, CancellationToken ct)
    {
        if (r.ServiceId is { } sid && !await db.Services.AnyAsync(s => s.Id == sid, ct))
            throw new RequestValidationException(new Dictionary<string, string[]> { ["ServiceId"] = ["That service wasn't found."] });
        p.Name = r.Name.Trim();
        p.ServiceId = r.ServiceId;
        p.Sessions = r.Sessions;
        p.Price = r.Price;
        p.ValidityDays = r.ValidityDays;
        p.Active = r.Active;
    }
}

public sealed class CreatePackageHandler(IAppDbContext db) : IRequestHandler<CreatePackageCommand, PackageDto>
{
    public async Task<PackageDto> Handle(CreatePackageCommand c, CancellationToken ct)
    {
        var p = new Package { Id = Guid.NewGuid() };
        await PackageWrite.ApplyAsync(db, p, c.Body, ct);
        db.Packages.Add(p);
        await db.SaveChangesAsync(ct);
        return await PackageQueries.GetAsync(db, p.Id, ct);
    }
}

public sealed class UpdatePackageHandler(IAppDbContext db) : IRequestHandler<UpdatePackageCommand, PackageDto>
{
    public async Task<PackageDto> Handle(UpdatePackageCommand c, CancellationToken ct)
    {
        var p = await db.Packages.FirstOrDefaultAsync(x => x.Id == c.Id, ct) ?? throw new NotFoundException("Package", c.Id);
        await PackageWrite.ApplyAsync(db, p, c.Body, ct);
        await db.SaveChangesAsync(ct);
        return await PackageQueries.GetAsync(db, p.Id, ct);
    }
}

public sealed class DeletePackageHandler(IAppDbContext db) : IRequestHandler<DeletePackageCommand>
{
    public async Task Handle(DeletePackageCommand c, CancellationToken ct)
    {
        var p = await db.Packages.FirstOrDefaultAsync(x => x.Id == c.Id, ct) ?? throw new NotFoundException("Package", c.Id);
        if (await db.ClientPackages.AnyAsync(cp => cp.PackageId == p.Id, ct))
            throw new ConflictException("This package has been sold, so it can't be deleted. Turn it off instead.", "in_use");
        db.Packages.Remove(p);
        await db.SaveChangesAsync(ct);
    }
}

// ---------- Client packages ----------
public sealed class ListClientPackagesHandler(IAppDbContext db, TimeProvider clock) : IRequestHandler<ListClientPackagesQuery, IReadOnlyList<ClientPackageDto>>
{
    public async Task<IReadOnlyList<ClientPackageDto>> Handle(ListClientPackagesQuery q, CancellationToken ct)
    {
        if (!await db.Clients.AnyAsync(c => c.Id == q.ClientId, ct)) throw new NotFoundException("Client", q.ClientId);
        return await PackageQueries.ForClientAsync(db, q.ClientId, clock.GetUtcNow(), ct);
    }
}

public sealed class SellPackageValidator : AbstractValidator<SellPackageCommand>
{
    public SellPackageValidator()
    {
        RuleFor(x => x.Body.PackageId).NotEmpty().OverridePropertyName("PackageId");
        RuleFor(x => x.Body.Method).Must(m => m is PaymentMethod.Cash or PaymentMethod.Upi or PaymentMethod.Card or PaymentMethod.Other)
            .WithMessage("Choose cash, UPI, card or other.").OverridePropertyName("Method");
        RuleFor(x => x.Body.Reference).MaximumLength(100).OverridePropertyName("Reference");
    }
}

public sealed class SellPackageHandler(IAppDbContext db, CurrentBusiness current, PlanGate plan, TimeProvider clock)
    : IRequestHandler<SellPackageCommand, ClientPackageDto>
{
    public async Task<ClientPackageDto> Handle(SellPackageCommand c, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        plan.EnsureFeature(business, PlanFeature.Packages);
        var client = await db.Clients.FirstOrDefaultAsync(x => x.Id == c.ClientId, ct) ?? throw new NotFoundException("Client", c.ClientId);
        var package = await db.Packages.FirstOrDefaultAsync(x => x.Id == c.Body.PackageId, ct)
                      ?? throw new RequestValidationException(new Dictionary<string, string[]> { ["PackageId"] = ["That package wasn't found."] });
        if (!package.Active) throw new ConflictException("This package is turned off. Turn it on to sell it.", "inactive");

        var now = clock.GetUtcNow();
        var cp = new ClientPackage
        {
            Id = Guid.NewGuid(), ClientId = client.Id, PackageId = package.Id, SessionsTotal = package.Sessions, SessionsLeft = package.Sessions,
            PricePaid = package.Price, ExpiresAt = package.ValidityDays > 0 ? now.AddDays(package.ValidityDays) : null
        };
        db.ClientPackages.Add(cp);
        if (package.Price > 0)
        {
            db.Payments.Add(new Payment
            {
                Id = Guid.NewGuid(), ClientPackageId = cp.Id,
                Provider = c.Body.Method == PaymentMethod.Upi ? PaymentProviderType.UpiManual : PaymentProviderType.Cash,
                Method = c.Body.Method, Amount = package.Price, Currency = business.Currency, Status = PaymentStatus.Succeeded, PaidAt = now,
                ProviderPaymentId = c.Body.Reference.NullIfBlank()
            });
        }
        db.AuditLogs.Add(new AuditLog
        {
            BusinessId = business.Id, UserId = current.UserId, EntityType = nameof(ClientPackage), EntityId = cp.Id.ToString(), Action = "package_sold",
            Data = System.Text.Json.JsonSerializer.Serialize(new { clientId = client.Id, packageId = package.Id, price = package.Price, method = c.Body.Method.ToString() }),
            CreatedAt = now
        });
        await db.SaveChangesAsync(ct);
        return (await PackageQueries.ForClientAsync(db, client.Id, now, ct, cp.Id))[0];
    }
}

public sealed class ListBookingPackageOptionsHandler(IAppDbContext db, TimeProvider clock)
    : IRequestHandler<ListBookingPackageOptionsQuery, IReadOnlyList<ClientPackageDto>>
{
    public async Task<IReadOnlyList<ClientPackageDto>> Handle(ListBookingPackageOptionsQuery q, CancellationToken ct)
    {
        var booking = await db.Bookings.AsNoTracking().FirstOrDefaultAsync(b => b.Id == q.BookingId, ct) ?? throw new NotFoundException("Booking", q.BookingId);
        var now = clock.GetUtcNow();
        var all = await PackageQueries.ForClientAsync(db, booking.ClientId, now, ct);
        return all.Where(p => p.Status == "active" && (p.ServiceId is null || p.ServiceId == booking.ServiceId)).ToList();
    }
}

public sealed class RedeemPackageHandler(IAppDbContext db, CurrentBusiness current, PlanGate plan, TimeProvider clock)
    : IRequestHandler<RedeemPackageCommand, BookingPaymentsDto>
{
    public async Task<BookingPaymentsDto> Handle(RedeemPackageCommand c, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        plan.EnsureFeature(business, PlanFeature.Packages);
        var booking = await db.Bookings.FirstOrDefaultAsync(b => b.Id == c.BookingId, ct) ?? throw new NotFoundException("Booking", c.BookingId);
        if (booking.Status is BookingStatus.Cancelled or BookingStatus.PendingPayment)
            throw new ConflictException("Only an active or completed booking can use a package session.", "not_changeable");
        if (booking.ClientPackageId is not null) throw new ConflictException("This booking already uses a package session.", "already_redeemed");
        if (booking.PaidAmount > 0)
            throw new ConflictException("This booking already has payments. Refund them first to use a package instead.", "already_paid");

        var now = clock.GetUtcNow();
        var cp = await db.ClientPackages.Include(x => x.Package).FirstOrDefaultAsync(x => x.Id == c.Body.ClientPackageId, ct)
                 ?? throw new RequestValidationException(new Dictionary<string, string[]> { ["ClientPackageId"] = ["That package wasn't found."] });
        if (cp.ClientId != booking.ClientId) throw new ConflictException("That package belongs to someone else.", "wrong_client");
        if (!PackageQueries.Usable(cp, now))
            throw new ConflictException(cp.SessionsLeft <= 0 ? "No sessions are left in this package." : "This package has expired.", "package_unusable");
        if (cp.Package.ServiceId is { } sid && sid != booking.ServiceId)
            throw new ConflictException("This package is for a different service.", "wrong_service");

        cp.SessionsLeft--;
        booking.ClientPackageId = cp.Id;
        booking.PaidAmount = booking.TotalAmount;
        booking.PaymentStatus = PaymentStatusSummary.Paid;
        BookingAudit.Add(db, booking, current.UserId, "package_redeemed", new { clientPackageId = cp.Id, left = cp.SessionsLeft }, now);
        await db.SaveChangesAsync(ct);
        return await PaymentQueries.ForBookingAsync(db, booking.Id, ct);
    }
}

public sealed class UndoPackageRedemptionHandler(IAppDbContext db, CurrentBusiness current, PackageLedger packages, TimeProvider clock)
    : IRequestHandler<UndoPackageRedemptionCommand, BookingPaymentsDto>
{
    public async Task<BookingPaymentsDto> Handle(UndoPackageRedemptionCommand c, CancellationToken ct)
    {
        var booking = await db.Bookings.FirstOrDefaultAsync(b => b.Id == c.BookingId, ct) ?? throw new NotFoundException("Booking", c.BookingId);
        if (booking.ClientPackageId is not { } id) throw new ConflictException("This booking doesn't use a package session.", "not_redeemed");
        await packages.ReleaseAsync(booking, ct);
        BookingAudit.Add(db, booking, current.UserId, "package_redemption_undone", new { clientPackageId = id }, clock.GetUtcNow());
        await db.SaveChangesAsync(ct);
        return await PaymentQueries.ForBookingAsync(db, booking.Id, ct);
    }
}
