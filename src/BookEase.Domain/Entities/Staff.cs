using BookEase.Domain.Common;

namespace BookEase.Domain.Entities;

public class Staff : TenantEntity
{
    public string Name { get; set; } = default!;
    public string? PhotoUrl { get; set; }
    public string? Bio { get; set; }
    public bool Active { get; set; } = true;
    /// <summary>Hex colour used on the calendar, e.g. "#0E7C86".</summary>
    public string Color { get; set; } = "#6366F1";
    public int SortOrder { get; set; }

    public ICollection<StaffHours> Hours { get; set; } = new List<StaffHours>();
    public ICollection<ServiceStaff> Services { get; set; } = new List<ServiceStaff>();
}

/// <summary>One working range on a weekday. Several ranges per day model breaks.</summary>
public class StaffHours : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid StaffId { get; set; }
    /// <summary>0 = Sunday ... 6 = Saturday (System.DayOfWeek).</summary>
    public byte Weekday { get; set; }
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }
    public Staff Staff { get; set; } = default!;
}

public class TimeOff : TenantEntity
{
    /// <summary>Null = whole business closed.</summary>
    public Guid? StaffId { get; set; }
    public DateTimeOffset StartAt { get; set; }
    public DateTimeOffset EndAt { get; set; }
    public string? Reason { get; set; }
    public Staff? Staff { get; set; }
}
