using Hangfire;
using BookEase.Infrastructure.Payments;
using BookEase.Infrastructure.Email;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using BookEase.Api.Infrastructure;
using BookEase.Application;
using BookEase.Application.Common.Interfaces;
using BookEase.Infrastructure;
using BookEase.Infrastructure.Identity;
using BookEase.Infrastructure.Persistence;
using BookEase.Infrastructure.Persistence.Seed;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Hosting.WindowsServices;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using Serilog;

// As a Windows service (deploy/windows) the working folder is System32: use the app's own folder instead.
var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    ContentRootPath = WindowsServiceHelpers.IsWindowsService() ? AppContext.BaseDirectory : default
});
builder.Host.UseWindowsService(o => o.ServiceName = "BookEase");

builder.Host.UseSerilog((ctx, services, log) => log
    .ReadFrom.Configuration(ctx.Configuration)
    .ReadFrom.Services(services)
    .Enrich.FromLogContext());

// ---------- Layers ----------
builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<HttpCurrentUser>();
builder.Services.AddScoped<ICurrentUser>(sp => sp.GetRequiredService<HttpCurrentUser>());
builder.Services.AddScoped<ITenantProvider>(sp => sp.GetRequiredService<HttpCurrentUser>());
builder.Services.AddScoped<ITenantScope>(sp => sp.GetRequiredService<HttpCurrentUser>());

// ---------- MVC, JSON, ProblemDetails ----------
builder.Services.AddControllers()
    .AddJsonOptions(o =>
    {
        o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false));
        o.JsonSerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.Never;
    });
builder.Services.AddProblemDetails(o => o.CustomizeProblemDetails = ctx =>
    ctx.ProblemDetails.Extensions["traceId"] = ctx.HttpContext.TraceIdentifier);
builder.Services.AddExceptionHandler<ProblemDetailsExceptionHandler>();
builder.Services.AddHealthChecks().AddCheck<DatabaseHealthCheck>("database");

// ---------- Auth ----------
var jwt = builder.Configuration.GetSection(JwtOptions.Section).Get<JwtOptions>() ?? new JwtOptions();
if (string.IsNullOrWhiteSpace(jwt.SigningKey) || jwt.SigningKey.Length < 32)
    throw new InvalidOperationException(
        "Jwt:SigningKey is missing or shorter than 32 characters. Set it with `dotnet user-secrets set \"Jwt:SigningKey\" \"<random 64 chars>\"` " +
        "(src/BookEase.Api) or the Jwt__SigningKey environment variable. See README.");

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o =>
    {
        o.MapInboundClaims = false;
        o.TokenValidationParameters = new TokenValidationParameters
        {
            ValidIssuer = jwt.Issuer,
            ValidAudience = jwt.Audience,
            IssuerSigningKey = TokenService.SigningKey(jwt),
            ValidateIssuerSigningKey = true,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30),
            NameClaimType = AppClaims.Name,
            RoleClaimType = AppClaims.Role
        };
        // A token that names a business stops working as soon as the platform suspends that business.
        o.Events = new JwtBearerEvents
        {
            OnTokenValidated = async ctx =>
            {
                var claim = ctx.Principal?.FindFirst(AppClaims.BusinessId)?.Value;
                if (Guid.TryParse(claim, out var businessId)
                    && !await ctx.HttpContext.RequestServices.GetRequiredService<IBusinessStatus>().IsActiveAsync(businessId, ctx.HttpContext.RequestAborted))
                    ctx.Fail("business_suspended");
            }
        };
    });

builder.Services.AddAuthorizationBuilder()
    .AddPolicy(Policies.BusinessMember, p => p.RequireAuthenticatedUser().RequireClaim(AppClaims.BusinessId))
    .AddPolicy(Policies.Owner, p => p.RequireAuthenticatedUser().RequireClaim(AppClaims.BusinessId)
        .RequireRole(BookEase.Domain.Enums.Roles.Owner))
    .AddPolicy(Policies.SuperAdmin, p => p.RequireAuthenticatedUser().RequireRole(BookEase.Domain.Enums.Roles.SuperAdmin));

// ---------- CORS (locked to the Angular origin) ----------
var origins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod().AllowCredentials()));

// ---------- Rate limiting ----------
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.OnRejected = async (ctx, ct) =>
    {
        ctx.HttpContext.Response.ContentType = "application/problem+json";
        await ctx.HttpContext.Response.WriteAsJsonAsync(new ProblemDetails
        {
            Status = 429, Title = "Too many requests", Detail = "Please wait a minute and try again."
        }, ct);
    };
    o.AddPolicy(RateLimits.Auth, http => FixedWindow(http, builder.Configuration.GetValue("RateLimiting:AuthPermitPerMinute", 10)));
    o.AddPolicy(RateLimits.Public, http => FixedWindow(http, builder.Configuration.GetValue("RateLimiting:PublicPermitPerMinute", 60)));
    o.AddPolicy(RateLimits.Booking, http => FixedWindow(http, builder.Configuration.GetValue("RateLimiting:BookingPermitPerMinute", 10)));
});

// ---------- Reverse proxy ----------
// Behind nginx / a load balancer the client IP and scheme arrive in X-Forwarded-* headers. Only trust them
// when the API is reachable through the proxy alone; ForwardLimit = number of proxies you run (rightmost hops),
// so a client can't fake its IP for rate limiting.
var forwarded = builder.Configuration.GetValue("ForwardedHeaders:Enabled", false);
if (forwarded)
{
    builder.Services.Configure<ForwardedHeadersOptions>(o =>
    {
        o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
        o.ForwardLimit = builder.Configuration.GetValue("ForwardedHeaders:ForwardLimit", 1);
        // Behind a Cloudflare tunnel use "CF-Connecting-IP": Cloudflare sets it to the visitor's IP.
        if (builder.Configuration["ForwardedHeaders:ForHeaderName"] is { Length: > 0 } forHeader) o.ForwardedForHeaderName = forHeader;
        o.KnownNetworks.Clear();
        o.KnownProxies.Clear();
    });
}

// ---------- Swagger ----------
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(o =>
{
    o.SwaggerDoc("v1", new OpenApiInfo { Title = "BookEase API", Version = "v1" });
    o.SupportNonNullableReferenceTypes();
    // Lets nullable object properties be marked nullable (a bare $ref cannot carry "nullable").
    o.UseAllOfToExtendReferenceSchemas();
    o.NonNullableReferenceTypesAsRequired();
    o.SchemaFilter<AllPropertiesRequiredSchemaFilter>();
    o.CustomSchemaIds(SchemaId);
    var xml = Path.Combine(AppContext.BaseDirectory, "BookEase.Api.xml");
    if (File.Exists(xml)) o.IncludeXmlComments(xml);
    var scheme = new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http, Scheme = "bearer", BearerFormat = "JWT", In = ParameterLocation.Header,
        Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
    };
    o.AddSecurityDefinition("Bearer", scheme);
    o.AddSecurityRequirement(new OpenApiSecurityRequirement { [scheme] = [] });
});

var app = builder.Build();

if (forwarded) app.UseForwardedHeaders();
app.UseExceptionHandler();
SpaHosting.UseStaticSite(app);
app.UseStatusCodePages();
app.UseSerilogRequestLogging();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(o => o.DocumentTitle = "BookEase API");
}

app.UseCors();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapHealthChecks("/health");
SpaHosting.Map(app);

await InitializeDatabaseAsync(app);

if (app.Configuration.GetValue("Hangfire:Enabled", true))
{
    // Slot-hold release: cancels unpaid online bookings once their payment hold runs out.
    app.Services.GetRequiredService<IRecurringJobManager>()
        .AddOrUpdate<HoldReleaseJob>("release-expired-holds", j => j.RunAsync(), Cron.Minutely());
    app.Services.GetRequiredService<IRecurringJobManager>()
        .AddOrUpdate<NotificationJob>("dispatch-notifications", j => j.RunAsync(), Cron.Minutely());
    app.Services.GetRequiredService<IRecurringJobManager>()
        .AddOrUpdate<SubscriptionExpiryJob>("expire-subscriptions", j => j.RunAsync(), Cron.Daily(1));
    if (app.Environment.IsDevelopment()) app.UseHangfireDashboard("/hangfire"); // local requests only
}

app.Run();

static RateLimitPartition<string> FixedWindow(HttpContext http, int permits) =>
    RateLimitPartition.GetFixedWindowLimiter(http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = permits, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 });

static async Task InitializeDatabaseAsync(WebApplication app)
{
    if (!app.Configuration.GetValue("Database:MigrateOnStartup", false)) return;
    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await db.Database.MigrateAsync();
    await scope.ServiceProvider.GetRequiredService<DemoSeeder>().SeedAsync();
}

// Short schema names: "ServiceDto", nested "Controller_Request", generics "PagedResultOfClientListItemDto".
static string SchemaId(Type t) => t.IsGenericType
    ? t.Name[..t.Name.IndexOf('`')] + "Of" + string.Concat(t.GetGenericArguments().Select(SchemaId))
    : t.FullName!.Split('.').Last().Replace('+', '_');

/// <summary>Exposed for WebApplicationFactory in integration tests.</summary>
public partial class Program;
