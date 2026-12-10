using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using BookEase.Domain.Entities;

namespace BookEase.Application.Features.Notifications;

/// <summary>Options in the "Notifications" section.</summary>
public sealed class NotificationOptions
{
    public const string Section = "Notifications";
    /// <summary>Public URL of the web app; used for {link} (manage-booking page) and dashboard links.</summary>
    public string PublicWebBaseUrl { get; set; } = "http://localhost:4200";
    /// <summary>Messages more than this late (job downtime) are skipped instead of sent.</summary>
    public int MaxLateMinutes { get; set; } = 60;

    public string ManageLink(string bookingRef) => $"{PublicWebBaseUrl.TrimEnd('/')}/booking/{Uri.EscapeDataString(bookingRef)}";
    public string ReviewLink(string bookingRef) => $"{ManageLink(bookingRef)}?review=1";
    public string DashboardLink(string path) => $"{PublicWebBaseUrl.TrimEnd('/')}/app/{path.TrimStart('/')}";
}

/// <summary>Reminder wording: {client_name} {service} {date} {time} {business} {link}.</summary>
public static partial class ReminderTemplate
{
    /// <summary>Trade-neutral fallback, used when a business has no wording of its own.</summary>
    public const string Default = "Hi {client_name}, a reminder of your {service} at {business} on {date} at {time}. {link}";
    public const int MaxLength = 1000;

    public static readonly IReadOnlyList<string> Variables = ["client_name", "service", "date", "time", "business", "link"];

    [GeneratedRegex(@"\{([a-zA-Z_]+)\}")]
    private static partial Regex Token();

    public static IReadOnlyList<string> UnknownVariables(string template) =>
        Token().Matches(template).Select(m => m.Groups[1].Value).Where(v => !Variables.Contains(v)).Distinct().ToList();

    public static string Render(string template, IReadOnlyDictionary<string, string> values) =>
        Token().Replace(template, m => values.TryGetValue(m.Groups[1].Value, out var v) ? v : m.Value);
}

/// <summary>Dedupe keys: the same key is never planned twice for a business.</summary>
public static class NotificationKeys
{
    public static string Confirmation(Guid bookingId, DateTimeOffset start) => $"confirm:{bookingId:N}:{start.UtcTicks}";
    public static string Reminder(Guid bookingId, DateTimeOffset start, int hours) => $"reminder:{bookingId:N}:{start.UtcTicks}:{hours}h";
    public static string Cancellation(Guid bookingId) => $"cancel:{bookingId:N}";
    public static string Receipt(Guid paymentId) => $"receipt:{paymentId:N}";
    public static string ReviewRequest(Guid bookingId) => $"review:{bookingId:N}";
    public static string DailySummary(DateOnly date, Guid userId) => $"summary:{date:yyyy-MM-dd}:{userId:N}";
    public static string Manual(string channel) => $"{channel}:{Guid.NewGuid():N}";
    public static string ConfirmationPrefix(Guid bookingId) => $"confirm:{bookingId:N}:";
}

public static class MessageFormat
{
    private static readonly CultureInfo En = CultureInfo.GetCultureInfo("en-IN");

    public static string Date(DateTimeOffset local) => local.ToString("ddd, d MMM yyyy", En);
    public static string ShortDate(DateTimeOffset local) => local.ToString("ddd d MMM", En);
    public static string Time(DateTimeOffset local) => local.ToString("h:mm tt", CultureInfo.InvariantCulture);

    public static string Money(decimal amount, string currency)
    {
        var symbol = currency.ToUpperInvariant() switch
        {
            "INR" => "₹", "USD" => "$", "EUR" => "€", "GBP" => "£", "AED" => "AED ", "SGD" => "S$", "AUD" => "A$",
            _ => currency.ToUpperInvariant() + " "
        };
        var digits = amount == decimal.Truncate(amount) ? "N0" : "N2";
        return symbol + amount.ToString(digits, currency.Equals("INR", StringComparison.OrdinalIgnoreCase) ? En : CultureInfo.InvariantCulture);
    }

    public static string FirstName(string name)
    {
        var first = name.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault();
        return string.IsNullOrEmpty(first) ? name.Trim() : first;
    }

    /// <summary>The business's brand colour from its theme overrides, or a neutral ink.</summary>
    public static string Accent(Business business)
    {
        const string fallback = "#0F172A";
        if (string.IsNullOrWhiteSpace(business.ThemeOverrides)) return fallback;
        try
        {
            using var doc = JsonDocument.Parse(business.ThemeOverrides);
            if (doc.RootElement.ValueKind == JsonValueKind.Object
                && doc.RootElement.TryGetProperty("primary", out var p) && p.ValueKind == JsonValueKind.String
                && Regex.IsMatch(p.GetString()!, "^#[0-9a-fA-F]{6}$"))
                return p.GetString()!;
        }
        catch (JsonException) { }
        return fallback;
    }
}

/// <summary>A branded, inline-styled email. Every value is HTML-encoded.</summary>
public sealed record EmailContent(
    Business Business,
    string Heading,
    string Message,
    IReadOnlyList<(string Label, string Value)> Details,
    (string Label, string Url)? Action = null,
    string? Footnote = null);

public static class EmailLayout
{
    private static string E(string s) => WebUtility.HtmlEncode(s);

    private static string Paragraphs(string text) =>
        string.Join("", text.Replace("\r\n", "\n").Split("\n\n", StringSplitOptions.RemoveEmptyEntries)
            .Select(p => $"<p style=\"margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155\">{E(p.Trim()).Replace("\n", "<br>")}</p>"));

    public static string Html(EmailContent c)
    {
        var b = c.Business;
        var accent = MessageFormat.Accent(b);
        var html = new StringBuilder();
        html.Append("<!DOCTYPE html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">")
            .Append($"<title>{E(c.Heading)}</title></head>")
            .Append("<body style=\"margin:0;padding:0;background:#F1F5F9;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif\">")
            .Append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#F1F5F9;padding:24px 12px\"><tr><td align=\"center\">")
            .Append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:560px;background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #E2E8F0\">")
            .Append($"<tr><td style=\"background:{accent};padding:20px 28px\">");
        if (!string.IsNullOrWhiteSpace(b.LogoUrl) && b.LogoUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            html.Append($"<img src=\"{E(b.LogoUrl)}\" alt=\"\" height=\"32\" style=\"height:32px;vertical-align:middle;border-radius:6px;margin-right:10px\">");
        html.Append($"<span style=\"font-size:17px;font-weight:700;color:#FFFFFF;vertical-align:middle\">{E(b.Name)}</span></td></tr>")
            .Append("<tr><td style=\"padding:28px 28px 8px\">")
            .Append($"<h1 style=\"margin:0 0 14px;font-size:22px;line-height:1.3;color:#0F172A\">{E(c.Heading)}</h1>")
            .Append(Paragraphs(c.Message));

        if (c.Details.Count > 0)
        {
            html.Append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:6px 0 18px;background:#F8FAFC;border-radius:12px;border:1px solid #E2E8F0\">");
            foreach (var (label, value) in c.Details)
                html.Append($"<tr><td style=\"padding:10px 16px;font-size:13px;color:#64748B;width:34%;vertical-align:top\">{E(label)}</td>")
                    .Append($"<td style=\"padding:10px 16px;font-size:14px;color:#0F172A;font-weight:600\">{E(value)}</td></tr>");
            html.Append("</table>");
        }

        if (c.Action is { } a)
            html.Append($"<p style=\"margin:0 0 22px\"><a href=\"{E(a.Url)}\" style=\"display:inline-block;background:{accent};color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px\">{E(a.Label)}</a></p>");
        if (!string.IsNullOrWhiteSpace(c.Footnote))
            html.Append($"<p style=\"margin:0 0 18px;font-size:13px;line-height:1.5;color:#64748B\">{E(c.Footnote)}</p>");

        html.Append("</td></tr><tr><td style=\"padding:16px 28px 24px;border-top:1px solid #E2E8F0;font-size:12px;line-height:1.6;color:#94A3B8\">")
            .Append(E(b.Name));
        if (!string.IsNullOrWhiteSpace(b.Address)) html.Append(" · ").Append(E(b.Address));
        if (!string.IsNullOrWhiteSpace(b.Phone)) html.Append(" · ").Append(E(b.Phone));
        html.Append("<br>Sent with BookEase</td></tr></table></td></tr></table></body></html>");
        return html.ToString();
    }

    public static string Text(EmailContent c)
    {
        var t = new StringBuilder();
        t.AppendLine(c.Heading).AppendLine().AppendLine(c.Message.Trim()).AppendLine();
        foreach (var (label, value) in c.Details) t.AppendLine($"{label}: {value}");
        if (c.Details.Count > 0) t.AppendLine();
        if (c.Action is { } a) t.AppendLine($"{a.Label}: {a.Url}").AppendLine();
        if (!string.IsNullOrWhiteSpace(c.Footnote)) t.AppendLine(c.Footnote).AppendLine();
        t.Append("— ").Append(c.Business.Name);
        if (!string.IsNullOrWhiteSpace(c.Business.Phone)) t.Append(", ").Append(c.Business.Phone);
        return t.ToString();
    }
}
