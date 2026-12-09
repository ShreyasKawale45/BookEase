using System.Text.RegularExpressions;
using FluentValidation;

namespace BookEase.Application.Common;

public static partial class ValidationExtensions
{
    [GeneratedRegex(@"^\+?[0-9][0-9 \-]{6,18}$")]
    private static partial Regex PhoneRegex();

    [GeneratedRegex("^#[0-9A-Fa-f]{6}$")]
    private static partial Regex HexColorRegex();

    public static IRuleBuilderOptions<T, string?> Phone<T>(this IRuleBuilder<T, string?> rule) =>
        rule.Must(v => v is null || PhoneRegex().IsMatch(v)).WithMessage("Enter a valid phone number.");

    public static IRuleBuilderOptions<T, string?> HexColor<T>(this IRuleBuilder<T, string?> rule) =>
        rule.Must(v => v is not null && HexColorRegex().IsMatch(v)).WithMessage("Use a hex colour like #0E7C86.");

    public static IRuleBuilderOptions<T, string?> HttpUrl<T>(this IRuleBuilder<T, string?> rule) =>
        rule.Must(v => string.IsNullOrEmpty(v) ||
                       (Uri.TryCreate(v, UriKind.Absolute, out var u) && (u.Scheme == Uri.UriSchemeHttps || u.Scheme == Uri.UriSchemeHttp)))
            .WithMessage("Enter a valid http(s) URL.");

    public static IRuleBuilderOptions<T, string> TimeZone<T>(this IRuleBuilder<T, string> rule) =>
        rule.Must(v => !string.IsNullOrWhiteSpace(v) && TimeZoneInfo.TryFindSystemTimeZoneById(v, out _))
            .WithMessage("Unknown time zone.");

    public static IRuleBuilderOptions<T, string> Currency<T>(this IRuleBuilder<T, string> rule) =>
        rule.Matches("^[A-Z]{3}$").WithMessage("Use a 3-letter ISO currency code, e.g. INR.");

    public static string? NullIfBlank(this string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
}
