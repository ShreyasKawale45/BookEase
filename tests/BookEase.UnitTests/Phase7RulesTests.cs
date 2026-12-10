using BookEase.Application.Features.Billing;
using BookEase.Application.Features.Packages;
using BookEase.Application.Features.Reviews;
using BookEase.Domain.Enums;
using FluentAssertions;
using FluentValidation.TestHelper;

namespace BookEase.UnitTests;

public class Phase7RulesTests
{
    [Theory]
    [InlineData("Priya Sharma", "Priya S.")]
    [InlineData("  meera   k  iyer ", "meera I.")]
    [InlineData("Arjun", "Arjun")]
    [InlineData("", "Client")]
    public void Public_review_names_show_first_name_and_last_initial(string name, string expected) =>
        ReviewQueries.PublicName(name).Should().Be(expected);

    [Theory]
    [InlineData("active", SubscriptionStatus.Active)]
    [InlineData("authenticated", SubscriptionStatus.Active)]
    [InlineData("pending", SubscriptionStatus.Active)]
    [InlineData("halted", SubscriptionStatus.Halted)]
    [InlineData("cancelled", SubscriptionStatus.Cancelled)]
    [InlineData("completed", SubscriptionStatus.Completed)]
    [InlineData("expired", SubscriptionStatus.Expired)]
    [InlineData("created", SubscriptionStatus.Created)]
    [InlineData("something-new", SubscriptionStatus.Created)]
    public void Razorpay_subscription_states_map_to_ours(string status, SubscriptionStatus expected) =>
        BillingService.MapStatus(status).Should().Be(expected);

    [Fact]
    public void Online_upgrade_needs_keys_and_both_plans()
    {
        new BillingOptions().OnlineUpgradeAvailable.Should().BeFalse();
        new BillingOptions { RazorpayKeyId = "k", RazorpayKeySecret = "s", RazorpayPlanMonthly = "m" }.OnlineUpgradeAvailable.Should().BeFalse();
        new BillingOptions { RazorpayKeyId = "k", RazorpayKeySecret = "s", RazorpayPlanMonthly = "m", RazorpayPlanYearly = "y" }
            .OnlineUpgradeAvailable.Should().BeTrue();
    }

    [Fact]
    public void Package_rules_reject_nonsense()
    {
        var v = new PackageUpsertValidator();
        v.TestValidate(new PackageUpsertRequest("10 lessons", null, 10, 4500, 180, true)).ShouldNotHaveAnyValidationErrors();
        var bad = v.TestValidate(new PackageUpsertRequest("", null, 0, -1, 5000, true));
        bad.ShouldHaveValidationErrorFor(x => x.Name);
        bad.ShouldHaveValidationErrorFor(x => x.Sessions);
        bad.ShouldHaveValidationErrorFor(x => x.Price);
        bad.ShouldHaveValidationErrorFor(x => x.ValidityDays);
    }
}
