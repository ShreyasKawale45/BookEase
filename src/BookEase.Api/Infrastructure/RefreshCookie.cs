namespace BookEase.Api.Infrastructure;

/// <summary>Refresh token lives only in an HttpOnly, SameSite=Strict cookie scoped to /api/auth.</summary>
public static class RefreshCookie
{
    public const string Name = "be_refresh";
    private const string Path = "/api/auth";

    public static void Write(HttpResponse response, IConfiguration config, string token, DateTimeOffset expires) =>
        response.Cookies.Append(Name, token, Options(config, expires));

    public static void Clear(HttpResponse response, IConfiguration config) =>
        response.Cookies.Delete(Name, Options(config, null));

    public static string? Read(HttpRequest request) => request.Cookies[Name];

    private static CookieOptions Options(IConfiguration config, DateTimeOffset? expires) => new()
    {
        HttpOnly = true,
        Secure = config.GetValue("Auth:RefreshCookieSecure", true),
        SameSite = SameSiteMode.Strict,
        Path = Path,
        Expires = expires,
        IsEssential = true
    };
}
