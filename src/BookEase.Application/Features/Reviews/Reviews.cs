using BookEase.Application.Common;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Bookings;
using BookEase.Application.Features.Payments;
using BookEase.Application.Features.Public;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Features.Reviews;

// ---------- DTOs ----------
/// <summary>A published review as the public sees it: first name and last initial only.</summary>
public sealed record PublicReviewDto(Guid Id, int Rating, string? Comment, string ClientName, string ServiceName, DateTimeOffset CreatedAt);

/// <summary>Average is 0 when there are no reviews. Breakdown[i] = number of (i+1)-star reviews.</summary>
public sealed record ReviewSummaryDto(decimal Average, int Count, IReadOnlyList<int> Breakdown, IReadOnlyList<PublicReviewDto> Recent);

public sealed record ReviewItemDto(
    Guid Id, Guid BookingId, string BookingRef, int Rating, string? Comment, bool IsPublished, Guid ClientId, string ClientName,
    string ServiceName, string StaffName, DateTimeOffset BookingStartAt, DateTimeOffset CreatedAt);

public sealed record SubmitReviewRequest(string Phone, int Rating, string? Comment);
public sealed record SetReviewPublishedRequest(bool IsPublished);

public sealed record GetPublicReviewsQuery(string Slug, int Page = 1, int PageSize = 10) : IRequest<PagedResult<PublicReviewDto>>;
public sealed record SubmitReviewCommand(string Ref, SubmitReviewRequest Body) : IRequest<PublicBookingDto>;
/// <summary>Rating filter: exact star count. Published: null = all.</summary>
public sealed record ListReviewsQuery(int? Rating, bool? Published, int Page = 1, int PageSize = 20) : IRequest<ReviewListDto>;
public sealed record ReviewListDto(ReviewSummaryDto Summary, PagedResult<ReviewItemDto> Page);
public sealed record SetReviewPublishedCommand(Guid Id, SetReviewPublishedRequest Body) : IRequest<ReviewItemDto>;

// ---------- Shared ----------
public static class ReviewQueries
{
    /// <summary>"Priya Sharma" → "Priya S."</summary>
    public static string PublicName(string name)
    {
        var parts = (name ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return parts.Length switch
        {
            0 => "Client",
            1 => parts[0],
            _ => $"{parts[0]} {char.ToUpperInvariant(parts[^1][0])}."
        };
    }

    public static IQueryable<Review> Published(IAppDbContext db) => db.Reviews.AsNoTracking().Where(r => r.IsPublished);

    public static async Task<List<PublicReviewDto>> PublicPageAsync(IQueryable<Review> q, int skip, int take, CancellationToken ct)
    {
        var rows = await q.OrderByDescending(r => r.CreatedAt).Skip(skip).Take(take)
            .Select(r => new { r.Id, r.Rating, r.Comment, r.Booking.Client.Name, Service = r.Booking.Service.Name, r.CreatedAt })
            .ToListAsync(ct);
        return rows.Select(r => new PublicReviewDto(r.Id, r.Rating, r.Comment, PublicName(r.Name), r.Service, r.CreatedAt)).ToList();
    }

    /// <summary>Summary over published reviews (current tenant scope).</summary>
    public static async Task<ReviewSummaryDto> SummaryAsync(IAppDbContext db, int recent, CancellationToken ct, bool publishedOnly = true)
    {
        var q = publishedOnly ? Published(db) : db.Reviews.AsNoTracking();
        var counts = await q.GroupBy(r => r.Rating).Select(g => new { Rating = g.Key, Count = g.Count() }).ToListAsync(ct);
        var breakdown = Enumerable.Range(1, 5).Select(i => counts.FirstOrDefault(c => c.Rating == i)?.Count ?? 0).ToList();
        var total = breakdown.Sum();
        var average = total == 0 ? 0 : Math.Round((decimal)Enumerable.Range(1, 5).Sum(i => i * breakdown[i - 1]) / total, 1);
        var list = recent > 0 ? await PublicPageAsync(Published(db).Where(r => r.Comment != null && r.Comment != ""), 0, recent, ct) : [];
        return new ReviewSummaryDto(average, total, breakdown, list);
    }

    public static IQueryable<ReviewItemDto> Items(IQueryable<Review> q) => q.Select(r => new ReviewItemDto(
        r.Id, r.BookingId, r.Booking.Ref, r.Rating, r.Comment, r.IsPublished, r.Booking.ClientId, r.Booking.Client.Name,
        r.Booking.Service.Name, r.Booking.Staff.Name, r.Booking.StartAt, r.CreatedAt));
}

// ---------- Public ----------
public sealed class GetPublicReviewsValidator : AbstractValidator<GetPublicReviewsQuery>
{
    public GetPublicReviewsValidator()
    {
        RuleFor(x => x.Page).InclusiveBetween(1, 1000);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 50);
    }
}

public sealed class GetPublicReviewsHandler(IAppDbContext db, PublicTenant tenant) : IRequestHandler<GetPublicReviewsQuery, PagedResult<PublicReviewDto>>
{
    public async Task<PagedResult<PublicReviewDto>> Handle(GetPublicReviewsQuery q, CancellationToken ct)
    {
        await tenant.BySlugAsync(q.Slug, ct);
        var all = ReviewQueries.Published(db);
        var total = await all.CountAsync(ct);
        var items = await ReviewQueries.PublicPageAsync(all, (q.Page - 1) * q.PageSize, q.PageSize, ct);
        return new PagedResult<PublicReviewDto>(items, total, q.Page, q.PageSize);
    }
}

public sealed class SubmitReviewValidator : AbstractValidator<SubmitReviewCommand>
{
    public SubmitReviewValidator()
    {
        RuleFor(x => x.Body.Phone).NotEmpty().OverridePropertyName("Phone");
        RuleFor(x => x.Body.Rating).InclusiveBetween(1, 5).WithMessage("Choose 1 to 5 stars.").OverridePropertyName("Rating");
        RuleFor(x => x.Body.Comment).MaximumLength(1000).OverridePropertyName("Comment");
    }
}

public sealed class SubmitReviewHandler(IAppDbContext db, PublicTenant tenant, PublicBookingView view, TimeProvider clock)
    : IRequestHandler<SubmitReviewCommand, PublicBookingDto>
{
    public async Task<PublicBookingDto> Handle(SubmitReviewCommand c, CancellationToken ct)
    {
        var (business, booking) = await tenant.ByRefAsync(c.Ref, ct);
        await OwnershipCheck.EnsureAsync(db, booking, c.Body.Phone, ct);
        if (booking.Status != BookingStatus.Completed)
            throw new ConflictException("You can review a booking once it's been completed.", "not_completed");
        if (await db.Reviews.AnyAsync(r => r.BookingId == booking.Id, ct))
            throw new ConflictException("You've already reviewed this booking. Thank you!", "already_reviewed");

        var now = clock.GetUtcNow();
        db.Reviews.Add(new Review
        {
            Id = Guid.NewGuid(), BookingId = booking.Id, Rating = (byte)c.Body.Rating, Comment = c.Body.Comment.NullIfBlank(), IsPublished = true
        });
        PublicMapping.Audit(db, booking, "review_submitted", new { rating = c.Body.Rating }, now);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Two submits at once: the unique index on BookingId lets only one through.
            throw new ConflictException("You've already reviewed this booking. Thank you!", "already_reviewed");
        }
        return await view.BuildAsync(business, booking.Id, ct);
    }
}

// ---------- Dashboard ----------
public sealed class ListReviewsValidator : AbstractValidator<ListReviewsQuery>
{
    public ListReviewsValidator()
    {
        RuleFor(x => x.Rating).InclusiveBetween(1, 5).When(x => x.Rating is not null);
        RuleFor(x => x.Page).GreaterThanOrEqualTo(1);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 100);
    }
}

public sealed class ListReviewsHandler(IAppDbContext db) : IRequestHandler<ListReviewsQuery, ReviewListDto>
{
    public async Task<ReviewListDto> Handle(ListReviewsQuery q, CancellationToken ct)
    {
        var reviews = db.Reviews.AsNoTracking().AsQueryable();
        if (q.Rating is { } rating) reviews = reviews.Where(r => r.Rating == rating);
        if (q.Published is { } published) reviews = reviews.Where(r => r.IsPublished == published);
        var total = await reviews.CountAsync(ct);
        var items = await ReviewQueries.Items(reviews.OrderByDescending(r => r.CreatedAt).Skip((q.Page - 1) * q.PageSize).Take(q.PageSize)).ToListAsync(ct);
        var summary = await ReviewQueries.SummaryAsync(db, 0, ct);
        return new ReviewListDto(summary, new PagedResult<ReviewItemDto>(items, total, q.Page, q.PageSize));
    }
}

public sealed class SetReviewPublishedHandler(IAppDbContext db, CurrentBusiness current, TimeProvider clock)
    : IRequestHandler<SetReviewPublishedCommand, ReviewItemDto>
{
    public async Task<ReviewItemDto> Handle(SetReviewPublishedCommand c, CancellationToken ct)
    {
        var review = await db.Reviews.FirstOrDefaultAsync(r => r.Id == c.Id, ct) ?? throw new NotFoundException("Review", c.Id);
        if (review.IsPublished != c.Body.IsPublished)
        {
            review.IsPublished = c.Body.IsPublished;
            db.AuditLogs.Add(new AuditLog
            {
                BusinessId = review.BusinessId, UserId = current.UserId, EntityType = nameof(Review), EntityId = review.Id.ToString(),
                Action = c.Body.IsPublished ? "review_published" : "review_hidden", Data = "{}", CreatedAt = clock.GetUtcNow()
            });
            await db.SaveChangesAsync(ct);
        }
        return await ReviewQueries.Items(db.Reviews.AsNoTracking().Where(r => r.Id == c.Id)).FirstAsync(ct);
    }
}
