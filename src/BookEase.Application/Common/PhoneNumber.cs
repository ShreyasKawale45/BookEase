using System.Text;

namespace BookEase.Application.Common;

/// <summary>Canonical phone format used for client identity (unique per business): "+" and digits only.</summary>
public static class PhoneNumber
{
    /// <summary>"+91 98200-11001" → "+919820011001"; "09820011001"/"9820011001" → "+919820011001" (default country 91);
    /// "0044 20 7946 0000" → "+442079460000".</summary>
    public static string Normalize(string? input, string defaultCountryCode = "91")
    {
        if (string.IsNullOrWhiteSpace(input)) return string.Empty;
        var trimmed = input.Trim();
        var digits = new StringBuilder();
        foreach (var c in trimmed) if (char.IsAsciiDigit(c)) digits.Append(c);
        var d = digits.ToString();

        if (trimmed.StartsWith('+')) return "+" + d;
        if (d.StartsWith("00")) return "+" + d[2..];
        if (d.Length == 11 && d.StartsWith('0')) return "+" + defaultCountryCode + d[1..];
        if (d.Length == 10) return "+" + defaultCountryCode + d;
        return "+" + d;
    }

    /// <summary>Loose match used to confirm a customer owns a booking: same last 10 digits.</summary>
    public static bool SameNumber(string? a, string? b)
    {
        static string Tail(string? s)
        {
            var n = Normalize(s);
            return n.Length > 10 ? n[^10..] : n.TrimStart('+');
        }
        var ta = Tail(a);
        return ta.Length >= 7 && ta == Tail(b);
    }
}
