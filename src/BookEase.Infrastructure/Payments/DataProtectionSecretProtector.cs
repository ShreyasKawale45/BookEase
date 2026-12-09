using System.Security.Cryptography;
using BookEase.Application.Features.Payments;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Logging;

namespace BookEase.Infrastructure.Payments;

/// <summary>Encrypts per-business payment secrets with ASP.NET Core Data Protection. Keys live outside the database
/// (DataProtection:KeysPath, or the OS default per user), so a database copy alone can't reveal the secrets.</summary>
public sealed class DataProtectionSecretProtector(IDataProtectionProvider provider, ILogger<DataProtectionSecretProtector> logger) : ISecretProtector
{
    private readonly IDataProtector _protector = provider.CreateProtector("BookEase.PaymentSecrets.v1");

    public string Protect(string plain) => _protector.Protect(plain);

    public string? Unprotect(string? protectedValue)
    {
        if (string.IsNullOrEmpty(protectedValue)) return null;
        try
        {
            return _protector.Unprotect(protectedValue);
        }
        catch (CryptographicException ex)
        {
            logger.LogWarning(ex, "A stored payment secret could not be decrypted (Data Protection keys changed?). Re-enter it in Settings → Payments.");
            return null;
        }
    }
}
