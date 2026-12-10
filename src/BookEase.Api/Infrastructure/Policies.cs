namespace BookEase.Api.Infrastructure;

public static class Policies
{
    /// <summary>Authenticated user whose token carries a business_id (finished onboarding).</summary>
    public const string BusinessMember = "BusinessMember";
    /// <summary>BusinessMember with the Owner role: required for changes to services, staff and settings.</summary>
    public const string Owner = "Owner";
    /// <summary>Platform operator (SuperAdmin role): the /api/admin area.</summary>
    public const string SuperAdmin = "SuperAdmin";
}

public static class RateLimits
{
    public const string Auth = "auth";
    public const string Public = "public";
    /// <summary>Stricter limit for creating/changing bookings (spam protection).</summary>
    public const string Booking = "booking";
}
