using BookEase.Application.Common.Interfaces;
using BookEase.Application.Features.Notifications;
using Hangfire;
using MailKit.Net.Smtp;
using MailKit.Security;
using MediatR;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MimeKit;

namespace BookEase.Infrastructure.Email;

/// <summary>"Email" section. With no Host, mail is written to <see cref="PickupDirectory"/> as .eml files.</summary>
public sealed class EmailOptions
{
    public const string Section = "Email";
    /// <summary>SMTP host (Brevo: smtp-relay.brevo.com, Gmail: smtp.gmail.com, Mailpit: localhost). Empty = pickup folder.</summary>
    public string? Host { get; set; }
    public int Port { get; set; } = 587;
    /// <summary>Auto | StartTls | SslOnConnect | None</summary>
    public string Security { get; set; } = "Auto";
    public string? User { get; set; }
    /// <summary>Secret: user-secrets or the Email__Password environment variable only.</summary>
    public string? Password { get; set; }
    /// <summary>Verified sender address at your SMTP provider.</summary>
    public string FromAddress { get; set; } = "no-reply@bookease.local";
    public string FromName { get; set; } = "BookEase";
    public string PickupDirectory { get; set; } = "App_Data/mail";
    public int TimeoutSeconds { get; set; } = 20;

    public bool UsesSmtp => !string.IsNullOrWhiteSpace(Host);
}

internal static class Mime
{
    public static MimeMessage Build(EmailMessage m, EmailOptions o)
    {
        var message = new MimeMessage();
        // Sent from the platform address, displayed as the business; replies go to the business.
        var display = string.IsNullOrWhiteSpace(m.FromName) || m.FromName == o.FromName ? o.FromName : $"{m.FromName} via {o.FromName}";
        message.From.Add(new MailboxAddress(display, o.FromAddress));
        message.To.Add(new MailboxAddress(m.ToName ?? "", m.To));
        if (!string.IsNullOrWhiteSpace(m.ReplyTo) && MailboxAddress.TryParse(m.ReplyTo, out var reply)) message.ReplyTo.Add(reply);
        message.Subject = m.Subject;
        message.Body = new BodyBuilder { HtmlBody = m.Html, TextBody = m.Text }.ToMessageBody();
        return message;
    }
}

public sealed class SmtpEmailSender(IOptions<EmailOptions> options, ILogger<SmtpEmailSender> logger) : IEmailSender
{
    private EmailOptions O => options.Value;

    public EmailDeliveryInfo Delivery => new("smtp", O.FromAddress, null);

    public async Task SendAsync(EmailMessage message, CancellationToken ct)
    {
        MimeMessage mime;
        try
        {
            mime = Mime.Build(message, O);
        }
        catch (ParseException ex)
        {
            throw new EmailDeliveryException($"Invalid email address: {message.To}", ex);
        }

        using var client = new SmtpClient { Timeout = O.TimeoutSeconds * 1000 };
        try
        {
            var security = Enum.TryParse<SecureSocketOptions>(O.Security, true, out var s) ? s : SecureSocketOptions.Auto;
            await client.ConnectAsync(O.Host ?? "", O.Port, security, ct);
            if (!string.IsNullOrEmpty(O.User)) await client.AuthenticateAsync(O.User, O.Password ?? "", ct);
            await client.SendAsync(mime, ct);
            await client.DisconnectAsync(true, ct);
        }
        catch (Exception ex) when (ex is SmtpCommandException or SmtpProtocolException or AuthenticationException
                                       or IOException or System.Net.Sockets.SocketException or TimeoutException or SslHandshakeException)
        {
            logger.LogWarning(ex, "SMTP send to {Host}:{Port} failed", O.Host, O.Port);
            throw new EmailDeliveryException(ex is SmtpCommandException cmd ? $"{cmd.StatusCode}: {cmd.Message}" : ex.Message, ex);
        }
    }
}

/// <summary>Development fallback: writes each message to the pickup folder as an .eml file (open it in any mail app).</summary>
public sealed class PickupDirectoryEmailSender(IOptions<EmailOptions> options, TimeProvider clock, ILogger<PickupDirectoryEmailSender> logger) : IEmailSender
{
    private string Folder => Path.GetFullPath(options.Value.PickupDirectory);

    public EmailDeliveryInfo Delivery => new("pickup", options.Value.FromAddress, Folder);

    public async Task SendAsync(EmailMessage message, CancellationToken ct)
    {
        try
        {
            var mime = Mime.Build(message, options.Value);
            Directory.CreateDirectory(Folder);
            var file = Path.Combine(Folder, $"{clock.GetUtcNow():yyyyMMdd-HHmmss}-{Guid.NewGuid():N}.eml");
            await mime.WriteToAsync(file, ct);
            logger.LogInformation("Email to {To} saved to {File} (no SMTP host configured)", message.To, file);
        }
        catch (Exception ex) when (ex is ParseException or IOException or UnauthorizedAccessException)
        {
            throw new EmailDeliveryException(ex.Message, ex);
        }
    }
}

/// <summary>Hangfire recurring job: plans and sends notifications. One run at a time across servers.</summary>
public sealed class NotificationJob(ISender sender)
{
    [DisableConcurrentExecution(timeoutInSeconds: 120)]
    [AutomaticRetry(Attempts = 0)]
    public Task RunAsync() => sender.Send(new DispatchNotificationsCommand());
}
