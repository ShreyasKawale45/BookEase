namespace BookEase.IntegrationTests;

// Minimal client-side shapes of the API contract.
public sealed record BusinessSummary(Guid Id, string Name, string Slug, string Trade, string? ThemeOverrides = null);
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

public sealed record BookingItem(Guid Id, string Ref, DateTimeOffset StartAt, DateTimeOffset EndAt, string Status, string Source,
    Guid ServiceId, string ServiceName, Guid StaffId, string StaffName, Guid ClientId, string ClientName, string ClientPhone, decimal TotalAmount,
    decimal PaidAmount = 0);
public sealed record Paged<T>(List<T> Items, int Total, int Page, int PageSize);
public sealed record BookingEvent(string Action, DateTimeOffset At, string? Data);
public sealed record BookingDetail(BookingItem Booking, string? ClientEmail, Dictionary<string, System.Text.Json.JsonElement>? Intake, List<BookingEvent> History);
public sealed record Stat(decimal Value, decimal Previous);
public sealed record Stats(int PeriodDays, Stat Bookings, Stat Revenue, Stat NoShows, Stat NewClients);
public sealed record Today(int Total, int Completed, int Upcoming, int NoShows, int Cancelled, decimal ExpectedRevenue);
public sealed record Summary(string Date, string TimeZoneId, string Currency, Today Today, List<BookingItem> Timeline, List<BookingItem> NextUp, Stats Stats);
public sealed record ClientItem(Guid Id, string Name, string Phone, string? Email, List<string> Tags, int Visits, DateTimeOffset? LastVisit, decimal TotalSpent);
public sealed record ClientStats(int Visits, int Upcoming, int NoShows, int Cancellations, decimal TotalSpent, DateTimeOffset? LastVisit, DateTimeOffset? NextVisit);
public sealed record ClientProfile(Guid Id, string Name, string Phone, string? Email, string? Notes, List<string> Tags,
    Dictionary<string, System.Text.Json.JsonElement> CustomFields, ClientStats Stats, List<BookingItem> History);
