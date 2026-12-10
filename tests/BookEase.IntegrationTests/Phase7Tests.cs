using System.Net;
using System.Text;
using System.Text.Json;
using BookEase.Application.Features.Billing;
using BookEase.Application.Features.Notifications;
using BookEase.Application.Features.Payments;
using BookEase.Domain.Enums;
using BookEase.Infrastructure.Persistence;
using FluentAssertions;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BookEase.IntegrationTests;

public sealed record PackageRow(Guid Id, string Name, Guid? ServiceId, string? ServiceName, int Sessions, decimal Price, int ValidityDays, bool Active, int SoldCount);
public sealed record Redemption(Guid BookingId, string Ref, string Status);
public sealed record ClientPackageRow(Guid Id, Guid ClientId, Guid PackageId, string Name, int SessionsTotal, int SessionsLeft, decimal PricePaid,
    DateTimeOffset? ExpiresAt, string Status, List<Redemption> Redemptions);
public sealed record PackageMoney(Guid BookingId, decimal Total, decimal Paid, decimal Due, string PaymentStatus, Guid? ClientPackageId, string? PackageName);

public sealed record PublicReview(Guid Id, int Rating, string? Comment, string ClientName, string ServiceName);
public sealed record ReviewSummary(decimal Average, int Count, List<int> Breakdown, List<PublicReview> Recent);
public sealed record ReviewedBusiness(string Slug, ReviewSummary? Reviews, bool ShowBadge);
public sealed record MyReview(int Rating, string? Comment);
public sealed record ReviewedBooking(string Ref, string Status, bool CanReview, MyReview? Review);
public sealed record ReviewItem(Guid Id, Guid BookingId, string BookingRef, int Rating, string? Comment, bool IsPublished, string ClientName);
public sealed record ReviewList(ReviewSummary Summary, Paged<ReviewItem> Page);

public sealed record Totals(int Bookings, int Completed, int Cancelled, int NoShows, decimal BookedValue, decimal Collected, decimal AverageValue,
    int NewClients, int ReturningClients);
public sealed record Day(string Date, int Bookings, decimal BookedValue, decimal Collected);
public sealed record Slice(Guid? Id, string Name, int Bookings, decimal BookedValue);
public sealed record AnalyticsResult(string From, string To, Totals Totals, Totals Previous, List<Day> Days, List<Slice> ByService, List<Slice> ByStaff,
    int OnlineBookings, int ManualBookings, List<List<int>> Heatmap);

public sealed record Usage(int StaffCount, int StaffLimit, int BookingsThisMonth, int BookingsLimit, bool LimitsEnforced);
public sealed record Sub(Guid Id, string Interval, string Status, decimal Amount, DateTimeOffset? CurrentPeriodEnd, bool CancelAtPeriodEnd);
public sealed record BillingInfo(string Plan, Usage Usage, Sub? Subscription, bool OnlineUpgradeAvailable);
public sealed record CheckoutInfo(string KeyId, string SubscriptionId, decimal Amount, string Currency);

public sealed record AdminStats(int Businesses, int ActiveBusinesses, int ProBusinesses, decimal Mrr, int ActiveSubscriptions, List<AdminDay> Last30Days);
public sealed record AdminDay(string Date, int Signups, int Bookings);
public sealed record AdminBusiness(Guid Id, string Slug, string Name, string Trade, string Plan, bool IsActive, string? OwnerEmail, int Staff);
public sealed record AdminAudit(string Action, string? Data);
public sealed record AdminDetail(AdminBusiness Business, int Clients, int BookingsTotal, List<Sub> Subscriptions, List<AdminAudit> PlatformActions);

internal static class Phase7
{
    public static readonly TimeZoneInfo India = TimeZoneInfo.FindSystemTimeZoneById("Asia/Kolkata");
    public static DateOnly LocalToday => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, India).DateTime);
    public static DateTimeOffset At(DateOnly d, string hhmm) => new(d.ToDateTime(TimeOnly.Parse(hhmm)), TimeSpan.FromHours(5.5));

    /// <summary>n-th Mon–Sat day from today + 20 (clear of the seeded history and other test classes' writes).</summary>
    public static DateOnly WorkingDay(int n)
    {
        var d = LocalToday.AddDays(20);
        for (var found = 0; ; d = d.AddDays(1))
            if (d.DayOfWeek != DayOfWeek.Sunday && found++ == n) return d;
    }

    public static async Task<HttpClient> Login(ApiFactory factory, string email)
    {
        var c = factory.CreateClient();
        var auth = await (await c.PostJson("/api/auth/login", new { email, password = ApiFactory.DemoPassword })).ReadAs<Auth>();
        c.UseToken(auth.AccessToken);
        return c;
    }

    public static Task<HttpClient> Owner(ApiFactory factory, string slug) => Login(factory, $"owner@{slug}.demo");

    public static object Manual(Guid serviceId, Guid staffId, DateTimeOffset startAt, string phone, Guid? clientId = null) => new
    {
        serviceId, staffId, startAt, clientId, allowOutsideHours = true, status = "confirmed", notes = (string?)null, intake = (object?)null,
        newClient = clientId is null ? new { name = "Package Client " + phone[^4..], phone, email = (string?)null } : null
    };

    public static async Task<T> Db<T>(ApiFactory factory, Func<AppDbContext, Task<T>> work)
    {
        using var scope = factory.Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    public static async Task<T> Send<T>(ApiFactory factory, IRequest<T> request)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ISender>().Send(request);
    }
}

/// <summary>Phase 7: packages, reviews and analytics.</summary>
public class PackagesReviewsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string Physio = "revive-physio";
    private const string Salon = "glow-studio";

    [Fact]
    public async Task Package_is_sold_as_a_payment_redeemed_on_a_booking_and_given_back_on_cancel()
    {
        var c = await Phase7.Owner(factory, Physio);
        var services = await (await c.GetAsync("/api/services")).ReadAs<List<ServiceRow>>();
        var followUp = services.First(s => s.Name == "Follow-up session");
        var other = services.First(s => s.Id != followUp.Id && s.StaffIds.Intersect(followUp.StaffIds).Any());
        var staffId = followUp.StaffIds.Intersect(other.StaffIds).First();

        var created = await c.PostJson("/api/packages", new { name = "Follow-up × 3", serviceId = followUp.Id, sessions = 3, price = 1500, validityDays = 60, active = true });
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var package = await created.ReadAs<PackageRow>();
        package.ServiceName.Should().Be(followUp.Name);
        (await c.PostJson("/api/packages", new { name = "", serviceId = (Guid?)null, sessions = 0, price = -1, validityDays = 0, active = true }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var booking = (await (await c.PostJson("/api/bookings", Phase7.Manual(followUp.Id, staffId, Phase7.At(Phase7.WorkingDay(0), "10:00"), "+91 94000 00001")))
            .ReadAs<BookingDetail>()).Booking;

        // Sell: a client package plus a payment with no booking.
        var sold = await (await c.PostJson($"/api/clients/{booking.ClientId}/packages", new { packageId = package.Id, method = "upi", reference = "UTR123456" }))
            .ReadAs<ClientPackageRow>();
        sold.Should().Match<ClientPackageRow>(p => p.SessionsTotal == 3 && p.SessionsLeft == 3 && p.PricePaid == 1500 && p.Status == "active" && p.ExpiresAt != null);
        var payments = await (await c.GetAsync("/api/payments?search=9400000001")).ReadAs<Paged<PaymentItem>>();
        payments.Items.Should().ContainSingle(p => p.BookingId == null && p.Amount == 1500 && p.Method == "upi");

        // Redeem on the booking: paid in full, one session used.
        var options = await (await c.GetAsync($"/api/bookings/{booking.Id}/package-options")).ReadAs<List<ClientPackageRow>>();
        options.Should().ContainSingle(o => o.Id == sold.Id);
        var money = await (await c.PostJson($"/api/bookings/{booking.Id}/redeem-package", new { clientPackageId = sold.Id })).ReadAs<PackageMoney>();
        money.Should().Match<PackageMoney>(m => m.Paid == m.Total && m.Due == 0 && m.PaymentStatus == "paid" && m.PackageName == "Follow-up × 3");
        (await (await c.PostJson($"/api/bookings/{booking.Id}/redeem-package", new { clientPackageId = sold.Id })).ProblemCode()).Should().Be("already_redeemed");

        var after = (await (await c.GetAsync($"/api/clients/{booking.ClientId}/packages")).ReadAs<List<ClientPackageRow>>()).Single();
        after.SessionsLeft.Should().Be(2);
        after.Redemptions.Should().ContainSingle(r => r.BookingId == booking.Id);

        // Cancelling gives the session back and clears the payment.
        (await c.PatchAsync($"/api/bookings/{booking.Id}/status", Json(new { status = "cancelled", reason = "test" }))).EnsureSuccessStatusCode();
        var restored = (await (await c.GetAsync($"/api/clients/{booking.ClientId}/packages")).ReadAs<List<ClientPackageRow>>()).Single();
        restored.SessionsLeft.Should().Be(3);
        var cancelledMoney = await (await c.GetAsync($"/api/bookings/{booking.Id}/payments")).ReadAs<PackageMoney>();
        cancelledMoney.ClientPackageId.Should().BeNull();
        cancelledMoney.Paid.Should().Be(0);

        // A package for one service can't pay for another.
        var otherBooking = (await (await c.PostJson("/api/bookings", Phase7.Manual(other.Id, staffId, Phase7.At(Phase7.WorkingDay(0), "15:00"), "x", booking.ClientId)))
            .ReadAs<BookingDetail>()).Booking;
        (await (await c.GetAsync($"/api/bookings/{otherBooking.Id}/package-options")).ReadAs<List<ClientPackageRow>>()).Should().BeEmpty();
        (await (await c.PostJson($"/api/bookings/{otherBooking.Id}/redeem-package", new { clientPackageId = sold.Id })).ProblemCode()).Should().Be("wrong_service");

        // Sold packages can't be deleted (turn them off instead); other businesses can't see them.
        (await (await c.DeleteAsync($"/api/packages/{package.Id}")).ProblemCode()).Should().Be("in_use");
        var salon = await Phase7.Owner(factory, Salon);
        (await salon.GetAsync($"/api/clients/{booking.ClientId}/packages")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await (await salon.GetAsync("/api/packages")).ReadAs<List<PackageRow>>()).Should().NotContain(p => p.Id == package.Id);
        (await salon.PostJson($"/api/bookings/{otherBooking.Id}/redeem-package", new { clientPackageId = sold.Id })).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Client_reviews_a_completed_booking_once_and_the_owner_can_hide_it()
    {
        var target = await Phase7.Db(factory, db => db.Bookings.IgnoreQueryFilters()
            .Where(b => b.Status == BookingStatus.Completed && db.Businesses.Any(x => x.Id == b.BusinessId && x.Slug == Salon)
                        && !db.Reviews.IgnoreQueryFilters().Any(r => r.BookingId == b.Id))
            .Select(b => new { b.Ref, b.Client.Phone }).FirstAsync());
        var upcoming = await Phase7.Db(factory, db => db.Bookings.IgnoreQueryFilters()
            .Where(b => b.Status == BookingStatus.Confirmed && b.StartAt > DateTimeOffset.UtcNow && db.Businesses.Any(x => x.Id == b.BusinessId && x.Slug == Salon))
            .Select(b => new { b.Ref, b.Client.Phone }).FirstAsync());
        var anon = factory.CreateClient();

        var before = await (await anon.GetAsync($"/api/public/b/{Salon}")).ReadAs<ReviewedBusiness>();
        before.Reviews!.Count.Should().BeGreaterThan(0);
        before.Reviews.Breakdown.Should().HaveCount(5);
        before.Reviews.Breakdown.Sum().Should().Be(before.Reviews.Count);
        before.Reviews.Recent.Should().OnlyContain(r => !string.IsNullOrEmpty(r.Comment) && r.ClientName.Length > 0);
        before.ShowBadge.Should().BeFalse("demo businesses are on Pro");

        (await (await anon.GetAsync($"/api/public/bookings/{target.Ref}")).ReadAs<ReviewedBooking>()).CanReview.Should().BeTrue();
        (await anon.PostJson($"/api/public/bookings/{target.Ref}/review", new { phone = "+91 90000 00000", rating = 5, comment = "x" }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await anon.PostJson($"/api/public/bookings/{target.Ref}/review", new { phone = target.Phone, rating = 6, comment = "x" }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await (await anon.PostJson($"/api/public/bookings/{upcoming.Ref}/review", new { phone = upcoming.Phone, rating = 4, comment = (string?)null }))
            .ProblemCode()).Should().Be("not_completed");

        var reviewed = await (await anon.PostJson($"/api/public/bookings/{target.Ref}/review", new { phone = target.Phone, rating = 5, comment = "  Brilliant, thank you!  " }))
            .ReadAs<ReviewedBooking>();
        reviewed.CanReview.Should().BeFalse();
        reviewed.Review.Should().Be(new MyReview(5, "Brilliant, thank you!"));
        (await (await anon.PostJson($"/api/public/bookings/{target.Ref}/review", new { phone = target.Phone, rating = 1, comment = "again" }))
            .ProblemCode()).Should().Be("already_reviewed");

        var withNew = await (await anon.GetAsync($"/api/public/b/{Salon}")).ReadAs<ReviewedBusiness>();
        withNew.Reviews!.Count.Should().Be(before.Reviews.Count + 1);

        // Owner sees every review (hidden ones too) and can hide one from the public page.
        var owner = await Phase7.Owner(factory, Salon);
        var list = await (await owner.GetAsync("/api/reviews?pageSize=100")).ReadAs<ReviewList>();
        var mine = list.Page.Items.Single(r => r.BookingRef == target.Ref); // newest first
        (await (await owner.GetAsync("/api/reviews?published=false")).ReadAs<ReviewList>()).Page.Items
            .Should().ContainSingle("the seed hides one low rating").Which.Rating.Should().BeLessThanOrEqualTo(3);
        list.Summary.Count.Should().Be(withNew.Reviews.Count);

        var hidden = await (await owner.PutJson($"/api/reviews/{mine.Id}/published", new { isPublished = false })).ReadAs<ReviewItem>();
        hidden.IsPublished.Should().BeFalse();
        var publicPage = await (await anon.GetAsync($"/api/public/b/{Salon}/reviews?pageSize=50")).ReadAs<Paged<PublicReview>>();
        publicPage.Total.Should().Be(before.Reviews.Count);
        publicPage.Items.Should().NotContain(r => r.Id == mine.Id);
        (await (await owner.GetAsync("/api/reviews?published=false")).ReadAs<ReviewList>()).Page.Items.Should().Contain(r => r.Id == mine.Id);

        // Other tenants can't touch it.
        var physio = await Phase7.Owner(factory, Physio);
        (await physio.PutJson($"/api/reviews/{mine.Id}/published", new { isPublished = true })).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Review_request_goes_out_after_a_completed_booking_once()
    {
        var owner = await Phase7.Owner(factory, Physio);
        var services = await (await owner.GetAsync("/api/services")).ReadAs<List<ServiceRow>>();
        var followUp = services.First(s => s.Name == "Follow-up session");
        var booking = (await (await owner.PostJson("/api/bookings", new
        {
            serviceId = followUp.Id, staffId = followUp.StaffIds[0], startAt = Phase7.At(Phase7.WorkingDay(1), "11:00"), clientId = (Guid?)null,
            allowOutsideHours = true, status = "confirmed", notes = (string?)null, intake = (object?)null,
            newClient = new { name = "Riya Review", phone = "+91 94100 00001", email = "riya.review@example.com" }
        })).ReadAs<BookingDetail>()).Booking;

        // As if it happened yesterday and was marked completed.
        var start = DateTimeOffset.UtcNow.AddDays(-1);
        await Phase7.Db(factory, db => db.Bookings.IgnoreQueryFilters().Where(b => b.Id == booking.Id).ExecuteUpdateAsync(s => s
            .SetProperty(b => b.StartAt, start).SetProperty(b => b.EndAt, start.AddMinutes(30)).SetProperty(b => b.Status, BookingStatus.Completed)));

        await Phase7.Send(factory, new DispatchNotificationsCommand());
        var mail = factory.Email.To("riya.review@example.com").Where(m => m.Subject.StartsWith("How was your")).ToList();
        mail.Should().ContainSingle();
        mail[0].Text.Should().Contain($"/booking/{booking.Ref}?review=1");

        await Phase7.Send(factory, new DispatchNotificationsCommand());
        factory.Email.To("riya.review@example.com").Count(m => m.Subject.StartsWith("How was your")).Should().Be(1);
    }

    [Fact]
    public async Task Analytics_adds_up_and_compares_with_the_previous_period()
    {
        var c = await Phase7.Owner(factory, Physio);
        var to = Phase7.LocalToday;
        var from = to.AddDays(-29);
        var a = await (await c.GetAsync($"/api/analytics?from={from:yyyy-MM-dd}&to={to:yyyy-MM-dd}")).ReadAs<AnalyticsResult>();

        a.Days.Should().HaveCount(30);
        a.Days.Sum(d => d.Bookings).Should().Be(a.Totals.Bookings);
        a.Days.Sum(d => d.BookedValue).Should().Be(a.Totals.BookedValue);
        a.Days.Sum(d => d.Collected).Should().Be(a.Totals.Collected);
        a.ByService.Sum(s => s.Bookings).Should().Be(a.Totals.Bookings);
        a.ByStaff.Sum(s => s.Bookings).Should().Be(a.Totals.Bookings);
        (a.OnlineBookings + a.ManualBookings).Should().Be(a.Totals.Bookings);
        a.Heatmap.Should().HaveCount(7).And.OnlyContain(r => r.Count == 24);
        a.Heatmap.Sum(r => r.Sum()).Should().Be(a.Totals.Bookings);
        a.Totals.Bookings.Should().BeGreaterThan(0);
        a.Totals.Completed.Should().BeGreaterThan(0);
        a.Previous.Bookings.Should().BeGreaterThan(0, "seeded history goes back 45 days");

        (await c.GetAsync("/api/analytics?from=2026-01-10&to=2026-01-01")).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await factory.CreateClient().GetAsync("/api/analytics")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    private static StringContent Json(object body) => new(JsonSerializer.Serialize(body, ApiFactory.Json), Encoding.UTF8, "application/json");
}

/// <summary>Phase 7: BookEase Pro billing (Razorpay Subscriptions, faked) and the super-admin area.</summary>
public class BillingAdminTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string Salon = "glow-studio";
    private const string Admin = "admin@bookease.demo";

    private static StringContent Json(object body) => new(JsonSerializer.Serialize(body, ApiFactory.Json), Encoding.UTF8, "application/json");

    private async Task<AdminBusiness> Find(HttpClient admin, string slug) =>
        (await (await admin.GetAsync($"/api/admin/businesses?search={slug}")).ReadAs<Paged<AdminBusiness>>()).Items.Single(b => b.Slug == slug);

    [Fact]
    public async Task Owner_upgrades_cancels_and_drops_to_free_when_the_period_ends()
    {
        var admin = await Phase7.Login(factory, Admin);
        var owner = await Phase7.Owner(factory, Salon);
        var business = await Find(admin, Salon);
        business.Plan.Should().Be("pro");

        // Start from Free (as the platform admin).
        var freed = await (await admin.PatchAsync($"/api/admin/businesses/{business.Id}", Json(new { plan = "free", reason = "billing test" }))).ReadAs<AdminDetail>();
        freed.Business.Plan.Should().Be("free");
        freed.PlatformActions.Should().Contain(a => a.Action == "plan_changed_by_admin");

        var billing = await (await owner.GetAsync("/api/billing")).ReadAs<BillingInfo>();
        billing.Plan.Should().Be("free");
        billing.OnlineUpgradeAvailable.Should().BeTrue();
        billing.Usage.LimitsEnforced.Should().BeFalse();
        billing.Usage.StaffCount.Should().BeGreaterThan(billing.Usage.StaffLimit, "limits are only shown while not enforced");
        (await (await factory.CreateClient().GetAsync($"/api/public/b/{Salon}")).ReadAs<ReviewedBusiness>()).ShowBadge.Should().BeTrue();

        // Subscribe → checkout → verify.
        var checkout = await (await owner.PostJson("/api/billing/subscribe", new { interval = "monthly" })).ReadAs<CheckoutInfo>();
        checkout.KeyId.Should().Be(FakeBillingGateway.KeyId);
        checkout.Amount.Should().Be(499);
        var (paymentId, signature) = factory.Billing.Pay(checkout.SubscriptionId);
        (await owner.PostJson("/api/billing/verify", new { razorpayPaymentId = paymentId, razorpaySubscriptionId = checkout.SubscriptionId, razorpaySignature = "bad" }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var pro = await (await owner.PostJson("/api/billing/verify",
            new { razorpayPaymentId = paymentId, razorpaySubscriptionId = checkout.SubscriptionId, razorpaySignature = signature })).ReadAs<BillingInfo>();
        pro.Plan.Should().Be("pro");
        pro.Subscription!.Status.Should().Be("active");
        pro.Subscription.CurrentPeriodEnd.Should().BeAfter(DateTimeOffset.UtcNow.AddDays(25));
        (await (await owner.PostJson("/api/billing/subscribe", new { interval = "yearly" })).ProblemCode()).Should().Be("already_subscribed");

        // Cancel: stays Pro until the period ends.
        var cancelled = await (await owner.PostAsync("/api/billing/cancel", null)).ReadAs<BillingInfo>();
        cancelled.Plan.Should().Be("pro");
        cancelled.Subscription!.CancelAtPeriodEnd.Should().BeTrue();
        // Still paid up: subscribing again would charge twice for the same time.
        (await (await owner.PostJson("/api/billing/subscribe", new { interval = "monthly" })).ProblemCode()).Should().Be("already_subscribed");
        (await Phase7.Send(factory, new ExpireSubscriptionsCommand())).Should().Be(0);

        // Period over: the daily job moves it to Free, once.
        await Phase7.Db(factory, db => db.Subscriptions.IgnoreQueryFilters().Where(s => s.ProviderSubscriptionId == checkout.SubscriptionId)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.CurrentPeriodEnd, DateTimeOffset.UtcNow.AddMinutes(-1))));
        (await Phase7.Send(factory, new ExpireSubscriptionsCommand())).Should().Be(1);
        (await (await owner.GetAsync("/api/billing")).ReadAs<BillingInfo>()).Plan.Should().Be("free");
        (await Phase7.Send(factory, new ExpireSubscriptionsCommand())).Should().Be(0);

        // Admin can grant Pro back; the job leaves it alone.
        await admin.PatchAsync($"/api/admin/businesses/{business.Id}", Json(new { plan = "pro", reason = (string?)null }));
        (await Phase7.Send(factory, new ExpireSubscriptionsCommand())).Should().Be(0);
        (await (await owner.GetAsync("/api/billing")).ReadAs<BillingInfo>()).Plan.Should().Be("pro");
    }

    [Fact]
    public async Task Billing_webhook_is_signed_and_moves_the_plan()
    {
        var admin = await Phase7.Login(factory, Admin);
        var owner = await Phase7.Owner(factory, "pawfect");
        var business = await Find(admin, "pawfect");
        await admin.PatchAsync($"/api/admin/businesses/{business.Id}", Json(new { plan = "free", reason = (string?)null }));

        var checkout = await (await owner.PostJson("/api/billing/subscribe", new { interval = "yearly" })).ReadAs<CheckoutInfo>();
        checkout.Amount.Should().Be(4990);
        var end = DateTimeOffset.UtcNow.AddDays(365).ToUnixTimeSeconds();
        string Event(string name, string status, long currentEnd) => JsonSerializer.Serialize(new
        {
            @event = name, payload = new { subscription = new { entity = new { id = checkout.SubscriptionId, status, current_end = currentEnd } } }
        });

        async Task<HttpResponseMessage> Post(string body, string? signature = null, string? eventId = null)
        {
            var req = new HttpRequestMessage(HttpMethod.Post, "/api/webhooks/razorpay-billing") { Content = new StringContent(body, Encoding.UTF8, "application/json") };
            req.Headers.Add("X-Razorpay-Signature", signature ?? RazorpaySignature.Compute(body, FakeBillingGateway.WebhookSecret));
            req.Headers.Add("X-Razorpay-Event-Id", eventId ?? Guid.NewGuid().ToString("N"));
            return await factory.CreateClient().SendAsync(req);
        }

        var activated = Event("subscription.activated", "active", end);
        (await Post(activated, signature: "0000")).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await Post(activated, eventId: "evt_billing_1")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await (await Post(activated, eventId: "evt_billing_1")).Content.ReadAsStringAsync()).Should().Contain("duplicate");
        var pro = await (await owner.GetAsync("/api/billing")).ReadAs<BillingInfo>();
        pro.Plan.Should().Be("pro");
        pro.Subscription!.Interval.Should().Be("yearly");

        // Payment failures halt it; once the paid period is over it's Free.
        (await Post(Event("subscription.halted", "halted", DateTimeOffset.UtcNow.AddDays(-1).ToUnixTimeSeconds()))).StatusCode.Should().Be(HttpStatusCode.OK);
        var halted = await (await owner.GetAsync("/api/billing")).ReadAs<BillingInfo>();
        halted.Plan.Should().Be("free");
        halted.Subscription!.Status.Should().Be("halted");

        // Unknown subscription ids are ignored.
        var unknown = JsonSerializer.Serialize(new { @event = "subscription.activated", payload = new { subscription = new { entity = new { id = "sub_unknown", status = "active" } } } });
        (await (await Post(unknown)).Content.ReadAsStringAsync()).Should().Contain("ignored");
    }

    [Fact]
    public async Task Super_admin_sees_the_platform_and_can_suspend_a_business()
    {
        var admin = await Phase7.Login(factory, Admin);
        var stats = await (await admin.GetAsync("/api/admin/stats")).ReadAs<AdminStats>();
        stats.Businesses.Should().BeGreaterThanOrEqualTo(6);
        stats.Last30Days.Should().HaveCount(30);

        var list = await (await admin.GetAsync("/api/admin/businesses?trade=driving")).ReadAs<Paged<AdminBusiness>>();
        var driving = list.Items.Should().ContainSingle(b => b.Slug == "roadready").Subject;
        driving.OwnerEmail.Should().Be("owner@roadready.demo");
        driving.Staff.Should().BeGreaterThan(0);

        var detail = await (await admin.GetAsync($"/api/admin/businesses/{driving.Id}")).ReadAs<AdminDetail>();
        detail.BookingsTotal.Should().BeGreaterThan(0);
        detail.Clients.Should().BeGreaterThan(0);

        var suspended = await (await admin.PatchAsync($"/api/admin/businesses/{driving.Id}", Json(new { isActive = false, reason = "Unpaid" }))).ReadAs<AdminDetail>();
        suspended.Business.IsActive.Should().BeFalse();
        suspended.PlatformActions.Should().Contain(a => a.Action == "business_suspended" && a.Data!.Contains("Unpaid"));
        (await factory.CreateClient().GetAsync("/api/public/b/roadready")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await admin.PatchAsync($"/api/admin/businesses/{driving.Id}", Json(new { reason = "nothing" }))).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        await admin.PatchAsync($"/api/admin/businesses/{driving.Id}", Json(new { isActive = true }));
        (await factory.CreateClient().GetAsync("/api/public/b/roadready")).StatusCode.Should().Be(HttpStatusCode.OK);

        // Owners can't reach the admin API.
        var owner = await Phase7.Owner(factory, "roadready");
        (await owner.GetAsync("/api/admin/stats")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await factory.CreateClient().GetAsync("/api/admin/stats")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }
}

/// <summary>Free-plan limits when Billing:EnforceFreeLimits is on.</summary>
public class FreeLimitsTests(LimitsApiFactory factory) : IClassFixture<LimitsApiFactory>
{
    [Fact]
    public async Task Free_business_is_held_to_its_limits_and_pro_is_not()
    {
        var admin = await Phase7.Login(factory, "admin@bookease.demo");
        var owner = await Phase7.Owner(factory, "brightminds");
        var id = (await (await admin.GetAsync("/api/admin/businesses?search=brightminds")).ReadAs<Paged<AdminBusiness>>()).Items.Single().Id;

        var staffBody = new { name = "New Tutor", bio = (string?)null, photoUrl = (string?)null, color = "#123456", active = true, serviceIds = Array.Empty<Guid>() };
        (await owner.PostJson("/api/staff", staffBody)).StatusCode.Should().Be(HttpStatusCode.Created, "Pro has no staff limit");

        await admin.PatchAsync($"/api/admin/businesses/{id}", new StringContent("""{"plan":"free"}""", Encoding.UTF8, "application/json"));
        var billing = await (await owner.GetAsync("/api/billing")).ReadAs<BillingInfo>();
        billing.Usage.LimitsEnforced.Should().BeTrue();
        (await (await owner.PostJson("/api/staff", staffBody with { })).ProblemCode()).Should().Be("plan_limit");
        (await owner.PostJson("/api/packages", new { name = "Pack", serviceId = (Guid?)null, sessions = 5, price = 100, validityDays = 0, active = true }))
            .StatusCode.Should().Be(HttpStatusCode.Created, "creating the catalogue is allowed; selling needs Pro");
        var package = (await (await owner.GetAsync("/api/packages")).ReadAs<List<PackageRow>>()).First();
        var clientId = await Phase7.Db(factory, db => db.Clients.IgnoreQueryFilters().Where(c => db.Businesses.Any(b => b.Id == c.BusinessId && b.Slug == "brightminds"))
            .Select(c => c.Id).FirstAsync());
        (await (await owner.PostJson($"/api/clients/{clientId}/packages", new { packageId = package.Id, method = "cash", reference = (string?)null })).ProblemCode())
            .Should().Be("plan_limit");

        // Bookings: this month already has more than 50 (seeded history), so new ones are refused.
        billing.Usage.BookingsThisMonth.Should().BeGreaterThan(0);
        if (billing.Usage.BookingsThisMonth >= billing.Usage.BookingsLimit)
        {
            var pub = await (await factory.CreateClient().GetAsync("/api/public/b/brightminds")).ReadAs<PublicBusiness>();
            var service = pub.Services[0];
            var date = Phase7.WorkingDay(2).ToString("yyyy-MM-dd");
            var slot = (await (await factory.CreateClient().GetAsync($"/api/public/b/brightminds/availability?serviceIds={service.Id}&date={date}"))
                .ReadAs<Availability>()).Slots.First();
            var res = await factory.CreateClient().PostJson("/api/public/b/brightminds/bookings", new
            {
                serviceId = service.Id, staffId = (Guid?)null, startAt = slot.StartAt, website = "", notes = (string?)null, intake = (object?)null,
                client = new { name = "Limit Test", phone = "+91 95000 00001", email = (string?)null }
            });
            (await res.ProblemCode()).Should().Be("plan_limit");
        }

        await admin.PatchAsync($"/api/admin/businesses/{id}", new StringContent("""{"plan":"pro"}""", Encoding.UTF8, "application/json"));
        (await owner.PostJson("/api/staff", staffBody)).StatusCode.Should().Be(HttpStatusCode.Created);
    }
}
