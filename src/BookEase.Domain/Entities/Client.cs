using BookEase.Domain.Common;

namespace BookEase.Domain.Entities;

public class Client : TenantEntity
{
    public string Name { get; set; } = default!;
    /// <summary>E.164-ish normalised phone; unique per business.</summary>
    public string Phone { get; set; } = default!;
    public string? Email { get; set; }
    public string? Notes { get; set; }
    /// <summary>JSON array of tags.</summary>
    public string? Tags { get; set; }
    /// <summary>JSON object of trade-specific fields (pet breed, vehicle reg, ...), keyed by intake field key.</summary>
    public string? CustomFields { get; set; }
}
