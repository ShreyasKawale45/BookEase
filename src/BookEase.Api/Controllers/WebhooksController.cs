using BookEase.Application.Features.Payments;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace BookEase.Api.Controllers;

/// <summary>Payment provider webhooks. The signature is verified on the exact raw body; events are processed once
/// (WebhookEvents). Always answers 200 for well-signed events, including duplicates and ones we ignore.</summary>
[ApiController]
[AllowAnonymous]
[DisableRateLimiting]
[Route("api/webhooks")]
[ApiExplorerSettings(IgnoreApi = true)]
public sealed class WebhooksController(ISender sender) : ControllerBase
{
    [HttpPost("razorpay")]
    public async Task<IActionResult> Razorpay(CancellationToken ct)
    {
        using var reader = new StreamReader(Request.Body);
        var body = await reader.ReadToEndAsync(ct);
        var headers = Request.Headers.ToDictionary(h => h.Key.ToLowerInvariant(), h => h.Value.ToString());
        var outcome = await sender.Send(new ProcessWebhookCommand("razorpay", body, headers), ct);
        var status = new { status = outcome.ToString().ToLowerInvariant() };
        return outcome == WebhookOutcome.Rejected ? BadRequest(status) : Ok(status);
    }

    /// <summary>BookEase Pro subscriptions (the platform's own Razorpay account; separate webhook secret).</summary>
    [HttpPost("razorpay-billing")]
    public async Task<IActionResult> RazorpayBilling(CancellationToken ct)
    {
        using var reader = new StreamReader(Request.Body);
        var body = await reader.ReadToEndAsync(ct);
        var headers = Request.Headers.ToDictionary(h => h.Key.ToLowerInvariant(), h => h.Value.ToString());
        var outcome = await sender.Send(new BookEase.Application.Features.Billing.ProcessBillingWebhookCommand(body, headers), ct);
        var status = new { status = outcome.ToString().ToLowerInvariant() };
        return outcome == WebhookOutcome.Rejected ? BadRequest(status) : Ok(status);
    }

    /// <summary>Stripe adapter is a stub in this version.</summary>
    [HttpPost("stripe")]
    public IActionResult Stripe() => StatusCode(StatusCodes.Status501NotImplemented, new { status = "stripe_not_enabled" });
}
