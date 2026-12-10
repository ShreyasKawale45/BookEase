using BookEase.Api.Infrastructure;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Notifications;
using BookEase.Application.Features.Payments;
using BookEase.Application.Features.Settings;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BookEase.Api.Controllers;

[ApiController]
[Authorize(Policy = Policies.BusinessMember)]
[Route("api/settings")]
[Produces("application/json")]
public sealed class SettingsController(ISender sender) : ControllerBase
{
    [HttpGet("profile")]
    public Task<BusinessProfileDto> GetProfile(CancellationToken ct) => sender.Send(new GetProfileQuery(), ct);

    [HttpPut("profile")]
    [Authorize(Policy = Policies.Owner)]
    public Task<BusinessProfileDto> UpdateProfile(UpdateProfileCommand body, CancellationToken ct) => sender.Send(body, ct);

    [HttpGet("theme")]
    public Task<ThemeSettingsDto> GetTheme(CancellationToken ct) => sender.Send(new GetThemeSettingsQuery(), ct);

    /// <summary>Brand colour, accent and light/dark appearance on top of the trade theme.</summary>
    [HttpPut("theme")]
    [Authorize(Policy = Policies.Owner)]
    public Task<ThemeSettingsDto> UpdateTheme(UpdateThemeSettingsCommand body, CancellationToken ct) => sender.Send(body, ct);

    [HttpGet("hours")]
    public Task<IReadOnlyList<HoursRangeDto>> GetHours(CancellationToken ct) => sender.Send(new GetBusinessHoursQuery(), ct);

    [HttpPut("hours")]
    [Authorize(Policy = Policies.Owner)]
    public Task<IReadOnlyList<HoursRangeDto>> SetHours(SetBusinessHoursCommand body, CancellationToken ct) => sender.Send(body, ct);

    [HttpGet("payments")]
    public Task<PaymentSettingsDto> GetPayments(CancellationToken ct) => sender.Send(new GetPaymentSettingsQuery(), ct);

    /// <summary>Razorpay secrets are write-only: null keeps the stored value, "" removes it.</summary>
    [HttpPut("payments")]
    [Authorize(Policy = Policies.Owner)]
    public Task<PaymentSettingsDto> UpdatePayments(UpdatePaymentSettingsCommand body, CancellationToken ct) => sender.Send(body, ct);

    /// <summary>Checks the stored Razorpay keys against Razorpay (no money moves).</summary>
    [HttpPost("payments/razorpay/check")]
    [Authorize(Policy = Policies.Owner)]
    public Task<RazorpayCheckDto> CheckRazorpay(CancellationToken ct) => sender.Send(new CheckRazorpayCommand(), ct);

    [HttpGet("policies")]
    public Task<BookingPoliciesDto> GetPolicies(CancellationToken ct) => sender.Send(new GetPoliciesQuery(), ct);

    [HttpPut("policies")]
    [Authorize(Policy = Policies.Owner)]
    public Task<BookingPoliciesDto> UpdatePolicies(UpdatePoliciesCommand body, CancellationToken ct) => sender.Send(body, ct);

    /// <summary>Which messages go out automatically, reminder times and wording, and how email is delivered.</summary>
    [HttpGet("reminders")]
    public Task<ReminderSettingsDto> GetReminders(CancellationToken ct) => sender.Send(new GetReminderSettingsQuery(), ct);

    /// <summary>Template null resets the wording to the default.</summary>
    [HttpPut("reminders")]
    [Authorize(Policy = Policies.Owner)]
    public Task<ReminderSettingsDto> UpdateReminders(UpdateReminderSettingsCommand body, CancellationToken ct) => sender.Send(body, ct);

    /// <summary>Sends a sample reminder to your own email now (502 email_error if the mail server refuses).</summary>
    [HttpPost("reminders/test")]
    [Authorize(Policy = Policies.Owner)]
    public Task<TestEmailResultDto> TestEmail(CancellationToken ct) => sender.Send(new SendTestEmailCommand(), ct);
}
