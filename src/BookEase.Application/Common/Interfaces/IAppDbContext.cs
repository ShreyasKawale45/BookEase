using BookEase.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Common.Interfaces;

/// <summary>Persistence abstraction used by MediatR handlers. Tenant-owned sets are filtered to the
/// current business by EF global query filters; use IgnoreQueryFilters() only in public/system code.</summary>
public interface IAppDbContext
{
    DbSet<Business> Businesses { get; }
    DbSet<BusinessMember> BusinessMembers { get; }
    DbSet<Staff> Staff { get; }
    DbSet<StaffHours> StaffHours { get; }
    DbSet<TimeOff> TimeOff { get; }
    DbSet<Service> Services { get; }
    DbSet<ServiceStaff> ServiceStaff { get; }
    DbSet<Client> Clients { get; }
    DbSet<Booking> Bookings { get; }
    DbSet<Payment> Payments { get; }
    DbSet<PaymentSettings> PaymentSettings { get; }
    DbSet<Reminder> Reminders { get; }
    DbSet<Package> Packages { get; }
    DbSet<ClientPackage> ClientPackages { get; }
    DbSet<Review> Reviews { get; }
    DbSet<Subscription> Subscriptions { get; }
    DbSet<WebhookEvent> WebhookEvents { get; }
    DbSet<AuditLog> AuditLogs { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
