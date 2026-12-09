using MediatR;

namespace BookEase.Application.Features.Public;

public sealed record GetPublicBusinessQuery(string Slug) : IRequest<PublicBusinessDto>;

public sealed record GetAvailabilityQuery(string Slug, IReadOnlyList<Guid> ServiceIds, Guid? StaffId, string Date, string? RescheduleRef = null) : IRequest<AvailabilityDto>;

public sealed record CreatePublicBookingCommand(string Slug, CreatePublicBookingRequest Body) : IRequest<PublicBookingDto>;

public sealed record GetPublicBookingQuery(string Ref) : IRequest<PublicBookingDto>;

public sealed record CancelPublicBookingCommand(string Ref, CancelBookingRequest Body) : IRequest<PublicBookingDto>;

public sealed record ReschedulePublicBookingCommand(string Ref, RescheduleBookingRequest Body) : IRequest<PublicBookingDto>;
