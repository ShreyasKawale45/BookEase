using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using FluentValidation;
using MediatR;

namespace BookEase.Application.Features.Auth;

// ---------- Register ----------
public sealed record RegisterCommand(string FullName, string Email, string Password) : IRequest<AuthResult>;

public sealed class RegisterValidator : AbstractValidator<RegisterCommand>
{
    public RegisterValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(256);
        RuleFor(x => x.Password).NotEmpty().MinimumLength(8).MaximumLength(128)
            .Matches("[A-Z]").WithMessage("Password needs an uppercase letter.")
            .Matches("[a-z]").WithMessage("Password needs a lowercase letter.")
            .Matches("[0-9]").WithMessage("Password needs a digit.");
    }
}

public sealed class RegisterHandler(IIdentityService identity, IRefreshTokenService refresh, AuthResponseFactory factory)
    : IRequestHandler<RegisterCommand, AuthResult>
{
    public async Task<AuthResult> Handle(RegisterCommand r, CancellationToken ct)
    {
        var result = await identity.CreateUserAsync(r.FullName.Trim(), r.Email.Trim(), r.Password, ct);
        if (!result.Succeeded || result.User is null)
        {
            if (result.Errors.ContainsKey("Email") && result.Errors["Email"].Any(e => e.Contains("taken", StringComparison.OrdinalIgnoreCase)))
                throw new ConflictException("An account with this email already exists.");
            throw new RequestValidationException(result.Errors.ToDictionary(k => k.Key, v => v.Value));
        }

        var response = await factory.BuildAsync(result.User, ct);
        var (token, expires) = await refresh.IssueAsync(result.User.Id, ct);
        return new AuthResult(response, token, expires);
    }
}

// ---------- Login ----------
public sealed record LoginCommand(string Email, string Password) : IRequest<AuthResult>;

public sealed class LoginValidator : AbstractValidator<LoginCommand>
{
    public LoginValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress();
        RuleFor(x => x.Password).NotEmpty();
    }
}

public sealed class LoginHandler(IIdentityService identity, IRefreshTokenService refresh, AuthResponseFactory factory)
    : IRequestHandler<LoginCommand, AuthResult>
{
    public async Task<AuthResult> Handle(LoginCommand r, CancellationToken ct)
    {
        var user = await identity.CheckPasswordAsync(r.Email.Trim(), r.Password, ct)
                   ?? throw new UnauthorizedException("Email or password is incorrect.");
        var response = await factory.BuildAsync(user, ct);
        var (token, expires) = await refresh.IssueAsync(user.Id, ct);
        return new AuthResult(response, token, expires);
    }
}

// ---------- Refresh (rotating) ----------
public sealed record RefreshCommand(string? RefreshToken) : IRequest<AuthResult>;

public sealed class RefreshHandler(IIdentityService identity, IRefreshTokenService refresh, AuthResponseFactory factory)
    : IRequestHandler<RefreshCommand, AuthResult>
{
    public async Task<AuthResult> Handle(RefreshCommand r, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(r.RefreshToken)) throw new UnauthorizedException("No session.");
        var rotated = await refresh.RotateAsync(r.RefreshToken, ct) ?? throw new UnauthorizedException("Session expired.");
        var user = await identity.FindByIdAsync(rotated.UserId, ct) ?? throw new UnauthorizedException("Session expired.");
        var response = await factory.BuildAsync(user, ct);
        return new AuthResult(response, rotated.Token, rotated.ExpiresAt);
    }
}

// ---------- Logout ----------
public sealed record LogoutCommand(string? RefreshToken) : IRequest;

public sealed class LogoutHandler(IRefreshTokenService refresh) : IRequestHandler<LogoutCommand>
{
    public async Task Handle(LogoutCommand r, CancellationToken ct)
    {
        if (!string.IsNullOrWhiteSpace(r.RefreshToken)) await refresh.RevokeAsync(r.RefreshToken, ct);
    }
}

// ---------- Me ----------
public sealed record GetMeQuery : IRequest<MeDto>;

public sealed class GetMeHandler(ICurrentUser current, IIdentityService identity, AuthResponseFactory factory)
    : IRequestHandler<GetMeQuery, MeDto>
{
    public async Task<MeDto> Handle(GetMeQuery request, CancellationToken ct)
    {
        var userId = current.UserId ?? throw new UnauthorizedException();
        var user = await identity.FindByIdAsync(userId, ct) ?? throw new UnauthorizedException();
        return (await factory.BuildAsync(user, ct)).User;
    }
}
