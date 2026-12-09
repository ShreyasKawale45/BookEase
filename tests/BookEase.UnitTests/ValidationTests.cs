using BookEase.Application.Common;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Onboarding;
using BookEase.Application.Features.Services;
using BookEase.Domain.Enums;
using FluentAssertions;
using FluentValidation.TestHelper;

namespace BookEase.UnitTests;

public class ValidationTests
{
    [Theory]
    [InlineData("Glow Studio", "glow-studio")]
    [InlineData("  Café Été & Co. ", "cafe-ete-co")]
    [InlineData("Dr. Shah's Physio!!", "dr-shah-s-physio")]
    public void Slug_from_text(string input, string expected) => Slug.From(input).Should().Be(expected);

    [Theory]
    [InlineData("glow-studio", true)]
    [InlineData("ab", false)]
    [InlineData("Glow", false)]
    [InlineData("glow--studio", false)]
    [InlineData("-glow", false)]
    public void Slug_format(string slug, bool valid) => Slug.IsValidFormat(slug).Should().Be(valid);

    [Fact]
    public void Hours_reject_overlaps_on_same_day()
    {
        var validator = new HoursListValidator();
        var overlapping = new List<HoursRangeDto> { new(1, "09:00", "13:00"), new(1, "12:00", "18:00") };
        validator.Validate(overlapping).IsValid.Should().BeFalse();

        var split = new List<HoursRangeDto> { new(1, "09:00", "13:00"), new(1, "14:00", "18:00"), new(2, "12:00", "18:00") };
        validator.Validate(split).IsValid.Should().BeTrue();
    }

    [Theory]
    [InlineData(7, "09:00", "10:00")]
    [InlineData(1, "9am", "10:00")]
    [InlineData(1, "18:00", "09:00")]
    public void Hours_reject_bad_ranges(int day, string start, string end) =>
        new HoursListValidator().Validate(new List<HoursRangeDto> { new(day, start, end) }).IsValid.Should().BeFalse();

    private static ServiceUpsertRequest Service(DepositType type, decimal value, decimal price = 1000) =>
        new("Haircut", null, "Hair", 45, 10, price, type, value, null, true, []);

    [Fact]
    public void Service_deposit_rules()
    {
        var v = new ServiceUpsertValidator();
        v.TestValidate(Service(DepositType.None, 0)).ShouldNotHaveAnyValidationErrors();
        v.TestValidate(Service(DepositType.Percent, 25)).ShouldNotHaveAnyValidationErrors();
        v.TestValidate(Service(DepositType.Fixed, 300)).ShouldNotHaveAnyValidationErrors();
        v.TestValidate(Service(DepositType.None, 50)).ShouldHaveValidationErrorFor(x => x.DepositValue);
        v.TestValidate(Service(DepositType.Percent, 120)).ShouldHaveValidationErrorFor(x => x.DepositValue);
        v.TestValidate(Service(DepositType.Fixed, 1500)).ShouldHaveValidationErrorFor(x => x.DepositValue);
    }

    [Fact]
    public void Create_business_validator_rejects_reserved_slug_and_bad_timezone()
    {
        var cmd = new CreateBusinessCommand(Trade.Pet, "Pawfect", "admin", "+91 98200 11006", null, "Hyderabad", null,
            "Mars/Olympus", "INR", [new(2, "10:00", "19:00")], []);
        var result = new CreateBusinessValidator().TestValidate(cmd);
        result.ShouldHaveValidationErrorFor(x => x.Slug);
        result.ShouldHaveValidationErrorFor(x => x.TimeZoneId);
        result.ShouldNotHaveValidationErrorFor(x => x.Phone);
    }
}

public class ValidationKeyTests
{
    [Fact]
    public void Nested_hours_errors_are_keyed_under_parent_property()
    {
        var cmd = new BookEase.Application.Features.Staff.SetStaffHoursCommand(Guid.NewGuid(),
            [new(1, "09:00", "13:00"), new(1, "12:00", "18:00"), new(2, "10:00", "bad")]);
        var errors = new BookEase.Application.Features.Staff.SetStaffHoursValidator().Validate(cmd).Errors.Select(e => e.PropertyName).ToList();
        errors.Should().Contain("Ranges[2].End");
        errors.Should().NotContain(e => e.Contains("Ranges.Ranges"));
    }

    [Fact]
    public void Overlap_error_is_keyed_as_ranges()
    {
        var cmd = new BookEase.Application.Features.Staff.SetStaffHoursCommand(Guid.NewGuid(),
            [new(1, "09:00", "13:00"), new(1, "12:00", "18:00")]);
        new BookEase.Application.Features.Staff.SetStaffHoursValidator().Validate(cmd).Errors
            .Select(e => e.PropertyName).Should().Equal("Ranges");
    }
}
