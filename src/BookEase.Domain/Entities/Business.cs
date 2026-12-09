using BookEase.Domain.Common;
using BookEase.Domain.Enums;

namespace BookEase.Domain.Entities;

/// <summary>The tenant root. Not itself tenant-filtered (public endpoints resolve it by slug).</summary>
public class Business : BaseEntity, IAuditableEntity
{
    public string Slug { get; set; } = default!;
    public string Name { get; set; } = default!;
    public Trade Trade { get; set; }
    public string? LogoUrl { get; set; }
    public string? CoverUrl { get; set; }
    public string? Phone { get; set; }
    public string? WhatsApp { get; set; }
    public string? Email { get; set; }
    public string? Address { get; set; }
    public string? City { get; set; }
    /// <summary>IANA id, e.g. "Asia/Kolkata". Times are stored as datetimeoffset and converted in the app layer.</summary>
    public string TimeZoneId { get; set; } = "Asia/Kolkata";
    public string Currency { get; set; } = "INR";
    /// <summary>JSON: per-business overrides of trade theme tokens (primary colour, logo...).</summary>
    public string? ThemeOverrides { get; set; }
    /// <summary>JSON: booking rules (lead time, max advance days, opening hours, policies).</summary>
    public string? BookingSettings { get; set; }
    public SubscriptionPlan Plan { get; set; } = SubscriptionPlan.Free;
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }

    public ICollection<BusinessMember> Members { get; set; } = new List<BusinessMember>();
}

public class BusinessMember : TenantEntity
{
    public Guid UserId { get; set; }
    public MemberRole Role { get; set; }
    /// <summary>Optional link to the staff profile this login represents.</summary>
    public Guid? StaffId { get; set; }
    public Business Business { get; set; } = default!;
}
