using System.Net;
using System.Text;
using BookEase.Application.Features.Payments;
using BookEase.Infrastructure.Persistence;
using FluentAssertions;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BookEase.IntegrationTests;

public sealed record PayRow(Guid Id, string Provider, string Method, decimal Amount, decimal RefundedAmount, string Status);
public sealed record Checkout(string KeyId, string OrderId, long AmountSubunits, string Currency, string? Method);
public sealed record UpiInfo(string UpiId, string Uri, string? SubmittedReference);
public sealed record Instructions(Guid PaymentId, string Provider, string Method, decimal Amount, DateTimeOffset? ExpiresAt, Checkout? Razorpay, UpiInfo? Upi);
public sealed record PaidBooking(string Ref, string Status, DateTimeOffset StartAt, Guid StaffId, decimal TotalAmount, decimal PaidAmount, string PaymentStatus,
    decimal DepositAmount, decimal BalanceDue, DateTimeOffset? HoldExpiresAt, List<PayRow> Payments, Instructions? PendingPayment, bool CanPayOnline);
public sealed record PaymentItem(Guid Id, Guid? BookingId, string? BookingRef, string Provider, string Method, decimal Amount, decimal RefundedAmount,
    string Status, string? Reference);
public sealed record BookingMoney(Guid BookingId, string Ref, decimal Total, decimal Deposit, decimal Paid, decimal Due, string PaymentStatus,
    string BookingStatus, List<PaymentItem> Payments);
public sealed record PaySettings(bool AcceptCod, bool RequireDeposit, List<string> OnlineMethods, string? UpiId, string? RazorpayKeyId,
    bool RazorpayKeySecretSet, bool RazorpayWebhookSecretSet, string? RazorpayMode, string WebhookUrl);
public sealed record PayOptions(bool AcceptCod, bool RequireDeposit, List<string> OnlineMethods, bool RazorpayEnabled, bool ManualUpi, int HoldMinutes);
public sealed record PayService(Guid Id, string Name, decimal Price, decimal DepositAmount, List<Guid> StaffIds);
public sealed record PayBusiness(string Slug, List<PayService> Services, PayOptions Payments);
public sealed record MethodTotal(string Method, decimal Amount, int Count);
public sealed record DailyTotal(string Date, decimal Cash, decimal Upi, decimal Online, decimal Refunds);
public sealed record PaySummary(decimal Collected, decimal Refunded, decimal Net, int PaymentsCount, List<MethodTotal> ByMethod, List<DailyTotal> Daily,
    decimal ToCollectAmount, List<PaymentItem> AwaitingConfirmation);
public sealed record Check(bool Ok, string Message);

/// <summary>Phase 4 payments against SQL Server with a fake Razorpay. Revive Physio: "Follow-up session" ₹800 (no deposit),
/// "6-session pack" ₹4500 with a 50% deposit. Glow Studio: "Hair colour &amp; gloss" ₹2400 with a 20% deposit.
/// Each test books on its own day (≥ +5) so they don't collide.</summary>
public class PaymentsApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string Physio = "revive-physio";
    private const string Salon = "glow-studio";
    private const string KeyId = "rzp_test_ABCDEFGH12345678";
    private const string KeySecret = "test-key-secret";
    private const string WebhookSecret = "test-webhook-secret";
    private static readonly TimeZoneInfo India = TimeZoneInfo.FindSystemTimeZoneById("Asia/Kolkata");

    /// <summary>n-th open day from today + 5. Revive Physio is closed on Sundays, Glow Studio on Mondays.</summary>
    private static string Day(int n, DayOfWeek closed = DayOfWeek.Sunday)
    {
        var d = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, India).DateTime).AddDays(5);
        for (var found = 0; ; d = d.AddDays(1))
            if (d.DayOfWeek != closed && found++ == n) return d.ToString("yyyy-MM-dd");
    }

    private static string SalonDay(int n) => Day(n, DayOfWeek.Monday);

    private async Task<HttpClient> Owner(string slug)
    {
        var c = factory.CreateClient();
        var auth = await (await c.PostJson("/api/auth/login", new { email = $"owner@{slug}.demo", password = ApiFactory.DemoPassword })).ReadAs<Auth>();
        c.UseToken(auth.AccessToken);
        return c;
    }

    private async Task<PaySettings> ConnectRazorpay(HttpClient owner, bool acceptCod = true, bool requireDeposit = false) =>
        await (await owner.PutJson("/api/settings/payments", new
        {
            acceptCod, requireDeposit, onlineMethods = new[] { "upi", "card", "netbanking", "wallet" }, upiId = (string?)null,
            razorpayKeyId = KeyId, razorpayKeySecret = KeySecret, razorpayWebhookSecret = WebhookSecret
        })).ReadAs<PaySettings>();

    private async Task<PayService> Service(string slug, string name) =>
        (await (await factory.CreateClient().GetAsync($"/api/public/b/{slug}")).ReadAs<PayBusiness>()).Services.First(s => s.Name == name);

    private async Task<DateTimeOffset> SlotAt(string slug, Guid serviceId, string date, string time) =>
        (await (await factory.CreateClient().GetAsync($"/api/public/b/{slug}/availability?serviceIds={serviceId}&date={date}")).ReadAs<Availability>())
        .Slots.First(s => s.Time == time).StartAt;

    /// <summary>Is this time offered for this staff member? (Services here have several staff; check the one booked.)</summary>
    private async Task<bool> SlotFree(string slug, Guid serviceId, string date, string time, Guid staffId) =>
        (await (await factory.CreateClient().GetAsync($"/api/public/b/{slug}/availability?serviceIds={serviceId}&date={date}&staffId={staffId}")).ReadAs<Availability>())
        .Slots.Any(s => s.Time == time);

    private Task<HttpResponseMessage> Book(string slug, Guid serviceId, DateTimeOffset startAt, string phone, string? method = null, string option = "full",
        Guid? staffId = null) =>
        factory.CreateClient().PostJson($"/api/public/b/{slug}/bookings", new
        {
            serviceId, staffId, startAt, website = "", notes = (string?)null, intake = (object?)null,
            client = new { name = "Pay Tester", phone, email = (string?)null },
            payment = method is null ? null : new { method, option }
        });

    private async Task<PaidBooking> Get(string reference) =>
        await (await factory.CreateClient().GetAsync($"/api/public/bookings/{reference}")).ReadAs<PaidBooking>();

    private static string Webhook(string evt, string orderId, string paymentId, long amount, string method = "upi") =>
        System.Text.Json.JsonSerializer.Serialize(new
        {
            entity = "event", account_id = "acc_test", @event = evt, contains = new[] { "payment" },
            payload = new { payment = new { entity = new { id = paymentId, entity = "payment", amount, currency = "INR", status = "captured", order_id = orderId, method } } },
            created_at = 1765000000
        });

    private Task<HttpResponseMessage> SendWebhook(string body, string? signature = null, string? eventId = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/webhooks/razorpay") { Content = new StringContent(body, Encoding.UTF8, "application/json") };
        request.Headers.Add("X-Razorpay-Signature", signature ?? RazorpaySignature.Compute(body, WebhookSecret));
        request.Headers.Add("X-Razorpay-Event-Id", eventId ?? "evt_" + Guid.NewGuid().ToString("N")[..14]);
        return factory.CreateClient().SendAsync(request);
    }

    private async Task Capture(PaidBooking b, string method = "upi")
    {
        var order = b.PendingPayment!.Razorpay!.OrderId;
        var paid = factory.Razorpay.Pay(order, method);
        (await SendWebhook(Webhook("payment.captured", order, paid.Id, paid.Amount, method))).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Razorpay_secrets_are_write_only_and_encrypted_at_rest()
    {
        var owner = await Owner(Physio);
        var saved = await ConnectRazorpay(owner);
        saved.RazorpayKeyId.Should().Be(KeyId);
        saved.RazorpayKeySecretSet.Should().BeTrue();
        saved.RazorpayWebhookSecretSet.Should().BeTrue();
        saved.RazorpayMode.Should().Be("test");
        saved.WebhookUrl.Should().EndWith("/api/webhooks/razorpay");

        var raw = await (await owner.GetAsync("/api/settings/payments")).Content.ReadAsStringAsync();
        raw.Should().NotContain(KeySecret).And.NotContain(WebhookSecret);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var row = await db.PaymentSettings.IgnoreQueryFilters().SingleAsync(s => s.RazorpayKeyId == KeyId);
            row.RazorpayKeySecretEncrypted.Should().NotBeNullOrEmpty().And.NotContain(KeySecret);
            row.RazorpayWebhookSecretEncrypted.Should().NotContain(WebhookSecret);
        }

        // null keeps the stored secret; the connection check uses it.
        var kept = await (await owner.PutJson("/api/settings/payments", new
        {
            acceptCod = true, requireDeposit = false, onlineMethods = new[] { "upi", "card" }, upiId = (string?)null,
            razorpayKeyId = KeyId, razorpayKeySecret = (string?)null, razorpayWebhookSecret = (string?)null
        })).ReadAs<PaySettings>();
        kept.RazorpayKeySecretSet.Should().BeTrue();
        (await (await owner.PostAsync("/api/settings/payments/razorpay/check", null)).ReadAs<Check>()).Ok.Should().BeTrue();
        await ConnectRazorpay(owner);

        // Cards, netbanking and wallets are refused without Razorpay keys.
        var salon = await Owner(Salon);
        var bad = await salon.PutJson("/api/settings/payments", new
        {
            acceptCod = true, requireDeposit = false, onlineMethods = new[] { "card" }, upiId = (string?)null,
            razorpayKeyId = (string?)null, razorpayKeySecret = (string?)null, razorpayWebhookSecret = (string?)null
        });
        bad.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await bad.Content.ReadAsStringAsync()).Should().Contain("onlineMethods");
    }

    [Fact]
    public async Task Card_booking_holds_the_slot_until_a_signed_webhook_confirms_it()
    {
        await ConnectRazorpay(await Owner(Physio));
        var service = await Service(Physio, "Follow-up session");
        var date = Day(0);
        var start = await SlotAt(Physio, service.Id, date, "10:00");

        var created = await Book(Physio, service.Id, start, "+91 91000 00001", "card");
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var b = await created.ReadAs<PaidBooking>();
        b.Status.Should().Be("pendingPayment");
        b.HoldExpiresAt.Should().BeCloseTo(DateTimeOffset.UtcNow.AddMinutes(10), TimeSpan.FromMinutes(1));
        b.PendingPayment!.Razorpay!.AmountSubunits.Should().Be(80000);
        b.PendingPayment.Razorpay.KeyId.Should().Be(KeyId);
        b.PendingPayment.Razorpay.Method.Should().Be("card");
        factory.Razorpay.Orders[b.PendingPayment.Razorpay.OrderId].Receipt.Should().Be(b.Ref);

        // The held slot is not offered to anyone else.
        (await SlotFree(Physio, service.Id, date, "10:00", b.StaffId)).Should().BeFalse();

        var order = b.PendingPayment.Razorpay.OrderId;
        var paid = factory.Razorpay.Pay(order, "card");
        var body = Webhook("payment.captured", order, paid.Id, paid.Amount, "card");
        (await SendWebhook(body, signature: "deadbeef")).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await Get(b.Ref)).Status.Should().Be("pendingPayment");

        var eventId = "evt_" + Guid.NewGuid().ToString("N")[..14];
        var ok = await SendWebhook(body, eventId: eventId);
        (await ok.Content.ReadAsStringAsync()).Should().Contain("processed");
        var dup = await SendWebhook(body, eventId: eventId);
        dup.StatusCode.Should().Be(HttpStatusCode.OK);
        (await dup.Content.ReadAsStringAsync()).Should().Contain("duplicate");
        // A second delivery of the same capture under another event id is harmless too (order.paid).
        (await SendWebhook(body.Replace("payment.captured", "order.paid"))).StatusCode.Should().Be(HttpStatusCode.OK);

        var after = await Get(b.Ref);
        after.Status.Should().Be("confirmed");
        after.HoldExpiresAt.Should().BeNull();
        after.PaidAmount.Should().Be(800);
        after.PaymentStatus.Should().Be("paid");
        after.PendingPayment.Should().BeNull();
        after.Payments.Should().ContainSingle(p => p.Status == "succeeded" && p.Method == "card");
    }

    [Fact]
    public async Task Checkout_callback_is_verified_by_signature_and_a_server_side_fetch()
    {
        await ConnectRazorpay(await Owner(Physio));
        var service = await Service(Physio, "Follow-up session");
        var b = await (await Book(Physio, service.Id, await SlotAt(Physio, service.Id, Day(1), "11:00"), "+91 91000 00002", "upi")).ReadAs<PaidBooking>();
        var order = b.PendingPayment!.Razorpay!.OrderId;
        var paid = factory.Razorpay.Pay(order, "upi", status: "authorized");

        var forged = await factory.CreateClient().PostJson("/api/public/payments/razorpay/verify",
            new { razorpayOrderId = order, razorpayPaymentId = paid.Id, razorpaySignature = RazorpaySignature.Compute($"{order}|{paid.Id}", "wrong") });
        forged.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var verified = await (await factory.CreateClient().PostJson("/api/public/payments/razorpay/verify",
                new { razorpayOrderId = order, razorpayPaymentId = paid.Id, razorpaySignature = RazorpaySignature.Compute($"{order}|{paid.Id}", KeySecret) }))
            .ReadAs<PaidBooking>();
        verified.Status.Should().Be("confirmed"); // authorised payment was captured server-side
        verified.PaymentStatus.Should().Be("paid");
        factory.Razorpay.Payments[paid.Id].Status.Should().Be("captured");
    }

    [Fact]
    public async Task Deposit_now_and_the_balance_later()
    {
        await ConnectRazorpay(await Owner(Physio));
        var pack = await Service(Physio, "6-session pack");
        pack.DepositAmount.Should().Be(2250);
        var b = await (await Book(Physio, pack.Id, await SlotAt(Physio, pack.Id, Day(2), "12:00"), "+91 91000 00003", "upi", "deposit")).ReadAs<PaidBooking>();
        b.DepositAmount.Should().Be(2250);
        b.PendingPayment!.Amount.Should().Be(2250);
        await Capture(b);

        var partly = await Get(b.Ref);
        partly.Status.Should().Be("confirmed");
        partly.PaymentStatus.Should().Be("partial");
        partly.BalanceDue.Should().Be(2250);
        partly.CanPayOnline.Should().BeTrue();

        var balance = await (await factory.CreateClient().PostJson($"/api/public/bookings/{b.Ref}/pay", new { method = "card", option = "full" })).ReadAs<PaidBooking>();
        balance.PendingPayment!.Amount.Should().Be(2250);
        balance.Status.Should().Be("confirmed"); // already confirmed: paying the balance doesn't hold anything
        await Capture(balance, "card");

        var full = await Get(b.Ref);
        full.PaymentStatus.Should().Be("paid");
        full.BalanceDue.Should().Be(0);
        full.CanPayOnline.Should().BeFalse();
        (await factory.CreateClient().PostJson($"/api/public/bookings/{b.Ref}/pay", new { method = "card", option = "full" }))
            .StatusCode.Should().Be(HttpStatusCode.Conflict);
    }

    private async Task ExpireHold(string reference, bool runJob = true)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Bookings.IgnoreQueryFilters().Where(x => x.Ref == reference)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.HoldExpiresAt, DateTimeOffset.UtcNow.AddMinutes(-1)));
        if (runJob) (await scope.ServiceProvider.GetRequiredService<ISender>().Send(new ReleaseExpiredHoldsCommand())).Should().BeGreaterThan(0);
    }

    [Fact]
    public async Task Expired_hold_frees_the_slot_and_a_late_payment_rebooks_it_or_is_refunded()
    {
        await ConnectRazorpay(await Owner(Physio));
        var service = await Service(Physio, "Follow-up session");
        var date = Day(3);

        // 1) Hold runs out, nobody takes the slot, the payment lands late: the booking comes back.
        var a = await (await Book(Physio, service.Id, await SlotAt(Physio, service.Id, date, "14:00"), "+91 91000 00004", "card")).ReadAs<PaidBooking>();
        await ExpireHold(a.Ref);
        (await Get(a.Ref)).Status.Should().Be("cancelled");
        (await SlotFree(Physio, service.Id, date, "14:00", a.StaffId)).Should().BeTrue();
        (await factory.CreateClient().PostJson($"/api/public/bookings/{a.Ref}/pay", new { method = "card", option = "full" }))
            .StatusCode.Should().Be(HttpStatusCode.Conflict);
        await Capture(a, "card");
        var back = await Get(a.Ref);
        back.Status.Should().Be("confirmed");
        back.PaymentStatus.Should().Be("paid");

        // 2) Hold runs out and someone else books the time: the late payment is refunded in full.
        var start = await SlotAt(Physio, service.Id, date, "16:00");
        var b = await (await Book(Physio, service.Id, start, "+91 91000 00005", "card")).ReadAs<PaidBooking>();
        await ExpireHold(b.Ref);
        (await Book(Physio, service.Id, start, "+91 91000 00006", staffId: b.StaffId)).StatusCode.Should().Be(HttpStatusCode.Created);
        await Capture(b, "card");
        var lost = await Get(b.Ref);
        lost.Status.Should().Be("cancelled");
        lost.PaymentStatus.Should().Be("refunded");
        lost.Payments.Should().ContainSingle(p => p.Status == "refunded" && p.RefundedAmount == 800);
        factory.Razorpay.Refunds.Should().Contain(r => r.Amount == 80000);

        // 3) Hold lapsed but the job hasn't run yet: availability already offers the time, someone takes it,
        //    and the late payment must not double-book — it is refunded and the booking cancelled.
        var late = await SlotAt(Physio, service.Id, date, "17:00");
        var c = await (await Book(Physio, service.Id, late, "+91 91000 00015", "card")).ReadAs<PaidBooking>();
        await ExpireHold(c.Ref, runJob: false);
        (await Book(Physio, service.Id, late, "+91 91000 00016", staffId: c.StaffId)).StatusCode.Should().Be(HttpStatusCode.Created);
        await Capture(c, "card");
        var bumped = await Get(c.Ref);
        bumped.Status.Should().Be("cancelled");
        bumped.PaymentStatus.Should().Be("refunded");
    }

    [Fact]
    public async Task Customer_cancellation_refunds_online_payments_per_policy()
    {
        var owner = await Owner(Physio);
        await ConnectRazorpay(owner);
        var pack = await Service(Physio, "6-session pack");
        var date = Day(4);

        var full = await (await Book(Physio, pack.Id, await SlotAt(Physio, pack.Id, date, "09:00"), "+91 91000 00007", "card")).ReadAs<PaidBooking>();
        await Capture(full, "card");
        (await factory.CreateClient().PostJson($"/api/public/bookings/{full.Ref}/cancel", new { phone = "+91 91000 00007", reason = "Can't make it" }))
            .StatusCode.Should().Be(HttpStatusCode.OK);
        var refunded = await Get(full.Ref);
        refunded.PaymentStatus.Should().Be("refunded");
        refunded.PaidAmount.Should().Be(0);

        // Non-refundable deposits: only the part above the deposit comes back.
        var policies = await (await owner.GetAsync("/api/settings/policies")).ReadAs<Dictionary<string, object>>();
        var keep = new Dictionary<string, object>(policies) { ["keepDepositOnCancel"] = true };
        (await owner.PutJson("/api/settings/policies", keep)).StatusCode.Should().Be(HttpStatusCode.OK);
        try
        {
            var kept = await (await Book(Physio, pack.Id, await SlotAt(Physio, pack.Id, date, "13:00"), "+91 91000 00008", "card")).ReadAs<PaidBooking>();
            await Capture(kept, "card");
            await factory.CreateClient().PostJson($"/api/public/bookings/{kept.Ref}/cancel", new { phone = "+91 91000 00008", reason = (string?)null });
            var after = await Get(kept.Ref);
            after.PaidAmount.Should().Be(2250);
            after.PaymentStatus.Should().Be("partial");
            after.Payments.Single().RefundedAmount.Should().Be(2250);
        }
        finally
        {
            await owner.PutJson("/api/settings/policies", new Dictionary<string, object>(policies) { ["keepDepositOnCancel"] = false });
        }
    }

    [Fact]
    public async Task Pay_at_venue_then_mark_paid_and_refund_from_the_dashboard()
    {
        var owner = await Owner(Salon);
        var service = await Service(Salon, "Hair colour & gloss");
        var b = await (await Book(Salon, service.Id, await SlotAt(Salon, service.Id, SalonDay(5), "11:00"), "+91 91000 00009")).ReadAs<PaidBooking>();
        b.Status.Should().Be("confirmed");
        b.PendingPayment.Should().BeNull();
        b.BalanceDue.Should().Be(2400);

        var detail = await (await owner.GetAsync($"/api/bookings?search={b.Ref}")).ReadAs<Paged<BookingItem>>();
        var bookingId = detail.Items.Single().Id;
        var money = await (await owner.GetAsync($"/api/bookings/{bookingId}/payments")).ReadAs<BookingMoney>();
        money.Due.Should().Be(2400);
        money.Deposit.Should().Be(480);

        money = await (await owner.PostJson($"/api/payments/{bookingId}/mark-paid", new { amount = 400, method = "cash", reference = (string?)null, paymentId = (Guid?)null }))
            .ReadAs<BookingMoney>();
        money.PaymentStatus.Should().Be("partial");
        (await owner.PostJson($"/api/payments/{bookingId}/mark-paid", new { amount = 5000, method = "cash", reference = (string?)null, paymentId = (Guid?)null }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        money = await (await owner.PostJson($"/api/payments/{bookingId}/mark-paid", new { amount = (decimal?)null, method = "upi", reference = "UTR998877", paymentId = (Guid?)null }))
            .ReadAs<BookingMoney>();
        money.PaymentStatus.Should().Be("paid");
        money.Payments.Should().Contain(p => p.Provider == "upiManual" && p.Amount == 2000 && p.Reference == "UTR998877");
        var nothing = await owner.PostJson($"/api/payments/{bookingId}/mark-paid", new { amount = (decimal?)null, method = "cash", reference = (string?)null, paymentId = (Guid?)null });
        (await nothing.ProblemCode()).Should().Be("nothing_due");

        var cash = money.Payments.Single(p => p.Provider == "cash");
        money = await (await owner.PostJson($"/api/payments/{cash.Id}/refund", new { amount = 150, reason = "Shorter session" })).ReadAs<BookingMoney>();
        money.Paid.Should().Be(2250);
        money.PaymentStatus.Should().Be("partial");
        (await owner.PostJson($"/api/payments/{cash.Id}/refund", new { amount = 300, reason = (string?)null }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest); // only 250 left on that payment

        var history = await (await owner.GetAsync($"/api/bookings/{bookingId}")).ReadAs<BookingDetail>();
        history.History.Select(h => h.Action).Should().Contain(new[] { "payment_succeeded", "payment_refunded" });

        var list = await (await owner.GetAsync($"/api/payments?search={b.Ref}")).ReadAs<Paged<PaymentItem>>();
        list.Total.Should().Be(2);
    }

    [Fact]
    public async Task Manual_upi_waits_for_the_owner_to_confirm()
    {
        var owner = await Owner(Salon);
        var settings = await (await owner.PutJson("/api/settings/payments", new
        {
            acceptCod = true, requireDeposit = false, onlineMethods = new[] { "upi" }, upiId = "glowstudio@okaxis",
            razorpayKeyId = (string?)null, razorpayKeySecret = (string?)null, razorpayWebhookSecret = (string?)null
        })).ReadAs<PaySettings>();
        settings.OnlineMethods.Should().Equal("upi");

        var options = (await (await factory.CreateClient().GetAsync($"/api/public/b/{Salon}")).ReadAs<PayBusiness>()).Payments;
        options.ManualUpi.Should().BeTrue();
        options.OnlineMethods.Should().Equal("upi");

        var service = await Service(Salon, "Hair colour & gloss");
        var b = await (await Book(Salon, service.Id, await SlotAt(Salon, service.Id, SalonDay(6), "12:00"), "+91 91000 00010", "upi", "deposit")).ReadAs<PaidBooking>();
        b.Status.Should().Be("confirmed"); // no gateway to wait for: the owner confirms the money later
        b.PendingPayment!.Upi!.Uri.Should().StartWith("upi://pay?pa=glowstudio%40okaxis").And.Contain("am=480.00").And.Contain("tn=" + b.Ref);

        var withRef = await (await factory.CreateClient().PostJson($"/api/public/bookings/{b.Ref}/upi-reference",
            new { paymentId = b.PendingPayment.PaymentId, reference = "412345678901" })).ReadAs<PaidBooking>();
        withRef.PendingPayment!.Upi!.SubmittedReference.Should().Be("412345678901");

        var summary = await (await owner.GetAsync("/api/payments/summary")).ReadAs<PaySummary>();
        var waiting = summary.AwaitingConfirmation.Should().ContainSingle(p => p.BookingRef == b.Ref).Subject;
        waiting.Reference.Should().Be("412345678901");

        var money = await (await owner.PostJson($"/api/payments/{waiting.BookingId}/mark-paid",
            new { amount = (decimal?)null, method = "upi", reference = (string?)null, paymentId = waiting.Id })).ReadAs<BookingMoney>();
        money.Paid.Should().Be(480);
        money.PaymentStatus.Should().Be("partial");
        (await Get(b.Ref)).PendingPayment.Should().BeNull();
    }

    [Fact]
    public async Task Online_only_and_deposit_rules_are_enforced_and_gateway_failures_free_the_slot()
    {
        var owner = await Owner(Physio);
        var pack = await Service(Physio, "6-session pack");
        var followUp = await Service(Physio, "Follow-up session");
        var date = Day(7);
        try
        {
            await ConnectRazorpay(owner, acceptCod: false);
            var noCod = await Book(Physio, followUp.Id, await SlotAt(Physio, followUp.Id, date, "10:00"), "+91 91000 00011");
            (await noCod.ProblemCode()).Should().Be("payment_required");

            await ConnectRazorpay(owner, acceptCod: true, requireDeposit: true);
            var noDeposit = await Book(Physio, pack.Id, await SlotAt(Physio, pack.Id, date, "10:00"), "+91 91000 00012");
            (await noDeposit.ProblemCode()).Should().Be("deposit_required");
            // A service without a deposit can still be paid at the venue.
            (await Book(Physio, followUp.Id, await SlotAt(Physio, followUp.Id, date, "15:00"), "+91 91000 00013")).StatusCode.Should().Be(HttpStatusCode.Created);

            factory.Razorpay.FailOrders = true;
            var packAt = await SlotAt(Physio, pack.Id, date, "11:00");
            var down = await Book(Physio, pack.Id, packAt, "+91 91000 00014", "card", "deposit");
            down.StatusCode.Should().Be(HttpStatusCode.BadGateway);
            (await down.ProblemCode()).Should().Be("gateway_error");
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Bookings.IgnoreQueryFilters().Where(x => x.ServiceId == pack.Id && x.StartAt == packAt)
                .Select(x => x.Status).ToListAsync()).Should().OnlyContain(st => st == BookEase.Domain.Enums.BookingStatus.Cancelled);
        }
        finally
        {
            factory.Razorpay.FailOrders = false;
            await ConnectRazorpay(owner);
        }
    }

    [Fact]
    public async Task Payments_are_tenant_isolated_and_the_summary_adds_up()
    {
        var physio = await Owner(Physio);
        var salon = await Owner(Salon);
        var physioPayments = await (await physio.GetAsync("/api/payments?pageSize=5&status=succeeded")).ReadAs<Paged<PaymentItem>>();
        physioPayments.Items.Should().NotBeEmpty(); // demo history is paid at the venue

        var target = physioPayments.Items.First(p => p.BookingId != null);
        (await salon.PostJson($"/api/payments/{target.Id}/refund", new { amount = 1, reason = (string?)null })).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await salon.GetAsync($"/api/bookings/{target.BookingId}/payments")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        var salonList = await (await salon.GetAsync("/api/payments?pageSize=200")).ReadAs<Paged<PaymentItem>>();
        salonList.Items.Should().NotContain(p => p.Id == target.Id);

        var summary = await (await physio.GetAsync("/api/payments/summary")).ReadAs<PaySummary>();
        summary.Daily.Should().HaveCount(7);
        summary.Collected.Should().BeGreaterThan(0);
        summary.Net.Should().Be(summary.Collected - summary.Refunded);
        summary.ByMethod.Sum(m => m.Amount).Should().Be(summary.Net);
        summary.Daily.Sum(d => d.Cash + d.Upi + d.Online).Should().Be(summary.Net);
        (await physio.GetAsync("/api/payments/summary?from=2026-01-01&to=2026-12-31")).StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }
}
