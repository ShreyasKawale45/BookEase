namespace BookEase.IntegrationTests;

// Minimal client-side shapes of the API contract.
public sealed record BusinessSummary(Guid Id, string Name, string Slug, string Trade);
public sealed record Me(Guid Id, string FullName, string Email, List<string> Roles, BusinessSummary? Business);
public sealed record Auth(string AccessToken, DateTimeOffset ExpiresAt, Me User);
public sealed record Hours(int Weekday, string Start, string End);
public sealed record ServiceRow(Guid Id, string Name, string? Category, int DurationMin, decimal Price, string DepositType, decimal DepositValue, bool Active, int SortOrder, List<Guid> StaffIds);
public sealed record StaffRow(Guid Id, string Name, string Color, bool Active, List<Guid> ServiceIds, List<Hours> Hours);

public sealed record PublicService(Guid Id, string Name, int DurationMin, decimal Price, List<Guid> StaffIds);
public sealed record PublicStaff(Guid Id, string Name);
public sealed record PublicBusiness(string Slug, string Name, string Trade, string TimeZoneId, List<Hours> OpeningHours, List<PublicService> Services, List<PublicStaff> Staff);
public sealed record Slot(string Time, DateTimeOffset StartAt, List<Guid> StaffIds);
public sealed record Availability(string Date, List<Slot> Slots);
public sealed record PublicBooking(string Ref, string Status, DateTimeOffset StartAt, DateTimeOffset EndAt, Guid ServiceId, string ServiceName,
    Guid StaffId, string StaffName, string ClientName, decimal TotalAmount, bool CanCancel, bool CanReschedule);
