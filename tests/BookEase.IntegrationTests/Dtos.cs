namespace BookEase.IntegrationTests;

// Minimal client-side shapes of the API contract.
public sealed record BusinessSummary(Guid Id, string Name, string Slug, string Trade);
public sealed record Me(Guid Id, string FullName, string Email, List<string> Roles, BusinessSummary? Business);
public sealed record Auth(string AccessToken, DateTimeOffset ExpiresAt, Me User);
public sealed record Hours(int Weekday, string Start, string End);
public sealed record ServiceRow(Guid Id, string Name, string? Category, int DurationMin, decimal Price, string DepositType, decimal DepositValue, bool Active, int SortOrder, List<Guid> StaffIds);
public sealed record StaffRow(Guid Id, string Name, string Color, bool Active, List<Guid> ServiceIds, List<Hours> Hours);
