using BookEase.Application.Features.Billing;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Features.Payments;
using BookEase.Infrastructure.Payments;
using Hangfire;
using BookEase.Application.Features.Notifications;
using BookEase.Application.Features.Public;
using Microsoft.Extensions.Options;
using BookEase.Infrastructure.Email;
using Hangfire.SqlServer;
using Microsoft.AspNetCore.DataProtection;
using BookEase.Infrastructure.Identity;
using BookEase.Infrastructure.Persistence;
using BookEase.Infrastructure.Persistence.Interceptors;
using BookEase.Infrastructure.Persistence.Seed;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace BookEase.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration config)
    {
        services.TryAddSingleton(TimeProvider.System);
        services.AddMemoryCache();
        services.AddSingleton<IBusinessStatus, BusinessStatus>();

        services.AddOptions<JwtOptions>().Bind(config.GetSection(JwtOptions.Section)).ValidateDataAnnotations().ValidateOnStart();
        services.AddOptions<SeedOptions>().Bind(config.GetSection(SeedOptions.Section));

        var connectionString = config.GetConnectionString("Default")
            ?? throw new InvalidOperationException("ConnectionStrings:Default is not configured.");

        services.AddScoped<TenantSaveChangesInterceptor>();
        services.AddDbContext<AppDbContext>((sp, options) =>
        {
            options.UseSqlServer(connectionString, sql => sql.MigrationsAssembly(typeof(AppDbContext).Assembly.FullName));
            options.AddInterceptors(sp.GetRequiredService<TenantSaveChangesInterceptor>());
        });
        services.AddScoped<IAppDbContext>(sp => sp.GetRequiredService<AppDbContext>());

        services.AddIdentityCore<AppUser>(o =>
            {
                o.User.RequireUniqueEmail = true;
                o.Password.RequiredLength = 8;
                o.Password.RequireDigit = true;
                o.Password.RequireUppercase = true;
                o.Password.RequireLowercase = true;
                o.Password.RequireNonAlphanumeric = false;
                o.Lockout.MaxFailedAccessAttempts = 5;
                o.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(10);
            })
            .AddRoles<IdentityRole<Guid>>()
            .AddEntityFrameworkStores<AppDbContext>()
            .AddSignInManager()
            .AddDefaultTokenProviders();

        services.AddScoped<IIdentityService, IdentityService>();
        services.AddScoped<ITokenService, TokenService>();
        services.AddScoped<IRefreshTokenService, RefreshTokenService>();
        services.AddScoped<DemoSeeder>();
        services.AddScoped<IBookingTransaction, BookingTransaction>();

        // Payments: provider adapters, Razorpay REST client, secrets encrypted with Data Protection.
        services.AddOptions<PaymentOptions>().Bind(config.GetSection(PaymentOptions.Section));
        // Demo businesses default to the seeded ones when demo seed data is on.
        services.AddOptions<DemoOptions>().Bind(config.GetSection(DemoOptions.Section))
            .PostConfigure<IOptions<SeedOptions>>((demo, seed) =>
            {
                if (demo.Slugs.Count == 0 && seed.Value.Enabled) demo.Slugs = DemoData.All.Select(b => b.Slug).ToList();
            });
        services.AddOptions<NotificationOptions>().Bind(config.GetSection(NotificationOptions.Section));
        services.AddOptions<EmailOptions>().Bind(config.GetSection(EmailOptions.Section));
        if (config.GetSection(EmailOptions.Section).Get<EmailOptions>()?.UsesSmtp == true)
            services.AddScoped<IEmailSender, SmtpEmailSender>();
        else
            services.AddScoped<IEmailSender, PickupDirectoryEmailSender>();
        var dataProtection = services.AddDataProtection().SetApplicationName("BookEase");
        var keysPath = config["DataProtection:KeysPath"];
        if (!string.IsNullOrWhiteSpace(keysPath)) dataProtection.PersistKeysToFileSystem(new DirectoryInfo(keysPath));
        services.AddSingleton<ISecretProtector, DataProtectionSecretProtector>();
        services.AddHttpClient<IRazorpayGateway, RazorpayGateway>((sp, http) =>
        {
            var baseUrl = config[$"{PaymentOptions.Section}:{nameof(PaymentOptions.RazorpayApiBaseUrl)}"] ?? new PaymentOptions().RazorpayApiBaseUrl;
            http.BaseAddress = new Uri(baseUrl.EndsWith('/') ? baseUrl : baseUrl + "/");
            http.Timeout = TimeSpan.FromSeconds(20);
        });
        // SaaS billing: BookEase Pro via Razorpay Subscriptions on the platform account.
        services.AddOptions<BillingOptions>().Bind(config.GetSection(BillingOptions.Section));
        services.AddHttpClient<IBillingGateway, RazorpayBillingGateway>((sp, http) =>
        {
            var baseUrl = config[$"{PaymentOptions.Section}:{nameof(PaymentOptions.RazorpayApiBaseUrl)}"] ?? new PaymentOptions().RazorpayApiBaseUrl;
            http.BaseAddress = new Uri(baseUrl.EndsWith('/') ? baseUrl : baseUrl + "/");
            http.Timeout = TimeSpan.FromSeconds(20);
        });
        services.AddScoped<SubscriptionExpiryJob>();
        services.AddScoped<IPaymentProvider, CashPaymentProvider>();
        services.AddScoped<IPaymentProvider, UpiManualPaymentProvider>();
        services.AddScoped<IPaymentProvider, RazorpayPaymentProvider>();
        services.AddScoped<IPaymentProvider, StripePaymentProvider>();
        services.AddScoped<IPaymentProviderRegistry, PaymentProviderRegistry>();

        // Background jobs (slot-hold release). Off in tests via Hangfire:Enabled=false.
        services.AddScoped<HoldReleaseJob>();
        if (config.GetValue("Hangfire:Enabled", true))
        {
            services.AddHangfire(h => h
                .SetDataCompatibilityLevel(CompatibilityLevel.Version_180)
                .UseSimpleAssemblyNameTypeSerializer()
                .UseRecommendedSerializerSettings()
                .UseSqlServerStorage(() => new Microsoft.Data.SqlClient.SqlConnection(connectionString),
                    new SqlServerStorageOptions { PrepareSchemaIfNecessary = true, QueuePollInterval = TimeSpan.FromSeconds(15) }));
            services.AddHangfireServer(o => o.WorkerCount = 2);
        }
        return services;
    }
}
