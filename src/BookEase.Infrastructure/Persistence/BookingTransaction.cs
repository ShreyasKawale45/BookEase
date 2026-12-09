using System.Data;
using BookEase.Application.Common.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace BookEase.Infrastructure.Persistence;

public sealed class BookingTransaction(AppDbContext db, ILogger<BookingTransaction> logger) : IBookingTransaction
{
    private const int MaxAttempts = 4;
    private const int LockTimeoutMs = 15_000;

    public async Task<T> ExecuteAsync<T>(IReadOnlyCollection<StaffDayLock> locks, Func<CancellationToken, Task<T>> work, CancellationToken ct)
    {
        // Fixed acquisition order prevents lock-order deadlocks between "any staff" requests.
        var ordered = locks.Distinct().OrderBy(l => l.StaffId).ThenBy(l => l.Date).ToList();

        for (var attempt = 1; ; attempt++)
        {
            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            try
            {
                foreach (var l in ordered)
                    await db.Database.ExecuteSqlRawAsync(
                        """
                        DECLARE @result int;
                        EXEC @result = sp_getapplock @Resource = {0}, @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = {1};
                        IF @result < 0 THROW 51000, 'Timed out waiting for the booking slot lock.', 1;
                        """,
                        [$"booking:{l.StaffId:N}:{l.Date:yyyyMMdd}", LockTimeoutMs], ct);

                var result = await work(ct);
                await tx.CommitAsync(ct);
                return result;
            }
            catch (Exception ex) when (attempt < MaxAttempts && IsDeadlock(ex))
            {
                await tx.RollbackAsync(CancellationToken.None);
                db.ChangeTracker.Clear();
                logger.LogWarning("Booking transaction deadlocked (attempt {Attempt}); retrying", attempt);
                await Task.Delay(Random.Shared.Next(20, 80) * attempt, ct);
            }
        }
    }

    private static bool IsDeadlock(Exception ex) => ex switch
    {
        SqlException { Number: 1205 } => true,
        _ when ex.InnerException is not null => IsDeadlock(ex.InnerException),
        _ => false
    };
}
