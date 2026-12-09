using BookEase.Application.Common;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Mapping;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Features.Services;

public sealed record ServiceDto(
    Guid Id, string Name, string? Description, string? Category, int DurationMin, int BufferMin, decimal Price,
    DepositType DepositType, decimal DepositValue, string? ImageUrl, bool Active, int SortOrder, IReadOnlyList<Guid> StaffIds);

public sealed record ServiceUpsertRequest(
    string Name, string? Description, string? Category, int DurationMin, int BufferMin, decimal Price,
    DepositType DepositType, decimal DepositValue, string? ImageUrl, bool Active, IReadOnlyList<Guid> StaffIds);

public sealed class ServiceUpsertValidator : AbstractValidator<ServiceUpsertRequest>
{
    public ServiceUpsertValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Description).MaximumLength(1000);
        RuleFor(x => x.Category).MaximumLength(60);
        RuleFor(x => x.DurationMin).InclusiveBetween(5, 24 * 60);
        RuleFor(x => x.BufferMin).InclusiveBetween(0, 240);
        RuleFor(x => x.Price).InclusiveBetween(0, 10_000_000);
        RuleFor(x => x.DepositType).IsInEnum();
        RuleFor(x => x.DepositValue).Equal(0).When(x => x.DepositType == DepositType.None)
            .WithMessage("Deposit value must be 0 when no deposit is required.");
        RuleFor(x => x.DepositValue).GreaterThan(0).LessThanOrEqualTo(100).When(x => x.DepositType == DepositType.Percent)
            .WithMessage("Percent deposit must be between 1 and 100.");
        RuleFor(x => x.DepositValue).GreaterThan(0).LessThanOrEqualTo(x => x.Price).When(x => x.DepositType == DepositType.Fixed)
            .WithMessage("Fixed deposit must be more than 0 and not exceed the price.");
        RuleFor(x => x.ImageUrl).HttpUrl().MaximumLength(500);
        RuleFor(x => x.StaffIds).NotNull();
    }
}

internal static class ServiceQueries
{
    public static IQueryable<ServiceDto> ToDto(this IQueryable<Service> q) => q.Select(s => new ServiceDto(
        s.Id, s.Name, s.Description, s.Category, s.DurationMin, s.BufferMin, s.Price, s.DepositType, s.DepositValue,
        s.ImageUrl, s.Active, s.SortOrder, s.Staff.Select(x => x.StaffId).ToList()));

    public static async Task SyncStaffAsync(IAppDbContext db, Service service, IReadOnlyList<Guid> staffIds, CancellationToken ct)
    {
        var wanted = staffIds.Distinct().ToList();
        // Tenant filter guarantees only this business's staff are found.
        var valid = await db.Staff.Where(s => wanted.Contains(s.Id)).Select(s => s.Id).ToListAsync(ct);
        if (valid.Count != wanted.Count)
            throw new RequestValidationException(new Dictionary<string, string[]> { ["StaffIds"] = ["One or more staff members were not found."] });

        var existing = await db.ServiceStaff.Where(x => x.ServiceId == service.Id).ToListAsync(ct);
        db.ServiceStaff.RemoveRange(existing.Where(x => !wanted.Contains(x.StaffId)));
        foreach (var id in wanted.Where(id => existing.All(x => x.StaffId != id)))
            db.ServiceStaff.Add(new ServiceStaff { ServiceId = service.Id, StaffId = id });
    }
}

// ---------- Queries ----------
public sealed record ListServicesQuery : IRequest<IReadOnlyList<ServiceDto>>;

public sealed class ListServicesHandler(IAppDbContext db) : IRequestHandler<ListServicesQuery, IReadOnlyList<ServiceDto>>
{
    public async Task<IReadOnlyList<ServiceDto>> Handle(ListServicesQuery q, CancellationToken ct) =>
        await db.Services.AsNoTracking().OrderBy(s => s.SortOrder).ThenBy(s => s.Name).ToDto().ToListAsync(ct);
}

public sealed record GetServiceQuery(Guid Id) : IRequest<ServiceDto>;

public sealed class GetServiceHandler(IAppDbContext db) : IRequestHandler<GetServiceQuery, ServiceDto>
{
    public async Task<ServiceDto> Handle(GetServiceQuery q, CancellationToken ct) =>
        await db.Services.AsNoTracking().Where(s => s.Id == q.Id).ToDto().FirstOrDefaultAsync(ct)
        ?? throw new NotFoundException("Service", q.Id);
}

// ---------- Commands ----------
public sealed record CreateServiceCommand(ServiceUpsertRequest Body) : IRequest<ServiceDto>;

public sealed class CreateServiceValidator : AbstractValidator<CreateServiceCommand>
{
    public CreateServiceValidator() => RuleFor(x => x.Body).NotNull().SetValidator(new ServiceUpsertValidator());
}

public sealed class CreateServiceHandler(IAppDbContext db, ISender sender) : IRequestHandler<CreateServiceCommand, ServiceDto>
{
    public async Task<ServiceDto> Handle(CreateServiceCommand c, CancellationToken ct)
    {
        var maxOrder = await db.Services.MaxAsync(s => (int?)s.SortOrder, ct) ?? -1;
        var service = new Service { SortOrder = maxOrder + 1 };
        c.Body.ApplyTo(service);
        Normalize(service);
        db.Services.Add(service);
        await ServiceQueries.SyncStaffAsync(db, service, c.Body.StaffIds, ct);
        await db.SaveChangesAsync(ct);
        return await sender.Send(new GetServiceQuery(service.Id), ct);
    }

    internal static void Normalize(Service s)
    {
        s.Name = s.Name.Trim();
        s.Description = s.Description.NullIfBlank();
        s.Category = s.Category.NullIfBlank();
        s.ImageUrl = s.ImageUrl.NullIfBlank();
    }
}

public sealed record UpdateServiceCommand(Guid Id, ServiceUpsertRequest Body) : IRequest<ServiceDto>;

public sealed class UpdateServiceValidator : AbstractValidator<UpdateServiceCommand>
{
    public UpdateServiceValidator() => RuleFor(x => x.Body).NotNull().SetValidator(new ServiceUpsertValidator());
}

public sealed class UpdateServiceHandler(IAppDbContext db, ISender sender) : IRequestHandler<UpdateServiceCommand, ServiceDto>
{
    public async Task<ServiceDto> Handle(UpdateServiceCommand c, CancellationToken ct)
    {
        var service = await db.Services.FirstOrDefaultAsync(s => s.Id == c.Id, ct) ?? throw new NotFoundException("Service", c.Id);
        c.Body.ApplyTo(service);
        CreateServiceHandler.Normalize(service);
        await ServiceQueries.SyncStaffAsync(db, service, c.Body.StaffIds, ct);
        await db.SaveChangesAsync(ct);
        return await sender.Send(new GetServiceQuery(service.Id), ct);
    }
}

public sealed record DeleteServiceCommand(Guid Id) : IRequest;

public sealed class DeleteServiceHandler(IAppDbContext db) : IRequestHandler<DeleteServiceCommand>
{
    public async Task Handle(DeleteServiceCommand c, CancellationToken ct)
    {
        var service = await db.Services.FirstOrDefaultAsync(s => s.Id == c.Id, ct) ?? throw new NotFoundException("Service", c.Id);
        if (await db.Bookings.AnyAsync(b => b.ServiceId == c.Id, ct))
            throw new ConflictException("This service has bookings. Deactivate it instead of deleting.");
        db.ServiceStaff.RemoveRange(await db.ServiceStaff.Where(x => x.ServiceId == c.Id).ToListAsync(ct));
        db.Services.Remove(service);
        await db.SaveChangesAsync(ct);
    }
}

public sealed record ReorderServicesCommand(IReadOnlyList<Guid> Ids) : IRequest;

public sealed class ReorderServicesValidator : AbstractValidator<ReorderServicesCommand>
{
    public ReorderServicesValidator()
    {
        RuleFor(x => x.Ids).NotEmpty().Must(ids => ids.Distinct().Count() == ids.Count).WithMessage("Duplicate ids.");
    }
}

public sealed class ReorderServicesHandler(IAppDbContext db) : IRequestHandler<ReorderServicesCommand>
{
    public async Task Handle(ReorderServicesCommand c, CancellationToken ct)
    {
        var services = await db.Services.ToListAsync(ct);
        var position = c.Ids.Select((id, i) => (id, i)).ToDictionary(x => x.id, x => x.i);
        if (position.Keys.Any(id => services.All(s => s.Id != id))) throw new NotFoundException("Service", "one or more ids");
        // Listed ids first in the given order; anything not listed keeps its relative order after them.
        var ordered = services.OrderBy(s => position.TryGetValue(s.Id, out var p) ? p : int.MaxValue).ThenBy(s => s.SortOrder).ToList();
        for (var i = 0; i < ordered.Count; i++) ordered[i].SortOrder = i;
        await db.SaveChangesAsync(ct);
    }
}
