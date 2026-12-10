using BookEase.Application.Common;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Auth;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using BookEase.Application.Features.Notifications;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Features.Onboarding;

// ---------- Slug availability ----------
public sealed record SlugCheckDto(string Slug, bool Available, string? Suggestion);

public sealed record CheckSlugQuery(string Slug) : IRequest<SlugCheckDto>;

public sealed class CheckSlugHandler(IAppDbContext db) : IRequestHandler<CheckSlugQuery, SlugCheckDto>
{
    public async Task<SlugCheckDto> Handle(CheckSlugQuery q, CancellationToken ct)
    {
        var slug = Slug.From(q.Slug ?? string.Empty);
        if (await IsAvailable(slug, ct)) return new SlugCheckDto(slug, true, null);

        var stem = slug.Length >= Slug.MinLength ? slug : "my-business";
        for (var i = 2; i < 50; i++)
        {
            var candidate = $"{stem}-{i}";
            if (await IsAvailable(candidate, ct)) return new SlugCheckDto(slug, false, candidate);
        }
        return new SlugCheckDto(slug, false, null);
    }

    private async Task<bool> IsAvailable(string slug, CancellationToken ct) =>
        Slug.IsValidFormat(slug) && !Slug.Reserved.Contains(slug) &&
        !await db.Businesses.AnyAsync(b => b.Slug == slug, ct);
}

// ---------- Create business (wizard submit) ----------
public sealed record ServicePresetInput(string Name, string? Category, int DurationMin, decimal Price);

public sealed record CreateBusinessCommand(
    Trade Trade,
    string Name,
    string Slug,
    string Phone,
    string? Email,
    string City,
    string? Address,
    string TimeZoneId,
    string Currency,
    IReadOnlyList<HoursRangeDto> Hours,
    IReadOnlyList<ServicePresetInput> Services,
    /// <summary>The trade theme's reminder wording (copy.reminderTemplate); null = the neutral default.</summary>
    string? ReminderTemplate = null) : IRequest<AuthResponse>;

public sealed class CreateBusinessValidator : AbstractValidator<CreateBusinessCommand>
{
    public CreateBusinessValidator()
    {
        RuleFor(x => x.Trade).IsInEnum();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Slug).NotEmpty()
            .Must(Common.Slug.IsValidFormat).WithMessage("Use 3–50 lowercase letters, numbers and single hyphens.")
            .Must(s => !Common.Slug.Reserved.Contains(s ?? "")).WithMessage("This link is reserved. Try another.");
        RuleFor(x => x.Phone).NotEmpty().Phone();
        RuleFor(x => x.Email).EmailAddress().When(x => !string.IsNullOrWhiteSpace(x.Email));
        RuleFor(x => x.City).NotEmpty().MaximumLength(80);
        RuleFor(x => x.Address).MaximumLength(300);
        RuleFor(x => x.TimeZoneId).TimeZone();
        RuleFor(x => x.Currency).Currency();
        RuleFor(x => x.Hours).NotNull().SetValidator(new HoursListValidator());
        RuleFor(x => x.Services).NotNull().Must(s => s.Count <= 30).WithMessage("Import at most 30 services.");
        RuleFor(x => x.ReminderTemplate).ValidReminderTemplate();
        RuleForEach(x => x.Services).ChildRules(s =>
        {
            s.RuleFor(p => p.Name).NotEmpty().MaximumLength(120);
            s.RuleFor(p => p.Category).MaximumLength(60);
            s.RuleFor(p => p.DurationMin).InclusiveBetween(5, 24 * 60);
            s.RuleFor(p => p.Price).InclusiveBetween(0, 10_000_000);
        });
    }
}

public sealed class CreateBusinessHandler(
    IAppDbContext db, ICurrentUser current, IIdentityService identity, AuthResponseFactory factory)
    : IRequestHandler<CreateBusinessCommand, AuthResponse>
{
    public async Task<AuthResponse> Handle(CreateBusinessCommand c, CancellationToken ct)
    {
        var userId = current.UserId ?? throw new UnauthorizedException();
        var user = await identity.FindByIdAsync(userId, ct) ?? throw new UnauthorizedException();

        if (await db.BusinessMembers.IgnoreQueryFilters().AnyAsync(m => m.UserId == userId, ct))
            throw new ConflictException("Your account already has a business.");
        if (await db.Businesses.AnyAsync(b => b.Slug == c.Slug, ct))
            throw new RequestValidationException(new Dictionary<string, string[]> { ["Slug"] = ["This link is already taken."] });

        var hours = HoursRules.Sorted(c.Hours);
        var business = new Business
        {
            Trade = c.Trade,
            Name = c.Name.Trim(),
            Slug = c.Slug,
            Phone = c.Phone.Trim(),
            WhatsApp = c.Phone.Trim(),
            Email = c.Email.NullIfBlank() ?? user.Email,
            City = c.City.Trim(),
            Address = c.Address.NullIfBlank(),
            TimeZoneId = c.TimeZoneId,
            Currency = c.Currency,
            BookingSettings = new BookingSettingsModel
            {
                OpeningHours = hours,
                Reminders = { Template = c.ReminderTemplate.NullIfBlank() }
            }.ToJson()
        };
        db.Businesses.Add(business); // Id is generated client-side on Add (sequential GUID)

        // The owner is usually also the first bookable staff member.
        var ownerStaff = new Domain.Entities.Staff { BusinessId = business.Id, Name = user.FullName, Color = "#6366F1", SortOrder = 0 };
        db.Staff.Add(ownerStaff);
        db.StaffHours.AddRange(HoursRules.ToEntities(hours, business.Id, ownerStaff.Id));

        db.BusinessMembers.Add(new BusinessMember
        {
            BusinessId = business.Id, UserId = userId, Role = MemberRole.Owner, StaffId = ownerStaff.Id
        });
        db.PaymentSettings.Add(new PaymentSettings { BusinessId = business.Id, EnabledMethods = "[\"cash\"]", AcceptCod = true });

        var order = 0;
        foreach (var p in c.Services)
        {
            var service = new Service
            {
                BusinessId = business.Id, Name = p.Name.Trim(), Category = p.Category.NullIfBlank(),
                DurationMin = p.DurationMin, Price = p.Price, SortOrder = order++
            };
            db.Services.Add(service);
            db.ServiceStaff.Add(new ServiceStaff { BusinessId = business.Id, ServiceId = service.Id, StaffId = ownerStaff.Id });
        }

        await db.SaveChangesAsync(ct);
        await identity.AddToRoleAsync(userId, Roles.Owner, ct);
        var refreshed = await identity.FindByIdAsync(userId, ct) ?? user;
        return await factory.BuildAsync(refreshed, ct);
    }
}
