using System.Collections.Concurrent;
using BookEase.Application.Common.Interfaces;

namespace BookEase.IntegrationTests;

/// <summary>Captures outgoing email. Set <see cref="FailFor"/> to make sends to an address fail like an SMTP error.</summary>
public sealed class FakeEmailSender : IEmailSender
{
    public ConcurrentQueue<EmailMessage> Sent { get; } = new();
    public ConcurrentDictionary<string, bool> FailFor { get; } = new(StringComparer.OrdinalIgnoreCase);

    public EmailDeliveryInfo Delivery => new("smtp", "no-reply@bookease.test", null);

    public Task SendAsync(EmailMessage message, CancellationToken ct)
    {
        if (FailFor.ContainsKey(message.To)) throw new EmailDeliveryException("550 5.1.1 Mailbox unavailable");
        Sent.Enqueue(message);
        return Task.CompletedTask;
    }

    public List<EmailMessage> To(string address) => Sent.Where(m => m.To.Equals(address, StringComparison.OrdinalIgnoreCase)).ToList();
}
