using System.Text.Json;
using BookEase.Application.Common;
using BookEase.Application.Common.Models;
using BookEase.Domain.Entities;
using BookEase.Domain.Enums;
using BookEase.Infrastructure.Identity;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace BookEase.Infrastructure.Persistence.Seed;

public sealed class SeedOptions
{
    public const string Section = "Seed";
    /// <summary>Seed demo businesses for all six trades on startup.</summary>
    public bool Enabled { get; set; }
    /// <summary>Password for every demo account. Demo data only — set it in appsettings.Development.json or env.</summary>
    public string? DemoPassword { get; set; }
    public string SuperAdminEmail { get; set; } = "admin@bookease.demo";
    /// <summary>Production bootstrap: an account that already signed up with this email gets the SuperAdmin
    /// role at startup. Works with demo seeding off and needs no password in config.</summary>
    public string? PromoteSuperAdminEmail { get; set; }
}

/// <summary>Idempotent demo data: roles, a super admin and one business per trade with staff, hours,
/// services and clients (with trade-specific custom fields). Owner logins are owner@{slug}.demo.</summary>
public sealed partial class DemoSeeder(
    AppDbContext db,
    UserManager<AppUser> users,
    RoleManager<IdentityRole<Guid>> roles,
    IOptions<SeedOptions> options,
    TimeProvider clock,
    ILogger<DemoSeeder> logger)
{
    public async Task SeedAsync(CancellationToken ct = default)
    {
        foreach (var role in new[] { Roles.Owner, Roles.Staff, Roles.SuperAdmin })
            if (!await roles.RoleExistsAsync(role))
                await roles.CreateAsync(new IdentityRole<Guid>(role));

        var opt = options.Value;
        if (!string.IsNullOrWhiteSpace(opt.PromoteSuperAdminEmail))
        {
            var existing = await users.FindByEmailAsync(opt.PromoteSuperAdminEmail.Trim());
            if (existing is null)
                logger.LogWarning("Seed:PromoteSuperAdminEmail {Email} has no account yet; sign up first, then restart.", opt.PromoteSuperAdminEmail);
            else if (!await users.IsInRoleAsync(existing, Roles.SuperAdmin))
            {
                await users.AddToRoleAsync(existing, Roles.SuperAdmin);
                logger.LogInformation("Granted SuperAdmin to {Email}", opt.PromoteSuperAdminEmail);
            }
        }
        if (!opt.Enabled) return;
        if (string.IsNullOrWhiteSpace(opt.DemoPassword))
        {
            logger.LogWarning("Seed:Enabled is true but Seed:DemoPassword is empty; skipping demo data.");
            return;
        }

        var admin = await EnsureUserAsync(opt.SuperAdminEmail, "BookEase Admin", opt.DemoPassword);
        if (!await users.IsInRoleAsync(admin, Roles.SuperAdmin)) await users.AddToRoleAsync(admin, Roles.SuperAdmin);

        foreach (var demo in DemoData.All)
        {
            if (await db.Businesses.AnyAsync(b => b.Slug == demo.Slug, ct)) continue;
            await SeedBusinessAsync(demo, opt.DemoPassword, ct);
            logger.LogInformation("Seeded demo business {Slug} ({Trade})", demo.Slug, demo.Trade);
        }

        for (var i = 0; i < DemoData.All.Length; i++)
        {
            await SeedHistoryAsync(DemoData.All[i].Slug, i, ct);
            await SeedPaymentsAsync(DemoData.All[i].Slug, i, ct);
            await SeedNotificationsAsync(DemoData.All[i], ct);
            await SeedExtrasAsync(DemoData.All[i].Slug, i, ct);
        }
    }

    private async Task SeedBusinessAsync(DemoBusiness d, string password, CancellationToken ct)
    {
        var owner = await EnsureUserAsync($"owner@{d.Slug}.demo", d.OwnerName, password);
        if (!await users.IsInRoleAsync(owner, Roles.Owner)) await users.AddToRoleAsync(owner, Roles.Owner);

        var business = new Business
        {
            Slug = d.Slug, Name = d.Name, Trade = d.Trade, City = d.City, Address = d.Address,
            Phone = d.Phone, WhatsApp = d.Phone, Email = $"hello@{d.Slug}.demo",
            TimeZoneId = "Asia/Kolkata", Currency = "INR",
            BookingSettings = new BookingSettingsModel
            {
                OpeningHours = d.Hours.ToList(),
                Reminders = { Template = DemoData.ReminderTemplates[d.Trade] }
            }.ToJson()
        };
        db.Businesses.Add(business);
        db.PaymentSettings.Add(new PaymentSettings
        {
            BusinessId = business.Id, AcceptCod = true,
            EnabledMethods = "[\"cash\",\"upi\"]", UpiId = $"{d.Slug.Replace("-", "")}@okaxis"
        });

        var staff = d.Staff.Select((s, i) => new Staff
        {
            BusinessId = business.Id, Name = s.Name, Bio = s.Bio, Color = s.Color, SortOrder = i
        }).ToList();
        db.Staff.AddRange(staff);
        foreach (var s in staff) db.StaffHours.AddRange(HoursRules.ToEntities(d.Hours, business.Id, s.Id));

        db.BusinessMembers.Add(new BusinessMember
        {
            BusinessId = business.Id, UserId = owner.Id, Role = MemberRole.Owner, StaffId = staff[0].Id
        });

        for (var i = 0; i < d.Services.Length; i++)
        {
            var p = d.Services[i];
            var service = new Service
            {
                BusinessId = business.Id, Name = p.Name, Category = p.Category, Description = p.Description,
                DurationMin = p.DurationMin, BufferMin = p.BufferMin, Price = p.Price,
                DepositType = p.DepositType, DepositValue = p.DepositValue, SortOrder = i
            };
            db.Services.Add(service);
            // Every staff member can perform every demo service, except where the preset restricts it.
            foreach (var s in staff.Where((_, idx) => p.StaffIndexes is null || p.StaffIndexes.Contains(idx)))
                db.ServiceStaff.Add(new ServiceStaff { BusinessId = business.Id, ServiceId = service.Id, StaffId = s.Id });
        }

        db.Clients.AddRange(d.Clients.Select(c => new Client
        {
            BusinessId = business.Id, Name = c.Name, Phone = PhoneNumber.Normalize(c.Phone), Email = c.Email,
            Tags = JsonSerializer.Serialize(c.Tags),
            CustomFields = JsonSerializer.Serialize(c.Fields, BookingSettingsModel.Json)
        }));

        await db.SaveChangesAsync(ct);
    }

    private async Task<AppUser> EnsureUserAsync(string email, string name, string password)
    {
        var user = await users.FindByEmailAsync(email);
        if (user is not null) return user;
        user = new AppUser { UserName = email, Email = email, EmailConfirmed = true, FullName = name, CreatedAt = clock.GetUtcNow() };
        var result = await users.CreateAsync(user, password);
        if (!result.Succeeded)
            throw new InvalidOperationException($"Could not seed {email}: {string.Join("; ", result.Errors.Select(e => e.Description))}");
        return user;
    }
}
