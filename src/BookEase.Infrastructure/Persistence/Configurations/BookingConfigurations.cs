using BookEase.Domain.Entities;
using BookEase.Infrastructure.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BookEase.Infrastructure.Persistence.Configurations;

public sealed class BookingConfiguration : IEntityTypeConfiguration<Booking>
{
    public void Configure(EntityTypeBuilder<Booking> b)
    {
        b.ToTable("Bookings", t =>
        {
            t.HasCheckConstraint("CK_Bookings_Range", "[StartAt] < [EndAt]");
            t.HasCheckConstraint("CK_Bookings_Amounts", "[TotalAmount] >= 0 AND [PaidAmount] >= 0");
        });
        b.Property(x => x.Ref).HasMaxLength(16).IsRequired();
        b.HasIndex(x => x.Ref).IsUnique();
        b.Property(x => x.Notes).HasMaxLength(2000);
        b.JsonColumn(nameof(Booking.Intake), "Bookings");
        b.Property(x => x.RowVersion).IsRowVersion();
        b.HasIndex(x => new { x.BusinessId, x.StartAt });
        b.HasIndex(x => new { x.StaffId, x.StartAt }).IncludeProperties(x => new { x.Status, x.EndAt });
        b.HasIndex(x => x.HoldExpiresAt).HasFilter("[HoldExpiresAt] IS NOT NULL");
        b.HasOne(x => x.Client).WithMany().HasForeignKey(x => x.ClientId);
        b.HasOne(x => x.Service).WithMany().HasForeignKey(x => x.ServiceId);
        b.HasOne(x => x.Staff).WithMany().HasForeignKey(x => x.StaffId);
        b.HasOne<ClientPackage>().WithMany().HasForeignKey(x => x.ClientPackageId).IsRequired(false).OnDelete(DeleteBehavior.NoAction);
        b.HasIndex(x => x.ClientPackageId).HasFilter("[ClientPackageId] IS NOT NULL");
        b.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId);
    }
}

public sealed class PaymentConfiguration : IEntityTypeConfiguration<Payment>
{
    public void Configure(EntityTypeBuilder<Payment> b)
    {
        b.ToTable("Payments", t =>
        {
            t.HasCheckConstraint("CK_Payments_Amount", "[Amount] >= 0");
            t.HasCheckConstraint("CK_Payments_Refunded", "[RefundedAmount] >= 0 AND [RefundedAmount] <= [Amount]");
            t.HasCheckConstraint("CK_Payments_Target", "[BookingId] IS NOT NULL OR [ClientPackageId] IS NOT NULL");
        });
        b.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
        b.Property(x => x.ProviderOrderId).HasMaxLength(100);
        b.Property(x => x.ProviderPaymentId).HasMaxLength(100);
        b.JsonColumn(nameof(Payment.PaymentRaw), "Payments");
        b.Property(x => x.RowVersion).IsRowVersion();
        b.HasIndex(x => new { x.BusinessId, x.CreatedAt });
        b.HasIndex(x => x.BookingId);
        b.HasIndex(x => x.ProviderOrderId).HasFilter("[ProviderOrderId] IS NOT NULL");
        b.HasIndex(x => new { x.BusinessId, x.PaidAt }).HasFilter("[PaidAt] IS NOT NULL");
        b.HasOne(x => x.Booking).WithMany().HasForeignKey(x => x.BookingId).IsRequired(false);
        b.HasIndex(x => x.ClientPackageId).HasFilter("[ClientPackageId] IS NOT NULL");
        b.HasOne(x => x.ClientPackage).WithMany().HasForeignKey(x => x.ClientPackageId).IsRequired(false).OnDelete(DeleteBehavior.NoAction);
        b.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId);
    }
}

public sealed class PaymentSettingsConfiguration : IEntityTypeConfiguration<PaymentSettings>
{
    public void Configure(EntityTypeBuilder<PaymentSettings> b)
    {
        b.ToTable("PaymentSettings");
        b.HasKey(x => x.BusinessId);
        b.JsonColumn(nameof(PaymentSettings.EnabledMethods), "PaymentSettings", required: true);
        b.Property(x => x.UpiId).HasMaxLength(100);
        b.Property(x => x.RazorpayKeyId).HasMaxLength(100);
        b.Property(x => x.RazorpayKeySecretEncrypted).HasMaxLength(1000);
        b.Property(x => x.RazorpayWebhookSecretEncrypted).HasMaxLength(1000);
        b.HasOne<Business>().WithOne().HasForeignKey<PaymentSettings>(x => x.BusinessId);
    }
}

public sealed class WebhookEventConfiguration : IEntityTypeConfiguration<WebhookEvent>
{
    public void Configure(EntityTypeBuilder<WebhookEvent> b)
    {
        b.ToTable("WebhookEvents");
        b.Property(x => x.Id).UseIdentityColumn();
        b.Property(x => x.Provider).HasMaxLength(20).IsRequired();
        b.Property(x => x.ExternalEventId).HasMaxLength(100).IsRequired();
        b.HasIndex(x => x.ExternalEventId).IsUnique();
    }
}

public sealed class ReminderConfiguration : IEntityTypeConfiguration<Reminder>
{
    public void Configure(EntityTypeBuilder<Reminder> b)
    {
        b.ToTable("Reminders");
        b.Property(x => x.Template).HasMaxLength(4000);
        b.Property(x => x.Recipient).HasMaxLength(256);
        b.Property(x => x.Subject).HasMaxLength(200);
        b.Property(x => x.LastError).HasMaxLength(500);
        b.Property(x => x.DedupeKey).HasMaxLength(120);
        b.HasIndex(x => new { x.Status, x.SendAt });
        b.HasIndex(x => x.BookingId);
        b.HasIndex(x => new { x.BusinessId, x.DedupeKey }).IsUnique();
        b.HasIndex(x => new { x.BusinessId, x.SendAt });
        b.HasOne(x => x.Booking).WithMany().HasForeignKey(x => x.BookingId).IsRequired(false);
        b.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId);
    }
}

public sealed class PackageConfiguration : IEntityTypeConfiguration<Package>
{
    public void Configure(EntityTypeBuilder<Package> b)
    {
        b.ToTable("Packages", t => t.HasCheckConstraint("CK_Packages_Sessions", "[Sessions] > 0"));
        b.Property(x => x.Name).HasMaxLength(120).IsRequired();
        b.HasIndex(x => x.BusinessId);
        b.HasOne(x => x.Service).WithMany().HasForeignKey(x => x.ServiceId).IsRequired(false).OnDelete(DeleteBehavior.NoAction);
        b.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId);
    }
}

public sealed class ClientPackageConfiguration : IEntityTypeConfiguration<ClientPackage>
{
    public void Configure(EntityTypeBuilder<ClientPackage> b)
    {
        b.ToTable("ClientPackages", t => t.HasCheckConstraint("CK_ClientPackages_Sessions", "[SessionsLeft] >= 0 AND [SessionsLeft] <= [SessionsTotal]"));
        b.HasIndex(x => new { x.BusinessId, x.ClientId });
        b.HasOne(x => x.Client).WithMany().HasForeignKey(x => x.ClientId);
        b.HasOne(x => x.Package).WithMany().HasForeignKey(x => x.PackageId);
        b.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId);
    }
}

public sealed class ReviewConfiguration : IEntityTypeConfiguration<Review>
{
    public void Configure(EntityTypeBuilder<Review> b)
    {
        b.ToTable("Reviews", t => t.HasCheckConstraint("CK_Reviews_Rating", "[Rating] BETWEEN 1 AND 5"));
        b.Property(x => x.Comment).HasMaxLength(2000);
        b.HasIndex(x => x.BookingId).IsUnique();
        b.HasIndex(x => new { x.BusinessId, x.IsPublished, x.CreatedAt });
        b.HasOne(x => x.Booking).WithMany().HasForeignKey(x => x.BookingId);
        b.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId);
    }
}

public sealed class AuditLogConfiguration : IEntityTypeConfiguration<AuditLog>
{
    public void Configure(EntityTypeBuilder<AuditLog> b)
    {
        b.ToTable("AuditLogs");
        b.Property(x => x.Id).UseIdentityColumn();
        b.Property(x => x.EntityType).HasMaxLength(60).IsRequired();
        b.Property(x => x.EntityId).HasMaxLength(60).IsRequired();
        b.Property(x => x.Action).HasMaxLength(60).IsRequired();
        b.JsonColumn(nameof(AuditLog.Data), "AuditLogs");
        b.Property(x => x.CreatedAt).HasDefaultValueSql("SYSDATETIMEOFFSET()");
        b.HasIndex(x => new { x.BusinessId, x.CreatedAt });
        b.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId);
    }
}

public sealed class AppUserConfiguration : IEntityTypeConfiguration<AppUser>
{
    public void Configure(EntityTypeBuilder<AppUser> b)
    {
        b.Property(x => x.FullName).HasMaxLength(100).IsRequired();
    }
}

public sealed class RefreshTokenConfiguration : IEntityTypeConfiguration<RefreshToken>
{
    public void Configure(EntityTypeBuilder<RefreshToken> b)
    {
        b.ToTable("RefreshTokens");
        b.Property(x => x.TokenHash).HasColumnType("char(64)").IsRequired();
        b.Property(x => x.ReplacedByHash).HasColumnType("char(64)");
        b.HasIndex(x => x.TokenHash).IsUnique();
        b.HasIndex(x => x.FamilyId);
        b.HasOne<AppUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class SubscriptionConfiguration : IEntityTypeConfiguration<Subscription>
{
    public void Configure(EntityTypeBuilder<Subscription> b)
    {
        b.ToTable("Subscriptions");
        b.Property(x => x.Provider).HasMaxLength(20).IsRequired();
        b.Property(x => x.ProviderSubscriptionId).HasMaxLength(100).IsRequired();
        b.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
        b.Property(x => x.RowVersion).IsRowVersion();
        b.HasIndex(x => x.ProviderSubscriptionId).IsUnique();
        b.HasIndex(x => new { x.BusinessId, x.CreatedAt });
        b.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId);
    }
}
