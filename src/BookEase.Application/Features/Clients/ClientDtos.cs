using System.Text.Json;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Bookings;
using MediatR;

namespace BookEase.Application.Features.Clients;

/// <summary>Visits = completed bookings. TotalSpent = value of completed bookings (Phase 4 switches this to payments).</summary>
public sealed record ClientListItemDto(
    Guid Id, string Name, string Phone, string? Email, IReadOnlyList<string> Tags,
    int Visits, DateTimeOffset? LastVisit, DateTimeOffset? NextVisit, decimal TotalSpent, DateTimeOffset CreatedAt);

public sealed record ClientStatsDto(int Visits, int Upcoming, int NoShows, int Cancellations, decimal TotalSpent,
    DateTimeOffset? FirstVisit, DateTimeOffset? LastVisit, DateTimeOffset? NextVisit);

public sealed record ClientProfileDto(
    Guid Id, string Name, string Phone, string? Email, string? Notes, IReadOnlyList<string> Tags,
    Dictionary<string, JsonElement> CustomFields, DateTimeOffset CreatedAt, ClientStatsDto Stats,
    IReadOnlyList<BookingListItemDto> History);

public enum ClientSort : byte { Name = 1, LastVisitDesc = 2, TotalSpentDesc = 3, CreatedDesc = 4 }

/// <summary>LastVisitFrom/To filter on the last completed visit; NeverVisited = no completed visit yet (ignores the range).</summary>
public sealed record ListClientsQuery(
    string? Search, string? Tag, DateTimeOffset? LastVisitFrom, DateTimeOffset? LastVisitTo, bool NeverVisited = false,
    ClientSort Sort = ClientSort.Name, int Page = 1, int PageSize = 25) : IRequest<PagedResult<ClientListItemDto>>;

public sealed record ListClientTagsQuery : IRequest<IReadOnlyList<string>>;

public sealed record GetClientQuery(Guid Id) : IRequest<ClientProfileDto>;

public sealed record ClientUpsertRequest(
    string Name, string Phone, string? Email, string? Notes, IReadOnlyList<string>? Tags, Dictionary<string, JsonElement>? CustomFields);

public sealed record CreateClientCommand(ClientUpsertRequest Body) : IRequest<ClientProfileDto>;
public sealed record UpdateClientCommand(Guid Id, ClientUpsertRequest Body) : IRequest<ClientProfileDto>;
public sealed record DeleteClientCommand(Guid Id) : IRequest;

public sealed record CsvFile(string FileName, byte[] Content);
public sealed record ExportClientsQuery(string? Search, string? Tag, DateTimeOffset? LastVisitFrom, DateTimeOffset? LastVisitTo, bool NeverVisited = false) : IRequest<CsvFile>;
