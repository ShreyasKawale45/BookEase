using BookEase.Application.Common.Exceptions;
using BookEase.Application.Common.Interfaces;
using BookEase.Application.Common.Models;
using BookEase.Application.Features.Auth;
using BookEase.Application.Features.Onboarding;
using BookEase.Domain.Enums;
using BookEase.UnitTests.Support;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace BookEase.UnitTests;

public class OnboardingHandlerTests
{
    private static readonly UserInfo User = new(Guid.NewGuid(), "Meera Iyer", "meera@example.com", []);

    private static CreateBusinessCommand Command(string slug = "pawfect-paws") => new(
        Trade.Pet, "Pawfect Paws", slug, "+91 98200 11006", null, "Hyderabad", null, "Asia/Kolkata", "INR",
        [new HoursRangeDto(2, "10:00", "19:00"), new HoursRangeDto(3, "10:00", "19:00")],
        [new ServicePresetInput("Full groom", "Grooming", 120, 1200), new ServicePresetInput("Nail trim", null, 20, 300)]);

    private static (CreateBusinessHandler handler, Mock<ITokenService> tokens) Build(TestTenant current, string dbName)
    {
        var db = TestDb.Create(new TestTenant(), dbName); // onboarding runs before the token carries a tenant
        var identity = new Mock<IIdentityService>();
        identity.Setup(i => i.FindByIdAsync(User.Id, It.IsAny<CancellationToken>())).ReturnsAsync(User);
        var tokens = new Mock<ITokenService>();
        tokens.Setup(t => t.CreateAccessToken(It.IsAny<UserInfo>(), It.IsAny<Guid?>(), It.IsAny<MemberRole?>()))
            .Returns(new AccessToken("jwt", DateTimeOffset.UtcNow.AddMinutes(15)));
        return (new CreateBusinessHandler(db, current, identity.Object, new AuthResponseFactory(db, tokens.Object)), tokens);
    }

    [Fact]
    public async Task Creates_business_owner_staff_hours_and_imported_services()
    {
        var dbName = Guid.NewGuid().ToString();
        var (handler, tokens) = Build(new TestTenant { UserId = User.Id }, dbName);

        var response = await handler.Handle(Command(), CancellationToken.None);

        response.User.Business.Should().NotBeNull();
        response.User.Business!.Trade.Should().Be(Trade.Pet);
        response.User.Roles.Should().Contain(Roles.Owner);
        tokens.Verify(t => t.CreateAccessToken(It.IsAny<UserInfo>(), response.User.Business.Id, MemberRole.Owner));

        await using var db = TestDb.Create(new TestTenant { BusinessId = response.User.Business.Id }, dbName);
        (await db.Staff.SingleAsync()).Name.Should().Be("Meera Iyer");
        (await db.StaffHours.CountAsync()).Should().Be(2);
        (await db.Services.OrderBy(s => s.SortOrder).Select(s => s.Name).ToListAsync()).Should().Equal("Full groom", "Nail trim");
        (await db.ServiceStaff.CountAsync()).Should().Be(2);
        (await db.PaymentSettings.SingleAsync()).AcceptCod.Should().BeTrue();
    }

    [Fact]
    public async Task Rejects_second_business_for_same_user()
    {
        var dbName = Guid.NewGuid().ToString();
        var (handler, _) = Build(new TestTenant { UserId = User.Id }, dbName);
        await handler.Handle(Command(), CancellationToken.None);

        var act = () => handler.Handle(Command("another-slug"), CancellationToken.None);
        await act.Should().ThrowAsync<ConflictException>();
    }
}
