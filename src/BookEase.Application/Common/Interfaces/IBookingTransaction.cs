namespace BookEase.Application.Common.Interfaces;

/// <summary>Sets the tenant for an anonymous request once the business is known (public booking pages
/// resolve it from the URL slug or booking ref). Global query filters then apply as usual.</summary>
public interface ITenantScope
{
    void UseBusiness(Guid businessId);
}

/// <summary>Key for serialising writes to one staff member's diary on one local date.</summary>
public readonly record struct StaffDayLock(Guid StaffId, DateOnly Date);

/// <summary>
/// Runs booking writes so that a staff member can never be double-booked: a SERIALIZABLE transaction plus an
/// exclusive application lock per (staff, day), acquired in a fixed order. The work must re-check
/// availability inside the callback. Deadlock victims are retried with a cleared change tracker.
/// </summary>
public interface IBookingTransaction
{
    Task<T> ExecuteAsync<T>(IReadOnlyCollection<StaffDayLock> locks, Func<CancellationToken, Task<T>> work, CancellationToken ct);
}
