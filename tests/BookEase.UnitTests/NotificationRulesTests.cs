using BookEase.Application.Features.Notifications;
using BookEase.Domain.Entities;
using FluentAssertions;

namespace BookEase.UnitTests;

public class NotificationRulesTests
{
    private static readonly Dictionary<string, string> Values = new()
    {
        ["client_name"] = "Neha", ["service"] = "Follow-up", ["date"] = "Fri, 11 Dec 2026", ["time"] = "10:15 AM",
        ["business"] = "Revive Physio", ["link"] = "https://x.test/booking/BE-1"
    };

    [Fact]
    public void Template_renders_known_variables_and_leaves_others()
    {
        ReminderTemplate.Render("Hi {client_name}, {service} on {date} at {time} at {business}. {link} {other}", Values)
            .Should().Be("Hi Neha, Follow-up on Fri, 11 Dec 2026 at 10:15 AM at Revive Physio. https://x.test/booking/BE-1 {other}");
    }

    [Fact]
    public void Default_template_uses_only_known_variables()
    {
        ReminderTemplate.UnknownVariables(ReminderTemplate.Default).Should().BeEmpty();
        ReminderTemplate.UnknownVariables("Hi {name} {client_name} {name}").Should().Equal("name");
        ReminderTemplate.Variables.Should().Equal("client_name", "service", "date", "time", "business", "link");
    }

    [Theory]
    [InlineData(1200, "INR", "₹1,200")]
    [InlineData(100000, "INR", "₹1,00,000")]
    [InlineData(1200.5, "INR", "₹1,200.50")]
    [InlineData(45, "USD", "$45")]
    [InlineData(10, "JPY", "JPY 10")]
    public void Money_is_formatted_for_the_currency(decimal amount, string currency, string expected) =>
        MessageFormat.Money(amount, currency).Should().Be(expected);

    [Fact]
    public void Dates_times_and_names_read_naturally()
    {
        var local = new DateTimeOffset(2026, 12, 11, 10, 15, 0, TimeSpan.FromHours(5.5));
        MessageFormat.Date(local).Should().Be("Fri, 11 Dec 2026");
        MessageFormat.ShortDate(local).Should().Be("Fri 11 Dec");
        MessageFormat.Time(local).Should().Be("10:15 AM");
        MessageFormat.Time(local.AddHours(8)).Should().Be("6:15 PM");
        MessageFormat.FirstName("  Neha   Sharma ").Should().Be("Neha");
        MessageFormat.FirstName("Prince").Should().Be("Prince");
    }

    [Theory]
    [InlineData(null, "#0F172A")]
    [InlineData("""{"primary":"#C2185B"}""", "#C2185B")]
    [InlineData("""{"primary":"red;background:url(x)"}""", "#0F172A")]
    [InlineData("not json", "#0F172A")]
    public void Accent_comes_only_from_a_valid_brand_colour(string? overrides, string expected) =>
        MessageFormat.Accent(new Business { Name = "B", Slug = "b", ThemeOverrides = overrides }).Should().Be(expected);

    [Fact]
    public void Email_layout_encodes_everything_it_shows()
    {
        var business = new Business { Name = "Glow <Studio>", Slug = "glow", Address = "14 Hill Rd", Phone = "+91 98200 11001" };
        var content = new EmailContent(business, "You're booked in", "Hi <b>Neha</b>\n\nSecond paragraph",
            [("What", "Cut & colour"), ("When", "Fri")], ("View", "https://x.test/booking/BE-1?a=1&b=2"), "Free cancellation");

        var html = EmailLayout.Html(content);
        html.Should().Contain("Glow &lt;Studio&gt;").And.NotContain("<Studio>");
        html.Should().Contain("Hi &lt;b&gt;Neha&lt;/b&gt;").And.Contain("Cut &amp; colour");
        html.Should().Contain("href=\"https://x.test/booking/BE-1?a=1&amp;b=2\"");
        html.Should().Contain("Second paragraph").And.Contain("14 Hill Rd");

        var text = EmailLayout.Text(content);
        text.Should().Contain("What: Cut & colour").And.Contain("View: https://x.test/booking/BE-1?a=1&b=2").And.EndWith("— Glow <Studio>, +91 98200 11001");
    }

    [Fact]
    public void Dedupe_keys_change_when_the_booking_moves()
    {
        var id = Guid.NewGuid();
        var start = new DateTimeOffset(2026, 12, 11, 4, 45, 0, TimeSpan.Zero);
        NotificationKeys.Confirmation(id, start).Should().NotBe(NotificationKeys.Confirmation(id, start.AddMinutes(30)));
        NotificationKeys.Confirmation(id, start).Should().StartWith(NotificationKeys.ConfirmationPrefix(id));
        NotificationKeys.Reminder(id, start, 24).Should().EndWith(":24h").And.NotBe(NotificationKeys.Reminder(id, start, 2));
        NotificationKeys.Reminder(id, start, 2).Length.Should().BeLessThanOrEqualTo(120);
        NotificationKeys.Manual("whatsapp").Should().NotBe(NotificationKeys.Manual("whatsapp"));
        NotificationKeys.DailySummary(new DateOnly(2026, 12, 11), id).Should().Be($"summary:2026-12-11:{id:N}");
    }

    private static UpdateReminderSettingsCommand Cmd(List<int>? hours = null, string? template = null, bool reminders = true, int hour = 8) =>
        new(true, reminders, hours ?? [24, 2], true, true, true, hour, template);

    [Fact]
    public void Settings_validator_checks_schedule_and_wording()
    {
        var v = new UpdateReminderSettingsValidator();
        v.Validate(Cmd()).IsValid.Should().BeTrue();
        v.Validate(Cmd(template: "Hi {client_name}, {link}")).IsValid.Should().BeTrue();
        v.Validate(Cmd(hours: [], reminders: false)).IsValid.Should().BeTrue();

        v.Validate(Cmd(hours: [])).IsValid.Should().BeFalse();
        v.Validate(Cmd(hours: [48, 24, 2, 1])).IsValid.Should().BeFalse();
        v.Validate(Cmd(hours: [24, 24])).IsValid.Should().BeFalse();
        v.Validate(Cmd(hours: [0])).IsValid.Should().BeFalse();
        v.Validate(Cmd(hours: [169])).IsValid.Should().BeFalse();
        v.Validate(Cmd(hour: 24)).IsValid.Should().BeFalse();
        v.Validate(Cmd(template: "   ")).IsValid.Should().BeFalse();
        v.Validate(Cmd(template: new string('x', 1001))).IsValid.Should().BeFalse();
        var unknown = v.Validate(Cmd(template: "Hi {name}"));
        unknown.IsValid.Should().BeFalse();
        unknown.Errors.Single().ErrorMessage.Should().StartWith("Unknown variable {name}.");
    }
}
