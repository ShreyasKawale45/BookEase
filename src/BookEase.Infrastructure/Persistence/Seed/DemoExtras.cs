using BookEase.Application.Features.Notifications;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace BookEase.Infrastructure.Persistence.Seed;

/// <summary>Phase 7 demo data: demo businesses are on Pro, with two packages (a few sold) and client reviews.
/// Runs once per business (skipped when it already has packages). One low rating is hidden, as an owner would.</summary>
public sealed partial class DemoSeeder
{
    // Mostly happy, like real review pages; dealt like a shuffled deck so neighbours don't repeat.
    private static readonly (int Rating, string? Comment)[] ReviewPool =
    [
        (5, "Lovely experience from start to finish. Will definitely be back."),
        (5, "On time, friendly and very professional."),
        (5, "Booking online took a minute and the reminder was really handy."),
        (5, null),
        (5, "Exactly what I needed. Thank you!"),
        (5, "Explained everything clearly before starting. Felt in safe hands."),
        (5, "Best in the area, honestly. Worth every rupee."),
        (5, "Super easy to reschedule when my plans changed."),
        (5, null),
        (5, "Warm welcome, spotless place and great attention to detail."),
        (5, "Third visit now and it's consistently good."),
        (5, "Recommended by a friend and they were right."),
        (4, "Great service. Parking was a little tricky."),
        (4, "Really good, a few minutes late starting."),
        (4, null),
        (4, "Very happy overall, slightly pricier than I expected."),
        (4, "Friendly team. Would love more evening slots."),
        (4, "Good value and quick, will book again."),
        (3, "Good, but it felt a bit rushed."),
        (3, "Decent, though the place was busy and a bit noisy."),
        (2, "Had to wait quite a while past my slot.")
    ];

    private static IEnumerable<(int Rating, string? Comment)> ReviewDeck(Random rng)
    {
        while (true)
            foreach (var item in ReviewPool.OrderBy(_ => rng.Next()).ToArray())
                yield return item;
    }

    private async Task SeedExtrasAsync(string slug, int index, CancellationToken ct)
    {
        var business = await db.Businesses.FirstOrDefaultAsync(b => b.Slug == slug, ct);
        if (business is null) return;
        var bid = business.Id;
        if (await db.Packages.IgnoreQueryFilters().AnyAsync(p => p.BusinessId == bid, ct)) return;

        var now = clock.GetUtcNow();
        var rng = new Random(15485863 * (index + 1));
        business.Plan = SubscriptionPlan.Pro;

        // Packages: the two most-booked services, 5 and 10 sessions at a discount.
        var top = await db.Bookings.IgnoreQueryFilters().Where(b => b.BusinessId == bid)
            .GroupBy(b => b.ServiceId).OrderByDescending(g => g.Count()).Select(g => g.Key).Take(2).ToListAsync(ct);
        var services = await db.Services.IgnoreQueryFilters().Where(s => s.BusinessId == bid && top.Contains(s.Id)).ToListAsync(ct);
        var packages = new List<Package>();
        foreach (var (service, sessions, discount, days) in services.Select((s, i) => i == 0 ? (s, 5, 0.10m, 90) : (s, 10, 0.15m, 180)))
        {
            var p = new Package
            {
                Id = Guid.NewGuid(), BusinessId = bid, Name = $"{service.Name} × {sessions}", ServiceId = service.Id, Sessions = sessions,
                Price = Math.Round(service.Price * sessions * (1 - discount) / 50m) * 50m, ValidityDays = days
            };
            packages.Add(p);
            db.Packages.Add(p);
        }

        // Sold to a few regulars, paid at the venue.
        var clients = await db.Clients.IgnoreQueryFilters().Where(c => c.BusinessId == bid).OrderBy(c => c.CreatedAt).Take(12).ToListAsync(ct);
        for (var i = 0; i < Math.Min(3, clients.Count) && packages.Count > 0; i++)
        {
            var p = packages[i % packages.Count];
            var soldAt = now.AddDays(-rng.Next(5, 40));
            var cp = new ClientPackage
            {
                Id = Guid.NewGuid(), BusinessId = bid, ClientId = clients[i * 3 % clients.Count].Id, PackageId = p.Id,
                SessionsTotal = p.Sessions, SessionsLeft = p.Sessions, PricePaid = p.Price,
                ExpiresAt = soldAt.AddDays(p.ValidityDays), CreatedAt = soldAt
            };
            db.ClientPackages.Add(cp);
            if (p.Price > 0)
                db.Payments.Add(new Payment
                {
                    BusinessId = bid, ClientPackageId = cp.Id, Provider = PaymentProviderType.Cash, Method = PaymentMethod.Cash,
                    Amount = p.Price, Currency = business.Currency, Status = PaymentStatus.Succeeded, PaidAt = soldAt, CreatedAt = soldAt,
                    PaymentRaw = """[{"source":"demo_seed"}]"""
                });
        }

        // Reviews on about 60% of completed bookings; one low rating hidden by the owner.
        var completed = await db.Bookings.IgnoreQueryFilters()
            .Where(b => b.BusinessId == bid && b.Status == BookingStatus.Completed && b.EndAt <= now)
            .OrderBy(b => b.StartAt).Select(b => new { b.Id, b.StartAt, b.EndAt, b.Client.Email, Service = b.Service.Name }).ToListAsync(ct);
        var reviews = new List<Review>();
        var count = 0;
        using var deck = ReviewDeck(rng).GetEnumerator();
        foreach (var b in completed)
        {
            if (rng.NextDouble() > 0.6)
            {
                // Recent ones without a review: the request already went out (so the first dispatch doesn't send a burst).
                var sentAt = b.EndAt.AddHours(2);
                if (!string.IsNullOrEmpty(b.Email) && b.EndAt >= now.AddDays(-4) && sentAt <= now)
                    db.Reminders.Add(new Reminder
                    {
                        BusinessId = bid, BookingId = b.Id, Kind = ReminderKind.ReviewRequest, Channel = ReminderChannel.Email,
                        Recipient = b.Email!, BookingStartAt = b.StartAt, SendAt = sentAt, SentAt = sentAt, Attempts = 1,
                        Status = ReminderStatus.Sent, Subject = $"How was your {b.Service}?", DedupeKey = NotificationKeys.ReviewRequest(b.Id),
                        CreatedAt = sentAt
                    });
                continue;
            }
            deck.MoveNext();
            var (rating, comment) = deck.Current;
            reviews.Add(new Review
            {
                BusinessId = bid, BookingId = b.Id, Rating = (byte)rating, Comment = comment,
                CreatedAt = Min(b.EndAt.AddHours(2 + rng.Next(0, 30)), now)
            });
            count++;
        }

        // The owner has hidden the harshest one.
        if (reviews.OrderBy(r => r.Rating).FirstOrDefault() is { } lowest) lowest.IsPublished = false;
        db.Reviews.AddRange(reviews);

        await db.SaveChangesAsync(ct);
        logger.LogInformation("Seeded Pro plan, {Packages} packages and {Reviews} reviews for {Slug}", packages.Count, count, slug);
    }
}
