using BookEase.Api.Infrastructure;
using BookEase.Application.Common.Models;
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

    [HttpGet("hours")]
    public Task<IReadOnlyList<HoursRangeDto>> GetHours(CancellationToken ct) => sender.Send(new GetBusinessHoursQuery(), ct);

    [HttpPut("hours")]
    [Authorize(Policy = Policies.Owner)]
    public Task<IReadOnlyList<HoursRangeDto>> SetHours(SetBusinessHoursCommand body, CancellationToken ct) => sender.Send(body, ct);
}
