using System.Security.Cryptography;

namespace BookEase.Application.Common;

public static class BookingRef
{
    private const string Alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

    /// <summary>Public booking reference, e.g. "BE-7K3Q9XMA" (~40 bits, no ambiguous characters).</summary>
    public static string New()
    {
        Span<char> chars = stackalloc char[8];
        for (var i = 0; i < chars.Length; i++) chars[i] = Alphabet[RandomNumberGenerator.GetInt32(Alphabet.Length)];
        return "BE-" + new string(chars);
    }
}
