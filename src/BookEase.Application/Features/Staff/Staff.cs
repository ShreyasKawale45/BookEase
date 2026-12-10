using BookEase.Application.Common;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Mapping;
using BookEase.Application.Common.Models;
using BookEase.Domain.Entities;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using StaffEntity = BookEase.Domain.Entities.Staff;

namespace BookEase.Application.Features.Staff;

public sealed record StaffDto(
    Guid Id, string Name, string? Bio, string? PhotoUrl, string Color, bool Active,
    IReadOnlyList<Guid> ServiceIds, IReadOnlyList<HoursRangeDto> Hours);

public sealed record StaffUpsertRequest(string Name, string? Bio, string? PhotoUrl, string Color, bool Active, IReadOnlyList<Guid> ServiceIds);

public sealed class StaffUpsertValidator : AbstractValidator<StaffUpsertRequest>
{
    public StaffUpsertValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Bio).MaximumLength(500);
        RuleFor(x => x.PhotoUrl).HttpUrl().MaximumLength(500);
        RuleFor(x => x.Color).HexColor();
        RuleFor(x => x.ServiceIds).NotNull();
    }
}

internal static class StaffQueries
{
    public static async Task<List<StaffDto>> LoadAsync(IAppDbContext db, Guid? id, CancellationToken ct)
    {
        var query = db.Staff.AsNoTracking();
        if (id is not null) query = query.Where(s => s.Id == id);
        var staff = await query.OrderBy(s => s.SortOrder).ThenBy(s => s.Name)
            .Select(s => new
            {
                s.Id, s.Name, s.Bio, s.PhotoUrl, s.Color, s.Active,
                ServiceIds = s.Services.Select(x => x.ServiceId).ToList(),
                Hours = s.Hours.ToList()
            }).ToListAsync(ct);

        return staff.Select(s => new StaffDto(s.Id, s.Name, s.Bio, s.PhotoUrl, s.Color.ToUpperInvariant(), s.Active, s.ServiceIds,
            HoursRules.Sorted(s.Hours.Select(HoursRangeDto.From)))).ToList();
    }

    public static async Task SyncServicesAsync(IAppDbContext db, StaffEntity staff, IReadOnlyList<Guid> serviceIds, CancellationToken ct)
    {
        var wanted = serviceIds.Distinct().ToList();
        var valid = await db.Services.Where(s => wanted.Contains(s.Id)).Select(s => s.Id).ToListAsync(ct);
        if (valid.Count != wanted.Count)
            throw new RequestValidationException(new Dictionary<string, string[]> { ["ServiceIds"] = ["One or more services were not found."] });

        var existing = await db.ServiceStaff.Where(x => x.StaffId == staff.Id).ToListAsync(ct);
        db.ServiceStaff.RemoveRange(existing.Where(x => !wanted.Contains(x.ServiceId)));
        foreach (var id in wanted.Where(id => existing.All(x => x.ServiceId != id)))
            db.ServiceStaff.Add(new ServiceStaff { ServiceId = id, StaffId = staff.Id });
    }

    public static void Normalize(StaffEntity s)
    {
        s.Name = s.Name.Trim();
        s.Bio = s.Bio.NullIfBlank();
        s.PhotoUrl = s.PhotoUrl.NullIfBlank();
        s.Color = s.Color.ToUpperInvariant();
    }
}

// ---------- Queries ----------
public sealed record ListStaffQuery : IRequest<IReadOnlyList<StaffDto>>;

public sealed class ListStaffHandler(IAppDbContext db) : IRequestHandler<ListStaffQuery, IReadOnlyList<StaffDto>>
{
    public async Task<IReadOnlyList<StaffDto>> Handle(ListStaffQuery q, CancellationToken ct) => await StaffQueries.LoadAsync(db, null, ct);
}

public sealed record GetStaffQuery(Guid Id) : IRequest<StaffDto>;

public sealed class GetStaffHandler(IAppDbContext db) : IRequestHandler<GetStaffQuery, StaffDto>
{
    public async Task<StaffDto> Handle(GetStaffQuery q, CancellationToken ct) =>
        (await StaffQueries.LoadAsync(db, q.Id, ct)).FirstOrDefault() ?? throw new NotFoundException("Staff", q.Id);
}

// ---------- Commands ----------
public sealed record CreateStaffCommand(StaffUpsertRequest Body) : IRequest<StaffDto>;

public sealed class CreateStaffValidator : AbstractValidator<CreateStaffCommand>
{
    public CreateStaffValidator() => RuleFor(x => x.Body).NotNull().SetValidator(new StaffUpsertValidator());
}

public sealed class CreateStaffHandler(IAppDbContext db, ICurrentUser current, ISender sender, Billing.PlanGate plan)
    : IRequestHandler<CreateStaffCommand, StaffDto>
{
    public async Task<StaffDto> Handle(CreateStaffCommand c, CancellationToken ct)
    {
        var businessId = current.BusinessId ?? throw new ForbiddenException();
        if (c.Body.Active)
            await plan.EnsureCanAddStaffAsync(await db.Businesses.FirstAsync(b => b.Id == businessId, ct), ct);
        var maxOrder = await db.Staff.MaxAsync(s => (int?)s.SortOrder, ct) ?? -1;
        var staff = new StaffEntity { SortOrder = maxOrder + 1 };
        c.Body.ApplyTo(staff);
        StaffQueries.Normalize(staff);
        db.Staff.Add(staff);

        // New staff start with the business's default opening hours.
        var settingsJson = await db.Businesses.Where(b => b.Id == businessId).Select(b => b.BookingSettings).FirstOrDefaultAsync(ct);
        db.StaffHours.AddRange(HoursRules.ToEntities(BookingSettingsModel.Parse(settingsJson).OpeningHours, businessId, staff.Id));

        await StaffQueries.SyncServicesAsync(db, staff, c.Body.ServiceIds, ct);
        await db.SaveChangesAsync(ct);
        return await sender.Send(new GetStaffQuery(staff.Id), ct);
    }
}

public sealed record UpdateStaffCommand(Guid Id, StaffUpsertRequest Body) : IRequest<StaffDto>;

public sealed class UpdateStaffValidator : AbstractValidator<UpdateStaffCommand>
{
    public UpdateStaffValidator() => RuleFor(x => x.Body).NotNull().SetValidator(new StaffUpsertValidator());
}

public sealed class UpdateStaffHandler(IAppDbContext db, ISender sender) : IRequestHandler<UpdateStaffCommand, StaffDto>
{
    public async Task<StaffDto> Handle(UpdateStaffCommand c, CancellationToken ct)
    {
        var staff = await db.Staff.FirstOrDefaultAsync(s => s.Id == c.Id, ct) ?? throw new NotFoundException("Staff", c.Id);
        c.Body.ApplyTo(staff);
        StaffQueries.Normalize(staff);
        await StaffQueries.SyncServicesAsync(db, staff, c.Body.ServiceIds, ct);
        await db.SaveChangesAsync(ct);
        return await sender.Send(new GetStaffQuery(staff.Id), ct);
    }
}

public sealed record DeleteStaffCommand(Guid Id) : IRequest;

public sealed class DeleteStaffHandler(IAppDbContext db) : IRequestHandler<DeleteStaffCommand>
{
    public async Task Handle(DeleteStaffCommand c, CancellationToken ct)
    {
        var staff = await db.Staff.FirstOrDefaultAsync(s => s.Id == c.Id, ct) ?? throw new NotFoundException("Staff", c.Id);
        if (await db.Bookings.AnyAsync(b => b.StaffId == c.Id, ct))
            throw new ConflictException("This staff member has bookings. Deactivate them instead of deleting.");

        db.StaffHours.RemoveRange(await db.StaffHours.Where(h => h.StaffId == c.Id).ToListAsync(ct));
        db.ServiceStaff.RemoveRange(await db.ServiceStaff.Where(x => x.StaffId == c.Id).ToListAsync(ct));
        db.TimeOff.RemoveRange(await db.TimeOff.Where(t => t.StaffId == c.Id).ToListAsync(ct));
        foreach (var m in await db.BusinessMembers.Where(m => m.StaffId == c.Id).ToListAsync(ct)) m.StaffId = null;
        db.Staff.Remove(staff);
        await db.SaveChangesAsync(ct);
    }
}

// ---------- Working hours ----------
public sealed record GetStaffHoursQuery(Guid StaffId) : IRequest<IReadOnlyList<HoursRangeDto>>;

public sealed class GetStaffHoursHandler(IAppDbContext db) : IRequestHandler<GetStaffHoursQuery, IReadOnlyList<HoursRangeDto>>
{
    public async Task<IReadOnlyList<HoursRangeDto>> Handle(GetStaffHoursQuery q, CancellationToken ct)
    {
        if (!await db.Staff.AnyAsync(s => s.Id == q.StaffId, ct)) throw new NotFoundException("Staff", q.StaffId);
        var hours = await db.StaffHours.AsNoTracking().Where(h => h.StaffId == q.StaffId).ToListAsync(ct);
        return HoursRules.Sorted(hours.Select(HoursRangeDto.From));
    }
}

public sealed record SetStaffHoursCommand(Guid StaffId, IReadOnlyList<HoursRangeDto> Ranges) : IRequest<IReadOnlyList<HoursRangeDto>>;

public sealed class SetStaffHoursValidator : AbstractValidator<SetStaffHoursCommand>
{
    public SetStaffHoursValidator() => RuleFor(x => x.Ranges).NotNull().SetValidator(new HoursListValidator());
}

public sealed class SetStaffHoursHandler(IAppDbContext db, ICurrentUser current, ISender sender)
    : IRequestHandler<SetStaffHoursCommand, IReadOnlyList<HoursRangeDto>>
{
    public async Task<IReadOnlyList<HoursRangeDto>> Handle(SetStaffHoursCommand c, CancellationToken ct)
    {
        var businessId = current.BusinessId ?? throw new ForbiddenException();
        if (!await db.Staff.AnyAsync(s => s.Id == c.StaffId, ct)) throw new NotFoundException("Staff", c.StaffId);
        db.StaffHours.RemoveRange(await db.StaffHours.Where(h => h.StaffId == c.StaffId).ToListAsync(ct));
        db.StaffHours.AddRange(HoursRules.ToEntities(c.Ranges, businessId, c.StaffId));
        await db.SaveChangesAsync(ct);
        return await sender.Send(new GetStaffHoursQuery(c.StaffId), ct);
    }
}
