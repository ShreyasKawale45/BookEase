using BookEase.Api.Infrastructure;
using BookEase.Application.Features.Billing;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BookEase.Api.Controllers;

/// <summary>The business's BookEase plan: usage, upgrade to Pro (Razorpay Subscriptions) and cancel.</summary>
[ApiController]
[Authorize(Policy = Policies.Owner)]
[Route("api/billing")]
[Produces("application/json")]
public sealed class BillingController(ISender sender) : ControllerBase
{
    [HttpGet]
    [Authorize(Policy = Policies.BusinessMember)]
    public Task<BillingDto> Get(CancellationToken ct) => sender.Send(new GetBillingQuery(), ct);

    /// <summary>Creates a Razorpay subscription and returns the options for Razorpay Checkout.</summary>
    [HttpPost("subscribe")]
    public Task<BillingCheckoutDto> Subscribe(SubscribeRequest body, CancellationToken ct) => sender.Send(new SubscribeCommand(body), ct);

    /// <summary>Checkout success callback; the billing webhook is the source of truth for renewals.</summary>
    [HttpPost("verify")]
    public Task<BillingDto> Verify(VerifySubscriptionRequest body, CancellationToken ct) => sender.Send(new VerifySubscriptionCommand(body), ct);

    /// <summary>Cancels at the end of the paid period; Pro stays on until then.</summary>
    [HttpPost("cancel")]
    public Task<BillingDto> Cancel(CancellationToken ct) => sender.Send(new CancelSubscriptionCommand(), ct);
}
