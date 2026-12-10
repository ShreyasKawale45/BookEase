using BookEase.Application.Common.Interfaces;
using BookEase.Infrastructure.Email;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using MimeKit;

namespace BookEase.UnitTests;

public class EmailSenderTests
{
    private static readonly EmailMessage Message = new("neha@example.com", "Neha", "Reminder: Follow-up", "<p>Hi ₹</p>", "Hi ₹",
        FromName: "Revive Physio", ReplyTo: "hello@revive.example");

    [Fact]
    public async Task Unreachable_smtp_server_is_a_delivery_error_not_a_crash()
    {
        var sender = new SmtpEmailSender(Options.Create(new EmailOptions { Host = "127.0.0.1", Port = 1, Security = "None", TimeoutSeconds = 5 }),
            NullLogger<SmtpEmailSender>.Instance);
        sender.Delivery.Mode.Should().Be("smtp");
        await sender.Invoking(s => s.SendAsync(Message, CancellationToken.None)).Should().ThrowAsync<EmailDeliveryException>();
    }

    [Fact]
    public async Task Pickup_sender_writes_a_utf8_eml_from_the_business_with_replies_to_it()
    {
        var dir = Path.Combine(Path.GetTempPath(), "bookease-mail-" + Guid.NewGuid().ToString("N"));
        try
        {
            var sender = new PickupDirectoryEmailSender(
                Options.Create(new EmailOptions { PickupDirectory = dir, FromAddress = "no-reply@bookease.test", FromName = "BookEase" }),
                TimeProvider.System, NullLogger<PickupDirectoryEmailSender>.Instance);
            sender.Delivery.Mode.Should().Be("pickup");
            sender.Delivery.PickupDirectory.Should().Be(Path.GetFullPath(dir));

            await sender.SendAsync(Message, CancellationToken.None);

            var file = Directory.GetFiles(dir, "*.eml").Single();
            var mime = await MimeMessage.LoadAsync(file);
            mime.From.Mailboxes.Single().Should().Match<MailboxAddress>(m => m.Name == "Revive Physio via BookEase" && m.Address == "no-reply@bookease.test");
            mime.ReplyTo.Mailboxes.Single().Address.Should().Be("hello@revive.example");
            mime.To.Mailboxes.Single().Address.Should().Be("neha@example.com");
            mime.TextBody.Should().Contain("₹");
            mime.HtmlBody.Should().Contain("₹");
        }
        finally
        {
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
        }
    }

    [Fact]
    public async Task Malformed_address_is_a_delivery_error()
    {
        var dir = Path.Combine(Path.GetTempPath(), "bookease-mail-" + Guid.NewGuid().ToString("N"));
        var sender = new PickupDirectoryEmailSender(Options.Create(new EmailOptions { PickupDirectory = dir }), TimeProvider.System,
            NullLogger<PickupDirectoryEmailSender>.Instance);
        await sender.Invoking(s => s.SendAsync(Message with { To = "not an address" }, CancellationToken.None))
            .Should().ThrowAsync<EmailDeliveryException>();
        if (Directory.Exists(dir)) Directory.Delete(dir, true);
    }
}
