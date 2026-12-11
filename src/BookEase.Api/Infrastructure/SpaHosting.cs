using Microsoft.Extensions.FileProviders;
using Microsoft.Net.Http.Headers;

namespace BookEase.Api.Infrastructure;

/// <summary>
/// Optional: serve the built Angular app from the API itself (SpaHost:RootPath = folder with index.html).
/// Used by the single-machine Windows setup (deploy/windows), where one process on one port sits behind a
/// Cloudflare tunnel. The Docker setups leave it unset and use nginx instead.
/// </summary>
public static class SpaHosting
{
    private static PhysicalFileProvider? Files(WebApplication app) =>
        app.Configuration["SpaHost:RootPath"] is { Length: > 0 } root && File.Exists(Path.Combine(root, "index.html"))
            ? new PhysicalFileProvider(Path.GetFullPath(root))
            : null;

    /// <summary>Static files, early in the pipeline. Hashed build files are cached for a year.</summary>
    public static void UseStaticSite(WebApplication app)
    {
        if (Files(app) is not { } files) return;
        app.Use(async (ctx, next) =>
        {
            if (!ctx.Request.Path.StartsWithSegments("/api"))
            {
                var h = ctx.Response.Headers;
                h[HeaderNames.XContentTypeOptions] = "nosniff";
                h[HeaderNames.XFrameOptions] = "SAMEORIGIN";
                h["Referrer-Policy"] = "strict-origin-when-cross-origin";
                h["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
            }
            await next();
        });
        app.UseStaticFiles(new StaticFileOptions
        {
            FileProvider = files,
            OnPrepareResponse = c => c.Context.Response.Headers[HeaderNames.CacheControl] =
                c.File.Name == "index.html" ? "no-cache" : "public, max-age=31536000, immutable"
        });
    }

    /// <summary>Any other non-API path is an Angular route: answer with index.html. Unknown /api paths stay 404.</summary>
    public static void Map(WebApplication app)
    {
        if (Files(app) is not { } files) return;
        var index = files.GetFileInfo("index.html");
        app.MapFallback(async ctx =>
        {
            if (ctx.Request.Path.StartsWithSegments("/api") || !HttpMethods.IsGet(ctx.Request.Method) && !HttpMethods.IsHead(ctx.Request.Method))
            {
                ctx.Response.StatusCode = StatusCodes.Status404NotFound;
                return;
            }
            ctx.Response.ContentType = "text/html; charset=utf-8";
            ctx.Response.Headers[HeaderNames.CacheControl] = "no-cache";
            await ctx.Response.SendFileAsync(index);
        });
    }
}
