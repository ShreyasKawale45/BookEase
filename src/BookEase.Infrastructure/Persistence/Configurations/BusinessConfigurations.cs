using BookEase.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BookEase.Infrastructure.Persistence.Configurations;

public sealed class BusinessConfiguration : IEntityTypeConfiguration<Business>
{
    public void Configure(EntityTypeBuilder<Business> b)
    {
        b.ToTable("Businesses");
        b.Property(x => x.Slug).HasMaxLength(50).IsRequired();
        b.HasIndex(x => x.Slug).IsUnique();
        b.Property(x => x.Name).HasMaxLength(120).IsRequired();
        b.Property(x => x.LogoUrl).HasMaxLength(500);
        b.Property(x => x.CoverUrl).HasMaxLength(500);
        b.Property(x => x.Phone).HasMaxLength(20);
        b.Property(x => x.WhatsApp).HasMaxLength(20);
        b.Property(x => x.Email).HasMaxLength(256);
        b.Property(x => x.Address).HasMaxLength(300);
        b.Property(x => x.City).HasMaxLength(80);
        b.Property(x => x.TimeZoneId).HasMaxLength(64).IsRequired();
        b.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
        b.JsonColumn(nameof(Business.ThemeOverrides), "Businesses");
        b.JsonColumn(nameof(Business.BookingSettings), "Businesses");
        b.Property(x => x.CreatedAt).HasDefaultValueSql("SYSDATETIMEOFFSET()");
    }
}

public sealed class BusinessMemberConfiguration : IEntityTypeConfiguration<BusinessMember>
{
    public void Configure(EntityTypeBuilder<BusinessMember> b)
    {
        b.ToTable("BusinessMembers");
        b.HasIndex(x => new { x.BusinessId, x.UserId }).IsUnique();
        b.HasIndex(x => x.UserId);
        b.HasOne(x => x.Business).WithMany(x => x.Members).HasForeignKey(x => x.BusinessId);
        b.HasOne<Identity.AppUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<Staff>().WithMany().HasForeignKey(x => x.StaffId).OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class StaffConfiguration : IEntityTypeConfiguration<Staff>
{
    public void Configure(EntityTypeBuilder<Staff> b)
    {
        b.ToTable("Staff");
        b.Property(x => x.Name).HasMaxLength(100).IsRequired();
        b.Property(x => x.PhotoUrl).HasMaxLength(500);
        b.Property(x => x.Bio).HasMaxLength(500);
        b.Property(x => x.Color).HasColumnType("char(7)").IsRequired();
        b.HasIndex(x => new { x.BusinessId, x.SortOrder });
        b.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId);
    }
}

public sealed class StaffHoursConfiguration : IEntityTypeConfiguration<StaffHours>
{
    public void Configure(EntityTypeBuilder<StaffHours> b)
    {
        b.ToTable("StaffHours", t =>
        {
            t.HasCheckConstraint("CK_StaffHours_Weekday", "[Weekday] BETWEEN 0 AND 6");
            t.HasCheckConstraint("CK_StaffHours_Range", "[StartTime] < [EndTime]");
        });
        b.Property(x => x.StartTime).HasColumnType("time(0)");
        b.Property(x => x.EndTime).HasColumnType("time(0)");
        b.HasIndex(x => new { x.StaffId, x.Weekday });
        b.HasIndex(x => x.BusinessId);
        b.HasOne(x => x.Staff).WithMany(x => x.Hours).HasForeignKey(x => x.StaffId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class TimeOffConfiguration : IEntityTypeConfiguration<TimeOff>
{
    public void Configure(EntityTypeBuilder<TimeOff> b)
    {
        b.ToTable("TimeOff", t => t.HasCheckConstraint("CK_TimeOff_Range", "[StartAt] < [EndAt]"));
        b.Property(x => x.Reason).HasMaxLength(200);
        b.HasIndex(x => new { x.BusinessId, x.StartAt });
        b.HasOne(x => x.Staff).WithMany().HasForeignKey(x => x.StaffId);
        b.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId);
    }
}

public sealed class ServiceConfiguration : IEntityTypeConfiguration<Service>
{
    public void Configure(EntityTypeBuilder<Service> b)
    {
        b.ToTable("Services", t =>
        {
            t.HasCheckConstraint("CK_Services_Duration", "[DurationMin] > 0");
            t.HasCheckConstraint("CK_Services_Price", "[Price] >= 0");
        });
        b.Property(x => x.Name).HasMaxLength(120).IsRequired();
        b.Property(x => x.Description).HasMaxLength(1000);
        b.Property(x => x.Category).HasMaxLength(60);
        b.Property(x => x.ImageUrl).HasMaxLength(500);
        b.HasIndex(x => new { x.BusinessId, x.SortOrder });
        b.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId);
    }
}

public sealed class ServiceStaffConfiguration : IEntityTypeConfiguration<ServiceStaff>
{
    public void Configure(EntityTypeBuilder<ServiceStaff> b)
    {
        b.ToTable("ServiceStaff");
        b.HasKey(x => new { x.ServiceId, x.StaffId });
        b.HasIndex(x => x.StaffId);
        b.HasIndex(x => x.BusinessId);
        b.HasOne(x => x.Service).WithMany(x => x.Staff).HasForeignKey(x => x.ServiceId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(x => x.Staff).WithMany(x => x.Services).HasForeignKey(x => x.StaffId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class ClientConfiguration : IEntityTypeConfiguration<Client>
{
    public void Configure(EntityTypeBuilder<Client> b)
    {
        b.ToTable("Clients");
        b.Property(x => x.Name).HasMaxLength(100).IsRequired();
        b.Property(x => x.Phone).HasMaxLength(20).IsRequired();
        b.Property(x => x.Email).HasMaxLength(256);
        b.Property(x => x.Notes).HasMaxLength(2000);
        b.JsonColumn(nameof(Client.Tags), "Clients");
        b.JsonColumn(nameof(Client.CustomFields), "Clients");
        b.HasIndex(x => new { x.BusinessId, x.Phone }).IsUnique();
        b.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId);
    }
}
