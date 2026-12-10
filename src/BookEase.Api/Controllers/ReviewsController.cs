using BookEase.Api.Infrastructure;
using BookEase.Application.Features.Reviews;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BookEase.Api.Controllers;

[ApiController]
[Authorize(Policy = Policies.BusinessMember)]
[Route("api/reviews")]
[Produces("application/json")]
public sealed class ReviewsController(ISender sender) : ControllerBase
{
    [HttpGet]
    public Task<ReviewListDto> List([FromQuery] int? rating, [FromQuery] bool? published, [FromQuery] int page = 1, [FromQuery] int pageSize = 20,
        CancellationToken ct = default) => sender.Send(new ListReviewsQuery(rating, published, page, pageSize), ct);

    /// <summary>Hide a review from the public page, or show it again.</summary>
    [HttpPut("{id:guid}/published")]
    [Authorize(Policy = Policies.Owner)]
    public Task<ReviewItemDto> SetPublished(Guid id, SetReviewPublishedRequest body, CancellationToken ct) =>
        sender.Send(new SetReviewPublishedCommand(id, body), ct);
}
