using BookEase.Application.Common.Interfaces;
using Microsoft.AspNetCore.Identity;

namespace BookEase.Infrastructure.Identity;

public sealed class IdentityService(UserManager<AppUser> users, SignInManager<AppUser> signIn, TimeProvider clock) : IIdentityService
{
    public async Task<IdentityResultInfo> CreateUserAsync(string fullName, string email, string password, CancellationToken ct)
    {
        var user = new AppUser { UserName = email, Email = email, FullName = fullName, CreatedAt = clock.GetUtcNow() };
        var result = await users.CreateAsync(user, password);
        if (!result.Succeeded)
        {
            var errors = result.Errors
                .GroupBy(e => e.Code.Contains("Password") ? "Password" : e.Code.Contains("Email") || e.Code.Contains("UserName") ? "Email" : "General")
                .ToDictionary(g => g.Key, g => g.Select(e => e.Code is "DuplicateUserName" or "DuplicateEmail" ? "Email is already taken." : e.Description).Distinct().ToArray());
            return new IdentityResultInfo(false, null, errors);
        }
        return new IdentityResultInfo(true, await ToInfo(user), new Dictionary<string, string[]>());
    }

    public async Task<UserInfo?> CheckPasswordAsync(string email, string password, CancellationToken ct)
    {
        var user = await users.FindByEmailAsync(email);
        if (user is null) return null;
        var result = await signIn.CheckPasswordSignInAsync(user, password, lockoutOnFailure: true);
        return result.Succeeded ? await ToInfo(user) : null;
    }

    public async Task<UserInfo?> FindByIdAsync(Guid userId, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(userId.ToString());
        return user is null ? null : await ToInfo(user);
    }

    public async Task AddToRoleAsync(Guid userId, string role, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(userId.ToString()) ?? throw new InvalidOperationException("User not found.");
        if (!await users.IsInRoleAsync(user, role)) await users.AddToRoleAsync(user, role);
    }

    private async Task<UserInfo> ToInfo(AppUser u) => new(u.Id, u.FullName, u.Email!, (await users.GetRolesAsync(u)).ToList());
}
