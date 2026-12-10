using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using BookEase.Application.Common.Interfaces;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using FluentValidation;
using MediatR;

namespace BookEase.Application.Features.Settings;

/// <summary>Light/dark choice for the business pages: "auto" follows the trade theme (car detailing is dark).</summary>
public static class ThemeAppearance
{
    public const string Auto = "auto";
    public const string Light = "light";
    public const string Dark = "dark";
    public static readonly string[] All = [Auto, Light, Dark];
}

/// <summary>Owner overrides on top of the trade theme, stored as JSON in Businesses.ThemeOverrides.</summary>
public sealed class ThemeOverridesModel
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public string? Primary { get; set; }
    public string? PrimaryFg { get; set; }
    public string? Accent { get; set; }
    public string? Appearance { get; set; }

    public static ThemeOverridesModel Parse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new();
        try { return JsonSerializer.Deserialize<ThemeOverridesModel>(json, Json) ?? new(); }
        catch (JsonException) { return new(); }
    }

    /// <summary>JSON, or null when nothing is overridden.</summary>
    public string? Serialize() =>
        Primary is null && PrimaryFg is null && Accent is null && Appearance is null ? null : JsonSerializer.Serialize(this, Json);
}

public sealed record ThemeSettingsDto(Trade Trade, string? Primary, string? Accent, string Appearance);

public sealed record GetThemeSettingsQuery : IRequest<ThemeSettingsDto>;

/// <summary>Null or "" for a colour means "use the trade theme's colour".</summary>
public sealed record UpdateThemeSettingsCommand(string? Primary, string? Accent, string? Appearance) : IRequest<ThemeSettingsDto>;

public sealed partial class UpdateThemeSettingsValidator : AbstractValidator<UpdateThemeSettingsCommand>
{
    public UpdateThemeSettingsValidator()
    {
        RuleFor(x => x.Primary).Must(BeHexOrEmpty).WithMessage("Use a colour like #C2185B.");
        RuleFor(x => x.Accent).Must(BeHexOrEmpty).WithMessage("Use a colour like #F5C26B.");
        RuleFor(x => x.Appearance)
            .Must(a => a is null || ThemeAppearance.All.Contains(a.Trim().ToLowerInvariant()))
            .WithMessage("Choose auto, light or dark.");
    }

    private static bool BeHexOrEmpty(string? v) => string.IsNullOrWhiteSpace(v) || Hex().IsMatch(v.Trim());

    [GeneratedRegex("^#[0-9A-Fa-f]{6}$")]
    internal static partial Regex Hex();
}

internal static class ThemeSettingsMapping
{
    public static ThemeSettingsDto ToThemeSettings(this Business b)
    {
        var o = ThemeOverridesModel.Parse(b.ThemeOverrides);
        return new ThemeSettingsDto(b.Trade, o.Primary, o.Accent, o.Appearance ?? ThemeAppearance.Auto);
    }
}

public sealed class GetThemeSettingsHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetThemeSettingsQuery, ThemeSettingsDto>
{
    public async Task<ThemeSettingsDto> Handle(GetThemeSettingsQuery q, CancellationToken ct) =>
        (await CurrentBusiness.LoadAsync(db, current, ct)).ToThemeSettings();
}

public sealed class UpdateThemeSettingsHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<UpdateThemeSettingsCommand, ThemeSettingsDto>
{
    public async Task<ThemeSettingsDto> Handle(UpdateThemeSettingsCommand c, CancellationToken ct)
    {
        var business = await CurrentBusiness.LoadAsync(db, current, ct);
        var o = ThemeOverridesModel.Parse(business.ThemeOverrides);

        var primary = Color(c.Primary);
        // The button text colour is derived on the client from the brand colour, so drop any stale one.
        if (!string.Equals(primary, o.Primary, StringComparison.OrdinalIgnoreCase)) o.PrimaryFg = null;
        o.Primary = primary;
        o.Accent = Color(c.Accent);
        var appearance = c.Appearance?.Trim().ToLowerInvariant();
        o.Appearance = appearance is null or ThemeAppearance.Auto ? null : appearance;

        business.ThemeOverrides = o.Serialize();
        await db.SaveChangesAsync(ct);
        return business.ToThemeSettings();
    }

    private static string? Color(string? v) => string.IsNullOrWhiteSpace(v) ? null : v.Trim().ToUpperInvariant();
}
