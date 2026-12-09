namespace BookEase.Application.Common.Exceptions;

public class NotFoundException(string entity, object key)
    : Exception($"{entity} '{key}' was not found.");

/// <summary>409. <c>Code</c> (e.g. "slot_taken", "outside_hours") is returned as a ProblemDetails extension so clients can react.</summary>
public class ConflictException(string message, string? code = null) : Exception(message)
{
    public string? Code { get; } = code;
}

public class ForbiddenException(string message = "You do not have access to this resource.") : Exception(message);

public class UnauthorizedException(string message = "Invalid credentials.") : Exception(message);

/// <summary>Validation failure carrying field errors; mapped to a 400 ValidationProblemDetails.</summary>
public class RequestValidationException(IDictionary<string, string[]> errors)
    : Exception("One or more validation errors occurred.")
{
    public IDictionary<string, string[]> Errors { get; } = errors;
}
