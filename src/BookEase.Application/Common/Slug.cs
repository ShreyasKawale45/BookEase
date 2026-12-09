using System.Text;
using System.Text.RegularExpressions;

namespace BookEase.Application.Common;

public static partial class Slug
{
    public const int MinLength = 3;
    public const int MaxLength = 50;

    /// <summary>Paths that would collide with app routes or look official.</summary>
    public static readonly HashSet<string> Reserved = new(StringComparer.OrdinalIgnoreCase)
    {
        "admin", "api", "app", "auth", "b", "book", "booking", "bookings", "bookease", "billing", "dashboard",
        "demo", "help", "login", "logout", "onboarding", "pricing", "register", "settings", "signup", "static",
        "support", "www"
    };

    [GeneratedRegex("^[a-z0-9]+(?:-[a-z0-9]+)*$")]
    private static partial Regex ValidRegex();

    [GeneratedRegex("[^a-z0-9]+")]
    private static partial Regex NonAlnum();

    public static bool IsValidFormat(string? slug) =>
        slug is { Length: >= MinLength and <= MaxLength } && ValidRegex().IsMatch(slug);

    public static string From(string text)
    {
        var normalized = text.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder();
        foreach (var c in normalized)
            if (System.Globalization.CharUnicodeInfo.GetUnicodeCategory(c) != System.Globalization.UnicodeCategory.NonSpacingMark)
                sb.Append(char.ToLowerInvariant(c));
        var slug = NonAlnum().Replace(sb.ToString(), "-").Trim('-');
        return slug.Length > MaxLength ? slug[..MaxLength].Trim('-') : slug;
    }
}
