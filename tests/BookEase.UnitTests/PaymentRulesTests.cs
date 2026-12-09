using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Payments;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using FluentAssertions;

namespace BookEase.UnitTests;

public class PaymentRulesTests
{
    // Vectors computed independently with Python's hmac module.
    private const string CheckoutSignature = "a0af5a453528ea59c047907d75d5601ad4dd02a03cb6ce65a04eb54ca742182b";
    private const string WebhookBody = """{"event":"payment.captured"}""";
    private const string WebhookSignature = "4673dd707ef4c41b987cb7fefe1583142dc702388c93145b7814b9ad3d3c183e";

    [Fact]
    public void Checkout_signature_is_hmac_of_order_and_payment_ids()
    {
        RazorpaySignature.CheckoutValid("order_DBJOWzybf0sJbb", "pay_DBJOWzybf0sJbc", CheckoutSignature, "test_secret_123").Should().BeTrue();
        RazorpaySignature.CheckoutValid("order_DBJOWzybf0sJbb", "pay_DBJOWzybf0sJbc", CheckoutSignature.ToUpperInvariant(), "test_secret_123").Should().BeTrue();
        RazorpaySignature.CheckoutValid("order_DBJOWzybf0sJbb", "pay_OTHER", CheckoutSignature, "test_secret_123").Should().BeFalse();
        RazorpaySignature.CheckoutValid("order_DBJOWzybf0sJbb", "pay_DBJOWzybf0sJbc", CheckoutSignature, "wrong").Should().BeFalse();
        RazorpaySignature.CheckoutValid("order_DBJOWzybf0sJbb", "pay_DBJOWzybf0sJbc", "", "test_secret_123").Should().BeFalse();
    }

    [Fact]
    public void Webhook_signature_covers_the_exact_raw_body()
    {
        RazorpaySignature.WebhookValid(WebhookBody, WebhookSignature, "whsec").Should().BeTrue();
        RazorpaySignature.WebhookValid(WebhookBody + " ", WebhookSignature, "whsec").Should().BeFalse(); // re-serialised JSON fails
        RazorpaySignature.WebhookValid(WebhookBody, WebhookSignature, "").Should().BeFalse();
    }

    [Theory]
    [InlineData(DepositType.None, 0, 1000, 0)]
    [InlineData(DepositType.Fixed, 300, 1200, 300)]
    [InlineData(DepositType.Fixed, 5000, 1200, 1200)]   // capped at the price
    [InlineData(DepositType.Percent, 50, 4500, 2250)]
    [InlineData(DepositType.Percent, 25, 14999, 3749.75)]
    [InlineData(DepositType.Percent, 33.33, 999, 332.97)]
    public void Deposit_is_fixed_or_percent_of_price(DepositType type, double value, double price, double expected) =>
        Money.Deposit((decimal)price, type, (decimal)value).Should().Be((decimal)expected);

    [Theory]
    [InlineData(1, 100)]
    [InlineData(2249.995, 225000)]
    [InlineData(0.01, 1)]
    public void Amounts_convert_to_paise(double amount, long subunits) => Money.ToSubunits((decimal)amount).Should().Be(subunits);

    private static PublicPaymentOptionsDto Options(bool cod = true, bool requireDeposit = false, params PaymentMethod[] online) =>
        new(cod, requireDeposit, online, online.Length > 0, false, 10);

    [Fact]
    public void Pay_at_venue_is_allowed_unless_switched_off_or_a_deposit_is_required()
    {
        PaymentPlan.For(null, Options(), 1000, 0, 0).Should().Be(new PaymentPlan(PaymentMethod.Cash, 0));
        PaymentPlan.For(new PaymentChoice(PaymentMethod.Cash, PaymentOption.Full), Options(requireDeposit: true, online: PaymentMethod.Upi), 1000, 0, 0)
            .PayNow.Should().Be(0); // the service has no deposit

        var noCod = () => PaymentPlan.For(null, Options(cod: false, online: PaymentMethod.Card), 1000, 0, 0);
        noCod.Should().Throw<ConflictException>().Which.Code.Should().Be("payment_required");

        var depositNeeded = () => PaymentPlan.For(null, Options(requireDeposit: true, online: PaymentMethod.Card), 1000, 250, 0);
        depositNeeded.Should().Throw<ConflictException>().Which.Code.Should().Be("deposit_required");
    }

    [Fact]
    public void Online_payment_takes_the_deposit_or_everything_due()
    {
        var o = Options(online: [PaymentMethod.Upi, PaymentMethod.Card]);
        PaymentPlan.For(new PaymentChoice(PaymentMethod.Card, PaymentOption.Deposit), o, 4500, 2250, 0).Should().Be(new PaymentPlan(PaymentMethod.Card, 2250));
        PaymentPlan.For(new PaymentChoice(PaymentMethod.Upi, PaymentOption.Full), o, 4500, 2250, 0).PayNow.Should().Be(4500);
        // Deposit already paid: "deposit" now means the balance.
        PaymentPlan.For(new PaymentChoice(PaymentMethod.Upi, PaymentOption.Deposit), o, 4500, 2250, 2250).PayNow.Should().Be(2250);
        // No deposit on the service: pay in full.
        PaymentPlan.For(new PaymentChoice(PaymentMethod.Card, PaymentOption.Deposit), o, 800, 0, 0).PayNow.Should().Be(800);
        // Free service: nothing to pay.
        PaymentPlan.For(new PaymentChoice(PaymentMethod.Card, PaymentOption.Full), o, 0, 0, 0).PayNow.Should().Be(0);
    }

    [Fact]
    public void Methods_the_business_does_not_offer_are_rejected()
    {
        var act = () => PaymentPlan.For(new PaymentChoice(PaymentMethod.Wallet, PaymentOption.Full), Options(online: PaymentMethod.Upi), 1000, 0, 0);
        act.Should().Throw<RequestValidationException>().Which.Errors.Should().ContainKey("Payment.Method");
    }

    private sealed class PlainProtector : ISecretProtector
    {
        public string Protect(string plain) => "enc:" + plain;
        public string? Unprotect(string? v) => v is null ? null : v.StartsWith("enc:", StringComparison.Ordinal) ? v[4..] : null;
    }

    [Fact]
    public void Card_netbanking_and_wallets_need_razorpay_but_upi_can_go_to_the_owner()
    {
        var policy = new PaymentPolicy(null!, new PlainProtector());
        var booking = new BookingSettingsModel();
        var manual = new PaymentSettings { EnabledMethods = """["cash","upi","card","wallet"]""", UpiId = "shop@okaxis", AcceptCod = true };

        var o = policy.Options(manual, booking);
        o.OnlineMethods.Should().Equal(PaymentMethod.Upi);
        o.ManualUpi.Should().BeTrue();
        o.RazorpayEnabled.Should().BeFalse();
        o.HoldMinutes.Should().Be(10);
        policy.ProviderFor(manual, PaymentMethod.Upi).Should().Be(PaymentProviderType.UpiManual);

        manual.RazorpayKeyId = "rzp_test_ABCDEFGH12345678";
        manual.RazorpayKeySecretEncrypted = "enc:secret";
        o = policy.Options(manual, booking);
        o.OnlineMethods.Should().Equal(PaymentMethod.Upi, PaymentMethod.Card, PaymentMethod.Wallet);
        o.ManualUpi.Should().BeFalse(); // Razorpay takes UPI once connected
        policy.ProviderFor(manual, PaymentMethod.Upi).Should().Be(PaymentProviderType.Razorpay);

        manual.RazorpayKeySecretEncrypted = "garbage"; // undecryptable (keys rotated): treated as not connected
        policy.Options(manual, booking).RazorpayEnabled.Should().BeFalse();
    }

    [Fact]
    public void Upi_link_follows_the_upi_pay_format()
    {
        PaymentPolicy.UpiUri("glow.studio@okaxis", "Glow & Co", 2400m, "INR", "BE-AB12CD34")
            .Should().Be("upi://pay?pa=glow.studio%40okaxis&pn=Glow%20%26%20Co&am=2400.00&cu=INR&tn=BE-AB12CD34");
        PaymentPolicy.RazorpayMode("rzp_test_x").Should().Be("test");
        PaymentPolicy.RazorpayMode("rzp_live_x").Should().Be("live");
    }

    [Fact]
    public void Method_lists_round_trip_and_ignore_unknown_values()
    {
        PaymentMethods.Parse("""["cash","upi","bitcoin","Card"]""").Should().Equal(PaymentMethod.Cash, PaymentMethod.Upi, PaymentMethod.Card);
        PaymentMethods.Parse("not json").Should().BeEmpty();
        PaymentMethods.ToJson([PaymentMethod.Cash, PaymentMethod.Netbanking, PaymentMethod.Cash]).Should().Be("""["cash","netbanking"]""");
    }

    [Fact]
    public void Raw_log_appends_entries_and_finds_the_latest_reference()
    {
        var at = DateTimeOffset.Parse("2026-01-01T10:00:00Z");
        var raw = PaymentRaw.Append(null, "order_created", """{"id":"order_1"}""", at);
        raw = PaymentRaw.Append(raw, "customer_reference", new { reference = "UTR111111" }, at);
        raw = PaymentRaw.Append(raw, "customer_reference", new { reference = "UTR222222" }, at);
        PaymentRaw.Reference(raw).Should().Be("UTR222222");
        raw.Should().Contain("\"source\":\"order_created\"").And.Contain("\"id\":\"order_1\"");
        PaymentRaw.Reference(null).Should().BeNull();
    }
}
