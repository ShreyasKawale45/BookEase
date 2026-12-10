using System.Net;
using BookEase.Application.Features.Notifications;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using BookEase.Infrastructure.Persistence;
using FluentAssertions;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BookEase.IntegrationTests;

public sealed record Delivery(string Mode, string? FromAddress, string? PickupDirectory);
public sealed record RemSettings(bool EmailConfirmations, bool EmailReminders, List<int> ReminderHours, bool EmailCancellations,
    bool EmailReceipts, bool OwnerDailySummary, int DailySummaryHour, string Template, bool CustomTemplate, List<string> Variables, Delivery Delivery);
public sealed record LogItem(Guid Id, string Kind, string Channel, string Status, string Recipient, string? Subject, string? Preview,
    DateTimeOffset SendAt, DateTimeOffset? SentAt, int Attempts, string? LastError, Guid? BookingId, string? BookingRef);
public sealed record RemSummary(int Scheduled, int SentLast7Days, int FailedLast7Days, int WhatsAppLast7Days);
public sealed record TestResult(string SentTo, Delivery Delivery);

/// <summary>Phase 5 notifications against SQL Server with a fake mail server. Uses Revive Physio's
/// "Follow-up session" (₹800). Each test books on its own day, at least 15 days out, so tests don't collide
/// with each other or with the dispatcher's lookahead; tests that need a booking soon move it directly.</summary>
public class NotificationsApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string Physio = "revive-physio";
    private const string OwnerEmail = "owner@revive-physio.demo";
    private static readonly TimeZoneInfo India = TimeZoneInfo.FindSystemTimeZoneById("Asia/Kolkata");

    private static string Day(int n)
    {
        var d = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, India).DateTime).AddDays(15);
        for (var found = 0; ; d = d.AddDays(1))
            if (d.DayOfWeek != DayOfWeek.Sunday && found++ == n) return d.ToString("yyyy-MM-dd");
    }

    private static DateTimeOffset InHours(int hours)
    {
        var t = DateTimeOffset.UtcNow.AddHours(hours);
        return new DateTimeOffset(t.Year, t.Month, t.Day, t.Hour, t.Minute, 0, TimeSpan.Zero);
    }

    private async Task<HttpClient> Owner(string slug)
    {
        var c = factory.CreateClient();
        var auth = await (await c.PostJson("/api/auth/login", new { email = $"owner@{slug}.demo", password = ApiFactory.DemoPassword })).ReadAs<Auth>();
        c.UseToken(auth.AccessToken);
        return c;
    }

    private async Task<PublicBooking> Book(string date, string? email, string phone)
    {
        var client = factory.CreateClient();
        var service = (await (await client.GetAsync($"/api/public/b/{Physio}")).ReadAs<PublicBusiness>()).Services.First(s => s.Name == "Follow-up session");
        var slot = (await (await client.GetAsync($"/api/public/b/{Physio}/availability?serviceIds={service.Id}&date={date}")).ReadAs<Availability>()).Slots.First();
        return await (await client.PostJson($"/api/public/b/{Physio}/bookings", new
        {
            serviceId = service.Id, staffId = (Guid?)null, startAt = slot.StartAt, website = "", notes = (string?)null, intake = (object?)null,
            client = new { name = "Neha Notify", phone, email }
        })).ReadAs<PublicBooking>();
    }

    private async Task<DispatchResult> Dispatch()
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ISender>().Send(new DispatchNotificationsCommand());
    }

    private async Task<T> Db<T>(Func<AppDbContext, Task<T>> work)
    {
        using var scope = factory.Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private Task<Guid> BookingId(string reference) =>
        Db(db => db.Bookings.IgnoreQueryFilters().Where(b => b.Ref == reference).Select(b => b.Id).FirstAsync());

    private Task<List<Reminder>> Rows(string reference) =>
        Db(db => db.Reminders.IgnoreQueryFilters().AsNoTracking().Where(r => r.Booking!.Ref == reference).OrderBy(r => r.CreatedAt).ToListAsync());

    private Task<Reminder> Row(Guid id) => Db(db => db.Reminders.IgnoreQueryFilters().AsNoTracking().FirstAsync(r => r.Id == id));

    /// <summary>Moves a booking directly (no availability rules), as if it had been booked for that time.</summary>
    private Task Shift(string reference, DateTimeOffset start) =>
        Db(db => db.Bookings.IgnoreQueryFilters().Where(b => b.Ref == reference)
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.StartAt, start).SetProperty(b => b.EndAt, start.AddMinutes(30))));

    private Task MakeDue(Guid id) =>
        Db(db => db.Reminders.IgnoreQueryFilters().Where(r => r.Id == id)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.SendAt, DateTimeOffset.UtcNow.AddMinutes(-1))));

    private static object SettingsBody(RemSettings s, List<int>? hours = null, string? template = "keep", bool? reminders = null, int? summaryHour = null) => new
    {
        s.EmailConfirmations, emailReminders = reminders ?? s.EmailReminders, reminderHours = hours ?? s.ReminderHours,
        s.EmailCancellations, s.EmailReceipts, s.OwnerDailySummary, dailySummaryHour = summaryHour ?? s.DailySummaryHour,
        template = template == "keep" ? s.Template : template
    };

    [Fact]
    public async Task Confirmation_goes_out_once_then_reminders_follow_the_schedule()
    {
        const string email = "confirm@notify.test";
        var b = await Book(Day(0), email, "+91 92000 00001");

        await Dispatch();
        var mails = factory.Email.To(email);
        mails.Should().ContainSingle();
        mails[0].Subject.Should().StartWith("Confirmed: Follow-up session");
        mails[0].Html.Should().Contain($"https://book.example.test/booking/{b.Ref}").And.Contain("Revive Physio");
        mails[0].FromName.Should().Be("Revive Physio");
        mails[0].ReplyTo.Should().Be("hello@revive-physio.demo");
        await Dispatch();
        factory.Email.To(email).Should().ContainSingle("a confirmation is sent once");

        // Moved to ~30 hours out: an "updated" confirmation, and the 24-hour reminder is queued.
        var start = InHours(30);
        await Shift(b.Ref, start);
        await Dispatch();
        factory.Email.To(email).Last().Subject.Should().StartWith("Updated: Follow-up session");
        var queued = (await Rows(b.Ref)).Where(r => r.Kind == ReminderKind.Reminder && r.Status == ReminderStatus.Scheduled).ToList();
        queued.Should().ContainSingle("the 2-hour reminder is still beyond the lookahead");
        queued[0].SendAt.Should().Be(start.AddHours(-24));
        queued[0].DedupeKey.Should().EndWith(":24h");

        // Due: sent in the business's own wording (seeded from the physio theme), with the manage link.
        await MakeDue(queued[0].Id);
        await Dispatch();
        var reminder = factory.Email.To(email).Last();
        reminder.Subject.Should().StartWith("Reminder: Follow-up session");
        reminder.Text.Should().Contain("Hello Neha").And.Contain("Please wear comfortable clothing").And.Contain($"/booking/{b.Ref}");
        var sent = await Row(queued[0].Id);
        sent.Status.Should().Be(ReminderStatus.Sent);
        sent.Subject.Should().Be(reminder.Subject);
        sent.Template.Should().Contain("comfortable clothing");
    }

    [Fact]
    public async Task Moving_or_cancelling_withdraws_queued_reminders_and_cancelling_sends_a_notice()
    {
        const string email = "cancel@notify.test";
        const string phone = "+91 92000 00002";
        var b = await Book(Day(1), email, phone);
        await Shift(b.Ref, InHours(30));
        await Dispatch();
        var first = (await Rows(b.Ref)).Single(r => r.Kind == ReminderKind.Reminder && r.Status == ReminderStatus.Scheduled);

        // Moved again: the queued reminder is withdrawn and one for the new time replaces it.
        var newStart = InHours(34);
        await Shift(b.Ref, newStart);
        await Dispatch();
        var withdrawn = await Row(first.Id);
        withdrawn.Status.Should().Be(ReminderStatus.Cancelled);
        withdrawn.LastError.Should().Contain("moved");
        var second = (await Rows(b.Ref)).Single(r => r.Kind == ReminderKind.Reminder && r.Status == ReminderStatus.Scheduled);
        second.SendAt.Should().Be(newStart.AddHours(-24));

        // The client cancels: the reminder is withdrawn and a cancellation notice goes out, once.
        (await factory.CreateClient().PostJson($"/api/public/bookings/{b.Ref}/cancel", new { phone, reason = "Travelling" }))
            .EnsureSuccessStatusCode();
        await Dispatch();
        await Dispatch();
        (await Row(second.Id)).Status.Should().Be(ReminderStatus.Cancelled);
        var notices = factory.Email.To(email).Where(m => m.Subject.StartsWith("Cancelled:")).ToList();
        notices.Should().ContainSingle();
        notices[0].Html.Should().Contain("https://book.example.test/b/revive-physio");
    }

    [Fact]
    public async Task Payments_get_a_receipt_and_clients_without_email_get_nothing()
    {
        const string email = "receipt@notify.test";
        var b = await Book(Day(2), email, "+91 92000 00003");
        var owner = await Owner(Physio);
        (await owner.PostJson($"/api/payments/{await BookingId(b.Ref)}/mark-paid",
            new { amount = (decimal?)null, method = "cash", reference = (string?)null, paymentId = (Guid?)null })).EnsureSuccessStatusCode();

        await Dispatch();
        var receipt = factory.Email.To(email).Single(m => m.Subject.StartsWith("Receipt:"));
        receipt.Subject.Should().Be("Receipt: ₹800 paid to Revive Physio");
        receipt.Text.Should().Contain("Cash").And.Contain("Fully paid");
        await Dispatch();
        factory.Email.To(email).Count(m => m.Subject.StartsWith("Receipt:")).Should().Be(1);

        var noEmail = await Book(Day(2), null, "+91 92000 00013");
        await Dispatch();
        (await Rows(noEmail.Ref)).Should().BeEmpty();
    }

    [Fact]
    public async Task Failed_sends_back_off_then_fail_and_can_be_retried()
    {
        const string email = "bounce@notify.test";
        factory.Email.FailFor[email] = true;
        var b = await Book(Day(3), email, "+91 92000 00004");

        await Dispatch();
        var row = (await Rows(b.Ref)).Single(r => r.Kind == ReminderKind.Confirmation);
        row.Status.Should().Be(ReminderStatus.Scheduled, "a failed send is retried");
        row.Attempts.Should().Be(1);
        row.LastError.Should().Contain("550");
        row.SendAt.Should().BeAfter(DateTimeOffset.UtcNow);

        for (var i = 0; i < 3; i++)
        {
            await MakeDue(row.Id);
            await Dispatch();
        }
        row = await Row(row.Id);
        row.Status.Should().Be(ReminderStatus.Failed);
        row.Attempts.Should().Be(NotificationService.MaxAttempts);

        var owner = await Owner(Physio);
        (await (await owner.GetAsync("/api/reminders?status=failed")).ReadAs<Paged<LogItem>>()).Items.Should().Contain(i => i.Id == row.Id);
        (await (await owner.GetAsync("/api/reminders/summary")).ReadAs<RemSummary>()).FailedLast7Days.Should().BeGreaterThan(0);

        factory.Email.FailFor.TryRemove(email, out _);
        var retried = await (await owner.PostAsync($"/api/reminders/{row.Id}/retry", null)).ReadAs<LogItem>();
        retried.Status.Should().Be("scheduled");
        await Dispatch();
        (await Row(row.Id)).Status.Should().Be(ReminderStatus.Sent);
        factory.Email.To(email).Should().ContainSingle(m => m.Subject.StartsWith("Confirmed:"));

        var again = await owner.PostAsync($"/api/reminders/{row.Id}/retry", null);
        again.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await again.ProblemCode()).Should().Be("not_failed");
    }

    [Fact]
    public async Task Settings_validate_wording_and_a_schedule_change_withdraws_queued_reminders()
    {
        var owner = await Owner(Physio);
        var s = await (await owner.GetAsync("/api/settings/reminders")).ReadAs<RemSettings>();
        s.Template.Should().Contain("comfortable clothing");
        s.CustomTemplate.Should().BeTrue();
        s.ReminderHours.Should().Equal(24, 2);
        s.Variables.Should().Contain(["client_name", "service", "date", "time", "business", "link"]);
        s.Delivery.Mode.Should().Be("smtp");

        (await owner.PutJson("/api/settings/reminders", SettingsBody(s, template: "Hi {name}, see you"))).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await owner.PutJson("/api/settings/reminders", SettingsBody(s, hours: [48, 24, 2, 1]))).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await owner.PutJson("/api/settings/reminders", SettingsBody(s, hours: []))).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await owner.PutJson("/api/settings/reminders", SettingsBody(s, hours: [200]))).StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var b = await Book(Day(4), "schedule@notify.test", "+91 92000 00005");
        await Shift(b.Ref, InHours(30));
        await Dispatch();
        var queued = (await Rows(b.Ref)).Single(r => r.Kind == ReminderKind.Reminder && r.Status == ReminderStatus.Scheduled);

        var updated = await (await owner.PutJson("/api/settings/reminders", SettingsBody(s, hours: [2], template: null))).ReadAs<RemSettings>();
        updated.ReminderHours.Should().Equal(2);
        updated.Template.Should().Be(ReminderTemplate.Default);
        updated.CustomTemplate.Should().BeFalse();
        var withdrawn = await Row(queued.Id);
        withdrawn.Status.Should().Be(ReminderStatus.Cancelled);
        withdrawn.LastError.Should().Be("Reminder schedule changed.");

        (await (await owner.PutJson("/api/settings/reminders", SettingsBody(s))).ReadAs<RemSettings>()).Template.Should().Be(s.Template);

        var test = await (await owner.PostAsync("/api/settings/reminders/test", null)).ReadAs<TestResult>();
        test.SentTo.Should().Be(OwnerEmail);
        var sample = factory.Email.To(OwnerEmail).Last();
        sample.Subject.Should().Be("[Test] Reminder from Revive Physio");
        sample.Text.Should().Contain("comfortable clothing");
    }

    [Fact]
    public async Task Owner_can_send_email_and_log_whatsapp_reminders_per_booking_within_their_business()
    {
        const string email = "manual@notify.test";
        var b = await Book(Day(5), email, "+91 92000 00006");
        var id = await BookingId(b.Ref);
        var owner = await Owner(Physio);

        var sent = await (await owner.PostAsync($"/api/bookings/{id}/reminders/email", null)).ReadAs<LogItem>();
        sent.Status.Should().Be("sent");
        sent.Channel.Should().Be("email");
        sent.BookingRef.Should().Be(b.Ref);
        factory.Email.To(email).Last().Subject.Should().StartWith("Reminder: Follow-up session");

        var wa = await (await owner.PostJson($"/api/bookings/{id}/reminders/whatsapp", new { text = "Hi Neha, see you soon!" })).ReadAs<LogItem>();
        wa.Channel.Should().Be("whatsApp");
        wa.Status.Should().Be("sent");
        wa.Recipient.Should().Be("+919200000006");
        wa.Preview.Should().Be("Hi Neha, see you soon!");

        var forBooking = await (await owner.GetAsync($"/api/bookings/{id}/reminders")).ReadAs<List<LogItem>>();
        forBooking.Select(r => r.Id).Should().Contain([sent.Id, wa.Id]);
        (await (await owner.GetAsync("/api/reminders/summary")).ReadAs<RemSummary>()).WhatsAppLast7Days.Should().BeGreaterThan(0);
        (await (await owner.GetAsync($"/api/reminders?channel=whatsApp&search={b.Ref}")).ReadAs<Paged<LogItem>>()).Items
            .Should().ContainSingle(r => r.Id == wa.Id);

        var noEmail = await Book(Day(5), null, "+91 92000 00016");
        var refused = await owner.PostAsync($"/api/bookings/{await BookingId(noEmail.Ref)}/reminders/email", null);
        refused.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await refused.ProblemCode()).Should().Be("no_email");

        // Another business sees none of it and cannot act on it.
        var salon = await Owner("glow-studio");
        (await (await salon.GetAsync($"/api/reminders?bookingId={id}")).ReadAs<Paged<LogItem>>()).Items.Should().BeEmpty();
        (await salon.PostAsync($"/api/bookings/{id}/reminders/email", null)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await salon.PostAsync($"/api/reminders/{sent.Id}/retry", null)).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Daily_summary_goes_to_the_owner_once_a_day()
    {
        var owner = await Owner(Physio);
        var s = await (await owner.GetAsync("/api/settings/reminders")).ReadAs<RemSettings>();
        var hour = TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, India).Hour;
        (await owner.PutJson("/api/settings/reminders", SettingsBody(s, summaryHour: hour))).EnsureSuccessStatusCode();

        await Dispatch();
        await Dispatch();
        var summaries = factory.Email.To(OwnerEmail).Where(m => m.Subject.StartsWith("Today at Revive Physio")).ToList();
        summaries.Should().ContainSingle();
        summaries[0].Html.Should().Contain("Open dashboard").And.Contain("https://book.example.test/app/");

        (await owner.PutJson("/api/settings/reminders", SettingsBody(s))).EnsureSuccessStatusCode();
    }
}
