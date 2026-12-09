using BookEase.Domain.Common;
using BookEase.Domain.Enums;

namespace BookEase.Domain.Entities;

public class Service : TenantEntity
{
    public string Name { get; set; } = default!;
    public string? Description { get; set; }
    public int DurationMin { get; set; }
    public int BufferMin { get; set; }
    public decimal Price { get; set; }
    public DepositType DepositType { get; set; } = DepositType.None;
    public decimal DepositValue { get; set; }
    public string? Category { get; set; }
    public string? ImageUrl { get; set; }
    public bool Active { get; set; } = true;
    public int SortOrder { get; set; }

    public ICollection<ServiceStaff> Staff { get; set; } = new List<ServiceStaff>();
}

public class ServiceStaff : ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid ServiceId { get; set; }
    public Guid StaffId { get; set; }
    public Service Service { get; set; } = default!;
    public Staff Staff { get; set; } = default!;
}
