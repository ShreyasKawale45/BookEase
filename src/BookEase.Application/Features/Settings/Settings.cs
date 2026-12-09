using BookEase.Application.Common;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Mapping;
using BookEase.Application.Common.Models;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Features.Settings;

internal static class CurrentBusiness
{
    public static async Task<Business> LoadAsync(IAppDbContext db, ICurrentUser current, CancellationToken ct)
    {
        var id = current.BusinessId ?? throw new ForbiddenException("Finish onboarding first.");
        return await db.Businesses.FirstOrDefaultAsync(b => b.Id == id, ct) ?? throw new NotFoundException("Business", id);
    }
}

// ---------- Profile ----------
public sealed record BusinessProfileDto(
    Guid Id, string Name, string Slug, Trade Trade, string? Phone, string? WhatsApp, string? Email, string? Address,
    string? City, string TimeZoneId, string Currency, string? LogoUrl, string? CoverUrl);

public sealed record GetProfileQuery : IRequest<BusinessProfileDto>;

public sealed class GetProfileHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetProfileQuery, BusinessProfileDto>
{
    public async Task<BusinessProfileDto> Handle(GetProfileQuery q, CancellationToken ct) =>
        (await CurrentBusiness.LoadAsync(db, current, ct)).ToProfile();
}

public sealed record UpdateProfileCommand(
    string Name, string? Phone, string? WhatsApp, string? Email, string? Address, string? City,
    string TimeZoneId, string Currency, string? LogoUrl, string? CoverUrl) : IRequest<BusinessProfileDto>;

public sealed class UpdateProfileValidator : AbstractValidator<UpdateProfileCommand>
{
    public UpdateProfileValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Phone).Phone();
        RuleFor(x => x.WhatsApp).Phone();
        RuleFor(x => x.Email).EmailAddress().When(x => !string.IsNullOrWhiteSpace(x.Email));
        RuleFor(x => x.Address).MaximumLength(300);
        RuleFor(x => x.City).MaximumLength(80);
        RuleFor(x => x.TimeZoneId).TimeZone();
        RuleFor(x => x.Currency).Currency();
        RuleFor(x => x.LogoUrl).HttpUrl().MaximumLength(500);
        RuleFor(x => x.CoverUrl).HttpUrl().MaximumLength(500);
    }
}

public sealed class UpdateProfileHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<UpdateProfileCommand, BusinessProfileDto>
{
    public async Task<BusinessProfileDto> Handle(UpdateProfileCommand c, CancellationToken ct)
    {
        var business = await CurrentBusiness.LoadAsync(db, current, ct);
        c.ApplyTo(business);
        business.Name = business.Name.Trim();
        business.Phone = business.Phone.NullIfBlank();
        business.WhatsApp = business.WhatsApp.NullIfBlank();
        business.Email = business.Email.NullIfBlank();
        business.Address = business.Address.NullIfBlank();
        business.City = business.City.NullIfBlank();
        business.LogoUrl = business.LogoUrl.NullIfBlank();
        business.CoverUrl = business.CoverUrl.NullIfBlank();
        await db.SaveChangesAsync(ct);
        return business.ToProfile();
    }
}

// ---------- Default opening hours ----------
public sealed record GetBusinessHoursQuery : IRequest<IReadOnlyList<HoursRangeDto>>;

public sealed class GetBusinessHoursHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetBusinessHoursQuery, IReadOnlyList<HoursRangeDto>>
{
    public async Task<IReadOnlyList<HoursRangeDto>> Handle(GetBusinessHoursQuery q, CancellationToken ct) =>
        HoursRules.Sorted(BookingSettingsModel.Parse((await CurrentBusiness.LoadAsync(db, current, ct)).BookingSettings).OpeningHours);
}

public sealed record SetBusinessHoursCommand(IReadOnlyList<HoursRangeDto> Ranges, bool ApplyToAllStaff) : IRequest<IReadOnlyList<HoursRangeDto>>;

public sealed class SetBusinessHoursValidator : AbstractValidator<SetBusinessHoursCommand>
{
    public SetBusinessHoursValidator() => RuleFor(x => x.Ranges).NotNull().SetValidator(new HoursListValidator());
}

public sealed class SetBusinessHoursHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<SetBusinessHoursCommand, IReadOnlyList<HoursRangeDto>>
{
    public async Task<IReadOnlyList<HoursRangeDto>> Handle(SetBusinessHoursCommand c, CancellationToken ct)
    {
        var business = await CurrentBusiness.LoadAsync(db, current, ct);
        var settings = BookingSettingsModel.Parse(business.BookingSettings);
        settings.OpeningHours = HoursRules.Sorted(c.Ranges);
        business.BookingSettings = settings.ToJson();

        if (c.ApplyToAllStaff)
        {
            db.StaffHours.RemoveRange(await db.StaffHours.ToListAsync(ct));
            foreach (var staffId in await db.Staff.Select(s => s.Id).ToListAsync(ct))
                db.StaffHours.AddRange(HoursRules.ToEntities(settings.OpeningHours, business.Id, staffId));
        }

        await db.SaveChangesAsync(ct);
        return settings.OpeningHours;
    }
}
