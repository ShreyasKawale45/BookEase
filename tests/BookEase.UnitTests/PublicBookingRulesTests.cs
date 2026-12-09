using System.Text.Json;
using BookEase.Application.Common;
using BookEase.Application.Features.Public;
using FluentAssertions;
using FluentValidation.TestHelper;

namespace BookEase.UnitTests;

public class PublicBookingRulesTests
{
    [Theory]
    [InlineData("+91 98200-11001", "+919820011001")]
    [InlineData("98200 11001", "+919820011001")]
    [InlineData("098200 11001", "+919820011001")]
    [InlineData("0044 20 7946 0000", "+442079460000")]
    [InlineData("+1 (212) 555-0100", "+12125550100")]
    public void Phone_numbers_normalise_to_a_canonical_form(string input, string expected) =>
        PhoneNumber.Normalize(input).Should().Be(expected);

    [Theory]
    [InlineData("+91 98200 11001", "9820011001", true)]
    [InlineData("+919820011001", "09820011001", true)]
    [InlineData("+919820011001", "+919820011002", false)]
    [InlineData("+919820011001", "", false)]
    public void Ownership_check_matches_on_the_last_ten_digits(string a, string b, bool same) =>
        PhoneNumber.SameNumber(a, b).Should().Be(same);

    private static CreatePublicBookingCommand Command(string? website = null, Dictionary<string, JsonElement>? intake = null) =>
        new("glow-studio", new CreatePublicBookingRequest(Guid.NewGuid(), null, DateTimeOffset.UtcNow.AddDays(2),
            new BookingClientInput("Ananya Rao", "+91 98201 22001", null), intake, null, website));

    private static JsonElement J(object value) => JsonSerializer.SerializeToElement(value);

    [Fact]
    public void Honeypot_must_be_empty()
    {
        var v = new CreatePublicBookingValidator();
        v.TestValidate(Command("")).ShouldNotHaveAnyValidationErrors();
        v.TestValidate(Command("http://spam.example")).ShouldHaveValidationErrorFor("Website");
    }

    [Fact]
    public void Intake_accepts_simple_values_only()
    {
        var v = new CreatePublicBookingValidator();
        v.TestValidate(Command(intake: new() { ["petName"] = J("Bruno"), ["weightKg"] = J(32), ["vaccinated"] = J(true) }))
            .ShouldNotHaveAnyValidationErrors();
        v.TestValidate(Command(intake: new() { ["nested"] = J(new { a = 1 }) })).ShouldHaveValidationErrorFor("Intake");
        v.TestValidate(Command(intake: new() { ["bad key!"] = J("x") })).ShouldHaveValidationErrorFor("Intake");
        v.TestValidate(Command(intake: new() { ["notes"] = J(new string('x', 1001)) })).ShouldHaveValidationErrorFor("Intake");
    }

    [Fact]
    public void Booking_refs_are_unambiguous_and_well_formed()
    {
        var refs = Enumerable.Range(0, 2000).Select(_ => PublicMapping.NewRef()).ToList();
        refs.Should().OnlyHaveUniqueItems();
        refs.Should().OnlyContain(r => System.Text.RegularExpressions.Regex.IsMatch(r, "^BE-[2-9A-HJKMNP-Z]{8}$"));
    }
}
