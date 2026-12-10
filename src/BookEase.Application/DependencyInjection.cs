using BookEase.Application.Common.Behaviors;
using FluentValidation;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace BookEase.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        var assembly = typeof(DependencyInjection).Assembly;
        services.AddMediatR(cfg =>
        {
            cfg.RegisterServicesFromAssembly(assembly);
            cfg.AddOpenBehavior(typeof(ValidationBehavior<,>));
        });
        services.AddValidatorsFromAssembly(assembly, includeInternalTypes: true);
        services.AddScoped<Features.Auth.AuthResponseFactory>();
        services.AddScoped<Features.Availability.AvailabilityService>();
        services.AddScoped<Features.Public.PublicTenant>();
        services.AddScoped<Features.Bookings.CurrentBusiness>();
        services.AddScoped<Features.Payments.PaymentPolicy>();
        services.AddScoped<Features.Payments.PaymentLedger>();
        services.AddScoped<Features.Payments.PaymentStarter>();
        services.AddScoped<Features.Payments.PublicBookingView>();
        services.AddScoped<Features.Notifications.NotificationService>();
        services.AddScoped<Features.Packages.PackageLedger>();
        services.AddScoped<Features.Billing.PlanGate>();
        services.AddScoped<Features.Billing.BillingService>();
        services.TryAddSingleton(TimeProvider.System);
        return services;
    }
}
