namespace BookEase.Application.Common.Interfaces;

/// <summary>An email ready to send. <see cref="Html"/> and <see cref="Text"/> are alternative bodies.</summary>
public sealed record EmailMessage(
    string To,
    string? ToName,
    string Subject,
    string Html,
    string Text,
    string? FromName = null,
    string? ReplyTo = null);

/// <summary>How email leaves the system: a real SMTP server, or .eml files in a local folder (development).</summary>
public sealed record EmailDeliveryInfo(string Mode, string? FromAddress, string? PickupDirectory);

/// <summary>Sends email (MailKit/SMTP in production). Throws <see cref="EmailDeliveryException"/> on failure.</summary>
public interface IEmailSender
{
    EmailDeliveryInfo Delivery { get; }
    Task SendAsync(EmailMessage message, CancellationToken ct);
}

public sealed class EmailDeliveryException(string message, Exception? inner = null) : Exception(message, inner);
