using BookEase.Application.Common.Interfaces;
using BookEase.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace BookEase.Application.Features.Public;

/// <summary>Businesses shown as live demos on /demo/:trade. Empty unless configured (or demo seed data is on).</summary>
public sealed class DemoOptions
{
    public const string Section = "Demo";
    public List<string> Slugs { get; set; } = [];
}

public sealed record DemoBusinessDto(Trade Trade, string Slug, string Name, string? City);

public sealed record GetDemoBusinessesQuery : IRequest<IReadOnlyList<DemoBusinessDto>>;

public sealed class GetDemoBusinessesHandler(IAppDbContext db, IOptions<DemoOptions> options)
    : IRequestHandler<GetDemoBusinessesQuery, IReadOnlyList<DemoBusinessDto>>
{
    public async Task<IReadOnlyList<DemoBusinessDto>> Handle(GetDemoBusinessesQuery q, CancellationToken ct)
    {
        var slugs = options.Value.Slugs.Select(s => s.Trim().ToLowerInvariant()).Where(s => s.Length > 0).Distinct().ToList();
        if (slugs.Count == 0) return [];
        var found = await db.Businesses
            .Where(b => b.IsActive && slugs.Contains(b.Slug))
            .Select(b => new DemoBusinessDto(b.Trade, b.Slug, b.Name, b.City))
            .ToListAsync(ct);
        // One per trade, in the configured order.
        return found.OrderBy(b => slugs.IndexOf(b.Slug)).DistinctBy(b => b.Trade).ToList();
    }
}
