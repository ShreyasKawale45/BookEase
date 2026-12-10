using BookEase.Application.Common.Exceptions;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BookEase.Api.Infrastructure;

/// <summary>Maps application exceptions to RFC 7807 ProblemDetails.</summary>
public sealed class ProblemDetailsExceptionHandler(IProblemDetailsService problems, ILogger<ProblemDetailsExceptionHandler> logger)
    : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception ex, CancellationToken ct)
    {
        ProblemDetails details = ex switch
        {
            RequestValidationException v => new ValidationProblemDetails(NormalizeKeys(v.Errors))
            {
                Status = StatusCodes.Status400BadRequest, Title = "Please fix the highlighted fields."
            },
            NotFoundException => new ProblemDetails { Status = StatusCodes.Status404NotFound, Title = "Not found", Detail = ex.Message },
            ConflictException c => WithCode(new ProblemDetails { Status = StatusCodes.Status409Conflict, Title = "Conflict", Detail = ex.Message }, c.Code),
            DbUpdateConcurrencyException => new ProblemDetails
            {
                Status = StatusCodes.Status409Conflict, Title = "Conflict", Detail = "This record was changed by someone else. Reload and try again."
            },
            Application.Features.Payments.PaymentGatewayException => WithCode(new ProblemDetails
            {
                Status = StatusCodes.Status502BadGateway, Title = "Payment provider error", Detail = ex.Message
            }, "gateway_error"),
            Application.Common.Interfaces.EmailDeliveryException => WithCode(new ProblemDetails
            {
                Status = StatusCodes.Status502BadGateway, Title = "Email could not be sent", Detail = ex.Message
            }, "email_error"),
            ForbiddenException => new ProblemDetails { Status = StatusCodes.Status403Forbidden, Title = "Forbidden", Detail = ex.Message },
            UnauthorizedException => new ProblemDetails { Status = StatusCodes.Status401Unauthorized, Title = "Unauthorized", Detail = ex.Message },
            BadHttpRequestException => new ProblemDetails { Status = StatusCodes.Status400BadRequest, Title = "Bad request", Detail = ex.Message },
            _ => new ProblemDetails { Status = StatusCodes.Status500InternalServerError, Title = "Something went wrong", Detail = "An unexpected error occurred." }
        };

        if (details.Status >= 500) logger.LogError(ex, "Unhandled exception");
        else logger.LogInformation("Request failed with {Status}: {Message}", details.Status, ex.Message);

        http.Response.StatusCode = details.Status!.Value;
        return await problems.TryWriteAsync(new ProblemDetailsContext { HttpContext = http, ProblemDetails = details, Exception = ex });
    }

    private static ProblemDetails WithCode(ProblemDetails p, string? code)
    {
        if (code is not null) p.Extensions["code"] = code;
        return p;
    }

    /// <summary>"Body.DepositValue" → "depositValue", "Ranges[0].Start" → "ranges[0].start".</summary>
    internal static Dictionary<string, string[]> NormalizeKeys(IDictionary<string, string[]> errors) =>
        errors.GroupBy(kv => Normalize(kv.Key))
            .ToDictionary(g => g.Key, g => g.SelectMany(kv => kv.Value).Distinct().ToArray());

    private static string Normalize(string key)
    {
        if (key.StartsWith("Body.", StringComparison.Ordinal)) key = key[5..];
        return string.Join('.', key.Split('.').Select(p => p.Length == 0 ? p : char.ToLowerInvariant(p[0]) + p[1..]));
    }
}
