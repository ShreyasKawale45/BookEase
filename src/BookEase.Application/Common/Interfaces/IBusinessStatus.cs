namespace BookEase.Application.Common.Interfaces;

/// <summary>
/// Whether a business is active (not suspended by the platform). Checked on every signed-in request
/// that carries a business, so a suspension takes effect at once rather than when tokens expire.
/// Answers are cached briefly; <see cref="Forget"/> drops the cached answer after a change.
/// </summary>
public interface IBusinessStatus
{
    Task<bool> IsActiveAsync(Guid businessId, CancellationToken ct = default);
    void Forget(Guid businessId);
}
