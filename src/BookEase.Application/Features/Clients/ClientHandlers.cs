using System.Globalization;
using System.Text;
using System.Text.Json;
using BookEase.Application.Common;
using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Availability;
using BookEase.Application.Features.Bookings;
using BookEase.Application.Features.Public;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Application.Features.Clients;

/// <summary>Client with aggregates computed in SQL (correlated subqueries).</summary>
internal sealed class ClientRow
{
    public required Client Client { get; init; }
    public int Visits { get; init; }
    public DateTimeOffset? LastVisit { get; init; }
    public DateTimeOffset? NextVisit { get; init; }
    public decimal TotalSpent { get; init; }
}

internal static class ClientQueries
{
    public static IQueryable<ClientRow> Rows(IAppDbContext db, DateTimeOffset now) =>
        db.Clients.AsNoTracking().Select(c => new ClientRow
        {
            Client = c,
            Visits = db.Bookings.Count(b => b.ClientId == c.Id && b.Status == BookingStatus.Completed),
            LastVisit = db.Bookings.Where(b => b.ClientId == c.Id && b.Status == BookingStatus.Completed).Max(b => (DateTimeOffset?)b.StartAt),
            NextVisit = db.Bookings.Where(b => b.ClientId == c.Id && b.StartAt >= now &&
                                               (b.Status == BookingStatus.Confirmed || b.Status == BookingStatus.Pending))
                .Min(b => (DateTimeOffset?)b.StartAt),
            TotalSpent = db.Bookings.Where(b => b.ClientId == c.Id).Sum(b => (decimal?)b.PaidAmount) ?? 0
        });

    public static IQueryable<ClientRow> Filter(IQueryable<ClientRow> rows, string? search, string? tag,
        DateTimeOffset? lastVisitFrom, DateTimeOffset? lastVisitTo, bool neverVisited)
    {
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            // Phone match only for phone-like input ("98200 12345", "+91-98200"): a ref such as BE-E25SPE5E
            // must not match every phone that happens to contain "255".
            var digits = term.Any(char.IsLetter) ? "" : new string(term.Where(char.IsAsciiDigit).ToArray());
            rows = rows.Where(r => r.Client.Name.Contains(term) || (r.Client.Email != null && r.Client.Email.Contains(term)) ||
                                   (digits.Length >= 3 && r.Client.Phone.Contains(digits)));
        }
        if (!string.IsNullOrWhiteSpace(tag))
        {
            // Tags is a JSON array; match the quoted element. Escape LIKE wildcards in the tag itself.
            var pattern = "%" + JsonSerializer.Serialize(tag.Trim()).Replace("[", "[[]").Replace("%", "[%]").Replace("_", "[_]") + "%";
            rows = rows.Where(r => r.Client.Tags != null && EF.Functions.Like(r.Client.Tags, pattern));
        }
        if (neverVisited) return rows.Where(r => r.LastVisit == null);
        if (lastVisitFrom is not null) rows = rows.Where(r => r.LastVisit >= lastVisitFrom);
        if (lastVisitTo is not null) rows = rows.Where(r => r.LastVisit < lastVisitTo);
        return rows;
    }

    public static IReadOnlyList<string> Tags(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try { return JsonSerializer.Deserialize<List<string>>(json) ?? []; }
        catch (JsonException) { return []; }
    }

    public static ClientListItemDto ToItem(ClientRow r) => new(
        r.Client.Id, r.Client.Name, r.Client.Phone, r.Client.Email, Tags(r.Client.Tags),
        r.Visits, r.LastVisit, r.NextVisit, r.TotalSpent, r.Client.CreatedAt);
}

// ---------- List ----------
public sealed class ListClientsValidator : AbstractValidator<ListClientsQuery>
{
    public ListClientsValidator()
    {
        RuleFor(x => x.Page).GreaterThanOrEqualTo(1);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 200);
        RuleFor(x => x.Search).MaximumLength(100);
    }
}

public sealed class ListClientsHandler(IAppDbContext db, TimeProvider clock) : IRequestHandler<ListClientsQuery, PagedResult<ClientListItemDto>>
{
    public async Task<PagedResult<ClientListItemDto>> Handle(ListClientsQuery q, CancellationToken ct)
    {
        var rows = ClientQueries.Filter(ClientQueries.Rows(db, clock.GetUtcNow()), q.Search, q.Tag, q.LastVisitFrom, q.LastVisitTo, q.NeverVisited);
        var total = await rows.CountAsync(ct);
        rows = q.Sort switch
        {
            ClientSort.LastVisitDesc => rows.OrderByDescending(r => r.LastVisit).ThenBy(r => r.Client.Name),
            ClientSort.TotalSpentDesc => rows.OrderByDescending(r => r.TotalSpent).ThenBy(r => r.Client.Name),
            ClientSort.CreatedDesc => rows.OrderByDescending(r => r.Client.CreatedAt).ThenBy(r => r.Client.Name),
            _ => rows.OrderBy(r => r.Client.Name).ThenBy(r => r.Client.Id)
        };
        var page = await rows.Skip((q.Page - 1) * q.PageSize).Take(q.PageSize).ToListAsync(ct);
        return new PagedResult<ClientListItemDto>(page.Select(ClientQueries.ToItem).ToList(), total, q.Page, q.PageSize);
    }
}

public sealed class ListClientTagsHandler(IAppDbContext db) : IRequestHandler<ListClientTagsQuery, IReadOnlyList<string>>
{
    public async Task<IReadOnlyList<string>> Handle(ListClientTagsQuery q, CancellationToken ct)
    {
        var raw = await db.Clients.AsNoTracking().Where(c => c.Tags != null && c.Tags != "[]").Select(c => c.Tags).ToListAsync(ct);
        return raw.SelectMany(ClientQueries.Tags).Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(t => t, StringComparer.OrdinalIgnoreCase).ToList();
    }
}

// ---------- Profile ----------
public sealed class GetClientHandler(IAppDbContext db, TimeProvider clock) : IRequestHandler<GetClientQuery, ClientProfileDto>
{
    public async Task<ClientProfileDto> Handle(GetClientQuery q, CancellationToken ct)
    {
        var c = await db.Clients.AsNoTracking().FirstOrDefaultAsync(x => x.Id == q.Id, ct) ?? throw new NotFoundException("Client", q.Id);
        var history = await db.Bookings.AsNoTracking().Where(b => b.ClientId == c.Id)
            .OrderByDescending(b => b.StartAt).Take(200).Select(BookingProjections.ToListItem).ToListAsync(ct);

        var now = clock.GetUtcNow();
        var completed = history.Where(b => b.Status == BookingStatus.Completed).ToList();
        var upcoming = history.Where(b => b.StartAt >= now && b.Status is BookingStatus.Confirmed or BookingStatus.Pending).ToList();
        var stats = new ClientStatsDto(
            completed.Count, upcoming.Count,
            history.Count(b => b.Status == BookingStatus.NoShow), history.Count(b => b.Status == BookingStatus.Cancelled),
            history.Sum(b => b.PaidAmount),
            completed.Count > 0 ? completed.Min(b => b.StartAt) : null,
            completed.Count > 0 ? completed.Max(b => b.StartAt) : null,
            upcoming.Count > 0 ? upcoming.Min(b => b.StartAt) : null);

        return new ClientProfileDto(c.Id, c.Name, c.Phone, c.Email, c.Notes, ClientQueries.Tags(c.Tags),
            GetBookingHandler.ParseJson(c.CustomFields) ?? [], c.CreatedAt, stats, history);
    }
}

// ---------- Create / update / delete ----------
public sealed class ClientUpsertValidator : AbstractValidator<ClientUpsertRequest>
{
    public ClientUpsertValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Phone).NotEmpty().Phone();
        RuleFor(x => x.Email).EmailAddress().MaximumLength(256).When(x => !string.IsNullOrWhiteSpace(x.Email));
        RuleFor(x => x.Notes).MaximumLength(4000);
        RuleFor(x => x.Tags).Must(t => t!.Count <= 20).WithMessage("At most 20 tags.").When(x => x.Tags is not null);
        RuleForEach(x => x.Tags).NotEmpty().MaximumLength(30);
        RuleFor(x => x.CustomFields).Must(f => CreatePublicBookingValidator.BeValidIntake(f!)).When(x => x.CustomFields is not null)
            .WithMessage("Fields must be short text, numbers or yes/no values (at most 40).");
    }
}

public sealed class CreateClientValidator : AbstractValidator<CreateClientCommand>
{
    public CreateClientValidator() => RuleFor(x => x.Body).SetValidator(new ClientUpsertValidator()).OverridePropertyName("Body");
}

public sealed class UpdateClientValidator : AbstractValidator<UpdateClientCommand>
{
    public UpdateClientValidator() => RuleFor(x => x.Body).SetValidator(new ClientUpsertValidator()).OverridePropertyName("Body");
}

internal static class ClientWrites
{
    public static async Task ApplyAsync(IAppDbContext db, Client client, ClientUpsertRequest r, CancellationToken ct)
    {
        var phone = PhoneNumber.Normalize(r.Phone);
        if (await db.Clients.AnyAsync(x => x.Phone == phone && x.Id != client.Id, ct))
            throw new ConflictException("This phone number is already saved for someone else.", "duplicate_phone");

        client.Name = r.Name.Trim();
        client.Phone = phone;
        client.Email = r.Email.NullIfBlank();
        client.Notes = r.Notes.NullIfBlank();
        var tags = (r.Tags ?? []).Select(t => t.Trim()).Where(t => t.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        client.Tags = JsonSerializer.Serialize(tags);
        var fields = (r.CustomFields ?? [])
            .Where(kv => kv.Value.ValueKind is not JsonValueKind.Null &&
                         !(kv.Value.ValueKind == JsonValueKind.String && string.IsNullOrWhiteSpace(kv.Value.GetString())))
            .ToDictionary(kv => kv.Key, kv => kv.Value);
        client.CustomFields = JsonSerializer.Serialize(fields, BookingSettingsModel.Json);
    }
}

public sealed class CreateClientHandler(IAppDbContext db, ICurrentUser user, TimeProvider clock) : IRequestHandler<CreateClientCommand, ClientProfileDto>
{
    public async Task<ClientProfileDto> Handle(CreateClientCommand c, CancellationToken ct)
    {
        var client = new Client { BusinessId = user.BusinessId ?? throw new ForbiddenException(), Name = "", Phone = "" };
        await ClientWrites.ApplyAsync(db, client, c.Body, ct);
        db.Clients.Add(client);
        await db.SaveChangesAsync(ct);
        return await new GetClientHandler(db, clock).Handle(new GetClientQuery(client.Id), ct);
    }
}

public sealed class UpdateClientHandler(IAppDbContext db, TimeProvider clock) : IRequestHandler<UpdateClientCommand, ClientProfileDto>
{
    public async Task<ClientProfileDto> Handle(UpdateClientCommand c, CancellationToken ct)
    {
        var client = await db.Clients.FirstOrDefaultAsync(x => x.Id == c.Id, ct) ?? throw new NotFoundException("Client", c.Id);
        await ClientWrites.ApplyAsync(db, client, c.Body, ct);
        await db.SaveChangesAsync(ct);
        return await new GetClientHandler(db, clock).Handle(new GetClientQuery(client.Id), ct);
    }
}

public sealed class DeleteClientHandler(IAppDbContext db) : IRequestHandler<DeleteClientCommand>
{
    public async Task Handle(DeleteClientCommand c, CancellationToken ct)
    {
        var client = await db.Clients.FirstOrDefaultAsync(x => x.Id == c.Id, ct) ?? throw new NotFoundException("Client", c.Id);
        if (await db.Bookings.AnyAsync(b => b.ClientId == client.Id, ct))
            throw new ConflictException("This person has bookings, so they can't be deleted. Their history is kept.", "has_bookings");
        db.Clients.Remove(client);
        await db.SaveChangesAsync(ct);
    }
}

// ---------- CSV export ----------
public static class Csv
{
    /// <summary>RFC 4180 field: quoted when it contains a comma, quote or line break; formula-leading chars neutralised for spreadsheets.</summary>
    public static string Field(string? value)
    {
        if (string.IsNullOrEmpty(value)) return "";
        if (value[0] is '=' or '+' or '-' or '@' && !IsNumberLike(value)) value = "'" + value;
        return value.IndexOfAny([',', '"', '\n', '\r']) >= 0 ? "\"" + value.Replace("\"", "\"\"") + "\"" : value;
    }

    private static bool IsNumberLike(string v) => v.Length > 1 && v.Skip(1).All(ch => char.IsAsciiDigit(ch) || ch is ' ' or '.');

    public static string Line(IEnumerable<string?> fields) => string.Join(',', fields.Select(Field));
}

public sealed class ExportClientsHandler(IAppDbContext db, CurrentBusiness current, TimeProvider clock) : IRequestHandler<ExportClientsQuery, CsvFile>
{
    public async Task<CsvFile> Handle(ExportClientsQuery q, CancellationToken ct)
    {
        var business = await current.GetAsync(ct);
        var tz = AvailabilityService.TimeZoneOf(business);
        var now = clock.GetUtcNow();
        var rows = await ClientQueries.Filter(ClientQueries.Rows(db, now), q.Search, q.Tag, q.LastVisitFrom, q.LastVisitTo, q.NeverVisited)
            .OrderBy(r => r.Client.Name).Take(20_000).ToListAsync(ct);

        var fields = rows.Select(r => GetBookingHandler.ParseJson(r.Client.CustomFields) ?? []).ToList();
        var keys = fields.SelectMany(f => f.Keys).Distinct().OrderBy(k => k, StringComparer.Ordinal).ToList();

        string? Date(DateTimeOffset? d) => d is null ? null : AvailabilityService.LocalDate(d.Value, tz).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        static string? Value(JsonElement e) => e.ValueKind switch
        {
            JsonValueKind.String => e.GetString(),
            JsonValueKind.True => "yes",
            JsonValueKind.False => "no",
            JsonValueKind.Null or JsonValueKind.Undefined => null,
            _ => e.GetRawText()
        };

        var sb = new StringBuilder();
        sb.Append(Csv.Line(new[] { "Name", "Phone", "Email", "Tags", "Visits", "Last visit", "Next visit", $"Total spent ({business.Currency})", "Added on", "Notes" }
            .Concat(keys))).Append("\r\n");
        for (var i = 0; i < rows.Count; i++)
        {
            var r = rows[i];
            sb.Append(Csv.Line(new[]
            {
                r.Client.Name, r.Client.Phone, r.Client.Email, string.Join("; ", ClientQueries.Tags(r.Client.Tags)),
                r.Visits.ToString(CultureInfo.InvariantCulture), Date(r.LastVisit), Date(r.NextVisit),
                r.TotalSpent.ToString("0.##", CultureInfo.InvariantCulture), Date(r.Client.CreatedAt), r.Client.Notes
            }.Concat(keys.Select(k => fields[i].TryGetValue(k, out var v) ? Value(v) : null)))).Append("\r\n");
        }

        var bytes = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(sb.ToString())).ToArray();
        var stamp = AvailabilityService.LocalDate(now, tz).ToString("yyyyMMdd", CultureInfo.InvariantCulture);
        return new CsvFile($"clients-{business.Slug}-{stamp}.csv", bytes);
    }
}
